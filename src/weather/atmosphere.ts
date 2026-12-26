import * as T from 'three/webgpu'
import { PCFShadowFilter, acos, atan, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, clamp, color, cos, distance, dot, exp, float, floor, fract, hash as scatter, instanceIndex, length, max, mix, mod, normalize, normalWorldGeometry, positionLocal, positionWorld, sin, smoothstep, texture, uniform, uv, vec2, vec3, vec4 } from 'three/tsl'
import { DIM, clock, daylight, passTime, share, skylight } from './daytime.js'
import { onFell } from '../fell/fell.js'
import { graphics, toward } from '../render/graphics.js'
import { autumn, passSeason, rime, season as picked, snow, winter } from './season.js'
import { filming, onward, wind as windOn } from './timelapse.js'
import { airlight } from '../render/lights.js'
import { fineness } from '../page/phone.js'
import { air, blown, flash, flashWay, gloom, mist as haze, noiseAt, rain, sea, snowing, wet, wind as blow, indoors } from './weather.js'

// What each season's weather goes through. Clear skies are listed twice in summer, to come round twice as often.
const COLD = ['clear', 'snow', 'blizzard', 'fog'] as const, WARM = ['clear', 'breeze', 'clear', 'rain', 'storm', 'mist'] as const
type Cold = typeof COLD[number]
type Warm = typeof WARM[number]
export type Weather = Cold | Warm
type WeatherColors = { horizon: T.Color; moon: T.Color; sky: T.Color; ground: T.Color }
type WeatherScalars = {
  fog: number; sunI: number; fillI: number; snow: number; snowSize: number; fall: number; wind: number
  sway: number; cloudFloor: number; stars: number; aurora: number; cloudAlpha: number; rain: number; mist: number
  // How much of the sky heaped clouds take, 1 all of it, and how dark their bellies are.
  pile: number; gloom: number
  // The haze on the fell, where one sees 20 km in clear weather, and how thickly clouds lie below its tops.
  open: number; sea: number
}
type WeatherPreset = WeatherScalars & { horizon: number; moon: number; sky: number; ground: number }
type WeatherState = WeatherScalars & WeatherColors
// Fog densities keep the road ahead legible beyond 60 m even in the thickest states
// (at 60 m, FogExp2 .0115 retains 62% contrast and .0135 retains 52%).
const PRESETS: Record<Cold, WeatherPreset> = {
  clear:    { fog: .0046, horizon: 0x314e73, moon: 0xa4cbff, sky: 0x8bb2ff, ground: 0x7687ac, sunI: 1.18, fillI: .68, snow: 0,   snowSize: .065, fall: .9,  wind: .4,  sway: 1,   cloudFloor: .68, stars: 1.15, aurora: 1,   cloudAlpha: .55, rain: 0, mist: 0, pile: 0, gloom: 0, open: .000036, sea: 0 },
  snow:     { fog: .0062, horizon: 0x3b587c, moon: 0x9cc3ff, sky: 0x8fb3ff, ground: 0x7d8cb0, sunI: 1.12, fillI: .72, snow: .56, snowSize: .065, fall: 1.1, wind: 1.3, sway: 1,   cloudFloor: .45, stars: 1,    aurora: .52, cloudAlpha: .78, rain: 0, mist: 0, pile: 0, gloom: 0, open: .0009, sea: 0 },
  blizzard: { fog: .0115, horizon: 0x3f536e, moon: 0x8ba7cf, sky: 0x8a9eb9, ground: 0x7c8aa3, sunI: .78,  fillI: .80, snow: 1,   snowSize: .082, fall: 2.9, wind: 4.2, sway: 2.4, cloudFloor: .16, stars: 0,    aurora: 0,   cloudAlpha: .94, rain: 0, mist: 0, pile: 1, gloom: .3, open: .0062, sea: 0 },
  fog:      { fog: .0135, horizon: 0x485f7c, moon: 0x93b0d4, sky: 0x94a8c4, ground: 0x8493aa, sunI: .74,  fillI: .84, snow: 0,   snowSize: .065, fall: .9,  wind: .4,  sway: 1,   cloudFloor: .26, stars: .08,  aurora: 0,   cloudAlpha: .92, rain: 0, mist: 0, pile: 0, gloom: 0, open: .00012, sea: 1 },
}
// The same weather by day: "moon" is the sun, "sky" also the colour overhead, and "stars" how clearly the sun shows.
const DAY: Record<Cold, WeatherPreset> = {
  clear:    { ...PRESETS.clear,    fog: .0026, horizon: 0xe9e4dd, moon: 0xffc488, sky: 0x7fabda, ground: 0xd6d3d2, sunI: 5.8, fillI: .25, stars: 1,   cloudFloor: .58, cloudAlpha: .7 },
  snow:     { ...PRESETS.snow,     fog: .0046, horizon: 0xcbd3da, moon: 0xffe3c0, sky: 0x9fb2c6, ground: 0xb9c4d0, sunI: 1.5, fillI: .5, stars: .35, cloudFloor: .3, pile: .85, gloom: .1 },
  blizzard: { ...PRESETS.blizzard, fog: .0108, horizon: 0xc3cad1, moon: 0xe9edf2, sky: 0xaeb8c3, ground: 0xb4bdc8, sunI: .5,  fillI: .5 },
  fog:      { ...PRESETS.fog,      fog: .0112, horizon: 0xcdd3d7, moon: 0xfff0dc, sky: 0xb4bec8, ground: 0xb9c1c9, sunI: .7,  fillI: .5, stars: .12 },
}
const toState = (p: WeatherPreset): WeatherState => ({
  ...p, horizon: new T.Color(p.horizon), moon: new T.Color(p.moon), sky: new T.Color(p.sky), ground: new T.Color(p.ground),
})
const COLORS = ['horizon', 'moon', 'sky', 'ground'] as const
const SCALARS = (Object.keys(PRESETS.clear) as (keyof WeatherPreset)[]).filter((k): k is keyof WeatherScalars => !(COLORS as readonly string[]).includes(k))
const mixState = (a: WeatherState, b: WeatherState, k: number, out: WeatherState) => {
  for (const key of SCALARS) out[key] = a[key] + (b[key] - a[key]) * k
  for (const key of COLORS) out[key].lerpColors(a[key], b[key], k)
}
const states = (presets: Record<string, WeatherPreset>) => new Map(Object.entries(presets).map(([k, v]) => [k, toState(v)]))
const nightly = (presets: Record<string, WeatherPreset>) => {
  const all = states(presets)
  for (const state of all.values()) { state.horizon.multiplyScalar(DIM); state.fillI *= DIM; state.sunI = 0 }
  return all
}
// The evening's weathers are the day's: the clearer the sun shows through, the more in the colours of a clear evening, and the
// less, the more in the day's own ones, dimmed by `dull`.
type Dusk = { horizon: number; moon: number; sky: number; ground: number; dull: number; sunI: number }
const evening = (days: Record<string, WeatherPreset>, dusk: Dusk) => new Map(Object.entries(days).map(([kind, day]) => {
  const state = toState(day)
  for (const key of COLORS) state[key].multiply(new T.Color(dusk.dull)).lerp(new T.Color(dusk[key]), state.stars)
  // A low sun behind clouds would still glitter on wet roads and water, so there the light comes from the whole sky instead.
  state.sunI *= dusk.sunI * T.MathUtils.lerp(.03, 1, state.stars)
  state.fillI *= 1.8 - .8 * state.stars
  return [kind, state]
}))
// Night, evening and day, as in `times`.
const WINTER = [nightly(PRESETS), evening(DAY, { horizon: 0x3a4160, moon: 0xff9058, sky: 0x16264a, ground: 0x343c50, dull: 0x434b5e, sunI: .15 }), states(DAY)] as const
const summerNight = { ...PRESETS.clear, fog: .0045, horizon: 0x314969, moon: 0xabcaff, sky: 0x92b7ff, ground: 0x554966, sunI: 1.06, fillI: .64, stars: 1, aurora: 0, cloudFloor: .45, cloudAlpha: .78, pile: 0, gloom: 0 }
const NIGHTS: Record<Warm, WeatherPreset> = {
  clear:  summerNight,
  breeze: { ...summerNight, wind: 2.2, cloudFloor: .6, pile: .5, gloom: .1 },
  rain:   { ...summerNight, fog: .0068, horizon: 0x2c3b50, moon: 0x93abcf, sky: 0x7f97bd, sunI: .6, fillI: .58, stars: 0, wind: 1.4, pile: 1, gloom: .5, rain: .55 },
  storm:  { ...summerNight, fog: .0095, horizon: 0x222d3d, moon: 0x7f95b8, sky: 0x687d9f, sunI: .35, fillI: .5, stars: 0, wind: 4.2, pile: 1, gloom: 1, rain: 1 },
  mist:   { ...summerNight, fog: .0085, horizon: 0x3c5068, sunI: .85, stars: .6, wind: .15, cloudFloor: .5, mist: 1 },
}
const summerDay = { ...summerNight, fog: .0021, horizon: 0xc6dbea, moon: 0xfff1dc, sky: 0x4687d2, ground: 0x66704f, sunI: 4.5, fillI: .5, cloudFloor: .5, cloudAlpha: .8 }
const DAYS: Record<Warm, WeatherPreset> = {
  clear:  summerDay,
  breeze: { ...summerDay, sky: 0x3b7ccb, wind: 2.2, cloudFloor: .62, pile: .5, gloom: .1 },
  rain:   { ...summerDay, fog: .0052, horizon: 0xaab5bc, moon: 0xe6ecf0, sky: 0x84929f, ground: 0x59614f, sunI: .8, fillI: .7, stars: 0, wind: 1.4, pile: 1, gloom: .5, rain: .55 },
  storm:  { ...summerDay, fog: .008, horizon: 0x7c8689, moon: 0xb9c5cc, sky: 0x55626e, ground: 0x3d443a, sunI: .3, fillI: .6, stars: 0, wind: 4.2, pile: 1, gloom: 1, rain: 1 },
  mist:   { ...summerDay, fog: .008, horizon: 0xd3dade, moon: 0xfff0d6, sky: 0x9db4c6, sunI: 2.2, stars: .5, wind: .15, mist: 1 },
}
const SUMMER = [nightly(NIGHTS), evening(DAYS, { horizon: 0x6e4f48, moon: 0xff9a58, sky: 0x263858, ground: 0x2a2622, dull: 0x57545f, sunI: .28 }), states(DAYS)] as const, CLEAR_NIGHT = SUMMER[0].get('clear')!
// Autumn has the summer's kinds of weather under a low sun: golden days, and clear nights with northern lights and mist on the river.
const fall = (presets: Record<Warm, WeatherPreset>, river: number, change: Partial<WeatherPreset>) => Object.fromEntries(Object.entries(presets).map(([kind, p]) => {
  const open = kind === 'clear' || kind === 'breeze'
  return [kind, { ...p, ...open ? change : {}, sunI: p.sunI * (open ? .9 : .8), mist: kind === 'clear' ? river : p.mist }]
})) as Record<Warm, WeatherPreset>
const FALLDAYS = fall(DAYS, 0, { horizon: 0xdfe2df, moon: 0xffdfae, sky: 0x4a86cb, ground: 0x7a6a45 })
const AUTUMN = [
  nightly(fall(NIGHTS, .3, { fog: .0036, horizon: 0x24395a, moon: 0xa4c4ff, sky: 0x7fa3ee, ground: 0x4c4358, aurora: .8, cloudFloor: .62, cloudAlpha: .6 })),
  evening(FALLDAYS, { horizon: 0x704a3c, moon: 0xff8c46, sky: 0x22334f, ground: 0x2c241c, dull: 0x544f58, sunI: .26 }), states(FALLDAYS),
] as const
const YEAR = { winter: WINTER, summer: SUMMER, autumn: AUTUMN }
const MAX_FLAKES = 16000
const TRANSITION = 30
const isWeather = (s: string | null): s is Weather => s !== null && ([...COLD, ...WARM] as string[]).includes(s)

