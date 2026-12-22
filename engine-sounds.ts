// AudioWorklet globals aren't included in TypeScript's DOM library.
declare const sampleRate: number
declare class AudioWorkletProcessor {}
declare function registerProcessor(name: string, processor: typeof AudioWorkletProcessor): void

const tau = 2 * Math.PI
const noise = () => Math.random() * 2 - 1
const clamp = (v: number, lo: number, hi: number) => Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : lo

// A fixed resonance that rings at `hz` and fades by `decay` nepers a second.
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

// A short pressure pulse rings two fixed bands of the expansion chamber.
function chamber(bellyHz: number, bellyDecay: number, coneHz: number, coneDecay: number, drive: number) {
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

// The W124's indirect-injection diesel straight-six: three firings a revolution, 630 rpm at idle and 4700 at the top.
// Every cylinder has its own strength and timing, which gives the idle its uneven beat.
class Diesel extends AudioWorkletProcessor {
  static parameterDescriptors = ['active', 'rpm', 'load'].map(name => ({ name, automationRate: 'k-rate' }))
  strengths = [1, .86, 1.09, .93, 1.12, .82]
  timings = [1, 1.022, .985, 1.012, .978, 1.003]
  pipe = [band(74, 95), band(146, 150), band(268, 260)]
  block = [band(890, 620), band(1480, 900), band(2350, 1500)]
  phase = 0
  cylinder = 0
  timing = 1
  active = 0
  rpm = .158
  load = 0
  strength = 0
  pressure = 0
  knock = 0
  air = 0

  process(_inputs: Float32Array[][], outputs: Float32Array[][], params: Record<string, Float32Array>) {
    const active = clamp(params.active[0], 0, 1)
    if (active === 0 && this.active < 1e-4) {
      this.active = 0
      return true
    }
    const rpm = clamp(params.rpm[0], .1, 1.1), load = clamp(params.load[0], 0, 1), out = outputs[0][0]
    for (let i = 0; i < out.length; i++) {
      this.active += (active - this.active) * (80 / sampleRate)
      // The automatic slurs its shifts, so the engine glides to its new speed.
      this.rpm += (rpm - this.rpm) * (8 / sampleRate)
      this.load += (load - this.load) * (14 / sampleRate)
      const rev = clamp((this.rpm - .158) / .842, 0, 1)
      if (this.phase >= 1) {
        this.phase--
        this.cylinder = (this.cylinder + 1) % 6
        this.timing = this.timings[this.cylinder] * (1 + .012 * noise())
        // Idle takes a little fuel; lifting off at speed cuts it and leaves the engine turning quietly.
        const fuel = this.load + (1 - this.load) * Math.max(.26, .55 - 2.4 * rev)
        this.strength = this.strengths[this.cylinder] * (1 + .09 * noise()) * fuel
        this.pressure += this.strength
        this.knock += this.strength
      }
      this.pressure -= this.pressure * (420 / sampleRate)
      this.knock -= this.knock * (2600 / sampleRate)
      this.air += (noise() - this.air) * (3400 / sampleRate)
      const push = this.pressure * .05
      const exhaust = this.pipe[0](push) + .8 * this.pipe[1](push) + .55 * this.pipe[2](push)
      const strike = this.knock * noise() * .3
      const rattle = this.block[0](strike) + .9 * this.block[1](strike) + .6 * this.block[2](strike)
      // One push a firing, over before the next begins, so a strong cylinder stands out at any speed.
      const beat = this.strength * Math.exp(8 * (-Math.cos(tau * this.phase) - 1))
      const body = (.3 + .35 * rev) * exhaust + (.3 + 2.1 * rev) * beat + (2 - .9 * rev) * rattle + (.4 + .9 * rev) * this.load * this.air * this.pressure
      out[i] = this.active * .16 * body
      this.phase += (630 + 4070 * rev) / 20 * this.timing / sampleRate
    }
    return true
  }
}

registerProcessor('diesel', Diesel)
