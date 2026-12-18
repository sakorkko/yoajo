// AudioWorklet globals aren't included in TypeScript's DOM library.
declare const sampleRate: number
declare class AudioWorkletProcessor {}
declare function registerProcessor(name: string, processor: typeof AudioWorkletProcessor): void

const tau = 2 * Math.PI
const noise = () => Math.random() * 2 - 1

// A short pressure pulse rings two fixed bands of the expansion chamber.
function chamber() {
  function band(hz: number, decay: number) {
    const r = Math.exp(-decay / sampleRate), angle = tau * hz / sampleRate
    const a = 2 * r * Math.cos(angle), b = r * r, c = Math.sin(angle)
    let y = 0, last = 0
    return (pulse: number) => {
      const next = a * y - b * last + c * pulse
      last = y; y = next
      return next
    }
  }
  const belly = band(295, 430), cone = band(1030, 670)
  let pressure = 0
  const fall = Math.exp(-6500 / sampleRate)
  return (load: number, hit: number) => {
    pressure = pressure * fall + hit * (1 - fall)
    const jet = pressure * (1 + .45 * noise())
    return (4 - 2.05 * load) * (belly(jet) + (1 + .36 * load) * cone(jet))
  }
}

// Two firings per revolution. Keep phase continuous across render blocks and CVT changes.
class Twin extends AudioWorkletProcessor {
  static parameterDescriptors = ['active', 'rpm', 'load'].map(name => ({name, automationRate:'k-rate'}))
  voice = chamber()
  phase = 1
  rpm = .15
  load = 0
  cylinder = 1
  timing = 1
  strength = 0
  level = 0
  surge = 0
  burst = 0
  air = 0

  process(inputs: Float32Array[][], outputs: Float32Array[][], params: Record<string, Float32Array>) {
    if (!params.active[0]) return true
    const out = outputs[0][0]
    for (let i = 0; i < out.length; i++) {
      this.rpm += (params.rpm[0] - this.rpm) * (55 / sampleRate)
      this.load += (params.load[0] - this.load) * (65 / sampleRate)
      let hit = 0
      if (this.phase >= 1) {
        this.phase--
        this.cylinder *= -1
        // Uneven scavenging at idle and skipped burns on closed-throttle overrun.
        const coast = 1 - this.load
        this.surge += .12 * (noise() - this.surge)
        this.timing = 1 + (.021 + .072 * coast) * noise() + (.05 + .24 * coast) * this.surge
        const weak = Math.random() < coast * (.17 + .64 * this.rpm)
        hit = this.strength = (weak ? .09 : 1 + (.16 + .49 * coast) * noise()) * (1 + .14 * this.cylinder)
      }
      this.burst += hit - this.burst * (880 / sampleRate)
      this.air += (noise() - this.air) * (9100 / sampleRate)
      this.level += (this.strength - this.level) * (1700 / sampleRate)
      const hz = this.rpm * 8500 / 30
      const crank = this.cylinder * Math.sin(Math.PI * this.phase)
      const pipe = this.voice(this.load, hit)
      out[i] = (.054 + .05 * this.load) * (pipe + .52 * crank * this.level + 2.4 * this.air * this.burst)
      this.phase += hz * this.timing / sampleRate
    }
    return true
  }
}

registerProcessor('skidoo', Twin)
