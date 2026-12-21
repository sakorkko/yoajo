import { output } from './volume.js'

const eighth = 30 / 98
const hz = (note: number) => 440 * 2 ** ((note - 69) / 12)

// Bass roots and close pad voicings in F# minor.
const chords = [
  [38, 54, 57, 61, 64],
  [40, 56, 59, 62, 66],
  [30, 54, 57, 61, 68],
  [33, 52, 56, 61, 64],
  [35, 54, 57, 62, 66],
]
const verse = [0, 1, 2, 3, 0, 4, 2, 1]
const lift = [3, 1, 2, 0, 4, 0, 1, 1]
const melody = [
  [73, 0, 0, 69, 0, 68, 0, 0],
  [0, 66, 0, 68, 71, 0, 0, 0],
  [69, 0, 73, 0, 0, 76, 0, 73],
  [0, 0, 71, 0, 69, 0, 0, 0],
]

// The playlist: the recorded songs in turn, then one round of the synthesised tune above.
const songs = ['pakkasyo-1', 'pakkasyo-2']
const round = 32 * 8

type Webkit = typeof globalThis & { webkitAudioContext?: typeof AudioContext }

// Create on a user gesture. The radio stays silent until setPlaying(true).
export function createRadio() {
  const AudioContext = globalThis.AudioContext ?? (globalThis as Webkit).webkitAudioContext
  if (!AudioContext) return { setPlaying() {} }
  const audio = new AudioContext()
  const master = audio.createGain()
  master.gain.value = 0
  master.connect(output(audio))

  const pads = audio.createBiquadFilter()
  pads.frequency.value = 970
  pads.connect(master)
  const lead = audio.createGain()
  lead.connect(master)
  const echo = audio.createDelay()
  echo.delayTime.value = eighth * 1.5
  const wet = audio.createGain()
  wet.gain.value = 0.32
  lead.connect(echo).connect(wet).connect(master)

  const noise = audio.createBuffer(1, Math.ceil(audio.sampleRate * 0.25), audio.sampleRate)
  const samples = noise.getChannelData(0)
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1
  const hats = audio.createBiquadFilter()
  hats.type = 'highpass'
  hats.frequency.value = 6700
  hats.connect(master)

  function play(source: AudioScheduledSourceNode, bus: AudioNode, time: number, level: number, attack: number, duration: number) {
    const env = audio.createGain()
    env.gain.setValueAtTime(0, time)
    env.gain.linearRampToValueAtTime(level, time + attack)
    if (bus === pads) env.gain.linearRampToValueAtTime(level * 0.6, time + eighth * 8)
    env.gain.exponentialRampToValueAtTime(0.0001, time + duration)
    source.connect(env).connect(bus)
    source.start(time)
    source.stop(time + duration)
  }

  function tone(bus: AudioNode, time: number, type: OscillatorType, frequency: number, level: number, attack: number, duration: number) {
    const osc = audio.createOscillator()
    osc.type = type
    osc.frequency.value = frequency
    play(osc, bus, time, level, attack, duration)
    return osc
  }

  function step(index: number, time: number) {
    const bar = Math.floor(index / 8) % 32
    const beat = index % 8
    const chorus = bar >= 16 && bar < 24
    const breakdown = bar >= 24 && bar < 28
    const [root, ...notes] = chords[(chorus ? lift : verse)[bar % 8]]
    if (beat === 0) {
      for (const note of notes) {
        for (const tuning of [0.997, 1.003]) {
          tone(pads, time, 'sawtooth', hz(note) * tuning, 0.09, 0.35, eighth * 12)
        }
      }
    }
    if (!breakdown) {
      if (beat % 4 === 0 || (chorus && beat === 6)) {
        const kick = tone(master, time, 'sine', 146, 0.64, 0.004, 0.42)
        kick.frequency.setTargetAtTime(46, time, 0.032)
      }
      const snare = beat % 4 === 2
      if (snare || beat % 2) {
        const hit = audio.createBufferSource()
        hit.buffer = noise
        play(hit, snare ? master : hats, time, snare ? 0.19 : 0.09, 0.003, snare ? 0.24 : 0.105)
        if (snare) tone(master, time, 'triangle', 184, 0.16, 0.004, 0.15)
      }
      if (beat !== 3 && beat !== 6) {
        tone(master, time, 'triangle', hz(root + (beat === 7 ? 12 : 0)), 0.38, 0.038, eighth * 1.7)
      }
    }
    if (bar >= 4 && beat % 2) {
      const note = notes[((beat - 1) / 2 + bar) % 4]
      tone(lead, time, 'sine', hz(note + 12), 0.095, 0.015, 0.58)
    }
    const note = melody[bar % 4][beat]
    if (note && bar >= 8 && bar < 24) {
      tone(lead, time, 'triangle', hz(note + (chorus && bar % 4 === 1 ? 7 : 0)), 0.21, 0.055, 1.15)
    }
  }

  // Streamed, and fetched only once the radio is on.
  const song = new Audio()
  audio.createMediaElementSource(song).connect(master)
  song.onended = song.onerror = () => { track++; start() }

  let playing = false
  let track = 0
  let timer: ReturnType<typeof setInterval> | undefined
  let index = 0
  let next = -1
  function schedule() {
    const now = audio.currentTime
    // Resume the phrase without replaying a burst after background throttling.
    if (next < now) next = now + 0.02
    while (next < now + 0.2) {
      step(index++, next)
      next += eighth
      if (index % round === 0) {
        clearInterval(timer)
        track++
        return start()
      }
    }
  }

  function start() {
    if (!playing) return
    const name = songs[track % (songs.length + 1)]
    if (!name) {
      timer = setInterval(schedule, 75)
      return
    }
    const src = `./sounds/${name}.mp3`
    if (song.getAttribute('src') !== src) song.src = src
    song.play().catch(() => {})
  }

  function setPlaying(on: boolean) {
    if (on === playing) return
    playing = on
    master.gain.setTargetAtTime(on ? 0.28 : 0, audio.currentTime, 0.045)
    if (on) {
      audio.resume().catch(() => {})
      start()
    } else {
      clearInterval(timer)
      // Let the fade finish first.
      setTimeout(() => { if (!playing) song.pause() }, 200)
    }
  }

  return { setPlaying }
}
