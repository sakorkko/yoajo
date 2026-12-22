import { output } from './volume.js'
import enginesURL from './engine-sounds.ts?worker&url'

const TAU = 2 * Math.PI
const finite = (value: number, fallback = 0) => Number.isFinite(value) ? value : fallback
const clamp = (value: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, finite(value, lo)))
const clamp01 = (value: number) => clamp(value, 0, 1)

export type VehicleKind = 'coupe' | 'w124' | 'trike' | 'bus' | 'heli' | 'skidoo' | 'lynx'
export type SurfaceKind = 'road' | 'snow' | 'grass' | 'ice' | 'solid'
export type WeatherSample = { wind: number, fog: number }
export type EngineState = {
  rpm: number
  speed: number
  throttle: boolean
  slide: boolean
  slip: number
  gear: number
  muted: boolean
  vehicle?: VehicleKind
  surface?: SurfaceKind
  winter?: boolean
  weather?: WeatherSample
  sled?: { soft: boolean, volume: number }
}

type Webkit = typeof globalThis & { webkitAudioContext?: typeof AudioContext }

function gain(audio: BaseAudioContext, level: number, target: AudioNode | AudioParam) {
  const node = audio.createGain()
  node.gain.value = level
  if (target instanceof AudioParam) node.connect(target)
  else node.connect(target)
  return node
}

function filter(audio: BaseAudioContext, type: BiquadFilterType, frequency: number, q: number, target: AudioNode) {
  const node = audio.createBiquadFilter()
  node.type = type
  node.frequency.value = frequency
  node.Q.value = q
  node.connect(target)
  return node
}

function oscillator(audio: BaseAudioContext, harmonics: number[], phase: number[], frequency: number, target: AudioNode) {
  const source = audio.createOscillator()
  source.setPeriodicWave(audio.createPeriodicWave(Float32Array.from(harmonics), Float32Array.from(phase)))
  source.frequency.value = frequency
  source.connect(target)
  source.start()
  return source
}

function soundBuffer(audio: BaseAudioContext, duration: number, sample: (t: number, random: number) => number) {
  const buffer = audio.createBuffer(1, Math.round(audio.sampleRate * duration), audio.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < data.length; i++) data[i] = sample(i / audio.sampleRate, Math.random() * 2 - 1)
  return buffer
}

// Loops for tyres. Every rate below is a whole number of cycles over the loop, so it repeats without a seam.
const LOOP = 4
const wave = (t: number, cycles: number, phase = 0) => Math.sin(TAU * cycles * t / LOOP + phase)
// Rubber on bare asphalt: two tyres sing near each other, each a buzzing stick-slip note whose pitch wanders.
const screech = (t: number, random: number) => {
  let sum = 0
  for (const [hz, wander, seed] of [[846, 5, 0], [1013, 7, 2.1]]) {
    const phase = TAU * hz * t + 9 * wave(t, wander, seed) + 2.2 * wave(t, wander * 6 + 1, seed) + .5 * wave(t, 251, seed)
    const breath = .72 + .28 * wave(t, wander + 4, seed * 2)
    for (const [k, level] of [[1, 1], [2, .55], [3, .4], [4, .16], [5, .1]]) sum += level * breath * Math.sin(k * phase + k * seed)
  }
  return (.36 * sum + .1 * random) * (.85 + .15 * wave(t, 173))
}
// Studs and hard rubber dragged over ice or packed snow: a hoarse, low howl that catches and lets go, with grit in it.
const scrape = () => {
  let grain = 0, low = 0, held = 0
  return (t: number, random: number) => {
    if (Math.random() < .003) grain = .3 + .7 * Math.random()
    grain *= .994
    low += (random - low) * .3
    held += (low - held) * .06
    const phase = TAU * 318 * t + 8 * wave(t, 5) + 3 * wave(t, 31) + .9 * wave(t, 233)
    let howl = 0
    for (const [k, level] of [[1, 1], [2, .8], [3, .5], [4, .35], [5, .2]]) howl += level * Math.sin(k * phase + k)
    const catching = .35 + .65 * Math.max(0, wave(t, 212, 5 * wave(t, 9)))
    return .3 * howl * catching * (.7 + .3 * wave(t, 11)) + 2.2 * (low - held) * grain
  }
}
// Single studs landing on a hard road.
const studs = () => {
  let tick = 0, ring = 0
  return (_t: number, random: number) => {
    if (Math.random() < .0035) tick = .3 + .7 * Math.random() ** 2
    tick *= .97
    ring += (tick * random - ring) * .55
    return ring * 1.8
  }
}

