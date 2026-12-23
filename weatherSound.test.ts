import { expect, test, vi } from 'vitest'
import { createWeatherSound, mix, type Air } from './weatherSound.js'

const calm: Air = { rain: 0, wet: 0, wind: .2, x: 0, z: 0, height: 0, roof: false, tyres: 0, paved: 1, night: 1 }

test('calm weather has only birds, and rain and wind silence them', () => {
  const { 'night-birds': birds, ...rest } = mix(calm, 1)
  expect(birds).toBeGreaterThan(0)
  for (const level of Object.values(rest)) expect(level).toBe(0)
  expect(mix({ ...calm, rain: .3 }, 1)['night-birds']).toBe(0)
  expect(mix({ ...calm, wind: .56 }, 1)['night-birds']).toBe(0)
})

test('a downpour and a storm each leave one loop, and the roof drums only inside', () => {
  const storm = mix({ ...calm, rain: 1, wind: .96 }, 1)
  expect(storm.drizzle).toBeCloseTo(0)
  expect(storm.breeze).toBeCloseTo(0)
  expect(storm['rain-roof']).toBe(0)
  expect(mix({ ...calm, rain: 1, roof: true }, 1)['rain-roof']).toBeGreaterThan(0)
})

test('thunder follows its lightning at the speed of sound', async () => {
  const rate = 44100, audio = new OfflineAudioContext(2, 4 * rate, rate), take = audio.createBuffer(1, rate, rate)
  take.getChannelData(0).forEach((_, i, data) => data[i] = Math.sin(i / 20))
  audio.decodeAudioData = async () => take
  vi.stubGlobal('fetch', async () => new Response(''))
  const sound = createWeatherSound(audio, audio.destination)
  // High in the air no bird is heard.
  sound.update({ ...calm, height: 200 })
  sound.thunder(680)
  await new Promise(done => setTimeout(done, 100))
  const out = (await audio.startRendering()).getChannelData(0)
  vi.unstubAllGlobals()
  const loudest = (from: number, to: number) => Math.max(...out.slice(from * rate, to * rate).map(Math.abs))
  expect(loudest(0, 1.95)).toBeLessThan(.001)
  expect(loudest(2, 2.5)).toBeGreaterThan(.02)
})
