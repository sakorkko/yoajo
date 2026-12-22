// The default sound: the vehicles stay as audio.ts makes them, and recordings from public/sounds add the world around
// them (wind, the snowplough, reindeer, snowbanks), skidding tyres, the helicopter's hover and the snowmobiles' idle. The
// classic style is audio.ts alone, behind the same interface. Each file is fetched and decoded the first time its layer is
// heard; until then the layer is silent.
import { createAudio, type EngineState, type SurfaceKind } from './audio.js'
import { output } from './volume.js'

type Pcm = Float32Array<ArrayBuffer>
const clamp = (v: number, lo = 0, hi = 1) => Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : lo

// What the sampled mix needs on top of the engine state: positions for panning, edge-triggered events and the tyres.
export type Cues = {
  x: number, z: number, angle: number
  bank: number // deepest snowbank clip of either front corner, 0 when clear
  tyres: boolean // the ride has tyres to hear: on the ground, not on loose gravel and not knocked aside by a hit
  skid: number // the angle they slide at, radians
  hand: boolean // the handbrake is on
  deer: readonly { x: number, z: number }[]
  plough?: { x: number, z: number, active: boolean }
}
export type SampleState = EngineState & { cues?: Cues }

// Cuts decoder padding and silence off both ends of a take (channels of one file).
export function trim(channels: Pcm[]) {
  const peak = Math.max(...channels.map(c => c.reduce((m, s) => Math.max(m, Math.abs(s)), 0)))
  const loud = (i: number) => channels.some(c => Math.abs(c[i]) > peak * 1e-3)
  let a = 0, b = channels[0].length
  while (a < b && !loud(a)) a++
  while (b > a && !loud(b - 1)) b--
  return channels.map(c => c.slice(a, b))
}

// Scales channels in place to a target RMS, or to a target peak.
export function level(channels: Pcm[], target: number, peak = false) {
  let now = 0, n = 0
  for (const c of channels) for (const v of c) { now = peak ? Math.max(now, Math.abs(v)) : now + v * v; n++ }
  const scale = peak ? target / now : target / Math.sqrt(now / n)
  for (const c of channels) for (let i = 0; i < c.length; i++) c[i] *= Number.isFinite(scale) ? scale : 0
  return channels
}

// Makes a trimmed, levelled take loop without a click or gap: its end crossfades into its start over `fade` samples.
export function seamless(take: Pcm[], fade: number) {
  return level(trim(take), .1).map(c => {
    const n = c.length - fade, out = c.slice(0, n)
    for (let k = 0; k < fade; k++) {
      const h = (k + .5) / fade * Math.PI / 2
      out[k] = c[k] * Math.sin(h) + c[n + k] * Math.cos(h)
    }
    return out
  })
}

type Webkit = typeof globalThis & { webkitAudioContext?: typeof AudioContext }
const shots = ['bank', 'reindeer']

// The recordings of skidding tyres: how loud each is in a full slide.
const skids = { 'skid-corner': .79, 'skid-handbrake': .71, 'skid-ice': .71, 'skid-snow': .93 }

// Which of them a surface plays, and how hard for tyres sliding at an angle (0-1). The first .2 is silent, and so is
// parking pace; the handbrake skids on a straight too. Summer grass is silent.
export function skidMix(surface: SurfaceKind, winter: boolean, angle: number, speed: number, hand: boolean): { sound?: keyof typeof skids, skid: number } {
  const v = Math.abs(speed), skid = Math.max(clamp((angle - .2) / .3) * clamp((v - 5) / 5), hand ? .45 * clamp((v - 3) / 5) : 0)
  if (surface === 'snow' || surface === 'grass') return winter ? { sound: 'skid-snow', skid } : { skid: 0 }
  return { sound: winter ? 'skid-ice' : 'skid-corner', skid }
}

