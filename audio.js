const TAU = 2 * Math.PI
const clamp01 = value => Math.min(1, Math.max(0, value))

function gain(audio, level, target) {
  const node = audio.createGain()
  node.gain.value = level
  node.connect(target)
  return node
}

function filter(audio, type, frequency, q, target) {
  const node = audio.createBiquadFilter()
  node.type = type
  node.frequency.value = frequency
  node.Q.value = q
  node.connect(target)
  return node
}

function oscillator(audio, harmonics, phase, frequency, target) {
  const source = audio.createOscillator()
  source.setPeriodicWave(audio.createPeriodicWave(Float32Array.from(harmonics), Float32Array.from(phase)))
  source.frequency.value = frequency
  source.connect(target)
  source.start()
  return source
}

function soundBuffer(audio, duration, sample) {
  const buffer = audio.createBuffer(1, Math.round(audio.sampleRate * duration), audio.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < data.length; i++) data[i] = sample(i / audio.sampleRate, Math.random() * 2 - 1)
  return buffer
}

// Starts the continuous audio graph from a browser gesture.
export function createAudio() {
  const AudioContext = globalThis.AudioContext ?? globalThis.webkitAudioContext
  if (!AudioContext) return { update() {}, silence() {} }
  const audio = new AudioContext()
  if (audio.state === 'suspended') audio.resume().catch(() => {})

  const master = gain(audio, 0, audio.destination)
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
  const valve = gain(audio, 0, mix)
  const release = filter(audio, 'bandpass', 2800, 1.35, valve)
  const squeal = gain(audio, 0, mix)
  const tire = filter(audio, 'bandpass', 1430, 19, squeal)
  for (const layer of [rumble, asphalt, scrub, boost, release, tire]) noise.connect(layer)
  // Slow, shared combustion fluctuations keep the crank and exhaust in phase.
  const flutter = filter(audio, 'lowpass', 13, .7, gain(audio, 330, fire.detune))
  flutter.connect(gain(audio, 330, crank.detune))
  noise.connect(flutter)
  noise.start()

  const shiftBuffer = soundBuffer(audio, 0.16, (t, random) => {
    const thump = Math.sin(TAU * (109 * t - 236 * t * t)) * Math.exp(-t * 46)
    const metal = Math.sin(TAU * 634 * t) * Math.exp(-t * 83)
    const click = random * Math.exp(-t * 196)
    return (0.53 * thump + 0.17 * metal + 0.31 * click) * Math.min(1, t * 850)
  })
  const transmission = gain(audio, 0.12, filter(audio, 'lowpass', 1750, 0.68, lowCut))
  let previousGear
  let shiftUntil = 0
  let shiftPitch = 0
  let previousLoad = 0

  function update({ rpm, speed, throttle, slide, slip, gear, muted }) {
    const now = audio.currentTime
    const to = (param, value, rate) => param.setTargetAtTime(value, now, rate)
    const velocity = Math.abs(speed)
    const rev = clamp01((rpm - .158) / .842)
    const load = Number(throttle)
    const rolling = clamp01((velocity - 0.45) / 39) ** 0.72
    const sideways = clamp01(Math.abs(slip) * (slide ? 3.1 : 2.1) + (slide ? 0.12 : 0))
    const shifting = previousGear !== undefined && gear !== previousGear && velocity > 4 && now >= shiftUntil
    if (!muted && previousLoad > .48 && (shifting || !load)) {
      valve.gain.cancelScheduledValues(now)
      valve.gain.setValueAtTime(valve.gain.value, now)
      valve.gain.linearRampToValueAtTime(.13 * previousLoad, now + .012)
      valve.gain.setTargetAtTime(0, now + .012, .082)
      release.frequency.setValueAtTime(2350, now)
      to(release.frequency, 880, .105)
    }
    previousLoad = muted ? 0 : load * rev
    if (shifting) {
      shiftPitch = gear > previousGear ? 0.039 : -0.032
      shiftUntil = now + 0.154
      if (!muted) {
        const shift = audio.createBufferSource()
        shift.buffer = shiftBuffer
        shift.connect(transmission)
        shift.start()
      }
    }
    previousGear = gear
    const shiftCut = clamp01((shiftUntil - now) / 0.154)
    const firingRate = (30 + 174 * rev) * (1 + shiftPitch * shiftCut)
    const engineLoad = load * (1 - 0.8 * shiftCut)
    to(fire.frequency, firingRate, 0.075)
    to(crank.frequency, firingRate * 0.5, 0.075)
    to(intake.frequency, 240 + 440 * rev + 600 * engineLoad, 0.13)
    to(combustion.gain, 0.046 + 0.028 * rev + 0.092 * engineLoad, 0.068)
    to(exhaust.gain, 0.093 + 0.089 * engineLoad - 0.032 * rev, 0.061)
    to(boost.frequency, 920 + rev * 1750, 0.11)
    to(intakeAir.gain, 0.1 * engineLoad * rev ** 1.7, 0.076)

    to(rumble.frequency, 165 + 215 * rolling, 0.13)
    to(asphalt.frequency, 840 + 820 * rolling, 0.13)
    to(roadBody.gain, rolling * .135, .084)
    to(roadHiss.gain, rolling ** 2 * .089, .092)
    to(scrub.frequency, 690 + 310 * rolling + 270 * sideways, .085)
    to(brakeScrub.gain, sideways * rolling * .31, .06)
    to(tire.frequency, 1160 + 480 * rolling - 315 * sideways, .038)
    to(squeal.gain, sideways ** 1.5 * rolling * .49, .042)
    to(master.gain, muted ? 0 : 0.34, 0.03)
  }

  function silence() {
    previousGear = undefined
    previousLoad = 0
    master.gain.setTargetAtTime(0, audio.currentTime, 0.024)
  }

  return { update, silence }
}
