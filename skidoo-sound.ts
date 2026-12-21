// AudioWorklet globals aren't included in TypeScript's DOM library.
declare const sampleRate: number
declare class AudioWorkletProcessor {}
declare function registerProcessor(name: string, processor: typeof AudioWorkletProcessor): void

const tau = 2 * Math.PI
const noise = () => Math.random() * 2 - 1
const clamp = (v: number, lo: number, hi: number) => Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : lo

// A short pressure pulse rings two fixed bands of the expansion chamber.
function chamber(bellyHz: number, bellyDecay: number, coneHz: number, coneDecay: number, drive: number) {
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
  const belly = band(bellyHz, bellyDecay), cone = band(coneHz, coneDecay)
  let pressure = 0
  const fall = Math.exp(-6500 / sampleRate)
  return (load: number, hit: number) => {
    pressure = pressure * fall + hit * (1 - fall)
    const jet = pressure * (1 + .45 * noise())
    return drive * (4 - 2.05 * load) * (belly(jet) + (1 + .36 * load) * cone(jet))
  }
}

// Two firings per revolution. Keep phase continuous across render blocks and CVT changes.
class Twin extends AudioWorkletProcessor {
  static parameterDescriptors = ['active', 'rpm', 'load', 'character'].map(name => ({ name, automationRate: 'k-rate' }))
  skidoo = chamber(318, 455, 1150, 710, 1.0)
  lynx = chamber(228, 365, 805, 560, 0.84)
  phase = 0
  active = 0
  character = 0
  rpm = .15
  load = 0
  cylinder = 1
  timing = 1
  strength = 0
  level = 0
  surge = 0
  burst = 0
  air = 0

  process(_inputs: Float32Array[][], outputs: Float32Array[][], params: Record<string, Float32Array>) {
    const targetActive = clamp(params.active[0], 0, 1)
    if (targetActive === 0 && this.active < 1e-4) {
      this.active = 0
      return true
    }
    const targetRpm = clamp(params.rpm[0], .08, 1.2)
    const targetLoad = clamp(params.load[0], 0, 1)
    const targetChar = clamp(params.character[0], 0, 1)
    const out = outputs[0][0]
    for (let i = 0; i < out.length; i++) {
      this.active += (targetActive - this.active) * (80 / sampleRate)
      this.rpm += (targetRpm - this.rpm) * (55 / sampleRate)
      this.load += (targetLoad - this.load) * (65 / sampleRate)
      this.character += (targetChar - this.character) * (12 / sampleRate)
      const c = this.character
      let hit = 0
      if (this.phase >= 1) {
        this.phase--
        this.cylinder *= -1
        // Uneven scavenging at idle and skipped burns on closed-throttle overrun.
        const coast = 1 - this.load
        const rough = 1 + .45 * c
        this.surge += .12 * (noise() - this.surge)
        this.timing = 1 + (.021 + .072 * coast) * rough * noise() + (.05 + .24 * coast) * rough * this.surge
        const weak = Math.random() < coast * (.17 + .64 * this.rpm)
        hit = this.strength = (weak ? .09 : 1 + (.16 + .49 * coast) * noise()) * (1 + (.14 + .12 * c) * this.cylinder)
      }
      this.burst += hit - this.burst * ((880 - 170 * c) / sampleRate)
      this.air += (noise() - this.air) * ((9600 - 2200 * c) / sampleRate)
      this.level += (this.strength - this.level) * ((1700 - 300 * c) / sampleRate)
      const hz = this.rpm * (8800 - 1550 * c) / 30
      const crank = this.cylinder * Math.sin(Math.PI * this.phase)
      const pipe = (1 - c) * this.skidoo(this.load, hit) + c * this.lynx(this.load, hit)
      const body = pipe + (.52 + .22 * c) * crank * this.level + (2.4 - .35 * c) * this.air * this.burst
      out[i] = this.active * (.054 + .05 * this.load) * body
      this.phase += hz * this.timing / sampleRate
    }
    return true
  }
}

registerProcessor('skidoo', Twin)
