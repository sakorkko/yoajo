import { firings } from './firings.js'
import { output } from './volume.js'
import enginesURL from './engine-sounds.ts?worker&url'

const TAU = 2 * Math.PI
const finite = (value: number, fallback = 0) => Number.isFinite(value) ? value : fallback
const clamp = (value: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, finite(value, lo)))
const clamp01 = (value: number) => clamp(value, 0, 1)

export type VehicleKind = 'coupe' | 'w124' | 'felicia' | 'trike' | 'bus' | 'heli' | 'skidoo' | 'lynx' | 'potkuri' | 'tractor' | 'suv' | 'van'
export type SurfaceKind = 'road' | 'snow' | 'grass' | 'ice' | 'solid'
export type WeatherSample = { wind: number, fog: number }
export type EngineState = {
  rpm: number
  speed: number
  throttle: boolean
  slip: number
  gear: number
  nos?: boolean
  muted: boolean
  vehicle?: VehicleKind
  surface?: SurfaceKind
  winter?: boolean
  weather?: WeatherSample
  // `engine` (0-1) is the engine's share next to a recording of it idling.
  sled?: { soft: boolean, volume: number, engine?: number }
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

// A straight-six that engine-sounds.ts plays from a recording of it idling: rpm at idle and flat out, the firings a second
// to look for in the recording and the rpm it stands for, how quickly the revs follow, and how muffled the cabin is (0–1).
export type RecordedEngine = { file: string, idle: number, top: number, pace: number, recordedAt: number, glide: number, volume: number, muffled: number }
// An automatic, which slurs its shifts. The Felicia borrows its voice, turbo and all.
const diesel: RecordedEngine = { file: 'w124-idle', idle: 630, top: 4700, pace: 28, recordedAt: 700, glide: 7, volume: .62, muffled: .2 }
const wheeze = { low: 700, high: 2600, whistle: .1, escape: sigh, level: .6 }
export const recorded: Partial<Record<VehicleKind, RecordedEngine>> = {
  coupe: { file: 'coupe-idle', idle: 750, top: 7400, pace: 37.5, recordedAt: 750, glide: 22, volume: .52, muffled: .2 },
  w124: diesel,
  felicia: diesel,
  // Bigger diesels in the vehicles parked in town: the W124's turned slower, and the coach's faster.
  suv: { ...diesel, idle: 560, top: 3700, glide: 6, muffled: .28 },
  van: { file: 'bus-idle', idle: 640, top: 3300, pace: 30, recordedAt: 600, glide: 6, volume: .52, muffled: .22 },
  // Its engine is at the far end of the coach.
  bus: { file: 'bus-idle', idle: 600, top: 2400, pace: 30, recordedAt: 600, glide: 5, volume: .5, muffled: .4 },
  // The coach's diesel stands in. A four fires two thirds as often as a six, so its 850-2200 rpm are written as a six's.
  tractor: { file: 'bus-idle', idle: 570, top: 1470, pace: 30, recordedAt: 600, glide: 6, volume: .55, muffled: .15 },
}
const trims: Record<VehicleKind, number> = { coupe: .94, w124: .95, felicia: .95, trike: .98, bus: .92, skidoo: 1.06, lynx: 1.04, heli: 0, potkuri: 1, tractor: .95, suv: .95, van: .95 }

// The whistle's pitch from off boost to full (Hz) and its level, then how the boost escapes as the throttle shuts, and
// how loud.
const turbos: Partial<Record<VehicleKind, { low: number, high: number, whistle: number, escape: typeof flutter, level: number }>> = {
  coupe: { low: 570, high: 2250, whistle: .06, escape: flutter, level: .9 },
  w124: wheeze,
  felicia: wheeze,
  suv: wheeze,
  van: { low: 600, high: 2200, whistle: .1, escape: sigh, level: .5 },
  bus: { low: 480, high: 1750, whistle: .09, escape: sigh, level: .5 },
  tractor: { low: 520, high: 1900, whistle: .1, escape: sigh, level: .35 },
  skidoo: { low: 900, high: 3300, whistle: .035, escape: flutter, level: .7 },
  lynx: { low: 800, high: 2900, whistle: .035, escape: flutter, level: .7 },
}

// Su-tu-tu-tu: the boost beating back through the compressor when the throttle shuts, slower and softer each time. An
// upshift gives only the first two. Seconds from now, level (0-1) and length of each beat, and how slowly it dies and falls.
export function flutter(pressure: number, shifting: boolean) {
  return Array.from({ length: shifting ? 2 : 3 + Math.round(5 * pressure) }, (_, i) =>
    ({ at: i && .04 + i * .066 + i * i * .003, level: pressure * .86 ** i, hold: i ? .022 : .05, fade: .014, fall: .03 }))
}
// Suuu: the boost let out in one long breath, or a short one on an upshift.
export function sigh(pressure: number, shifting: boolean) {
  return [shifting ? { at: 0, level: pressure * .7, hold: .07, fade: .05, fall: .1 } : { at: 0, level: pressure, hold: .3, fade: .16, fall: .35 }]
}

export type SurfaceMix = { rollHz: number, roll: number, studs: number, crunchRate: number, crunch: number }

// The tyres' sound: one low rolling rumble with at most one texture over it, studs ticking on winter asphalt and ice or
// snow crunching. Sliding makes no sound of its own.
export function surfaceMix(surface: SurfaceKind, winter: boolean, speed: number): SurfaceMix {
  const velocity = Math.abs(finite(speed))
  const rolling = clamp01((velocity - .45) / 39) ** .72
  const snowy = surface === 'snow' || (winter && surface === 'grass')
  const icy = winter && surface === 'ice'
  const soft = snowy || surface === 'grass'
  const roll = rolling * (icy ? .3 : soft ? .42 : winter ? .5 : .6)
  return {
    rollHz: (soft ? 120 : 150) + 70 * rolling, roll,
    studs: winter && !soft ? rolling * (icy ? .12 : .075) : 0,
    crunchRate: 9 + 42 * rolling, crunch: snowy ? rolling * .2 : 0,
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

  const noise = audio.createBufferSource()
  noise.buffer = soundBuffer(audio, 3.2, (_, random) => random)
  noise.loop = true
  const roll = gain(audio, 0, lowCut)
  const rumble = filter(audio, 'lowpass', 150, .5, roll)
  const spool = gain(audio, 0, mix)
  const turbine = oscillator(audio, [0, 1, .16], [0, 0, .08], 610, spool)
  noise.connect(filter(audio, 'lowpass', 22, .6, gain(audio, 740, turbine.detune)))
  const valve = gain(audio, 0, mix)
  const release = filter(audio, 'bandpass', 2600, 1.6, valve)
  // The compressor sings through its own flutter.
  turbine.connect(gain(audio, .3, release))
  const studding = gain(audio, 0, mix)
  const ticking = audio.createBufferSource()
  ticking.buffer = soundBuffer(audio, 4, studs())
  ticking.loop = true
  ticking.connect(studding)
  ticking.start()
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
  for (const layer of [rumble, release, crunchBand, crunchMod, windBand]) noise.connect(layer)
  const pipe = filter(audio, 'lowpass', 4100, .6, drivetrain)
  // The engines that engine-sounds.ts makes, each loaded the first time it is driven.
  const engines = new Map<string, Map<string, AudioParam>>(), loading = new Set<string>()
  async function loadEngine(name: string, engine?: RecordedEngine) {
    await audio.audioWorklet.addModule(enginesURL)
    let to: AudioNode = name === 'skidoo' ? sledEngine : mix, processorOptions
    if (engine) {
      const take = await fetch(`./sounds/${engine.file}.mp3`).then(r => r.arrayBuffer()).then(b => audio.decodeAudioData(b))
      processorOptions = { ...engine, ...firings(take.getChannelData(0), audio.sampleRate, engine.pace) }
      const treble = 16000 * (260 / 16000) ** engine.muffled
      const boom = filter(audio, 'peaking', 95, .9, filter(audio, 'lowpass', treble * 1.5, .6, mix))
      boom.gain.value = 6 * engine.muffled
      to = filter(audio, 'lowpass', treble, .6, boom)
    }
    const node = new AudioWorkletNode(audio, engine ? 'six' : name, { numberOfInputs: 0, outputChannelCount: [1], processorOptions })
    const controls = new Map<string, AudioParam>()
    node.parameters.forEach((param, key) => controls.set(key, param))
    node.connect(to)
    engines.set(name, controls)
  }
  // Rubber rolling over the idlers, with irregular bumps instead of a pitched belt tone.
  const track = gain(audio, 0, drivetrain)
  const sledEngine = gain(audio, 1, pipe)
  const belt = gain(audio, 1, track)
  const rollers = filter(audio, 'bandpass', 130, .85, belt)
  const bumps = filter(audio, 'lowpass', 32, .6, gain(audio, 8, belt.gain))
  const runners = filter(audio, 'bandpass', 820, 1.2, gain(audio, .24, track))
  for (const layer of [rollers, bumps, runners]) noise.connect(layer)
  const scrape = gain(audio, 0, mix), scuff = gain(audio, 0, mix)
  const steel = filter(audio, 'bandpass', 900, .9, scrape)
  for (const layer of [steel, filter(audio, 'lowpass', 420, .7, scuff)]) noise.connect(layer)
  // Nitrous: the hiss of the jet over a roar in the pipe.
  const jet = gain(audio, 0, mix), hiss = filter(audio, 'bandpass', 3400, .7, jet), roar = filter(audio, 'lowpass', 210, .9, gain(audio, 1.6, jet))
  for (const layer of [hiss, roar]) noise.connect(layer)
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
  let pressure = 0, escaping = false, scuffing = false
  let previousTime = audio.currentTime

  function update({ rpm, speed, throttle, slip, gear, nos, muted, vehicle, surface, winter, weather, sled }: EngineState) {
    const now = audio.currentTime
    const to = (param: AudioParam, value: number, rate: number) => param.setTargetAtTime(finite(value), now, rate)
    const kind: VehicleKind = vehicle ?? (sled ? 'skidoo' : 'coupe')
    const isSled = kind === 'skidoo' || kind === 'lynx'
    const name = isSled ? 'skidoo' : kind === 'trike' ? 'pedals' : kind
    const velocity = Math.abs(finite(speed))
    const safeRpm = clamp01(rpm)
    const rev = clamp01((safeRpm - .158) / .842)
    const load = throttle ? 1 : 0
    const rolling = clamp01((velocity - 0.45) / 39) ** 0.72
    if (previousVehicle !== undefined && kind !== previousVehicle) {
      previousGear = undefined
      pressure = 0
      valve.gain.cancelScheduledValues(now)
      to(valve.gain, 0, .01)
    }
    previousVehicle = kind
    const shifting = previousGear !== undefined && gear > previousGear && velocity > 4, turbo = turbos[kind]
    const dt = Math.max(0, Math.min(.1, now - previousTime))
    previousTime = now
    // Back on the throttle, the rest of it stays in.
    if (escaping && load) { valve.gain.cancelScheduledValues(now); to(valve.gain, 0, .02); escaping = false }
    if (!muted && turbo && pressure > .32 && (shifting || !load)) {
      escaping = !load
      valve.gain.cancelScheduledValues(now)
      release.frequency.cancelScheduledValues(now)
      for (const { at, level, hold, fade, fall } of turbo.escape(pressure, !escaping)) {
        release.frequency.setValueAtTime(2900, now + at)
        release.frequency.setTargetAtTime(1100, now + at, fall)
        valve.gain.setTargetAtTime(turbo.level * level, now + at, .003)
        valve.gain.setTargetAtTime(0, now + at + hold, fade)
      }
      if (!load) pressure *= .12
    }
    if (shifting) pressure *= .49
    const target = muted || !turbo ? 0 : load * clamp01((rev - .16) * 1.36)
    pressure += (target - pressure) * (1 - Math.exp(-dt * (load ? 4 : 7)))
    previousGear = gear
    if (kind !== 'heli' && kind !== 'potkuri' && !loading.has(name) && audio.audioWorklet) {
      loading.add(name)
      // A lost connection gets another try.
      loadEngine(name, recorded[kind]).catch(() => setTimeout(() => loading.delete(name), 5000))
    }
    for (const [key, controls] of engines) {
      controls.get('active')!.setValueAtTime(key === name && !muted ? 1 : 0, now)
      if (key !== name) continue
      controls.get('rpm')!.setValueAtTime(safeRpm, now)
      controls.get('load')!.setValueAtTime(load, now)
      controls.get('character')?.setValueAtTime(kind === 'lynx' ? 1 : 0, now)
    }

    to(rollers.frequency, 130 + 235 * rolling, .12)
    to(bumps.frequency, 32 + 80 * rolling, .12)
    to(runners.frequency, (sled?.soft ? 720 : 1850) + 540 * rolling, .08)
    to(sledEngine.gain, sled?.engine ?? 1, .03)
    to(track.gain, isSled ? .06 * (sled?.engine ?? 1) * rolling * (1 + clamp01(Math.abs(finite(slip)) * 2.1)) : 0, .08)

    if (turbo) to(turbine.frequency, turbo.low + (turbo.high - turbo.low) * pressure, load ? .12 : .21)
    to(spool.gain, turbo ? turbo.whistle * pressure ** 1.6 : 0, .09)

    // The kick-sled's steel hisses on ice, sweeps over snow and grates on bare ground; each kick is a scuff of the boot.
    const kicking = kind === 'potkuri', bare = !winter
    to(steel.frequency, (bare ? 1500 : surface === 'ice' ? 3100 : 900) + 110 * velocity, .08)
    to(scrape.gain, kicking ? clamp01(velocity / 6) ** .7 * (bare ? 1 : surface === 'ice' ? .22 : .4) : 0, .07)
    if (kicking && load && !scuffing && !muted) {
      scuff.gain.setTargetAtTime(.9, now, .025)
      scuff.gain.setTargetAtTime(0, now + .09, .07)
    }
    scuffing = load > 0
    to(jet.gain, nos && !muted ? .42 : 0, nos ? .05 : .12)
    to(hiss.frequency, nos ? 4300 : 1800, .5)
    const wheeled = !isSled && !kicking && kind !== 'heli'
    const sm = surfaceMix(surface ?? 'road', winter ?? true, speed)
    const level = (param: AudioParam, value: number, rate: number) => to(param, wheeled ? value : 0, rate)
    to(rumble.frequency, sm.rollHz, .13)
    level(roll.gain, sm.roll, .09)
    level(studding.gain, sm.studs, .08)
    to(crunchMod.frequency, sm.crunchRate, .09)
    level(crunch.gain, sm.crunch, .075)
    const windLevel = clamp01(weather?.wind ?? 0)
    const fogLevel = clamp01(weather?.fog ?? 0)
    to(windBand.frequency, 260 + 250 * windLevel, .25)
    to(wind.gain, windLevel * .62, .28)
    to(fogFilter.frequency, 18000 * (1350 / 18000) ** fogLevel, .22)
    const vol = isSled ? clamp01(sled?.volume ?? 1) : 1
    to(master.gain, muted ? 0 : .14 * trims[kind] * vol, .03)
  }

  function silence() {
    const now = audio.currentTime
    previousGear = undefined
    previousVehicle = undefined
    pressure = 0
    stopHorn()
    for (const controls of engines.values()) controls.get('active')!.setValueAtTime(0, now)
    valve.gain.cancelScheduledValues(now)
    valve.gain.setTargetAtTime(0, now, .01)
    spool.gain.setTargetAtTime(0, now, .01)
    master.gain.setTargetAtTime(0, now, 0.024)
  }

  return { update, thump, silence, horn, stopHorn }
}