const params = new URLSearchParams(location.search)
const seedParam = params.has('seed') ? Number(params.get('seed')) : Math.floor(Math.random() * 1e9)
const weatherSeed = Number.isFinite(seedParam) ? seedParam | 0 : 1
const asked = params.get('weather') ?? localStorage.getItem('yoajo.weather') ?? 'rain'
let weatherPick = isWeather(asked) ? asked : null, weatherOverride: Weather | null = null
let weatherClock = 0, snapNext = false
// The haze that covers the edge of a short view.
let drawnIn = 0
let auroraOverride: number | null = params.has('aurora') ? T.MathUtils.clamp(Number(params.get('aurora')), 0, 1) : null
let auroraTimeOverride: number | null = params.has('auroraTime') ? Number(params.get('auroraTime')) : null

// Deterministic per-session schedule with 2.5–4 minute holds and smooth 30 s transitions.
function seeded(n: number) {
  const x = Math.sin((weatherSeed + n * 127.1) * 12.9898) * 43758.5453
  return x - Math.floor(x)
}
function weatherState(step: number): Weather {
  const kinds: readonly Weather[] = winter ? COLD : WARM
  const first = kinds[Math.floor(seeded(0) * kinds.length)]
  if (step <= 0) return first
  let prev = first
  for (let i = 1; i <= step; i++) {
    const others = kinds.filter(s => s !== prev)
    prev = others[Math.floor(seeded(i * 3 + 1) * others.length)]
  }
  return prev
}
function weatherDuration(step: number) { return 150 + seeded(step * 3 + 2) * 90 }
function sampleSchedule(t: number): { from: Weather, to: Weather, k: number } {
  let acc = 0, step = 0
  while (step < 500) {
    const dur = weatherDuration(step)
    if (t < acc + dur) {
      const local = t - acc
      const next = weatherState(step + 1)
      const k = T.MathUtils.smoothstep(local, dur - TRANSITION, dur)
      return { from: weatherState(step), to: next, k }
    }
    acc += dur; step++
  }
  return { from: 'clear', to: 'clear', k: 0 }
}

