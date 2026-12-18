// AudioWorklet globals aren't included in TypeScript's DOM library.
declare const sampleRate: number
declare class AudioWorkletProcessor {}
declare function registerProcessor(name: string, processor: typeof AudioWorkletProcessor): void

const tau = 2 * Math.PI
const noise = () => Math.random() * 2 - 1
type Voice = (phase: number, hz: number, load: number, hit: number, level: number) => number

// Odd pipe harmonics with a shorter, brighter bark at the start of each stroke.
function additive(): Voice {
  return (phase, hz, load, hit, level) => {
    const x = tau * phase
    const body = Math.sin(x) + .38 * Math.sin(2*x) + .78 * Math.sin(3*x)
    const edge = Math.sin(5*x) + .64 * Math.sin(7*x) + .38 * Math.sin(11*x) + .2 * Math.sin(15*x)
    return .71 * level * (body + (.48 + .22 * load) * edge) * (1 + .6 * Math.cos(x))
  }
}

// A short pressure pulse rings two fixed bands of the expansion chamber.
function chamber(): Voice {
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
  return (phase, hz, load, hit) => {
    pressure = pressure * fall + hit * (1 - fall)
    const jet = pressure * (1 + .45 * noise())
    return (4 - 2.05 * load) * (belly(jet) + (1 + .36 * load) * cone(jet))
  }
}

// FM sidebands spread as the throttle opens. Turbulence roughens the carrier.
function fm(): Voice {
  let air = 0
  return (phase, hz, load, hit, level) => {
    air += .14 * (noise() - air)
    const x = phase * tau
    const mod = (1.15 + 1.32 * load) * Math.sin(x + .55 * air)
    return 1.32 * level * (Math.sin(2*x + mod + air) + .55 * Math.sin(x - mod))
  }
}

// Feed noisy exhaust back after one firing interval, interpolating fractional delays.
function comb(): Voice {
  const damping = 1 - Math.exp(-36000 / sampleRate)
  const lag = (1 - damping) / damping
  const pipe = new Float32Array(Math.ceil(sampleRate / 30))
  let pos = 0, jet = 0, wave = 0
  return (phase, hz, load, hit, level) => {
    const read = (pos + pipe.length - sampleRate / hz + lag) % pipe.length
    const i = Math.floor(read)
    const echo = pipe[i] + (read - i) * (pipe[(i + 1) % pipe.length] - pipe[i])
    jet += (4900 / sampleRate) * (noise() - jet)
    wave += damping * (echo - wave)
    pipe[pos] = jet * level * (.68 + .6 * Math.cos(tau * phase)) + .88 * wave
    pos = (pos + 1) % pipe.length
    return 4.6 * wave
  }
}

// Overlap a falling exhaust note and a brief crack, varying each grain's pitch.
function grains(): Voice {
  const grain = Float32Array.from({length: Math.ceil(.024 * sampleRate)}, (_, i) => {
    const t = i / sampleRate
    const body = Math.sin(tau * 164 * t + 5.2 * (1 - Math.exp(-390*t)))
    const crack = Math.sin(tau * 730 * t + 7 * (1 - Math.exp(-790*t))) + .58 * noise()
    return Math.min(1, t * 6000) * (body * Math.exp(-215*t) + crack * Math.exp(-610*t)) * (1 - t / .024)
  })
  const ring = new Float32Array(grain.length * 2)
  let pos = 0
  return (phase, hz, load, hit) => {
    if (hit) {
      const step = .92 + .16 * load + .09 * noise()
      for (let i = 0, j = pos; i < grain.length - 1; i += step, j = (j + 1) % ring.length) {
        const k = Math.floor(i)
        ring[j] += hit * (grain[k] + (i - k) * (grain[k+1] - grain[k]))
      }
    }
    const value = ring[pos]
    ring[pos] = 0
    pos = (pos + 1) % ring.length
    return (2.85 - 1.26 * load) * value
  }
}

// Two firings per revolution. Keep phase continuous across render blocks and CVT changes.
class Twin extends AudioWorkletProcessor {
  static parameterDescriptors = ['sound', 'rpm', 'load'].map(name => ({name, automationRate:'k-rate'}))
  voices = [additive(), chamber(), fm(), comb(), grains()]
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
    const voice = this.voices[params.sound[0] - 1]
    if (!voice) return true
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
      const envelope = 1 + (1 - this.load) * .78 * Math.sin(tau * this.phase)
      const pipe = voice(this.phase, hz, this.load, hit, this.level * envelope)
      out[i] = (.054 + .05 * this.load) * (pipe + .52 * crank * this.level + 2.4 * this.air * this.burst)
      this.phase += hz * this.timing / sampleRate
    }
    return true
  }
}

registerProcessor('skidoo', Twin)
