// Master volume from the pause menu slider, kept in localStorage. Every AudioContext sends its sound through
// output(audio), and plain <audio> elements multiply their own level by level().
const clamp = (value: number) => Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 1
let volume = clamp(Number(localStorage.getItem('yoajo.volume') ?? 1))
const outputs: GainNode[] = []
// Squared so the slider feels even to the ear.
export const level = () => volume * volume

export function output(audio: AudioContext) {
  const node = audio.createGain()
  node.gain.value = level()
  node.connect(audio.destination)
  outputs.push(node)
  return node
}

export function setVolume(value: number) {
  volume = clamp(value)
  localStorage.setItem('yoajo.volume', String(volume))
  for (const node of outputs) node.gain.setTargetAtTime(level(), node.context.currentTime, .02)
}

export const getVolume = () => volume