const inSeason = (kind: Weather | null) => kind && (winter ? WINTER : SUMMER)[0].has(kind) ? kind : null
/** The menu's weather: the kinds this season has, the one the player holds (null while it changes by itself) and its setter. */
export const weatherKinds = () => [...new Set<Weather>(winter ? COLD : WARM)]
export const pickedWeather = () => inSeason(weatherPick)
/** The kind that there is now, or that it is changing to, also while it changes by itself. */
export function weatherNow() {
  const { from, to, k } = sampleSchedule(weatherClock)
  return inSeason(weatherOverride) ?? pickedWeather() ?? (k < .5 ? from : to)
}
export function pickWeather(kind: Weather | null) {
  weatherPick = kind
  snapNext = true
  localStorage.setItem('yoajo.weather', kind ?? '')
}
// Force weather or aurora state over the player's pick (pass null to give it back).
export function setWeather(state: Weather | null, instant = true) {
  weatherOverride = state
  if (instant) snapNext = true
}
export function setAurora(strength: number | null, at?: number) {
  auroraOverride = strength === null ? null : T.MathUtils.clamp(strength, 0, 1)
  auroraTimeOverride = at ?? null
}

// Smooth automatic envelope: spends tens of seconds strong, faint, and absent.
function auroraEnvelope(t: number) {
  const wave = Math.sin(t * .047) * .48 + Math.sin(t * .023 + 1.4) * .36 + Math.sin(t * .071 + 3.1) * .22
  return T.MathUtils.smoothstep(wave, -.18, .72)
}

