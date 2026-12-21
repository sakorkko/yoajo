// Sampled sound, the default style: ElevenLabs loops and one-shots from public/sounds, driven by the same state as
// the classic synthesis in audio.ts. main.ts holds one of the two behind the same interface (update, thump, silence,
// horn, stopHorn). Each file is fetched and decoded the first time its layer is heard; until then the layer is silent.
import { engineParams, type EngineState, type SurfaceKind, type VehicleKind } from './audio.js'
import { output } from './volume.js'

type Pcm = Float32Array<ArrayBuffer>
const clamp = (v: number, lo = 0, hi = 1) => Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : lo

// What the world around the player adds to the engine state: positions for panning and edge-triggered events.
export type Cues = {
  x: number, z: number, angle: number, airborne: boolean
  bank: number // deepest snowbank clip of either front corner, 0 when clear
  crash: number // speed lost against something solid this frame, m/s
  deer: readonly { x: number, z: number }[]
  plough?: { x: number, z: number, active: boolean }
}
export type SampleState = EngineState & { cues?: Cues }

// Rpm of the cruise recording over the idle one, from the prompts (coupe 750 → 3000 rpm and so on).
const ratios: Record<VehicleKind, number> = { coupe: 4, w124: 2.93, trike: 2.7, bus: 2.5, skidoo: 3.06, lynx: 2.9, heli: 1 }
const rate = (r: number) => clamp(r, .6, 1.8)

// Crossfades a vehicle's idle and cruise loops by firing rate, pitching each to follow it within 0.6–1.8x.
export function engineMix(vehicle: VehicleKind, rpm: number, load: boolean) {
  if (vehicle === 'heli') return { idle: 1, cruise: 0, idleRate: .92 + .2 * clamp(rpm) + (load ? .05 : 0), cruiseRate: 1, level: .85 + .15 * clamp(rpm) }
  const f = engineParams(vehicle, rpm, false).fireHz / engineParams(vehicle, .158, false).fireHz
  const x = clamp(Math.log(f) / Math.log(ratios[vehicle]) + (load ? .1 : 0))
  return { idle: Math.cos(x * Math.PI / 2), cruise: Math.sin(x * Math.PI / 2), idleRate: rate(f), cruiseRate: rate(f / ratios[vehicle]), level: .55 + .25 * x + (load ? .2 : 0) }
}

// Picks the tyre loop for the ground the same way surfaceMix does; level and a little pitch follow speed.
export function tyreMix(surface: SurfaceKind, winter: boolean, speed: number) {
  const rolling = clamp((Math.abs(speed) - .45) / 39) ** .72
  const layer = surface === 'snow' || winter && surface === 'grass' ? 'snow' : winter && surface === 'ice' ? 'ice' : winter ? 'studs' : 'summer'
  return { layer, level: rolling * (!winter && surface === 'grass' ? .7 : 1), rate: .85 + .3 * rolling }
}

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

// Joins takes (each trimmed and levelled to the same RMS) into one loop whose every seam, the wrap included,
// is an equal-power crossfade of `fade` samples, so it repeats without a click or gap. takes[take][channel].
export function seamless(takes: Pcm[][], fade: number) {
  const parts = takes.map(t => level(trim(t), .1))
  return parts[0].map((_, ch) => {
    const out = new Float32Array(parts.reduce((n, p) => n + p[ch].length - fade, 0))
    let o = 0
    parts.forEach((part, i) => {
      const p = part[ch], prev = parts[(i + parts.length - 1) % parts.length][ch]
      for (let k = 0; k < p.length - fade; k++) {
        const h = (k + .5) / fade * Math.PI / 2
        out[o + k] = k < fade ? p[k] * Math.sin(h) + prev[prev.length - fade + k] * Math.cos(h) : p[k]
      }
      o += p.length - fade
    })
    return out
  })
}

type Webkit = typeof globalThis & { webkitAudioContext?: typeof AudioContext }
// Both ice-stud takes join into one longer loop; every other layer is a single file.
const files: Record<string, string[]> = { ice: ['ice-1', 'ice-2'] }
const shots = ['horn-car', 'horn-bus', 'bump', 'bank', 'slide', 'reindeer']
const tyres = ['studs', 'ice', 'snow', 'summer']

