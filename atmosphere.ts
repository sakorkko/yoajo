import * as T from 'three/webgpu'
import { cameraPosition, cameraProjectionMatrix, cameraViewMatrix, clamp, color, cos, dot, exp, float, floor, fract, fwidth, hash as scatter, instanceIndex, length, max, mix, mod, normalize, positionLocal, sin, smoothstep, texture, time, uniform, uv, vec2, vec3, vec4 } from 'three/tsl'
import { only, snow, winter } from './season.js'

const params = new URLSearchParams(location.search)
let auroraOverride: number | null = params.has('aurora') ? T.MathUtils.clamp(Number(params.get('aurora')), 0, 1) : null
let auroraTimeOverride: number | null = params.has('auroraTime') ? Number(params.get('auroraTime')) : null
// Test hook: pass 0..1 to force aurora strength, or null to restore slow automatic fading.
export function setAurora(strength: number | null, at?: number) {
  auroraOverride = strength === null ? null : T.MathUtils.clamp(strength, 0, 1)
  auroraTimeOverride = at ?? null
}

// Smooth automatic envelope: spends tens of seconds strong, faint, and absent.
function auroraEnvelope(t: number) {
  const wave = Math.sin(t * .047) * .48 + Math.sin(t * .023 + 1.4) * .36 + Math.sin(t * .071 + 3.1) * .22
  return T.MathUtils.smoothstep(wave, -.18, .72)
}

// The same sky supplies the distant background and the car's reflection probe.
export async function atmosphere(scene: T.Scene, renderer: T.WebGPURenderer) {
  const offset = new T.Vector3(-82, 29, 50)
  const horizon = new T.Color(0x314969)
  // Winter nights are bluer and, with snow on the ground throwing back the lamps, a little brighter.
  const cold = { horizon: new T.Color(0x3b587c), moon: new T.Color(0x9cc3ff), sky: new T.Color(0x8fb3ff), ground: new T.Color(0x7d8cb0) }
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
  const noiseAt = (p: T.Node<'vec2'>) => {
    const i = floor(p), f = fract(p)
    return texture(noise, i.add(f.mul(f).mul(f.mul(-2).add(3))).add(.5).div(256)).r
  }
  const d = normalize(positionLocal)
  const h = max(0, d.y)
  const clear = smoothstep(.015, .22, h)
  const gradient = mix(mix(vec3(.001, .002, .013), vec3(.009, .027, .093), exp(h.mul(-4))), mix(color(horizon), color(cold.horizon), snow), exp(h.mul(-16)))

  const cell = d.mul(104)
  const hash = fract(floor(cell).mul(vec3(.1031, .1030, .0973)))
  const seed = hash.add(dot(hash, hash.yzx.add(33.33)))
  const star = fract(seed.x.add(seed.y).mul(seed.z))
  const r = fract(cell).sub(.5)
  const stars = clear.mul(exp(dot(r, r).mul(-125))).mul(smoothstep(.964, 1, star)).mul(vec3(.59, .77, 1))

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
  const halo = shine.mul(exp(dist.mul(-52)).mul(.36).add(exp(dist.mul(-7)).mul(.085)))
  const limb = fwidth(dist)
  const disc = smoothstep(limb.negate().add(.017), limb.add(.017), dist).oneMinus()
  const moon = disc.mul(vec3(1, 1.09, 1.2)).mul(noiseAt(d.xz.mul(360)).mul(.68).add(.72))

  const flow = d.xz.div(h.add(.09)).mul(vec2(1.7, 4.1)).add(vec2(drift, 0))
  const p = flow.add(vec2(0, noiseAt(flow.mul(.56)).mul(1.6)))
  const mist = noiseAt(p).mul(.48).add(noiseAt(p.mul(2.15)).mul(.28)).add(noiseAt(p.mul(4.6)).mul(.16)).add(noiseAt(p.mul(10.2)).mul(.08))
  const veil = smoothstep(.45, .84, mist).mul(smoothstep(.01, .14, h))
  const cloud = vec3(.032, .054, .107).add(shine.mul(.21).mul(exp(dist.mul(-4))))

  const material = new T.MeshBasicNodeMaterial({ side: T.BackSide, depthWrite: false, fog: false })
  material.colorNode = mix(gradient.add(stars).add(aurora).add(halo).add(moon), cloud, veil.mul(.78))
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

  // Falling snow: each flake drifts down through a 70 by 36 m box that wraps around the camera, all on the GPU.
  const flakes = new T.SpriteNodeMaterial({ transparent: true, depthWrite: false })
  const box = vec3(70, 36, 70), flake = vec3(scatter(instanceIndex), scatter(instanceIndex.add(65537)), scatter(instanceIndex.add(131071)))
  const sway = time.mul(flake.y.mul(.6).add(.5)).add(flake.x.mul(6.28))
  const fall = vec3(sin(sway).mul(.5).add(time.mul(.4)), time.mul(flake.z.mul(.5).add(.9)).negate(), cos(sway).mul(.5))
  flakes.positionNode = mod(flake.mul(box).add(fall).sub(cameraPosition), box).sub(box.mul(.5)).add(cameraPosition)
  flakes.scaleNode = float(.065)
  flakes.colorNode = vec3(.72, .78, .88)
  flakes.opacityNode = smoothstep(.5, .2, length(uv().sub(.5)))
  const snowfall = new T.Sprite(flakes)
  snowfall.count = 9000
  snowfall.frustumCulled = false
  only(snowfall, true)
  scene.add(snowfall)

  let clock = 0
  function update(camera: T.Camera, dt: number) {
    clock += dt
    drift.value += dt * .009
    const t = auroraTimeOverride ?? clock
    auroraTime.value = t
    const strength = winter ? (auroraOverride ?? auroraEnvelope(t)) : 0
    auroraLevel.value = strength
    fog.color.copy(winter ? cold.horizon : horizon)
    fog.density = winter ? .0062 : .0045
    sun.color.copy(winter ? cold.moon : summer.moon)
    sun.intensity = winter ? 1.12 : 1.06
    fill.color.copy(winter ? cold.sky : summer.sky)
    fill.groundColor.copy(winter ? cold.ground : summer.ground)
    if (winter && strength > 0) {
      fill.color.lerp(auroraTint.sky, strength * .16)
      fill.groundColor.lerp(auroraTint.ground, strength * .1)
    }
    fill.intensity = winter ? .72 : .64
  }
  return { sun, offset, update }
}