export type EngineParams = {
  fireHz: number
  crankHz: number
  intakeHz: number
  mufflerHz: number
  combustion: number
  exhaust: number
  clatterHz: number
  clatterQ: number
  clatter: number
  flutterDepth: number
  turboPitch: number
  turboScale: number
  blowoff: boolean
  trim: number
  sledChar: number
}

// Per-vehicle firing rates, filtering, diesel clatter and loudness trim.
export function engineParams(vehicle: VehicleKind, rpm: number, throttle: boolean, shiftCut = 0, shiftPitch = 0): EngineParams {
  const r = clamp01(rpm)
  const rev = clamp01((r - .158) / .842)
  const cut = clamp01(shiftCut)
  const load = (throttle ? 1 : 0) * (1 - .8 * cut)
  const pitch = 1 + finite(shiftPitch) * cut

  if (vehicle === 'w124') {
    // engine-sounds.ts makes the diesel; these serve only while it loads.
    const fireHz = 31.5 + 203.5 * rev
    return {
      fireHz, crankHz: fireHz / 3,
      intakeHz: 300, mufflerHz: 235 + 245 * rev + 210 * load,
      combustion: 0, exhaust: 0, clatterHz: 1200, clatterQ: 2, clatter: 0,
      flutterDepth: 110, turboPitch: 0, turboScale: 0, blowoff: false, trim: .95, sledChar: 0,
    }
  }
  if (vehicle === 'trike') {
    const fireHz = 27 + 98 * rev
    return {
      fireHz, crankHz: fireHz * 2,
      intakeHz: 340 + 480 * rev + 420 * load, mufflerHz: 460 + 560 * rev + 340 * load,
      combustion: .068 + .028 * rev + .078 * load,
      exhaust: .092 + .072 * load - .015 * rev,
      clatterHz: 1320 + 480 * rev, clatterQ: 2.4,
      clatter: .09 + .05 * load,
      flutterDepth: 400, turboPitch: 0, turboScale: 0, blowoff: false, trim: .98, sledChar: 0,
    }
  }
  if (vehicle === 'bus') {
    const fireHz = (28 + 90 * rev) * pitch
    return {
      fireHz, crankHz: fireHz * .5,
      intakeHz: 155 + 230 * rev + 260 * load, mufflerHz: 175 + 195 * rev + 180 * load,
      combustion: .078 + .032 * rev + .088 * load,
      exhaust: .12 + .082 * load - .02 * rev,
      clatterHz: 960 + 340 * rev, clatterQ: 1.9,
      clatter: .16 * (1.1 - .28 * rev + .32 * load),
      flutterDepth: 210, turboPitch: .72, turboScale: .45, blowoff: false, trim: .92, sledChar: 0,
    }
  }
  if (vehicle === 'skidoo' || vehicle === 'lynx') {
    const lynx = vehicle === 'lynx'
    const fireHz = r * (lynx ? 7300 : 8800) / 30
    return {
      fireHz: Math.max(24, fireHz), crankHz: Math.max(12, fireHz * .5),
      intakeHz: 320 + 520 * rev + 420 * load, mufflerHz: 420 + 460 * rev + 320 * load,
      combustion: 0, exhaust: 0,
      clatterHz: 1200, clatterQ: 2, clatter: 0,
      flutterDepth: 160, turboPitch: 1, turboScale: 0, blowoff: false, trim: lynx ? 1.04 : 1.06, sledChar: lynx ? 1 : 0,
    }
  }
  if (vehicle === 'heli') {
    return {
      fireHz: 40, crankHz: 20, intakeHz: 240, mufflerHz: 240,
      combustion: 0, exhaust: 0, clatterHz: 1200, clatterQ: 2, clatter: 0,
      flutterDepth: 0, turboPitch: 1, turboScale: 0, blowoff: false, trim: 0, sledChar: 0,
    }
  }
  // Coupe (R32): smooth turbo straight-six, 3 firings per crank rev.
  const fireHz = (50 + 255 * rev) * pitch
  return {
    fireHz, crankHz: fireHz / 3,
    intakeHz: 300 + 520 * rev + 680 * load, mufflerHz: 360 + 380 * rev + 280 * load,
    combustion: .048 + .03 * rev + .09 * load,
    exhaust: .09 + .085 * load - .028 * rev,
    clatterHz: 1500, clatterQ: 2, clatter: 0,
    flutterDepth: 110, turboPitch: 1, turboScale: 1, blowoff: true, trim: .94, sledChar: 0,
  }
}

