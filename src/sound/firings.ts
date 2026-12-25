// Cuts the recording of an engine idling into its single firings, for engine-sounds.ts to replay at any pace.
export type Firings = {
  take: Float32Array
  starts: number[] // each firing's first sample, in the order recorded
  lengths: number[] // samples from it to the next
  six: number[] // starts of six firings that match each other, one per cylinder
}

// `pace` is how many firings a second to expect, which need not be exact.
export function firings(recording: Float32Array, rate: number, pace: number): Firings {
  // Every engine comes out equally loud.
  const loudness = Math.sqrt(recording.reduce((sum, v) => sum + v * v, 0) / recording.length), take = recording.map(v => v * .1 / loudness)
  // A firing is a peak in the loudness of the knock, above the engine's hum.
  const knock = new Float32Array(take.length), gap = Math.round(rate * .73 / pace), half = gap >> 1
  let hum = 0, loud = 0
  for (let i = 0; i < take.length; i++) {
    hum += (take[i] - hum) * .12
    const now = Math.abs(take[i] - hum)
    loud += (now - loud) * (now > loud ? .02 : .004)
    knock[i] = loud
  }
  const starts: number[] = [], lead = Math.round(rate * .004)
  for (let i = gap; i < take.length - 2 * gap; i++) {
    let peak = !starts.length || i - lead - starts[starts.length - 1] > gap * .7
    for (let k = -half; k < half && peak; k += 24) peak = knock[i + k] <= knock[i]
    if (peak) starts.push(i - lead)
  }

  // Alike and lined up on each other, the six add up to a clear note when they follow closely. Trying a dozen as the
  // model finds as good a set as trying them all.
  const span = Math.round(rate * Math.min(.016, .45 / pace))
  const likeness = (a: number, b: number) => {
    let ab = 0, aa = 0, bb = 0
    for (let i = 0; i < span; i += 3) { ab += take[a + i] * take[b + i]; aa += take[a + i] ** 2; bb += take[b + i] ** 2 }
    return ab / Math.sqrt(aa * bb + 1e-12)
  }
  const inner = starts.slice(1, -1)
  let six: number[] = [], best = -1
  for (let m = 0; m < 12; m++) {
    const model = inner[Math.floor((m + .5) * inner.length / 12)]
    const matches = inner.map(start => {
      let match = { at: start, score: -1 }
      for (let at = start - lead; at < start + lead; at += 6) {
        const score = likeness(model, at)
        if (score > match.score) match = { at, score }
      }
      return match
    }).sort((a, b) => b.score - a.score).slice(0, 6)
    const score = matches.reduce((sum, match) => sum + match.score, 0)
    if (score > best) { best = score; six = matches.map(match => match.at) }
  }
  return { take, starts: starts.slice(0, -1), lengths: starts.slice(1).map((start, i) => start - starts[i]), six }
}
