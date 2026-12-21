import * as T from 'three/webgpu'
import { cameraPosition, cameraProjectionMatrix, cameraViewMatrix, clamp, color, cos, dot, exp, float, floor, fract, fwidth, hash as scatter, instanceIndex, length, max, mix, mod, normalize, positionLocal, sin, smoothstep, texture, uniform, uv, vec2, vec3, vec4 } from 'three/tsl'
import { only, snow, winter } from './season.js'

export type Weather = 'clear' | 'snow' | 'blizzard' | 'fog'
type WeatherColors = { horizon: T.Color; moon: T.Color; sky: T.Color; ground: T.Color }
type WeatherScalars = {
  fog: number; sunI: number; fillI: number; snow: number; snowSize: number; fall: number; wind: number
  sway: number; cloudFloor: number; stars: number; aurora: number; cloudAlpha: number
}
type WeatherPreset = WeatherScalars & { horizon: number; moon: number; sky: number; ground: number }
type WeatherState = WeatherScalars & WeatherColors
// Fog densities keep the road ahead legible beyond 60 m even in the thickest states
// (at 60 m, FogExp2 .0115 retains 62% contrast and .0135 retains 52%).
const PRESETS: Record<Weather, WeatherPreset> = {
  clear:    { fog: .0046, horizon: 0x314e73, moon: 0xa4cbff, sky: 0x8bb2ff, ground: 0x7687ac, sunI: 1.18, fillI: .68, snow: 0,   snowSize: .065, fall: .9,  wind: .4,  sway: 1,   cloudFloor: .68, stars: 1.15, aurora: 1,   cloudAlpha: .55 },
  snow:     { fog: .0062, horizon: 0x3b587c, moon: 0x9cc3ff, sky: 0x8fb3ff, ground: 0x7d8cb0, sunI: 1.12, fillI: .72, snow: .56, snowSize: .065, fall: 1.1, wind: .4,  sway: 1,   cloudFloor: .45, stars: 1,    aurora: .52, cloudAlpha: .78 },
  blizzard: { fog: .0115, horizon: 0x3f536e, moon: 0x8ba7cf, sky: 0x8a9eb9, ground: 0x7c8aa3, sunI: .78,  fillI: .80, snow: 1,   snowSize: .082, fall: 2.9, wind: 4.2, sway: 2.4, cloudFloor: .16, stars: 0,    aurora: 0,   cloudAlpha: .94 },
  fog:      { fog: .0135, horizon: 0x485f7c, moon: 0x93b0d4, sky: 0x94a8c4, ground: 0x8493aa, sunI: .74,  fillI: .84, snow: 0,   snowSize: .065, fall: .9,  wind: .4,  sway: 1,   cloudFloor: .26, stars: .08,  aurora: 0,   cloudAlpha: .92 },
}
const toState = (p: WeatherPreset): WeatherState => ({
  ...p, horizon: new T.Color(p.horizon), moon: new T.Color(p.moon), sky: new T.Color(p.sky), ground: new T.Color(p.ground),
})
const copyState = (from: WeatherState, to: WeatherState) => {
  to.fog = from.fog; to.sunI = from.sunI; to.fillI = from.fillI
  to.snow = from.snow; to.snowSize = from.snowSize; to.fall = from.fall
  to.wind = from.wind; to.sway = from.sway
  to.cloudFloor = from.cloudFloor; to.stars = from.stars
  to.aurora = from.aurora; to.cloudAlpha = from.cloudAlpha
  to.horizon.copy(from.horizon); to.moon.copy(from.moon); to.sky.copy(from.sky); to.ground.copy(from.ground)
}
const PRESET_STATES = Object.fromEntries((Object.entries(PRESETS) as [Weather, WeatherPreset][]).map(([k, v]) => [k, toState(v)])) as Record<Weather, WeatherState>
const STATES: Weather[] = ['clear', 'snow', 'blizzard', 'fog']
const MAX_FLAKES = 16000
const TRANSITION = 30
const isWeather = (s: string | null): s is Weather => s !== null && (STATES as string[]).includes(s)