export type SurfaceMix = { rollHz: number, roll: number, studs: number, crunchRate: number, crunch: number, screech: number, scrape: number, skidRate: number }

// The tyres' sound: one low rolling rumble with at most one texture over it, studs ticking on winter asphalt and ice or
// snow crunching, and one skid, a screech on bare asphalt or a scrape on anything else, that pushes the rolling down.
export function surfaceMix(surface: SurfaceKind, winter: boolean, speed: number, slip: number, slide: boolean): SurfaceMix {
  const velocity = Math.abs(finite(speed))
  const rolling = clamp01((velocity - .45) / 39) ** .72
  const snowy = surface === 'snow' || (winter && surface === 'grass')
  const icy = winter && surface === 'ice'
  const soft = snowy || surface === 'grass'
  // Hard cornering alone reaches a slip of about .2 without a sound. A locked handbrake skids on any straight.
  const skid = Math.max(clamp01((Math.abs(finite(slip)) - .2) / .3), slide ? .45 * clamp01(velocity / 8) : 0)
  const bare = !winter && !soft
  const roll = rolling * (icy ? .3 : soft ? .42 : winter ? .5 : .6) * (1 - .6 * skid)
  return {
    rollHz: (soft ? 120 : 150) + 70 * rolling, roll,
    studs: winter && !soft ? rolling * (icy ? .12 : .075) * (1 - .7 * skid) : 0,
    crunchRate: 9 + 42 * rolling, crunch: snowy ? rolling * .2 * (1 - .5 * skid) : 0,
    screech: bare ? .2 * skid ** .7 : 0,
    scrape: bare ? 0 : (soft ? .16 : .26) * skid ** .7,
    // A slide that slows down drops in pitch.
    skidRate: (soft ? .62 : .86) + .1 * skid + .16 * clamp01(velocity / 30),
  }
}

// Converts atmosphere windSpeed and fog density into normalized wind and fog mix levels.
export function weatherMix(windSpeed: number, fogDensity: number, winter: boolean): WeatherSample {
  if (!winter) return { wind: 0, fog: 0 }
  const wind = clamp01((finite(windSpeed, .4) - .5) / 3.7)
  // Blizzard has heavy blowing snow too, so only pure freezing fog gets the full muffled low-pass.
  const fog = clamp01((finite(fogDensity, .0046) - .0085) / .005) * (1 - .75 * wind)
  return { wind, fog }
}

