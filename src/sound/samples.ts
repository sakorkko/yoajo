// The game's sound: audio.ts synthesises the vehicles, and recordings from public/sounds add the world around them (wind,
// the snowplough, reindeer, snowbanks), skidding tyres, the helicopter's hover and the snowmobiles' idle. Each file is
// fetched and decoded the first time its layer is heard; until then the layer is silent.
import { createAudio, type EngineState } from './audio.js'
import { hitsOf, rollMix, rolls, voices, type Ground, type Wheels } from './tyres.js'
import { output } from './volume.js'

type Pcm = Float32Array<ArrayBuffer>
const clamp = (v: number, lo = 0, hi = 1) => Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : lo

// What the sampled mix needs on top of the engine state: positions for panning, edge-triggered events and the tyres.
export type Cues = {
  x: number, z: number, angle: number
  bank: number // deepest snowbank clip of either front corner, 0 when clear
  rocked: boolean // a stuck sled was just rocked to the other side
  thud?: number // how hard a fallen one, or its rider, came down in the snow, in m/s
  tyres: boolean // the ride has tyres to hear skid: on the ground and not knocked aside by a hit
  wheels?: readonly [left: Wheels, right: Wheels] // what they roll on, while on the ground
  worn: boolean, wet: number // the road's asphalt is old; how wet it is (0-1)
  deck: boolean, roof: boolean // on a bridge; the listener is inside the cabin
  rails?: number // metres past the middle of the railway, on a level crossing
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
// Rows of single hits: how many there are in each, a slot of equal length apiece.
const rows = { stones: 12, bumps: 8 }

// The recordings of skidding tyres: how loud each is in a full slide.
const skids = { 'skid-corner': .79, 'skid-handbrake': .71, 'skid-ice': .71, 'skid-snow': .93, 'skid-gravel': .8, 'skid-grass': .6 }

const skidOn: Record<Ground, keyof typeof skids> = { asphalt: 'skid-corner', gravel: 'skid-gravel', grass: 'skid-grass', packed: 'skid-ice', snow: 'skid-snow', ice: 'skid-ice' }

// Which of them a ground plays, and how hard for tyres sliding at an angle (0-1). The first .2 is silent, and so is
// parking pace; the handbrake skids on a straight too.
export function skidMix(ground: Ground, angle: number, speed: number, hand: boolean): { sound: keyof typeof skids, skid: number } {
  const v = Math.abs(speed), skid = Math.max(clamp((angle - .2) / .3) * clamp((v - 5) / 5), hand ? .45 * clamp((v - 3) / 5) : 0)
  return { sound: skidOn[ground], skid }
}

// Starts the whole sound from a browser gesture (or on a given context for offline measurement).
export function createSamples(context?: BaseAudioContext, base = './sounds/') {
  const AudioCtor = globalThis.AudioContext ?? (globalThis as Webkit).webkitAudioContext
  const audio = context ?? new AudioCtor()
  // A browser may hold the sound back until a press that it takes for the player's own, which a gamepad's is not everywhere.
  function wake() { if (audio.state === 'suspended' && 'resume' in audio) (audio as AudioContext).resume().catch(() => {}) }
  wake()
  const out = context ? context.destination : output(audio as AudioContext)
  const vehicles = createAudio(audio, out)
  const node = <N extends AudioNode>(n: N, to: AudioNode) => (n.connect(to), n)
  const gain = (to: AudioNode, level = 0) => { const g = node(audio.createGain(), to); g.gain.value = level; return g }

  const master = gain(out)
  // Keeps stacked layers off the ceiling.
  const mix = node(audio.createDynamicsCompressor(), master)
  mix.threshold.value = -12
  mix.knee.value = 12
  mix.ratio.value = 4
  mix.attack.value = .005
  mix.release.value = .2
  const ploughPan = node(audio.createStereoPanner(), mix)
  const deerPan = node(audio.createStereoPanner(), mix)
  // Opens as a slide grows, so it starts and ends softly.
  const bite = node(audio.createBiquadFilter(), mix)
  // The tyres: each side a little to its own side, both inside the cabin and hollow on a bridge.
  const cabin = node(audio.createBiquadFilter(), mix), hollow = node(audio.createBiquadFilter(), cabin)
  hollow.type = 'peaking'
  hollow.frequency.value = 135
  hollow.Q.value = 1.4
  const sides = [-.4, .4].map(pan => {
    const panner = node(audio.createStereoPanner(), hollow)
    panner.pan.value = pan
    return node(audio.createBiquadFilter(), panner)
  })

  const ready = new Map<string, AudioBuffer>()
  const pending = new Map<string, Promise<AudioBuffer>>()
  function load(name: string) {
    let p = pending.get(name)
    if (!p) {
      p = fetch(`${base}${name}.mp3`).then(r => r.arrayBuffer()).then(b => audio.decodeAudioData(b))
        .then(decoded => {
          const take = [0, 1].map(c => decoded.getChannelData(Math.min(c, decoded.numberOfChannels - 1)))
          // One-shots keep their natural ending and are levelled by peak instead of RMS.
          const data = name in rows ? take : shots.includes(name) ? level(trim(take), .9, true) : seamless(take, Math.round(audio.sampleRate * .05))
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
  function loop(name: string, level: number, to: AudioNode = mix, tc = .3, rate = 1, key = name) {
    let l = loops.get(key)
    if (!l) {
      if (level <= 0) return
      const made: Loop = l = { gain: gain(to) }
      loops.set(key, made)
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
  // One hit out of a row, any of them.
  function hit(name: keyof typeof rows, level: number, to: AudioNode, at = 0) {
    const buffer = ready.get(name)
    if (!buffer) { load(name).catch(() => {}); return }
    const g = gain(to, level), source = node(audio.createBufferSource(), g), slot = buffer.duration / rows[name]
    source.onended = () => g.disconnect()
    source.buffer = buffer
    source.playbackRate.value = .8 + .4 * Math.random()
    source.start(audio.currentTime + at, slot * Math.floor(rows[name] * Math.random()), slot)
  }

  let rolledAt = audio.currentTime, rails: number | undefined
  function roll({ speed, vehicle, throttle, muted, cues }: SampleState, skid: number) {
    const now = audio.currentTime, dt = clamp(now - rolledAt, 0, .1), voice = voices[vehicle ?? 'coupe']
    rolledAt = now
    cabin.frequency.setTargetAtTime(cues?.roof ? 1100 : 9000, now, .08)
    hollow.gain.setTargetAtTime(cues?.deck ? 7 : 0, now, .06)
    sides.forEach((side, i) => {
      const wheels = voice && cues?.wheels?.[i]
      const state = wheels && { ...wheels, speed, worn: cues.worn, wet: cues.wet, skid }, mix = state && rollMix(state)
      // The two sides run at rates of their own, so that together they never repeat.
      for (const name of rolls) loop(name, mix ? mix.level[name] * voice!.level * .71 : 0, side, .07, mix ? mix.rate * voice!.rate * (i ? 1.03 : .97) : 1, name + i)
      if (!mix) return
      side.frequency.setTargetAtTime(mix.treble * voice!.treble, now, .08)
      const hits = hitsOf(state, throttle)
      if (hits && !muted && Math.random() < hits.often * dt) hit(hits.sound, hits.level * voice!.level * (.4 + .6 * Math.random()), side)
    })
    // The front wheels thump over the railway, then the rear ones.
    const past = cues?.rails, v = Math.abs(speed)
    if (voice && !muted && past !== undefined && rails !== undefined && past * rails < 0 && v > 2) {
      for (const at of [0, Math.min(.6, 2.7 / v)]) hit('bumps', .22 * voice.level, hollow, at)
    }
    rails = past
  }

  // Until when a silence keeps cutting skids short: its reset or teleport must not carry a slide along.
  let cut = 0
  let prefetched = false, locked = false, heldAt = -9, bankAt = -9, deerAt = -9

  function update(state: SampleState) {
    const { rpm, speed, muted, vehicle, weather, sled, cues } = state
    const wind = clamp(weather?.wind ?? 0)
    // A sled idles on its recording and hands over to the synthesised engine before the clutch bites at .43 rpm.
    const volume = clamp(sled?.volume ?? 1), rev = clamp((rpm - .17) / .2) * Math.PI / 2
    let engine = 1
    for (const name of ['skidoo', 'lynx']) {
      // The work sled borrows the Lynx's and turns it over more slowly.
      const slow = vehicle === 'worksled', on = name === (slow ? 'lynx' : vehicle)
      loop(name + '-idle', on ? .55 * volume * Math.cos(rev) : 0, mix, on ? .06 : .015, slow ? .74 : clamp(rpm / .15, 1, 1.6))
      if (on && ready.has(name + '-idle')) engine *= Math.sin(rev)
    }
    vehicles.update({ ...state, sled: sled && { ...sled, engine } })
    const now = audio.currentTime
    if (!prefetched) {
      prefetched = true
      // Short sounds load a moment later, so they never compete with starting up.
      setTimeout(() => [...shots, ...Object.keys(skids)].forEach(load), 2500)
    }

    const lift = clamp(rpm)
    loop('hover', vehicle === 'heli' ? .47 + .39 * lift + (state.throttle ? .13 : 0) : 0, mix, .2, .94 + .1 * lift + (state.throttle ? .03 : 0))

    const { sound, skid } = skidMix(cues?.wheels?.[0].on ?? 'asphalt', cues?.skid ?? 0, cues?.tyres ? speed : 0, !!cues?.hand)
    // On asphalt a handbrake slide has its own sound, and keeps it until the tyres grip again. After a mere tap the tail
    // takes a moment to step out.
    if (cues?.hand) heldAt = now
    locked = now - heldAt < .4 || locked && (cues?.skid ?? 0) > .2
    for (const [name, level] of Object.entries(skids)) {
      const on = name === (locked && sound === 'skid-corner' ? 'skid-handbrake' : sound) ? skid : 0
      loop(name, level * on ** .8, bite, now < cut ? .004 : on ? .05 : .09, .9 + .08 * skid + .07 * clamp(Math.abs(speed) / 20))
    }
    bite.frequency.setTargetAtTime(1600 + 9000 * skid, now, .06)
    roll(state, skid)

    loop('wind', .55 * wind * Math.cos(wind * Math.PI / 2))
    loop('blizzard', .55 * wind * Math.sin(wind * Math.PI / 2))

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
      if (cues.bank > 0) {
        if (now - bankAt > 1) shot('bank', .35 + .45 * clamp(Math.abs(speed) / 14))
        bankAt = now
      }
      if (cues.thud) shot('bank', .22 + .13 * cues.thud)
      else if (cues.rocked) shot('bank', .32)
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
    cut = now + .03
    for (const name of Object.keys(skids)) loops.get(name)?.gain.gain.setTargetAtTime(0, now, .004)
    vehicles.silence()
    master.gain.setTargetAtTime(0, now, .024)
  }

  return { ...vehicles, update, silence, wake }
}