const params = new URLSearchParams(location.search)
const seedParam = params.has('seed') ? Number(params.get('seed')) : Math.floor(Math.random() * 1e9)
const weatherSeed = Number.isFinite(seedParam) ? seedParam | 0 : 1
let weatherOverride: Weather | null = isWeather(params.get('weather')) ? params.get('weather') as Weather : null
let weatherClock = 0, snapNext = weatherOverride !== null
let auroraOverride: number | null = params.has('aurora') ? T.MathUtils.clamp(Number(params.get('aurora')), 0, 1) : null
let auroraTimeOverride: number | null = params.has('auroraTime') ? Number(params.get('auroraTime')) : null

// Deterministic per-session schedule with 2.5–4 minute holds and smooth 30 s transitions.
function seeded(n: number) {
  const x = Math.sin((weatherSeed + n * 127.1) * 12.9898) * 43758.5453
  return x - Math.floor(x)
}
function weatherState(step: number): Weather {
  const first = STATES[Math.floor(seeded(0) * STATES.length)]
  if (step <= 0) return first
  let prev = first
  for (let i = 1; i <= step; i++) {
    const others = STATES.filter(s => s !== prev)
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
  return { from: 'snow', to: 'snow', k: 0 }
}

// Test hooks: force weather or aurora state (pass null to restore automatic cycling).
export function setWeather(state: Weather | null, instant = true) {
  weatherOverride = state
  if (instant) snapNext = true
}
export function setAurora(strength: number | null, at?: number) {
  auroraOverride = strength === null ? null : T.MathUtils.clamp(strength, 0, 1)
  auroraTimeOverride = at ?? null
}
export function getWeather() { return { seed: weatherSeed, override: weatherOverride, time: weatherClock } }

const mixState = (a: WeatherState, b: WeatherState, k: number, out: WeatherState) => {
  const l = (x: number, y: number) => x + (y - x) * k
  out.fog = l(a.fog, b.fog); out.sunI = l(a.sunI, b.sunI); out.fillI = l(a.fillI, b.fillI)
  out.snow = l(a.snow, b.snow); out.snowSize = l(a.snowSize, b.snowSize); out.fall = l(a.fall, b.fall)
  out.wind = l(a.wind, b.wind); out.sway = l(a.sway, b.sway)
  out.cloudFloor = l(a.cloudFloor, b.cloudFloor); out.stars = l(a.stars, b.stars)
  out.aurora = l(a.aurora, b.aurora); out.cloudAlpha = l(a.cloudAlpha, b.cloudAlpha)
  out.horizon.copy(a.horizon).lerp(b.horizon, k)
  out.moon.copy(a.moon).lerp(b.moon, k)
  out.sky.copy(a.sky).lerp(b.sky, k)
  out.ground.copy(a.ground).lerp(b.ground, k)
}

// Smooth automatic envelope: spends tens of seconds strong, faint, and absent.
function auroraEnvelope(t: number) {
  const wave = Math.sin(t * .047) * .48 + Math.sin(t * .023 + 1.4) * .36 + Math.sin(t * .071 + 3.1) * .22
  return T.MathUtils.smoothstep(wave, -.18, .72)
}

// Shared weather wind speed uniform (bleeds along +X) for chimney smoke drift.
export const windSpeed = uniform(.4)

// The same sky supplies the distant background and the car's reflection probe.
export async function atmosphere(scene: T.Scene, renderer: T.WebGPURenderer) {
  const offset = new T.Vector3(-82, 29, 50)
  const horizon = new T.Color(0x314969)
  const auroraTint = { sky: new T.Color(0x6ad6a6), ground: new T.Color(0x679e8d) }
  const fog = new T.FogExp2(horizon.clone(), .0045)
  scene.fog = fog

  const noise = new T.DataTexture(Uint8Array.from({ length: 256 ** 2 }, () => Math.random() * 256), 256, 256, T.RedFormat)
  noise.wrapS = noise.wrapT = T.RepeatWrapping
  noise.magFilter = T.LinearFilter
  noise.minFilter = T.LinearMipmapLinearFilter
  noise.generateMipmaps = true
  noise.needsUpdate = true
  const drift = uniform(0), auroraTime = uniform(0), auroraLevel = uniform(0)
  const cloudFloor = uniform(.45), cloudAlpha = uniform(.78), starVis = uniform(1)
  const noiseAt = (p: T.Node<'vec2'>) => {
    const i = floor(p), f = fract(p)
    return texture(noise, i.add(f.mul(f).mul(f.mul(-2).add(3))).add(.5).div(256)).r
  }
  const d = normalize(positionLocal)
  const h = max(0, d.y)
  const clear = smoothstep(.015, .22, h)
  const skyHorizon = uniform(horizon.clone())
  const gradient = mix(mix(vec3(.001, .002, .013), vec3(.009, .027, .093), exp(h.mul(-4))), skyHorizon, exp(h.mul(-16)))

  const cell = d.mul(104)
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
  const aurora = auroraRaw.mul(north).mul(smoothstep(.045, .12, h)).mul(snow).mul(auroraLevel).mul(.56)

  const dist = length(d.sub(vec3(offset.clone().normalize())))
  const shine = vec3(.48, .70, 1)
  const halo = shine.mul(exp(dist.mul(-52)).mul(.36).add(exp(dist.mul(-7)).mul(.085))).mul(starVis.mul(.75).add(.25))
  const limb = fwidth(dist)
  const disc = smoothstep(limb.negate().add(.017), limb.add(.017), dist).oneMinus()
  const moon = disc.mul(vec3(1, 1.09, 1.2)).mul(noiseAt(d.xz.mul(360)).mul(.68).add(.72)).mul(starVis.mul(.85).add(.15))

  const flow = d.xz.div(h.add(.09)).mul(vec2(1.7, 4.1)).add(vec2(drift, 0))
  const p = flow.add(vec2(0, noiseAt(flow.mul(.56)).mul(1.6)))
  const mist = noiseAt(p).mul(.48).add(noiseAt(p.mul(2.15)).mul(.28)).add(noiseAt(p.mul(4.6)).mul(.16)).add(noiseAt(p.mul(10.2)).mul(.08))
  const veil = smoothstep(cloudFloor, cloudFloor.add(.39), mist).mul(smoothstep(.01, .14, h))
  const cloud = vec3(.032, .054, .107).add(shine.mul(.21).mul(exp(dist.mul(-4))))

  const material = new T.MeshBasicNodeMaterial({ side: T.BackSide, depthWrite: false, fog: false })
  material.colorNode = mix(gradient.add(stars).add(aurora).add(halo).add(moon), cloud, veil.mul(cloudAlpha))
  // Rotate the cube with the camera but never translate it, and pin it to the far plane.
  material.vertexNode = cameraProjectionMatrix.mul(vec4(cameraViewMatrix.mul(vec4(positionLocal, 0)).xyz, 1)).xyww
  const sky = new T.Mesh(new T.BoxGeometry(2, 2, 2), material)
  sky.frustumCulled = false
  sky.renderOrder = 10000
  const probe = new T.Scene()
  probe.add(sky)
  const pmrem = new T.PMREMGenerator(renderer)
  scene.environment = pmrem.fromScene(probe, 0, .1, 10, { size: 128 }).texture
  pmrem.dispose()
  scene.add(sky)

  renderer.shadowMap.enabled = true
  const sun = new T.DirectionalLight(0xabcaff, 1.06)
  sun.position.copy(offset)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  Object.assign(sun.shadow.camera, { left: -42, right: 42, top: 42, bottom: -42, near: 1, far: 185 })
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.normalBias = .035
  sun.shadow.bias = -.00022
  const fill = new T.HemisphereLight(0x92b7ff, 0x554966, .64)
  scene.add(sun, sun.target, fill)
  const summer = { moon: sun.color.clone(), sky: fill.color.clone(), ground: fill.groundColor.clone() }

  // Falling snow: fixed GPU pool driven purely by uniforms (no reallocation, no per-frame uploads).
  // Inactive flakes collapse to scale 0; phase uniforms integrate smoothly so speed changes never jump.
  const snowDensity = uniform(.56), snowSize = uniform(.065), snowAlpha = uniform(1)
  const snowDrop = uniform(0), snowWind = uniform(0), snowSway = uniform(0)
  const flakes = new T.SpriteNodeMaterial({ transparent: true, depthWrite: false })
  const box = vec3(70, 36, 70), flake = vec3(scatter(instanceIndex), scatter(instanceIndex.add(65537)), scatter(instanceIndex.add(131071)))
  const sway = snowSway.mul(flake.y.mul(.6).add(.5)).add(flake.x.mul(6.28))
  const fall = vec3(sin(sway).mul(.5).add(snowWind), snowDrop.mul(flake.z.mul(.5).add(.9)).negate(), cos(sway).mul(.5))
  flakes.positionNode = mod(flake.mul(box).add(fall).sub(cameraPosition), box).sub(box.mul(.5)).add(cameraPosition)
  const active = float(instanceIndex).lessThan(snowDensity.mul(MAX_FLAKES)).select(1, 0)
  flakes.scaleNode = snowSize.mul(active)
  flakes.colorNode = vec3(.72, .78, .88)
  flakes.opacityNode = smoothstep(.5, .2, length(uv().sub(.5))).mul(snowAlpha)
  const snowfall = new T.Sprite(flakes)
  snowfall.count = MAX_FLAKES
  snowfall.frustumCulled = false
  only(snowfall, true)
  scene.add(snowfall)

  const cur = toState(PRESETS.snow), target = toState(PRESETS.snow)
  const { from: s0, to: s1, k: k0 } = sampleSchedule(0)
  mixState(PRESET_STATES[weatherOverride ?? s0], PRESET_STATES[weatherOverride ?? s1], weatherOverride ? 0 : k0, cur)
  let drop = 0, wind = 0, swayT = 0
  function update(camera: T.Camera, dt: number) {
    weatherClock += dt
    drift.value += dt * (.009 + (winter ? cur.wind * .002 : 0))
    if (winter) {
      if (weatherOverride) copyState(PRESET_STATES[weatherOverride], target)
      else {
        const { from, to, k } = sampleSchedule(weatherClock)
        mixState(PRESET_STATES[from], PRESET_STATES[to], k, target)
      }
      if (snapNext) {
        copyState(target, cur)
        snapNext = false
      } else {
        const rate = 1 - Math.exp(-dt * (3 / TRANSITION))
        mixState(cur, target, rate, cur)
      }
      const at = auroraTimeOverride ?? weatherClock
      auroraTime.value = at
      const baseAurora = auroraOverride ?? auroraEnvelope(at)
      const strength = baseAurora * cur.aurora
      auroraLevel.value = strength
      cloudFloor.value = cur.cloudFloor
      cloudAlpha.value = cur.cloudAlpha
      starVis.value = cur.stars
      skyHorizon.value.copy(cur.horizon)
      fog.color.copy(cur.horizon)
      fog.density = cur.fog
      sun.color.copy(cur.moon)
      sun.intensity = cur.sunI
      fill.color.copy(cur.sky)
      fill.groundColor.copy(cur.ground)
      if (strength > 0) {
        fill.color.lerp(auroraTint.sky, strength * .16)
        fill.groundColor.lerp(auroraTint.ground, strength * .1)
      }
      fill.intensity = cur.fillI
      drop += dt * cur.fall
      wind += dt * cur.wind
      swayT += dt * cur.sway
      snowDrop.value = drop
      snowWind.value = wind
      windSpeed.value = cur.wind
      snowSway.value = swayT
      snowDensity.value = cur.snow
      snowSize.value = cur.snowSize
      snowAlpha.value = T.MathUtils.smoothstep(cur.snow, 0, .08)
      snowfall.visible = cur.snow > .003
    } else {
      windSpeed.value = .4
      auroraLevel.value = 0
      cloudFloor.value = .45
      cloudAlpha.value = .78
      starVis.value = 1
      skyHorizon.value.copy(horizon)
      fog.color.copy(horizon)
      fog.density = .0045
      sun.color.copy(summer.moon)
      sun.intensity = 1.06
      fill.color.copy(summer.sky)
      fill.groundColor.copy(summer.ground)
      fill.intensity = .64
      snowfall.visible = false
    }
  }
  return { sun, offset, update }
}
