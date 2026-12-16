import * as T from 'three/webgpu'
import { cameraProjectionMatrix, cameraViewMatrix, color, dot, exp, floor, fract, fwidth, length, max, mix, normalize, positionLocal, smoothstep, texture, uniform, vec2, vec3, vec4 } from 'three/tsl'

// The same sky supplies the distant background and the car's reflection probe.
export async function atmosphere(scene: T.Scene, renderer: T.WebGPURenderer) {
  const offset = new T.Vector3(-82, 29, 50)
  const horizon = new T.Color(0x314969)
  scene.fog = new T.FogExp2(horizon, .0045)

  const noise = new T.DataTexture(Uint8Array.from({ length: 256 ** 2 }, () => Math.random() * 256), 256, 256, T.RedFormat)
  noise.wrapS = noise.wrapT = T.RepeatWrapping
  noise.magFilter = T.LinearFilter
  noise.minFilter = T.LinearMipmapLinearFilter
  noise.generateMipmaps = true
  noise.needsUpdate = true
  const drift = uniform(0)
  const noiseAt = (p: T.Node<'vec2'>) => {
    const i = floor(p), f = fract(p)
    return texture(noise, i.add(f.mul(f).mul(f.mul(-2).add(3))).add(.5).div(256)).r
  }
  const d = normalize(positionLocal)
  const h = max(0, d.y)
  const clear = smoothstep(.015, .22, h)
  const gradient = mix(mix(vec3(.001, .002, .013), vec3(.009, .027, .093), exp(h.mul(-4))), color(horizon), exp(h.mul(-16)))

  const cell = d.mul(104)
  const hash = fract(floor(cell).mul(vec3(.1031, .1030, .0973)))
  const seed = hash.add(dot(hash, hash.yzx.add(33.33)))
  const star = fract(seed.x.add(seed.y).mul(seed.z))
  const r = fract(cell).sub(.5)
  const stars = clear.mul(exp(dot(r, r).mul(-125))).mul(smoothstep(.964, 1, star)).mul(vec3(.59, .77, 1))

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
  material.colorNode = mix(gradient.add(stars).add(halo).add(moon), cloud, veil.mul(.78))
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
  scene.add(sun, sun.target, new T.HemisphereLight(0x92b7ff, 0x554966, .64))

  function update(camera: T.Camera, dt: number) {
    drift.value += dt * .009
  }
  return { sun, offset, update }
}
