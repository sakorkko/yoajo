import { expect, test, vi } from 'vitest'
import { createSamples, seamless, skidMix } from './samples.js'

test('seamless trims padding, levels the take and wraps without a jump', () => {
  const take = (n: number, hz: number, amp: number) => {
    const c = new Float32Array(n + 200)
    for (let i = 0; i < n; i++) c[100 + i] = amp * Math.cos(i * hz)
    return [c, c.slice()]
  }
  const [left] = seamless(take(4000, .05, .5), 100)
  expect(left.length).toBe(4000 - 100)
  const rms = Math.sqrt(left.reduce((s, v) => s + v * v, 0) / left.length)
  expect(rms).toBeCloseTo(.1, 1)
  // Every step, the wrap included, stays within what the sine itself moves per sample, up to √2 louder mid-crossfade.
  let jump = 0
  for (let i = 0; i < left.length; i++) jump = Math.max(jump, Math.abs(left[(i + 1) % left.length] - left[i]))
  expect(jump).toBeLessThan(.2 * .05)
})

test('tyres skid by surface, only past ordinary cornering or on the handbrake', () => {
  expect(skidMix('road', 'asphalt', false, .19, 20, false).skid).toBe(0)
  expect(skidMix('road', 'asphalt', false, .4, 20, false)).toEqual({ sound: 'skid-corner', skid: expect.closeTo(.667, 2) })
  expect(skidMix('road', 'asphalt', false, 0, 20, true).skid).toBeGreaterThan(.4)
  expect(skidMix('road', 'asphalt', false, .6, 0, true).skid).toBe(0)
  expect(skidMix('road', 'asphalt', false, .6, 5, false).skid).toBe(0)
  expect(skidMix('road', 'asphalt', false, 0, 3, true).skid).toBe(0)
  expect(skidMix('ice', undefined, true, .5, 20, false).sound).toBe('skid-ice')
  expect(skidMix('grass', undefined, true, .5, 20, false).sound).toBe('skid-snow')
  expect(skidMix('road', 'gravel', false, .5, 20, false).sound).toBe('skid-gravel')
})

test('a teleport in the middle of a slide cuts its sound', async () => {
  const rate = 48000, audio = new OfflineAudioContext(1, 1.4 * rate, rate), take = audio.createBuffer(1, rate, rate)
  take.getChannelData(0).forEach((_, i, data) => data[i] = Math.sin(i))
  audio.decodeAudioData = async () => take
  // The helicopter's engine is a recording, so with only the skid to load there is nothing else to hear.
  vi.stubGlobal('fetch', async (url: string) => { if (!url.includes('skid-corner')) throw 0; return new Response('') })
  const sounds = createSamples(audio), step = (skid: number) => sounds.update({
    rpm: 0, speed: 20, throttle: false, slip: 0, gear: 1, muted: false, vehicle: 'heli', surface: 'road', winter: false,
    cues: { x: 0, z: 0, angle: 0, bank: 0, deer: [], tyres: true, skid, hand: false, worn: false, wet: 0, deck: false, roof: false },
  })
  step(.6)
  // Frames of a fast display, the first of them at once.
  for (let i = 1; i < 190; i++) audio.suspend(i / 144).then(() => {
    if (i === 144) sounds.silence()
    step(i < 144 ? .6 : 0)
    audio.resume()
  })
  await new Promise(done => setTimeout(done))
  const out = (await audio.startRendering()).getChannelData(0)
  vi.unstubAllGlobals()
  const loudest = (from: number, to: number) => Math.max(...out.slice(from * rate, to * rate).map(Math.abs))
  expect(loudest(.7, .95)).toBeGreaterThan(.001)
  expect(loudest(1.04, 1.3)).toBeLessThan(.01 * loudest(.7, .95))
})
