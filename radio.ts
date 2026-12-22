import { output } from './volume.js'

// The playlist, repeated in turn.
const songs = ['pakkasyo-1', 'pakkasyo-2']

type Webkit = typeof globalThis & { webkitAudioContext?: typeof AudioContext }

// Create on a user gesture. The radio stays silent until setPlaying(true).
export function createRadio() {
  const AudioContext = globalThis.AudioContext ?? (globalThis as Webkit).webkitAudioContext
  if (!AudioContext) return { setPlaying() {} }
  const audio = new AudioContext()
  const master = audio.createGain()
  master.gain.value = 0
  master.connect(output(audio))

  // Streamed, and fetched only once the radio is on.
  const song = new Audio()
  audio.createMediaElementSource(song).connect(master)
  let playing = false
  let track = 0
  function start() {
    if (!playing) return
    const src = `./sounds/${songs[track % songs.length]}.mp3`
    if (song.getAttribute('src') !== src) song.src = src
    song.play().catch(() => {})
  }
  const skip = () => { track++; start() }
  song.onended = skip
  // Wait before the next one, or a lost connection would have it try without pause.
  song.onerror = () => setTimeout(skip, 5000)

  function setPlaying(on: boolean) {
    if (on === playing) return
    playing = on
    master.gain.setTargetAtTime(on ? 0.28 : 0, audio.currentTime, 0.045)
    if (on) {
      audio.resume().catch(() => {})
      start()
    } else {
      // Let the fade finish first.
      setTimeout(() => { if (!playing) song.pause() }, 200)
    }
  }

  return { setPlaying }
}