// Starts the continuous audio graph from a browser gesture (or accepts a context for offline measurement).
export function createAudio(context?: BaseAudioContext) {
  const AudioCtor = globalThis.AudioContext ?? (globalThis as Webkit).webkitAudioContext
  if (!context && !AudioCtor) return { update() {}, thump() {}, silence() {}, horn() {}, stopHorn() {} }
  const audio = context ?? new AudioCtor!()
  if (audio.state === 'suspended' && 'resume' in audio) (audio as AudioContext).resume().catch(() => {})
  const out = context ? context.destination : output(audio as AudioContext)

  // The horn stays independent so cycling never opens the engine mix.
  const horns = gain(audio, 0, out)
  const brass = gain(audio, 0, horns)
  const reed = gain(audio, 0, horns)
  for (const hz of [398, 503]) {
    oscillator(audio, [0, 1, .52, .69, .27, .33, .12, .17], [0, 0, .14, .3, 0, .08, .1, .06], hz, brass)
  }
  const squeak = oscillator(audio, [0, .85, .74, .47, .24, .12], [0, .13, 0, .25, 0, .08], 660, reed)
  let squeezedAt = 0

  function horn(cycling: boolean, down: boolean) {
    const now = audio.currentTime
    horns.gain.setTargetAtTime(.32, now, .003)
    if (down) squeezedAt = now
    if (!cycling) {
      if (down) brass.gain.cancelScheduledValues(now)
      brass.gain.setTargetAtTime(down ? .42 : 0, down ? now : Math.max(now, squeezedAt + .09), down ? .009 : .027)
      return
    }
    // A squeeze expels a finite puff. The refill chirps even after a short tap.
    const t = down ? now : Math.max(now, squeezedAt + .115)
    const duration = down ? .39 : .18
    const pitch = squeak.frequency
    pitch.cancelScheduledValues(t)
    pitch.setValueAtTime(down ? 430 : 920, t)
    pitch.exponentialRampToValueAtTime(down ? 815 : 1090, t + .035)
    pitch.exponentialRampToValueAtTime(down ? 495 : 680, t + duration)
    reed.gain.cancelScheduledValues(t)
    reed.gain.setTargetAtTime(down ? .39 : .23, t, .006)
    reed.gain.setTargetAtTime(0, t + duration * .57, duration * .13)
  }

  function stopHorn() {
    const now = audio.currentTime
    horns.gain.setTargetAtTime(0, now, .005)
    brass.gain.cancelScheduledValues(now)
    brass.gain.setTargetAtTime(0, now, .006)
    reed.gain.cancelScheduledValues(now)
    reed.gain.setTargetAtTime(0, now, .006)
  }

  const master = gain(audio, 0, out)
  // Fog muffles the world mix gently; radio has its own AudioContext so it stays clear.
  const fogFilter = filter(audio, 'lowpass', 18000, .55, master)
  const mix = audio.createDynamicsCompressor()
  mix.threshold.value = -18
  mix.knee.value = 20
  mix.ratio.value = 2.8
  mix.attack.value = 0.008
  mix.release.value = 0.16
  mix.connect(fogFilter)
  const lowCut = filter(audio, 'highpass', 29, 0.62, mix)
  const drivetrain = filter(audio, 'peaking', 118, 1.15, lowCut)
  drivetrain.gain.value = 1.2

  const combustion = gain(audio, 0, drivetrain)
  const intake = filter(audio, 'lowpass', 440, 0.68, combustion)
  const fire = oscillator(audio,
    [0, 0.9, 0.36, 0.19, 0.07, -0.08, -0.045, -0.02],
    [0, 0.22, 0.16, 0.12, 0.09, 0.05, 0.03, -0.02],
    50, intake)
  const exhaust = gain(audio, 0, drivetrain)
  const muffler = filter(audio, 'lowpass', 460, 0.72, exhaust)
  const crank = oscillator(audio, [0, 0.62, 0, 0.42, 0.09, 0.19], [0, 0.2, 0, 0.13, 0, 0.04], 16.7, muffler)

  // Firing-rate-locked metallic pulse for diesel injection knock and single-cylinder bark.
  const knockHarmonics = Array.from({ length: 49 }, (_, k) => k === 0 ? 0 : .42 / (1 + k * .045))
  const knockPhase = Array.from({ length: 49 }, (_, k) => (k % 2 ? .31 : -.17) * k)
  const clatter = gain(audio, 0, drivetrain)
  const clatterBand = filter(audio, 'bandpass', 1650, 2.0, clatter)
  const clatterOsc = oscillator(audio, knockHarmonics, knockPhase, 30, clatterBand)

  const noise = audio.createBufferSource()
  noise.buffer = soundBuffer(audio, 3.2, (_, random) => random)
  noise.loop = true
  const roll = gain(audio, 0, lowCut)
  const intakeAir = gain(audio, 0, drivetrain)
  const rumble = filter(audio, 'lowpass', 150, .5, roll)
  const boost = filter(audio, 'bandpass', 1300, 3.6, intakeAir)
  const spool = gain(audio, 0, mix)
  const turbine = oscillator(audio, [0, 1, .16], [0, 0, .08], 610, spool)
  noise.connect(filter(audio, 'lowpass', 22, .6, gain(audio, 740, turbine.detune)))
  const valve = gain(audio, 0, mix)
  const release = filter(audio, 'bandpass', 2800, 1.35, valve)
  const tyre = (sample: (t: number, random: number) => number) => {
    const source = audio.createBufferSource(), level = gain(audio, 0, mix)
    source.buffer = soundBuffer(audio, LOOP, sample)
    source.loop = true
    source.connect(level)
    source.start()
    return { level: level.gain, rate: source.playbackRate }
  }
  const skids = [tyre(screech), tyre(scrape())], studding = tyre(studs())
  const crunch = gain(audio, 0, mix)
  const crunchGate = gain(audio, .65, crunch)
  const crunchBand = filter(audio, 'bandpass', 1200, 1.15, crunchGate)
  const crunchDepth = gain(audio, 12, crunchGate.gain)
  const crunchMod = filter(audio, 'lowpass', 20, .7, crunchDepth)
  // Blizzard wind with two slow incommensurable sine gusts modulating level and pitch.
  const wind = gain(audio, 0, mix)
  const windGust = gain(audio, .72, wind)
  const windBand = filter(audio, 'bandpass', 280, 1.45, windGust)
  for (const [hz, pitchDepth, ampDepth] of [[.11, 220, .24], [.29, 140, .18]] as const) {
    const lfo = audio.createOscillator()
    lfo.type = 'sine'
    lfo.frequency.value = hz
    lfo.connect(gain(audio, pitchDepth, windBand.detune))
    lfo.connect(gain(audio, ampDepth, windGust.gain))
    lfo.start()
  }
  for (const layer of [rumble, boost, release, crunchBand, crunchMod, windBand]) noise.connect(layer)
  // Slow, shared combustion fluctuations keep the crank, exhaust and knock in phase.
  const flutterDepth = gain(audio, 110, fire.detune)
  flutterDepth.connect(crank.detune)
  flutterDepth.connect(clatterOsc.detune)
  const flutter = filter(audio, 'lowpass', 13, .7, flutterDepth)
  const pipe = filter(audio, 'lowpass', 4100, .6, drivetrain)
  // The engines that engine-sounds.ts makes, once it has loaded.
  const engines: { name: string, controls: Map<string, AudioParam> }[] = []
  let loading = false
  // Rubber rolling over the idlers, with irregular bumps instead of a pitched belt tone.
  const track = gain(audio, 0, drivetrain)
  const belt = gain(audio, 1, track)
  const rollers = filter(audio, 'bandpass', 130, .85, belt)
  const bumps = filter(audio, 'lowpass', 32, .6, gain(audio, 8, belt.gain))
  const runners = filter(audio, 'bandpass', 820, 1.2, gain(audio, .24, track))
  for (const layer of [rollers, bumps, runners]) noise.connect(layer)
  noise.connect(flutter)
  noise.start()

  const shiftBuffer = soundBuffer(audio, 0.16, (t, random) => {
    const thump = Math.sin(TAU * (109 * t - 236 * t * t)) * Math.exp(-t * 46)
    const metal = Math.sin(TAU * 634 * t) * Math.exp(-t * 83)
    const click = random * Math.exp(-t * 196)
    return (0.53 * thump + 0.17 * metal + 0.31 * click) * Math.min(1, t * 850)
  })
  const transmission = gain(audio, 0.12, filter(audio, 'lowpass', 1750, 0.68, lowCut))
  function thump(rate: number) {
    const source = audio.createBufferSource()
    source.buffer = shiftBuffer
    source.playbackRate.value = clamp(rate, .4, 2)
    source.connect(transmission)
    source.start()
  }
  let previousGear: number | undefined
  let previousVehicle: VehicleKind | undefined
  let shiftUntil = 0
  let shiftPitch = 0
  let pressure = 0
  let previousTime = audio.currentTime

  function update({ rpm, speed, throttle, slide, slip, gear, muted, vehicle, surface, winter, weather, sled }: EngineState) {
    const now = audio.currentTime
    const to = (param: AudioParam, value: number, rate: number) => param.setTargetAtTime(finite(value), now, rate)
    const kind: VehicleKind = vehicle ?? (sled ? 'skidoo' : 'coupe')
    const isSled = kind === 'skidoo' || kind === 'lynx'
    const own = isSled ? 'skidoo' : kind === 'w124' ? 'diesel' : undefined
    const velocity = Math.abs(finite(speed))
    const safeRpm = clamp01(rpm)
    const rev = clamp01((safeRpm - .158) / .842)
    const load = throttle ? 1 : 0
    const rolling = clamp01((velocity - 0.45) / 39) ** 0.72
    if (previousVehicle !== undefined && kind !== previousVehicle) {
      previousGear = undefined
      pressure = 0
      shiftUntil = 0
      shiftPitch = 0
      valve.gain.cancelScheduledValues(now)
      to(valve.gain, 0, .01)
    }
    previousVehicle = kind
    const shifting = !own && kind !== 'trike' && kind !== 'heli' && previousGear !== undefined && gear !== previousGear && velocity > 4 && now >= shiftUntil
    const dt = Math.max(0, Math.min(.1, now - previousTime))
    previousTime = now
    const params = engineParams(kind, safeRpm, throttle, shifting ? 1 : clamp01((shiftUntil - now) / 0.154), shiftPitch)
    if (!muted && params.blowoff && pressure > .32 && (shifting || !load)) {
      // Short bypass on a shift, longer flutter under sudden throttle lift.
      const level = pressure * (shifting ? .17 : .32)
      valve.gain.cancelScheduledValues(now)
      release.frequency.cancelScheduledValues(now)
      release.frequency.setValueAtTime(1750 + pressure * 1700, now)
      to(release.frequency, 760, shifting ? .062 : .16)
      for (let i = 0; i < (shifting ? 1 : 4); i++) {
        const t = now + i * .073 + i * i * .006
        valve.gain.setTargetAtTime(level * .6 ** i, t, .004)
        valve.gain.setTargetAtTime(0, t + .022, .035)
      }
      pressure *= shifting ? .49 : .12
    }
    const target = muted || params.turboScale <= 0 ? 0 : load * clamp01((rev - .16) * 1.36)
    pressure += (target - pressure) * (1 - Math.exp(-dt * (load ? 4 : 7)))
    if (shifting) {
      shiftPitch = gear > previousGear! ? 0.039 : -0.032
      shiftUntil = now + 0.154
      if (!muted) thump(kind === 'bus' ? .68 : 1)
    }
    previousGear = gear
    const shiftCut = own ? 0 : clamp01((shiftUntil - now) / 0.154)
    const ep = engineParams(kind, safeRpm, throttle, shiftCut, shiftPitch)

    if (own && !loading && audio.audioWorklet) {
      loading = true
      audio.audioWorklet.addModule(enginesURL).then(() => {
        for (const name of ['skidoo', 'diesel']) {
          const node = new AudioWorkletNode(audio, name, { numberOfInputs: 0, outputChannelCount: [1] })
          node.connect(pipe)
          const controls = new Map<string, AudioParam>()
          node.parameters.forEach((param, key) => controls.set(key, param))
          engines.push({ name, controls })
        }
      }).catch(() => { loading = false })
    }
    for (const { name, controls } of engines) {
      controls.get('active')!.setValueAtTime(own === name && !muted ? 1 : 0, now)
      if (own !== name) continue
      controls.get('rpm')!.setValueAtTime(safeRpm, now)
      controls.get('load')!.setValueAtTime(load, now)
      controls.get('character')?.setValueAtTime(ep.sledChar, now)
    }

    to(rollers.frequency, 130 + 235 * rolling, .12)
    to(bumps.frequency, 32 + 80 * rolling, .12)
    to(runners.frequency, (sled?.soft ? 720 : 1850) + 540 * rolling, .08)
    to(track.gain, isSled ? .06 * rolling * (1 + clamp01(Math.abs(finite(slip)) * 2.1)) : 0, .08)

    to(fire.frequency, Math.max(12, ep.fireHz), 0.075)
    to(crank.frequency, Math.max(8, ep.crankHz), 0.075)
    to(clatterOsc.frequency, Math.max(12, ep.fireHz), 0.075)
    to(flutterDepth.gain, ep.flutterDepth, 0.1)
    to(intake.frequency, Math.max(80, ep.intakeHz), 0.13)
    to(muffler.frequency, Math.max(80, ep.mufflerHz), 0.13)
    to(clatterBand.frequency, Math.max(250, ep.clatterHz), 0.09)
    to(clatterBand.Q, ep.clatterQ, 0.09)
    to(combustion.gain, ep.combustion, 0.068)
    // A plain tone only while the engine's own sound is still loading.
    to(exhaust.gain, own && !engines.length ? .085 + .07 * load : ep.exhaust, 0.061)
    to(clatter.gain, ep.clatter, 0.065)

    to(turbine.frequency, Math.max(120, (570 + 1680 * pressure) * (ep.turboPitch || 1)), load ? .12 : .21)
    to(spool.gain, ep.turboScale * .026 * pressure ** 1.6, .09)
    to(boost.frequency, 970 + pressure * 1860, .085)
    to(intakeAir.gain, ep.turboScale * .165 * pressure ** 1.35, .074)

    const wheeled = !isSled && kind !== 'heli'
    const sm = surfaceMix(surface ?? 'road', winter ?? true, speed, slip, slide)
    const level = (param: AudioParam, value: number, rate: number) => to(param, wheeled ? value : 0, rate)
    to(rumble.frequency, sm.rollHz, .13)
    level(roll.gain, sm.roll, .09)
    level(studding.level, sm.studs, .08)
    to(crunchMod.frequency, sm.crunchRate, .09)
    level(crunch.gain, sm.crunch, .075)
    for (const [i, value] of [sm.screech, sm.scrape].entries()) {
      level(skids[i].level, value, .05)
      to(skids[i].rate, sm.skidRate, .09)
    }
    const windLevel = clamp01(weather?.wind ?? 0)
    const fogLevel = clamp01(weather?.fog ?? 0)
    to(windBand.frequency, 260 + 250 * windLevel, .25)
    to(wind.gain, windLevel * .62, .28)
    to(fogFilter.frequency, 18000 * (1350 / 18000) ** fogLevel, .22)
    const vol = isSled ? clamp01(sled?.volume ?? 1) : 1
    to(master.gain, muted ? 0 : .14 * ep.trim * vol, .03)
  }

  function silence() {
    const now = audio.currentTime
    previousGear = undefined
    previousVehicle = undefined
    pressure = 0
    shiftUntil = 0
    shiftPitch = 0
    stopHorn()
    for (const { controls } of engines) controls.get('active')!.setValueAtTime(0, now)
    valve.gain.cancelScheduledValues(now)
    valve.gain.setTargetAtTime(0, now, .01)
    master.gain.setTargetAtTime(0, now, 0.024)
  }

  return { update, thump, silence, horn, stopHorn }
}