// The way of the sun or the moon by the clock, through places in the sky and the compass bearings in degrees where it rises and sets.
function path(...stops: [at: number, place: T.Vector3 | number][]) {
  const out = new T.Vector3(), points = stops.map(([at, place]) => {
    if (typeof place === 'number') return { at, bearing: T.MathUtils.degToRad(place), height: -.07, away: 140 }
    const away = place.length()
    return { at, bearing: (Math.atan2(place.x, -place.z) + 2 * Math.PI) % (2 * Math.PI), height: Math.asin(place.y / away), away }
  })
  return (clock: number) => {
    const n = points.slice(1, -1).filter(p => p.at < clock).length, a = points[n], b = points[n + 1], k = T.MathUtils.clamp((clock - a.at) / (b.at - a.at), 0, 1), { lerp } = T.MathUtils
    const bearing = lerp(a.bearing, b.bearing, k), height = lerp(a.height, b.height, k), away = lerp(a.away, b.away, k)
    return out.set(Math.sin(bearing) * Math.cos(height), Math.sin(height), -Math.cos(bearing) * Math.cos(height)).multiplyScalar(away)
  }
}

// Shared weather wind speed uniform (bleeds along +X) for chimney smoke drift.
export const windSpeed = uniform(.4)

// The same sky supplies the distant background and the car's reflection probe.
export async function atmosphere(scene: T.Scene, renderer: T.WebGPURenderer) {
  // Towards the moon at night, and towards the sun by day: low in the south-west in winter, high in the south-east in summer.
  // In the evening it is down in the north-west in summer, and just above the horizon in winter. In autumn it goes in between.
  // On film they rise, cross the sky and set on their way from one place to the next.
  const moonPath = path([-.5, 130], [0, new T.Vector3(-82, 29, 50)], [.25, 285])
  const sunPath = { winter: path([.3, 150], [1, new T.Vector3(-58, 29, 77)], [2, new T.Vector3(-103, 13, 137)], [2.35, 228]), summer: path([.3, 40], [1, new T.Vector3(45, 70, 56)], [2, new T.Vector3(-124, 26, -114)], [2.35, 335]), autumn: path([.3, 92], [1, new T.Vector3(-38, 40, 78)], [2, new T.Vector3(-150, 24, 22)], [2.35, 280]) }
  const moonAt = moonPath(0), sunny = new T.Vector3(), offset = moonAt.clone(), sunWay = uniform(new T.Vector3()), moonWay = uniform(moonAt.clone().normalize())
  const auroraTint = { sky: new T.Color(0x6ad6a6), ground: new T.Color(0x679e8d) }
  const fog = new T.FogExp2(CLEAR_NIGHT.horizon.clone(), .0045)
  scene.fog = fog

  const drift = uniform(0), auroraTime = uniform(0), auroraLevel = uniform(0)
  const cloudFloor = uniform(.45), cloudAlpha = uniform(.78), starVis = uniform(1)
  const d = normalize(positionLocal)
  const h = max(0, d.y)
  const clear = smoothstep(.015, .22, h)
  const skyHorizon = uniform(CLEAR_NIGHT.horizon.clone())
  const gradient = mix(mix(vec3(.001, .002, .013), vec3(.009, .027, .093), exp(h.mul(-4))).mul(DIM), skyHorizon, exp(h.mul(-16)))

  // The stars wheel round from one night to the next.
  const round = uniform(0), s = sin(round), c = cos(round)
  const cell = vec3(d.x.mul(c).sub(d.z.mul(s)), d.y, d.x.mul(s).add(d.z.mul(c))).mul(104)
  const hash = fract(floor(cell).mul(vec3(.1031, .1030, .0973)))
  const seed = hash.add(dot(hash, hash.yzx.add(33.33)))
  const star = fract(seed.x.add(seed.y).mul(seed.z))
  const r = fract(cell).sub(.5)
  const stars = clear.mul(exp(dot(r, r).mul(-125))).mul(smoothstep(.964, 1, star)).mul(vec3(.59, .77, 1)).mul(starVis)

  // Northern lights: folded curtains anchored along the northern arc with sharp lower edges,
  // perspective-converging vertical rays fading upward, and a subtle violet upper fringe.
  // Evaluated behind clouds and added onto stars so stars stay visible through the glow.
  const north = smoothstep(.22, -.28, d.z)
  const az = d.x.div(max(.28, d.z.negate()))
  const ax = d.x
  const curtain = (baseEl: number, rayH: number, freq: number, speed: number, phase: number, gain: number) => {
    const ripple = noiseAt(vec2(ax.mul(1.25).add(auroraTime.mul(speed * .32)).add(phase), auroraTime.mul(.015).add(phase)))
    const wave = sin(ax.mul(freq).add(auroraTime.mul(speed)).add(phase)).mul(.038)
      .add(sin(ax.mul(freq * 1.9).sub(auroraTime.mul(speed * 1.35)).add(phase * 1.7)).mul(.016))
      .add(ripple.sub(.5).mul(.032))
    const edgeEl = float(baseEl).add(wave).sub(ax.mul(ax).mul(.11))
    const rel = h.sub(edgeEl)
    const r1 = noiseAt(vec2(az.mul(8.5).add(auroraTime.mul(speed * 1.25)).add(phase), auroraTime.mul(.018).add(phase * .7)))
    const r2 = noiseAt(vec2(az.mul(18.5).sub(auroraTime.mul(speed * 1.85)).add(phase * 2.3), phase * 1.3))
    const r3 = noiseAt(vec2(az.mul(36.0).add(auroraTime.mul(speed * 2.5)), auroraTime.mul(.035).add(phase)))
    const pillar = r1.mul(.44).add(r2.mul(.36)).add(r3.mul(.2))
    // High-contrast vertical ray shafts separated by darker gaps, stretching upward to varied heights.
    const rays = smoothstep(.28, .76, pillar).mul(1.75).add(.14)
    const tall = float(rayH).mul(r1.mul(.95).add(r2.mul(.45)).add(.4))
    const v = clamp(rel.div(tall), 0, 2)
    // Sharp cutoff at the bottom edge (~100 km altitude), bright lower lip, long upward decay.
    const bottom = smoothstep(0, .014, rel)
    const lip = exp(max(0, rel).mul(-32)).mul(.62)
    const body = bottom.mul(exp(v.mul(-1.9)).add(lip))
    const violet = smoothstep(.24, .58, v).mul(exp(v.sub(.6).mul(v.sub(.6)).mul(-5.2)))
    const gust = smoothstep(.2, .8, noiseAt(vec2(ax.mul(.9).sub(auroraTime.mul(speed * .5)).add(phase), phase * 2.1))).mul(.78).add(.3)
    const sheen = mix(vec3(.1, .96, .48), vec3(.52, .16, .84), violet.mul(.65))
    const baseHue = mix(sheen, vec3(.38, 1, .44), exp(max(0, rel).mul(-36)).mul(.5))
    const glow = baseHue.mul(body).add(vec3(.5, .14, .82).mul(violet.mul(bottom).mul(.12)))
    return glow.mul(rays.mul(gust).mul(gain))
  }
  const auroraRaw = curtain(.125, .17, 2.3, .052, .4, .78)
    .add(curtain(.168, .21, 3.1, -.044, 2.9, .6))
    .add(curtain(.215, .19, 1.9, .038, 5.4, .44))
  const aurora = auroraRaw.mul(north).mul(smoothstep(.045, .12, h)).mul(snow.max(autumn)).mul(auroraLevel).mul(.56)

  const flow = d.xz.div(h.add(.09)).mul(vec2(1.7, 4.1)).sub(vec2(drift, 0))
  const p = flow.add(vec2(0, noiseAt(flow.mul(.56)).mul(1.6)))
  const mist = noiseAt(p).mul(.48).add(noiseAt(p.mul(2.15)).mul(.28)).add(noiseAt(p.mul(4.6)).mul(.16)).add(noiseAt(p.mul(10.2)).mul(.08))
  const veil = smoothstep(cloudFloor, cloudFloor.add(.39), mist).mul(smoothstep(.01, .14, h))
  const cloud = vec3(.032, .054, .107).mul(DIM)

  const zenith = uniform(new T.Color()), sunTint = uniform(new T.Color())
  // The reflection probe sees the ground below the horizon, where the sky itself must meet the fog.
  const groundTint = uniform(new T.Color()), probing = uniform(0)
  const toSun = length(d.sub(sunWay))
  // In the evening the sky glows all along the horizon on the sun's side.
  const dusk = uniform(0), ember = dusk.mul(exp(h.mul(-9))).mul(dot(d.xz, sunWay.xz).mul(.5).add(.5).pow(4)).mul(.6)
  const glare = sunTint.mul(exp(toSun.mul(-60)).mul(1.6).add(exp(toSun.mul(-6)).mul(.34)).add(smoothstep(.026, .02, toSun).mul(starVis).mul(3)).add(ember)).mul(starVis)
  const blue = mix(zenith, skyHorizon, exp(h.mul(-5.5))).add(glare)
  // What the light makes of a cloud: white by day, and in the evening the colour of the low sun.
  const lightest = mix(vec3(1), mix(skyHorizon, sunTint, .4), dusk.mul(.95))
  const puff = mix(skyHorizon, lightest, .55).mul(mix(1, .86, veil)).add(sunTint.mul(starVis).mul(exp(toSun.mul(-4)).mul(.3)))
  const daySky = mix(blue, puff, veil.mul(cloudAlpha))

  // Heaped clouds, over the streaks: a few white ones in a breeze, and closed into a dark, lumpy ceiling in rain and storm.
  // `pile` lowers the level they show above, so that they gather and merge as the weather turns.
  const pile = uniform(0), dark = gloom
  const spread = d.xz.div(h.add(.16)).mul(1.7).sub(vec2(drift.mul(1.6), 0))
  const bend = noiseAt(spread.mul(.55).add(37))
  const lump = spread.add(vec2(bend.mul(.8), bend.mul(1.2)))
  const broad = (at: T.Node<'vec2'>) => noiseAt(at).mul(.6).add(noiseAt(at.mul(2.1).add(5)).mul(.4))
  const body = broad(lump), heap = body.mul(.68).add(noiseAt(lump.mul(4.7).add(vec2(0, drift))).mul(.2)).add(noiseAt(lump.mul(10.3)).mul(.12))
  const level = mix(.95, .02, pile), heaped = smoothstep(level, level.add(.11), heap).mul(smoothstep(.0, .09, h)).mul(smoothstep(0, .05, pile))
  // Brighter where the cloud thins out towards the light, darker under its thick middle.
  const lightAt = mix(moonWay.xz.mul(1.047), sunWay.xz, daylight)
  const facing = clamp(body.sub(broad(lump.add(lightAt.mul(.35)))).mul(2.6), -.5, .5)
  const thick = smoothstep(level.add(.06), level.add(mix(.42, .75, pile)), heap)
  const crown = mix(mix(skyHorizon, vec3(.03, .045, .08).mul(DIM), .45), mix(skyHorizon, lightest, dark.mul(-1.6).add(.8).max(0)), daylight)
  const belly = mix(skyHorizon.mul(mix(.5, .2, dark)), mix(zenith, skyHorizon, mix(.85, .1, dark)).mul(mix(.7, .42, dark)), daylight)
  const underside = mix(crown, belly, clamp(thick.mul(mix(.75, 1, pile)).sub(facing.mul(mix(1.3, .5, dark))), 0, 1))
  // Under a closed ceiling the far edge of the sky stays light.
  const ceiling = mix(underside, skyHorizon, exp(h.mul(-11)).mul(pile))
  // Lightning lights the clouds from inside, most where it strikes.
  const lit = vec3(.6, .7, 1).mul(flash).mul(exp(length(d.sub(flashWay)).mul(-2.4)).mul(1.1).add(.06)).mul(heap.mul(1.5).add(.1)).mul(smoothstep(0, .12, h))

  // A rainbow stands opposite the sun. The summer sun is too high for one, so its centre is raised.
  const bow = uniform(0), bowWay = uniform(new T.Vector3(0, 0, 1))
  const hue = acos(clamp(dot(d, bowWay), -1, 1)).sub(.7).div(.052)
  const ringOf = (at: number) => exp(hue.sub(at).mul(hue.sub(at)).mul(-16))
  const rainbow = vec3(ringOf(.85).add(ringOf(-.02).mul(.3)), ringOf(.52).mul(.85), ringOf(.18)).mul(.2).add(smoothstep(.1, -.6, hue).mul(.035)).mul(bow).mul(smoothstep(.01, .1, h))

  const material = new T.MeshBasicNodeMaterial({ side: T.BackSide, depthWrite: false, fog: false })
  const open = mix(mix(gradient.add(stars).add(aurora), cloud, veil.mul(cloudAlpha)), daySky, daylight)
  // Fog and mist hide the sky as they do the land, the more of it the lower one looks.
  const smother = uniform(0), shut = exp(smother.negate().div(h.add(.015))).oneMinus()
  material.colorNode = mix(mix(mix(open, ceiling, heaped), skyHorizon, shut).add(lit).add(rainbow), groundTint, smoothstep(.02, -.06, d.y).mul(probing).mul(daylight))
  // Rotate the cube with the camera but never translate it, and pin it to the far plane.
  const onScreen = cameraProjectionMatrix.mul(vec4(cameraViewMatrix.mul(vec4(positionLocal, 0)).xyz, 1))
  material.vertexNode = renderer.reversedDepthBuffer ? onScreen.mul(vec4(1, 1, 0, 1)) : onScreen.xyww
  const sky = new T.Mesh(new T.BoxGeometry(2, 2, 2), material)
  sky.frustumCulled = false
  sky.renderOrder = 10000
  const probe = new T.Scene()
  probe.add(new T.Mesh(sky.geometry, material))
  probe.children[0].frustumCulled = false
  const pmrem = new T.PMREMGenerator(renderer)
  const reflection = pmrem.fromScene(probe, 0, .1, 10, { size: 128 })
  scene.environment = reflection.texture
  scene.add(sky)

  const sun = new T.DirectionalLight(0xabcaff, 1.06)
  sun.position.copy(offset)
  sun.castShadow = true
  sun.shadow.mapSize.setScalar(2048 * fineness)
  Object.assign(sun.shadow.camera, { near: 1, far: 300 })
  sun.shadow.normalBias = .035
  sun.shadow.bias = -.00022
  // three.js takes what lies beyond the depth of the shadows for shaded, as the far side of a valley.
  const soft = PCFShadowFilter as unknown as (at: { shadowCoord: T.Node<'vec3'> }) => T.Node<'float'>
  Object.assign(sun.shadow, { filterNode: (at: Parameters<typeof soft>[0]) => at.shadowCoord.z.lessThan(0).select(float(1), soft(at)) })
  // On a breezy day the shadows of the clouds slide over the land, some 150 m across.
  const sunlight = uniform(new T.Color()), dapple = uniform(0)
  const shaded = smoothstep(.42, .62, noiseAt(positionWorld.xz.sub(vec2(blown.mul(.9), 0)).div(150))).mul(dapple).oneMinus()
  // Where the shadows of a low sun end, the bare light on the ground beyond would show as an edge, so it is dimmed to what is left between shadows.
  const beyond = smoothstep(30, 75, distance(positionWorld.xz, cameraPosition.xz)).mul(normalWorldGeometry.y.max(0)).mul(dusk).mul(daylight).mul(.7).oneMinus()
  Object.assign(sun, { colorNode: sunlight.mul(shaded).mul(beyond) })
  const fill = new T.HemisphereLight(0x92b7ff, 0x554966, .64)
  scene.add(sun, sun.target, fill)

  // Falling snow: fixed GPU pool driven purely by uniforms (no reallocation, no per-frame uploads).
  // Inactive flakes collapse to scale 0; phase uniforms integrate smoothly so speed changes never jump.
  const snowDensity = uniform(.56), snowSize = uniform(.065), snowAlpha = uniform(1)
  const snowDrop = uniform(0), snowWind = uniform(0), snowSway = uniform(0), rushing = uniform(new T.Vector3())
  const flakes = new T.SpriteNodeMaterial({ transparent: true, depthWrite: false })
  const box = vec3(54, 26, 54), flake = vec3(scatter(instanceIndex), scatter(instanceIndex.add(65537)), scatter(instanceIndex.add(131071)))
  const sway = snowSway.mul(flake.y.mul(.6).add(.5)).add(flake.x.mul(6.28))
  const fall = vec3(sin(sway).mul(.5).add(snowWind.mul(flake.y.mul(.35).add(.85))), snowDrop.mul(flake.z.mul(.5).add(.9)).negate(), cos(sway).mul(.5))
  const beside = mod(flake.mul(box).add(fall).sub(cameraPosition), box).sub(box.mul(.5)), flakeAt = beside.add(cameraPosition)
  flakes.positionNode = flakeAt
  // A flake smears along its way across the picture while the shutter is open. `rushing` is how the air moves past the camera.
  const seen = cameraViewMatrix.mul(vec4(beside, 0)).xyz, past = cameraViewMatrix.mul(vec4(rushing, 0)).xyz
  const smear = past.xy.sub(seen.xy.mul(past.z).div(seen.z.min(-.5))).mul(.014)
  const active = float(instanceIndex).lessThan(snowDensity.mul(MAX_FLAKES)).select(1, 0)
  // Mostly small ones, and now and then a big clump.
  const grain = snowSize.mul(flake.x.mul(flake.x).mul(flake.x).mul(1.1).add(.5)).mul(active), long = length(smear).min(.9)
  flakes.scaleNode = vec2(grain.add(long.mul(active)), grain)
  flakes.rotationNode = atan(smear.y, smear.x)
  const away = length(beside)
  const light = airlight(flakeAt)
  flakes.colorNode = light
  flakes.opacityNode = smoothstep(.5, .08, length(uv().sub(.5))).mul(snowAlpha).mul(grain.div(grain.add(long)).pow(.6)).mul(smoothstep(mix(.5, 1.3, indoors), 2.4, away)).mul(smoothstep(27, 20, away)).mul(light.g.mul(5).min(1))
  const snowfall = new T.Sprite(flakes)
  snowfall.count = MAX_FLAKES
  snowfall.frustumCulled = false
  scene.add(snowfall)

  // The weather as it is now, at each time of day.
  const cur = [toState(PRESETS.snow), toState(PRESETS.snow), toState(PRESETS.snow)]
  let season = picked, filmed = false
  snapNext = true
  const target = toState(PRESETS.snow), now = toState(PRESETS.snow), bright = toState(PRESETS.snow)
  let mirrored = 0
  // Redraws what the world reflects when the light has changed enough to notice, into the same texture so no shader
  // changes. At night it is always the summer sky the game started with.
  function mirror(k: number) {
    const look = k && k * (1 + snow.value + .5 * autumn.value + now.sky.r + now.sky.b + now.sunI + now.cloudAlpha - now.gloom)
    if (Math.abs(look - mirrored) < (share.evening % 1 || k % 1 ? .4 : .05) && (k || !mirrored)) return
    mirrored = look
    const drifted = drift.value, flashed = flash.value
    flash.value = bow.value = 0
    if (!k) drift.value = 0
    show(k ? now : CLEAR_NIGHT)
    auroraLevel.value = 0; probing.value = 1
    groundTint.value.copy(now.ground).multiplyScalar(.45 + .3 * snow.value)
    pmrem.fromScene(probe, 0, .1, 10, { size: 128, renderTarget: reflection })
    probing.value = 0; drift.value = drifted; flash.value = flashed
  }
  function show(state: WeatherState) {
    cloudFloor.value = state.cloudFloor
    cloudAlpha.value = state.cloudAlpha
    starVis.value = state.stars
    pile.value = state.pile
    gloom.value = state.gloom
    skyHorizon.value.copy(state.horizon)
    smother.value = Math.max(0, state.fog - .006) * 90 + state.mist * .1
  }
  const FLASH = new T.Color(.55, .66, 1), NIGHT_AIR = new T.Color(.2, .25, .37).multiplyScalar(DIM), DAY_AIR = new T.Color(.76, .81, .89)
  const eye = new T.Vector3(), pace = new T.Vector3()
  let drop = 0, wind = 0, swayT = 0
  function update(camera: T.Camera, dt: number) {
    const film = filming()
    windOn(dt); passSeason(); passTime(dt)
    const k = daylight.value
    weatherClock += dt
    drift.value += dt * (film ? 12 : 1) * (.009 + Math.max(0, now.wind - .4) * .0035)
    // A film that was cut short leaves the weather on its way.
    snapNext = !film && (snapNext || filmed || season !== picked)
    season = picked; filmed = film
    const forced = inSeason(weatherOverride) ?? pickedWeather()
    const { from, to, k: along } = forced ? { from: forced, to: forced, k: 0 } : sampleSchedule(weatherClock)
    YEAR[picked].forEach((states, i) => {
      mixState(states.get(from)!, states.get(to)!, along, target)
      mixState(cur[i], target, snapNext ? 1 : film ? onward(0, 1) : 1 - Math.exp(-dt * (3 / TRANSITION)), cur[i])
    })
    if (snapNext) wet.value = cur[0].rain
    snapNext = false
    const dark = cur[0]
    // How low the sun of the evening or the day is. At night it stays where it was.
    if (k) dusk.value = share.evening / k
    sunny.lerpVectors(sunPath.summer(clock), sunPath.winter(clock), snow.value).lerp(sunPath.autumn(clock), autumn.value)
    rime.value = .5 * autumn.value * share.night * T.MathUtils.smoothstep(now.stars, .7, 1) * (1 - T.MathUtils.smoothstep(wet.value, 0, .2))
    moonAt.copy(moonPath(clock > 2.4 ? clock - 3 : clock)); moonWay.value.copy(moonAt).normalize()
    round.value = clock * Math.PI * 2 / 3
    mixState(cur[2], cur[1], dusk.value, bright)
    mixState(dark, bright, k, now)
    zenith.value.copy(bright.sky)
    sunTint.value.copy(bright.moon)
    sunWay.value.copy(sunny).normalize()
    bowWay.value.set(-sunny.x, -Math.hypot(sunny.x, sunny.z) * .38, -sunny.z).normalize()
    mirror(k)
    // It shows while the land is still wet and the sun is out again.
    bow.value = (1 - snow.value) * k * T.MathUtils.smoothstep(wet.value, .5, .9) * T.MathUtils.smoothstep(now.stars, .3, .9) * (1 - T.MathUtils.smoothstep(now.rain, .02, .2))
    const flashing = flash.value
    now.horizon.lerp(FLASH, flashing * .16)
    show(now)
    const at = auroraTimeOverride ?? weatherClock
    auroraTime.value = at
    const strength = (auroraOverride ?? auroraEnvelope(at)) * now.aurora
    auroraLevel.value = strength
    fog.color.copy(now.horizon)
    // Bad weather lies low: from up in the air the land shows through it.
    const { x, y, z } = camera.position
    drawnIn = toward(drawnIn, { near: .0075, short: .0065, full: 0 }[graphics.view], .00005)
    // The light goes on casting shadows, unseen: one that casts none would recompile every material.
    sun.shadow.intensity = toward(sun.shadow.intensity, +(graphics.shadows === 'on'), .03)
    fog.density = onFell(x, z) ? now.open : Math.max(drawnIn, T.MathUtils.lerp(now.fog, Math.min(now.fog, .003), .8 * T.MathUtils.smoothstep(y, 50, 140)))
    sea.value = now.sea
    // One light is moon and sun. It is dark while neither is up.
    const risen = clock > .27 && clock < 2.4, lamp = risen ? bright : dark
    offset.copy(risen ? sunny : moonAt)
    const up = T.MathUtils.smoothstep(offset.y / offset.length(), 0, .07)
    // Daylight shows from further off where the shadows end. A low sun sees the land from the side, so its picture is wide and low.
    const reach = risen ? 64 : 42, tall = risen ? reach - 32 * dusk.value : reach
    // On the fell the land climbs and falls out of the usual depth, and all that lies beyond it would be in shadow.
    const near = onFell(x, z) ? -400 : 1
    if (sun.shadow.camera.right !== reach || sun.shadow.camera.top !== tall || sun.shadow.camera.near !== near) {
      Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: tall, bottom: -reach, near, far: 301 - near })
      sun.shadow.bias = -.0645 / (301 - 2 * near)
      sun.shadow.camera.updateProjectionMatrix()
    }
    sunlight.value.copy(lamp.moon).multiplyScalar(lamp.sunI * up)
    // The nights' moon gives no light, so there is nothing for shadows to take away.
    sun.shadow.autoUpdate = sun.shadow.intensity > 0 && lamp.sunI * up > 0
    // Only separate clouds cast shadows one can tell apart.
    dapple.value = .72 * (1 - snow.value) * k * T.MathUtils.smoothstep(now.pile, .1, .5) * (1 - T.MathUtils.smoothstep(now.pile, .55, .85))
    fill.color.copy(now.sky)
    fill.groundColor.copy(now.ground)
    if (strength > 0) {
      fill.color.lerp(auroraTint.sky, strength * .16)
      fill.groundColor.lerp(auroraTint.ground, strength * .1)
    }
    fill.color.lerp(FLASH, flashing * .6)
    fill.intensity = now.fillI + flashing * (1.5 - .5 * k)
    air.value.lerpColors(NIGHT_AIR, DAY_AIR, k).multiplyScalar((1 - .4 * now.gloom * k) * (1 - .6 * share.evening)).lerp(FLASH, flashing * .5)
    skylight.value.lerpColors(bright.horizon, bright.sky, .4).multiplyScalar(.6 * k)
    drop += dt * now.fall
    wind += dt * now.wind * 1.7
    if (dt) pace.subVectors(camera.position, eye).divideScalar(dt)
    eye.copy(camera.position)
    // A jump of the camera is no speed.
    if (pace.length() > 90) pace.set(0, 0, 0)
    rushing.value.lerp(pace.set(now.wind * 1.7 - pace.x, -now.fall - pace.y, -pace.z), 1 - Math.exp(-dt * 12))
    swayT += dt * now.sway
    snowDrop.value = drop
    snowWind.value = wind
    windSpeed.value = now.wind
    blow.value = Math.min(1, .12 + now.wind * .2)
    blown.value += dt * (4 + 12 * blow.value)
    rain.value = now.rain
    snowing.value = now.snow
    haze.value = now.mist
    // Everything is soaked in half a minute and dries in three.
    if (film) wet.value = onward(wet.value, target.rain)
    else wet.value = T.MathUtils.clamp(wet.value + dt * (now.rain > .05 ? now.rain / 30 : -1 / 180), 0, 1)
    snowSway.value = swayT
    snowDensity.value = now.snow
    snowSize.value = now.snowSize
    snowAlpha.value = T.MathUtils.smoothstep(now.snow, 0, .08)
    snowfall.visible = now.snow > .003
  }
  return { sun, offset, update }
}