// Starts both graphs from a browser gesture (or on a given context for offline measurement).
export function createSamples(context?: BaseAudioContext, base = './sounds/') {
  const AudioCtor = globalThis.AudioContext ?? (globalThis as Webkit).webkitAudioContext
  const vehicles = createAudio(context)
  const audio = context ?? new AudioCtor()
  if (audio.state === 'suspended' && 'resume' in audio) (audio as AudioContext).resume().catch(() => {})
  const out = context ? context.destination : output(audio as AudioContext)
  const node = <N extends AudioNode>(n: N, to: AudioNode) => (n.connect(to), n)
  const gain = (to: AudioNode, level = 0) => { const g = node(audio.createGain(), to); g.gain.value = level; return g }

  const master = gain(out)
  // Fog muffles the world as in the classic mix; the compressor keeps stacked layers off the ceiling.
  const fog = node(audio.createBiquadFilter(), master)
  fog.frequency.value = 18000
  fog.Q.value = .55
  const mix = node(audio.createDynamicsCompressor(), fog)
  mix.threshold.value = -12
  mix.knee.value = 12
  mix.ratio.value = 4
  mix.attack.value = .005
  mix.release.value = .2
  const ploughPan = node(audio.createStereoPanner(), mix)
  const deerPan = node(audio.createStereoPanner(), mix)
  // Opens as a slide grows, so it starts and ends softly.
  const bite = node(audio.createBiquadFilter(), mix)

  const ready = new Map<string, AudioBuffer>()
  const pending = new Map<string, Promise<AudioBuffer>>()
  function load(name: string) {
    let p = pending.get(name)
    if (!p) {
      p = fetch(`${base}${name}.mp3`).then(r => r.arrayBuffer()).then(b => audio.decodeAudioData(b))
        .then(decoded => {
          const take = [0, 1].map(c => decoded.getChannelData(Math.min(c, decoded.numberOfChannels - 1)))
          // One-shots keep their natural ending and are levelled by peak instead of RMS.
          const data = shots.includes(name) ? level(trim(take), .9, true) : seamless(take, Math.round(audio.sampleRate * .05))
          const buffer = audio.createBuffer(2, data[0].length, audio.sampleRate)
          data.forEach((c, i) => buffer.copyToChannel(c, i))
          ready.set(name, buffer)
          return buffer
        })
      p.catch(() => {})
      pending.set(name, p)
    }
    return p
  }

  // A loop's gain node exists from its first audible request, so levels set while it loads still apply.
  type Loop = { gain: GainNode, source?: AudioBufferSourceNode }
  const loops = new Map<string, Loop>()
  function loop(name: string, level: number, to: AudioNode = mix, tc = .3, rate = 1) {
    let l = loops.get(name)
    if (!l) {
      if (level <= 0) return
      const made: Loop = l = { gain: gain(to) }
      loops.set(name, made)
      load(name).then(buffer => {
        const source = made.source = node(audio.createBufferSource(), made.gain)
        source.buffer = buffer
        source.loop = true
        source.start(audio.currentTime, Math.random() * buffer.duration)
      }, () => {})
    }
    l.gain.gain.setTargetAtTime(level, audio.currentTime, tc)
    l.source?.playbackRate.setTargetAtTime(rate, audio.currentTime, .06)
  }
  function shot(name: string, level: number, to: AudioNode = mix) {
    const buffer = ready.get(name)
    if (!buffer) { load(name); return }
    const g = gain(to, level), source = node(audio.createBufferSource(), g)
    source.onended = () => g.disconnect()
    source.buffer = buffer
    source.playbackRate.value = .94 + .12 * Math.random()
    source.start()
  }

  // Until when a silence keeps cutting skids short: its reset or teleport must not carry a slide along.
  let cut = 0
  let prefetched = false, locked = false, heldAt = -9, bank = 0, bankAt = -9, deerAt = -9

  function update(state: SampleState) {
    const { rpm, speed, muted, vehicle, weather, sled, cues } = state
    const wind = clamp(weather?.wind ?? 0), haze = clamp(weather?.fog ?? 0)
    // A sled idles on its recording and hands over to the synthesised engine before the clutch bites at .43 rpm.
    const volume = clamp(sled?.volume ?? 1), rev = clamp((rpm - .17) / .2) * Math.PI / 2
    let engine = 1
    for (const name of ['skidoo', 'lynx']) {
      const on = name === vehicle
      loop(name + '-idle', on ? .55 * volume * Math.cos(rev) : 0, mix, on ? .06 : .015, clamp(rpm / .15, 1, 1.6))
      if (on && ready.has(name + '-idle')) engine *= Math.sin(rev)
    }
    vehicles.update({ ...state, sled: sled && { ...sled, engine }, weather: { wind: 0, fog: haze } })
    const now = audio.currentTime
    if (!prefetched) {
      prefetched = true
      // Short sounds load a moment later, so they never compete with starting up.
      setTimeout(() => [...shots, ...Object.keys(skids)].forEach(load), 2500)
    }

    const lift = clamp(rpm)
    loop('hover', vehicle === 'heli' ? .47 + .39 * lift + (state.throttle ? .13 : 0) : 0, mix, .2, .94 + .1 * lift + (state.throttle ? .03 : 0))

    const { sound, skid } = skidMix(state.surface ?? 'road', state.winter ?? true, cues?.skid ?? 0, cues?.tyres ? speed : 0, !!cues?.hand)
    // On asphalt a handbrake slide has its own sound, and keeps it until the tyres grip again. After a mere tap the tail
    // takes a moment to step out.
    if (cues?.hand) heldAt = now
    locked = now - heldAt < .4 || locked && (cues?.skid ?? 0) > .2
    for (const [name, level] of Object.entries(skids)) {
      const on = name === (locked && sound === 'skid-corner' ? 'skid-handbrake' : sound) ? skid : 0
      loop(name, level * on ** .8, bite, now < cut ? .004 : on ? .05 : .09, .9 + .08 * skid + .07 * clamp(Math.abs(speed) / 20))
    }
    bite.frequency.setTargetAtTime(1600 + 9000 * skid, now, .06)

    loop('wind', .55 * wind * Math.cos(wind * Math.PI / 2))
    loop('blizzard', .55 * wind * Math.sin(wind * Math.PI / 2))
    fog.frequency.setTargetAtTime(18000 * (1350 / 18000) ** haze, now, .22)

    if (cues && !muted) {
      const around = (x: number, z: number) => {
        const dx = x - cues.x, dz = z - cues.z, d = Math.hypot(dx, dz)
        return { d, pan: clamp((dx * Math.cos(cues.angle) + dz * Math.sin(cues.angle)) / Math.max(d, 1), -1, 1) * .8 }
      }
      const p = cues.plough
      const plough = p?.active ? around(p.x, p.z) : undefined
      loop('plough', plough ? .5 * (1 - clamp(plough.d / 70)) ** 2 : 0, ploughPan, .2)
      if (plough) ploughPan.pan.setTargetAtTime(plough.pan, now, .1)

      // Edge triggers with cooldowns, so a held state never machine-guns a one-shot.
      if (cues.bank > 0 && !bank && now - bankAt > .6) { bankAt = now; shot('bank', .35 + .45 * clamp(Math.abs(speed) / 14)) }
      bank = cues.bank
      let nearest = Infinity, pan = 0
      for (const d of cues.deer) {
        const a = around(d.x, d.z)
        if (a.d < nearest) { nearest = a.d; pan = a.pan }
      }
      // A reindeer close by grunts every few seconds; one the car bumps into answers sooner.
      if (nearest < 9 && now - deerAt > (nearest < 3.5 ? 1.5 : 5)) {
        deerAt = now
        deerPan.pan.setValueAtTime(pan, now)
        shot('reindeer', .2 + .3 * (1 - clamp((nearest - 2) / 7)), deerPan)
      }
    } else loop('plough', 0)

    master.gain.setTargetAtTime(muted ? 0 : .14, now, .03)
  }

  function silence() {
    const now = audio.currentTime
    bank = 0
    cut = now + .03
    for (const name of Object.keys(skids)) loops.get(name)?.gain.gain.setTargetAtTime(0, now, .004)
    vehicles.silence()
    master.gain.setTargetAtTime(0, now, .024)
  }

  return { ...vehicles, update, silence }
}