// Starts the sampled graph from a browser gesture (or on a given context for offline measurement).
export function createSamples(context?: BaseAudioContext, base = './sounds/') {
  const AudioCtor = globalThis.AudioContext ?? (globalThis as Webkit).webkitAudioContext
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
  const engineBus = gain(mix)
  const muffle = node(audio.createBiquadFilter(), engineBus)
  muffle.Q.value = .5
  const ploughPan = node(audio.createStereoPanner(), mix)
  const deerPan = node(audio.createStereoPanner(), mix)
  const horns = gain(out)

  const ready = new Map<string, AudioBuffer>()
  const pending = new Map<string, Promise<AudioBuffer>>()
  function load(name: string) {
    let p = pending.get(name)
    if (!p) {
      p = Promise.all((files[name] ?? [name]).map(file => fetch(base + file + '.mp3').then(r => r.arrayBuffer()).then(b => audio.decodeAudioData(b))))
        .then(decoded => {
          const channels = decoded.map(b => [0, 1].map(c => b.getChannelData(Math.min(c, b.numberOfChannels - 1))))
          // One-shots keep their natural ending and are levelled by peak instead of RMS.
          const data = shots.includes(name) ? level(trim(channels[0]), .9, true) : seamless(channels, Math.round(audio.sampleRate * .05))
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

  // A loop's gain node exists from its first audible request, so targets set while it loads still apply.
  const loops = new Map<string, { level: GainNode, source?: AudioBufferSourceNode, rate: number }>()
  function loop(name: string, level: number, speed = 1, to: AudioNode = mix, tc = .08) {
    let l = loops.get(name)
    if (!l) {
      if (level <= 0) return
      const made = { level: gain(to), source: undefined as AudioBufferSourceNode | undefined, rate: speed }
      loops.set(name, l = made)
      load(name).then(buffer => {
        const source = node(audio.createBufferSource(), made.level)
        source.buffer = buffer
        source.loop = true
        source.playbackRate.value = made.rate
        source.start(audio.currentTime, Math.random() * buffer.duration)
        made.source = source
      }, () => {})
    }
    const now = audio.currentTime
    l.level.gain.setTargetAtTime(level, now, tc)
    l.rate = speed
    l.source?.playbackRate.setTargetAtTime(speed, now, .06)
  }
  function shot(name: string, level: number, speed = 1, to: AudioNode = mix) {
    const buffer = ready.get(name)
    if (!buffer) { load(name); return }
    const g = gain(to, level), source = node(audio.createBufferSource(), g)
    source.onended = () => g.disconnect()
    source.buffer = buffer
    source.playbackRate.value = speed * (.94 + .12 * Math.random())
    source.start()
    return source
  }

  let hornDown = false, hornAt = 0, honk: AudioBufferSourceNode | undefined
  let kind: VehicleKind = 'coupe', prefetched = false
  let bank = 0, bankAt = -9, crashAt = -9, slideAt = -9, sliding = false, deerAt = -9

  function horn(_cycling: boolean, down: boolean) {
    hornDown = down
    const now = audio.currentTime
    if (!down) { horns.gain.setTargetAtTime(0, Math.max(now, hornAt + .18), .04); return }
    load(kind === 'bus' ? 'horn-bus' : 'horn-car').then(buffer => {
      if (!hornDown) return
      honk?.stop()
      honk = node(audio.createBufferSource(), horns)
      honk.buffer = buffer
      honk.start()
      hornAt = audio.currentTime
      horns.gain.cancelScheduledValues(hornAt)
      horns.gain.setTargetAtTime(.38, hornAt, .003)
    }, () => {})
  }
  function stopHorn() {
    hornDown = false
    const now = audio.currentTime
    horns.gain.cancelScheduledValues(now)
    horns.gain.setTargetAtTime(0, now, .006)
  }
  // Landings in classic get a transmission thump; here a softer, lower bumper knock.
  const thump = (speed: number) => { shot('bump', .3, speed * .9) }

  function update({ rpm, speed, throttle, slide, slip, muted, vehicle, surface, winter, weather, sled, cues }: SampleState) {
    const now = audio.currentTime
    kind = vehicle ?? (sled ? 'skidoo' : 'coupe')
    const isSled = kind === 'skidoo' || kind === 'lynx'
    const velocity = Math.abs(speed)
    if (!prefetched) {
      prefetched = true
      // One-shots load once the first loops are in, so they never compete with them.
      setTimeout(() => shots.forEach(load), 2500)
    }

    // The engine just left fades fast, since silence() has already pulled the master down for the switch.
    const e = engineMix(kind, rpm, throttle || kind === 'heli' && slide)
    for (const v of Object.keys(ratios) as VehicleKind[]) {
      const on = v === kind, tc = on ? .07 : .015
      loop(v === 'heli' ? 'heli' : v + '-idle', on ? e.idle * e.level : 0, e.idleRate, muffle, tc)
      if (v !== 'heli') loop(v + '-cruise', on ? e.cruise * e.level : 0, e.cruiseRate, muffle, tc)
    }
    muffle.frequency.setTargetAtTime(kind === 'heli' ? 20000 : Math.min(20000, 3500 * (1 + 2.5 * e.cruise + 2 * Number(throttle))), now, .1)
    engineBus.gain.setTargetAtTime(isSled ? clamp(sled?.volume ?? 1) : 1, now, .05)

    const grounded = kind !== 'heli' && !cues?.airborne
    const tyre = tyreMix(surface ?? 'road', winter ?? true, speed)
    for (const name of tyres) loop(name, grounded && name === tyre.layer ? tyre.level * (isSled ? .35 : .45) : 0, tyre.rate, mix, .12)

    const wind = clamp(weather?.wind ?? 0)
    loop('wind', .55 * wind * Math.cos(wind * Math.PI / 2), 1, mix, .3)
    loop('blizzard', .55 * wind * Math.sin(wind * Math.PI / 2), 1, mix, .3)
    fog.frequency.setTargetAtTime(18000 * (1350 / 18000) ** clamp(weather?.fog ?? 0), now, .22)

    if (cues && !muted) {
      const around = (x: number, z: number) => {
        const dx = x - cues.x, dz = z - cues.z, d = Math.hypot(dx, dz)
        return { d, pan: clamp((dx * Math.cos(cues.angle) + dz * Math.sin(cues.angle)) / Math.max(d, 1), -1, 1) * .8 }
      }
      const p = cues.plough
      const plough = p?.active ? around(p.x, p.z) : undefined
      loop('plough', plough ? .5 * (1 - clamp(plough.d / 70)) ** 2 : 0, 1, ploughPan, .2)
      if (plough) ploughPan.pan.setTargetAtTime(plough.pan, now, .1)

      // Edge triggers with cooldowns, so a held state never machine-guns a one-shot.
      if (cues.bank > 0 && !bank && now - bankAt > .6) { bankAt = now; shot('bank', .35 + .45 * clamp(velocity / 14)) }
      bank = cues.bank
      if (cues.crash > 1.5 && now - crashAt > .35) { crashAt = now; shot('bump', .25 + .65 * clamp(cues.crash / 9) ** .7) }
      const skid = slide && (tyre.layer === 'snow' || tyre.layer === 'ice') && grounded && velocity > 5 && Math.abs(slip) > .1
      if (skid && now - slideAt > (sliding ? 1.5 : .9)) { slideAt = now; shot('slide', .5 + .5 * clamp(velocity / 20)) }
      sliding = skid
      let nearest = Infinity, pan = 0
      for (const d of cues.deer) {
        const a = around(d.x, d.z)
        if (a.d < nearest) { nearest = a.d; pan = a.pan }
      }
      // A reindeer close by grunts every few seconds; one the car bumps into answers sooner.
      if (nearest < 9 && now - deerAt > (nearest < 3.5 ? 1.5 : 5)) {
        deerAt = now
        deerPan.pan.setValueAtTime(pan, now)
        shot('reindeer', .2 + .3 * (1 - clamp((nearest - 2) / 7)), 1, deerPan)
      }
    } else loop('plough', 0)

    master.gain.setTargetAtTime(muted ? 0 : .14, now, .03)
  }

  function silence() {
    const now = audio.currentTime
    bank = 0
    sliding = false
    stopHorn()
    master.gain.setTargetAtTime(0, now, .024)
  }

  return { update, thump, silence, horn, stopHorn }
}
