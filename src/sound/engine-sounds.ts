import type { RecordedEngine } from './audio.js'
import type { Firings } from './firings.js'

// AudioWorklet globals aren't included in TypeScript's DOM library.
declare const sampleRate: number
declare class AudioWorkletProcessor {}
declare function registerProcessor(name: string, processor: new (options: { processorOptions: Recorded }) => AudioWorkletProcessor): void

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

type Recorded = RecordedEngine & Firings

// A straight-six, three firings a revolution, from one recording of it idling. At idle the firings play as recorded.
// Faster, six that match take over, one per cylinder at an even pace, and each rings on under the next.
class Six extends AudioWorkletProcessor {
  static parameterDescriptors = ['active', 'rpm', 'load'].map(name => ({ name, automationRate: 'k-rate' }))
  engine: Recorded
  voices: { at: number, rise: number, fall: number, over: boolean }[] = []
  wait = 0
  next = 0
  cylinder = 0
  active = 0
  rpm: number
  load = 0

  constructor({ processorOptions }: { processorOptions: Recorded }) {
    super()
    this.engine = processorOptions
    this.rpm = processorOptions.idle
  }

  process(_inputs: Float32Array[][], outputs: Float32Array[][], params: Record<string, Float32Array>) {
    const active = clamp(params.active[0], 0, 1)
    if (active === 0 && this.active < 1e-4) {
      this.active = 0
      return true
    }
    const { take, starts, lengths, six, idle, top, recordedAt, glide, volume } = this.engine
    const rpm = idle + (top - idle) * clamp((params.rpm[0] - .158) / .842, 0, 1), load = clamp(params.load[0], 0, 1), out = outputs[0][0]
    for (let i = 0; i < out.length; i++) {
      this.active += (active - this.active) * (80 / sampleRate)
      this.rpm += (rpm - this.rpm) * (glide / sampleRate)
      this.load += (load - this.load) * (12 / sampleRate)
      const rev = (this.rpm - idle) / (top - idle), up = clamp((this.rpm / idle - 1.11) / 1.43, 0, 1)
      if (--this.wait <= 0) {
        this.next = (this.next + 1) % starts.length
        this.cylinder = (this.cylinder + 1) % 6
        const recorded = lengths[this.next] * recordedAt / this.rpm, even = sampleRate * 20 / this.rpm * (1 + .006 * noise())
        this.wait += recorded + (even - recorded) * up
        for (const voice of this.voices) voice.over = true
        this.voices.push({ at: Math.random() < up * .96 ? six[this.cylinder] : starts[this.next], rise: 0, fall: 1, over: false })
      }
      const pace = (this.rpm / idle / 1.05) ** .24, rise = 1 / (sampleRate * (.003 - .0022 * up)), fall = 1 - 1 / (sampleRate * (.004 + .007 * up))
      let sum = 0
      for (const voice of this.voices) {
        const at = Math.floor(voice.at), a = take[at] ?? 0, b = take[at + 1] ?? 0
        sum += (a + (b - a) * (voice.at - at)) * voice.rise * voice.fall
        voice.at += pace
        voice.rise = Math.min(1, voice.rise + rise)
        if (voice.over) voice.fall *= fall
      }
      out[i] = volume * this.active * (1 - .42 * up) * (.5 + .5 * rev + (.4 + 2.2 * rev) * this.load) * sum
    }
    this.voices = this.voices.filter(voice => voice.fall > .002)
    return true
  }
}

registerProcessor('six', Six)

// The tricycle: a chain running over its sprocket while pedalled, and the freewheel ticking when it coasts.
class Pedals extends AudioWorkletProcessor {
  static parameterDescriptors = ['active', 'rpm', 'load'].map(name => ({ name, automationRate: 'k-rate' }))
  pawl = band(3100, 420)
  active = 0
  load = 0
  tooth = 0
  link = 0
  tick = 0
  rattle = 0
  chain = 0

  process(_inputs: Float32Array[][], outputs: Float32Array[][], params: Record<string, Float32Array>) {
    // Its dial is full at 36 km/h, and the wheel rolls 2.13 m a turn.
    const turns = clamp(params.rpm[0], 0, 1) * 10 / 2.13, out = outputs[0][0]
    for (let i = 0; i < out.length; i++) {
      this.active += (params.active[0] - this.active) * (80 / sampleRate)
      this.load += (params.load[0] - this.load) * (12 / sampleRate)
      this.tooth += turns * 18 / sampleRate
      this.link += turns * 14 / sampleRate
      if (this.tooth >= 1) { this.tooth--; this.tick = (1 - this.load) * (.75 + .25 * Math.random()) }
      if (this.link >= 1) { this.link--; this.rattle = this.load * (.6 + .4 * Math.random()) }
      this.tick *= 1 - 900 / sampleRate
      this.rattle *= 1 - 260 / sampleRate
      this.chain += (noise() * this.rattle - this.chain) * .16
      out[i] = this.active * (.15 * this.pawl(noise() * this.tick) + 1.1 * this.chain)
    }
    return true
  }
}

registerProcessor('pedals', Pedals)
