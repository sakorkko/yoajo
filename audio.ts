import { output } from './volume.js'
import sledURL from './skidoo-sound.ts?worker&url'

const TAU = 2 * Math.PI
const clamp01 = (value: number) => Math.min(1, Math.max(0, value))

type Webkit = typeof globalThis & { webkitAudioContext?: typeof AudioContext }
type EngineState = { rpm: number, speed: number, throttle: boolean, slide: boolean, slip: number, gear: number, muted: boolean, sled?: { soft: boolean, volume: number } }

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

// Starts the continuous audio graph from a browser gesture.
export function createAudio() {
  const AudioContext = globalThis.AudioContext ?? (globalThis as Webkit).webkitAudioContext
  if (!AudioContext) return { update() {}, thump() {}, silence() {}, horn() {}, stopHorn() {} }
  const audio = new AudioContext()
  if (audio.state === 'suspended') audio.resume().catch(() => {})
  const out = output(audio)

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
  const mix = audio.createDynamicsCompressor()
  mix.threshold.value = -18
  mix.knee.value = 20
  mix.ratio.value = 2.8
  mix.attack.value = 0.008
  mix.release.value = 0.16
  mix.connect(master)
  const lowCut = filter(audio, 'highpass', 29, 0.62, mix)
  const drivetrain = filter(audio, 'peaking', 118, 1.15, lowCut)
  drivetrain.gain.value = 1.2

  const combustion = gain(audio, 0, drivetrain)
  const intake = filter(audio, 'lowpass', 440, 0.68, combustion)
  const fire = oscillator(audio,
    [0, 0.9, 0.36, 0.19, 0.07, -0.08, -0.045, -0.02],
    [0, 0.22, 0.16, 0.12, 0.09, 0.05, 0.03, -0.02],
    33, intake)
  const exhaust = gain(audio, 0, drivetrain)
  const muffler = filter(audio, 'lowpass', 460, 0.72, exhaust)
  const crank = oscillator(audio, [0, 0.62, 0, 0.42, 0.09, 0.19], [0, 0.2, 0, 0.13, 0, 0.04], 16.5, muffler)

  const noise = audio.createBufferSource()
  noise.buffer = soundBuffer(audio, 3.2, (_, random) => random)
  noise.loop = true
  const roadBody = gain(audio, 0, lowCut)
  const roadHiss = gain(audio, 0, mix)
  const brakeScrub = gain(audio, 0, mix)
  const intakeAir = gain(audio, 0, drivetrain)
  const rumble = filter(audio, 'bandpass', 300, 0.62, roadBody)
  const asphalt = filter(audio, 'bandpass', 1100, 0.67, roadHiss)
  const scrub = filter(audio, 'bandpass', 760, 0.95, brakeScrub)
  const boost = filter(audio, 'bandpass', 1300, 3.6, intakeAir)
  const spool = gain(audio, 0, mix)
  const turbine = oscillator(audio, [0, 1, .16], [0, 0, .08], 610, spool)
  noise.connect(filter(audio, 'lowpass', 22, .6, gain(audio, 740, turbine.detune)))
  const valve = gain(audio, 0, mix)
  const release = filter(audio, 'bandpass', 2800, 1.35, valve)
  const squeal = gain(audio, 0, mix)
  const tire = filter(audio, 'bandpass', 1430, 19, squeal)
  for (const layer of [rumble, asphalt, scrub, boost, release, tire]) noise.connect(layer)
  // Slow, shared combustion fluctuations keep the crank and exhaust in phase.
  const flutter = filter(audio, 'lowpass', 13, .7, gain(audio, 330, fire.detune))
  flutter.connect(gain(audio, 330, crank.detune))
  const pipe = filter(audio, 'lowpass', 4100, .6, drivetrain)
  const controls: Record<string, AudioParam> = {}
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
    source.playbackRate.value = rate
    source.connect(transmission)
    source.start()
  }
  let previousGear: number | undefined
  let shiftUntil = 0
  let shiftPitch = 0
  let pressure = 0
  let previousTime = audio.currentTime

  function update({ rpm, speed, throttle, slide, slip, gear, muted, sled }: EngineState) {
    const now = audio.currentTime
    const to = (param: AudioParam, value: number, rate: number) => param.setTargetAtTime(value, now, rate)
    const velocity = Math.abs(speed)
    const rev = clamp01((rpm - .158) / .842)
    const load = Number(throttle)
    const rolling = clamp01((velocity - 0.45) / 39) ** 0.72
    const sideways = clamp01(Math.abs(slip) * (slide ? 3.1 : 2.1) + (slide ? 0.12 : 0))
    const shifting = !sled && previousGear !== undefined && gear !== previousGear && velocity > 4 && now >= shiftUntil
    const dt = Math.min(.1, now - previousTime)
    previousTime = now
    if (!muted && pressure > .32 && (shifting || !load)) {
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
    const target = muted ? 0 : load * clamp01((rev - .16) * 1.36)
    pressure += (target - pressure) * (1 - Math.exp(-dt * (load ? 4 : 7)))
    if (shifting) {
      shiftPitch = gear > previousGear! ? 0.039 : -0.032
      shiftUntil = now + 0.154
      if (!muted) thump(1)
    }
    previousGear = gear
    const shiftCut = sled ? 0 : clamp01((shiftUntil - now) / 0.154)
    if (sled && !loading && audio.audioWorklet) {
      loading = true
      audio.audioWorklet.addModule(sledURL).then(() => {
        const twin = new AudioWorkletNode(audio, 'skidoo', {numberOfInputs:0, outputChannelCount:[1]})
        twin.parameters.forEach((param, name) => controls[name] = param)
        twin.connect(pipe)
      })
    }
    if (controls.active) {
      controls.active.setValueAtTime(sled ? 1 : 0, now)
      controls.rpm.setValueAtTime(rpm, now)
      controls.load.setValueAtTime(load, now)
    }
    const firingRate = sled ? rpm * 8500 / 30 : (30 + 174 * rev) * (1 + shiftPitch * shiftCut)
    to(rollers.frequency, 130 + 235 * rolling, .12)
    to(bumps.frequency, 32 + 80 * rolling, .12)
    to(runners.frequency, (sled?.soft ? 720 : 1850) + 540 * rolling, .08)
    to(track.gain, sled ? .06 * rolling * (1 + sideways) : 0, .08)
    const engineLoad = load * (1 - 0.8 * shiftCut)
    to(fire.frequency, firingRate, 0.075)
    to(crank.frequency, firingRate * 0.5, 0.075)
    to(intake.frequency, 240 + 440 * rev + 600 * engineLoad, 0.13)
    to(combustion.gain, sled ? 0 : 0.046 + 0.028 * rev + 0.092 * engineLoad, 0.068)
    to(exhaust.gain, sled && controls.active ? 0 : 0.093 + 0.089 * engineLoad - 0.032 * rev, 0.061)
    to(turbine.frequency, 570 + 1680 * pressure, load ? .12 : .21)
    to(spool.gain, (sled ? .013 : .026) * pressure ** 1.6, .09)
    to(boost.frequency, 970 + pressure * 1860, .085)
    to(intakeAir.gain, (sled ? .108 : .165) * pressure ** 1.35, .074)

    to(rumble.frequency, 165 + 215 * rolling, 0.13)
    to(asphalt.frequency, 840 + 820 * rolling, 0.13)
    to(roadBody.gain, sled ? 0 : rolling * .135, .084)
    to(roadHiss.gain, sled ? 0 : rolling ** 2 * .089, .092)
    to(scrub.frequency, 690 + 310 * rolling + 270 * sideways, .085)
    to(brakeScrub.gain, sled ? 0 : sideways * rolling * .31, .06)
    to(tire.frequency, 1160 + 480 * rolling - 315 * sideways, .038)
    to(squeal.gain, sled ? 0 : sideways ** 1.5 * rolling * .49, .042)
    to(master.gain, muted ? 0 : .34 * (sled?.volume ?? 1), .03)
  }

  function silence() {
    previousGear = undefined
    pressure = 0
    stopHorn()
    valve.gain.cancelScheduledValues(audio.currentTime)
    valve.gain.setTargetAtTime(0, audio.currentTime, .01)
    master.gain.setTargetAtTime(0, audio.currentTime, 0.024)
  }

  return { update, thump, silence, horn, stopHorn }
}
