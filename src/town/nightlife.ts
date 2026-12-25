import * as T from 'three/webgpu'
import { abs, cameraPosition, clamp, cos, dot, float, fract, instancedBufferAttribute, mix, normalWorldGeometry, normalize, positionGeometry, positionWorld, sin, smoothstep, time, uv, vec3 } from 'three/tsl'
import { windSpeed } from '../weather/atmosphere.js'
import { only, snow } from '../weather/season.js'

// Winter chimney smoke: a single instanced mesh of thin pale plumes animated purely in the vertex shader
// and drifting along +X to match the weather wind direction in atmosphere.ts.
export function addSmoke(scene: T.Object3D, chimneys: [number, number, number][]) {
  if (!chimneys.length) return
  const geo = new T.CylinderGeometry(.92, .16, 1, 8, 12, true)
  geo.translate(0, .5, 0)
  // Pass chimney world xyz + seed via an instanced attribute because three r187's `positionNode`
  // overwrites `positionLocal` after `instanceMatrix` is applied.
  const data = new Float32Array(chimneys.length * 4)
  for (let i = 0; i < chimneys.length; i++) {
    const [x, y, z] = chimneys[i]
    data[i * 4] = x
    data[i * 4 + 1] = y
    data[i * 4 + 2] = z
    data[i * 4 + 3] = ((Math.sin(i * 127.1 + 311.7) * 43758.5453) % 1 + 1) % 1
  }
  const attr = instancedBufferAttribute<'vec4'>(new T.InstancedBufferAttribute(data, 4), 'vec4')
  const mat = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: T.FrontSide })

  const h = clamp(positionGeometry.y, 0, 1)
  const seed = attr.w
  const plumeH = mix(float(5.5), float(8.5), fract(seed.mul(7.13)))
  // It rises straight in calm air. A storm tears it off the chimney, lays it flat and thins it.
  const rise = h.mul(plumeH).div(windSpeed.mul(windSpeed).mul(.17).add(1)), over = clamp(windSpeed.mul(.33), 0, 1.3)
  const speed = mix(float(.65), float(1.05), fract(seed.mul(3.71)))
  const phase = time.mul(speed).add(seed.mul(6.283))

  const driftX = windSpeed.mul(h.mul(h.mul(.6).add(.4))).mul(2.4).mul(windSpeed.mul(.09).add(1))
  const curlX = sin(h.mul(4.5).sub(phase)).mul(.25).mul(h)
  const heave = sin(h.mul(8).sub(phase.mul(2.2)).add(seed.mul(5))).mul(h).mul(windSpeed).mul(.13)
  const curlZ = sin(h.mul(5.8).sub(phase.mul(1.15)).add(seed.mul(9.1))).mul(.32).mul(h)
    .add(sin(h.mul(10.3).sub(phase.mul(1.6))).mul(.14).mul(h))
  const puff = sin(h.mul(7.2).sub(phase.mul(1.3)).add(seed.mul(4.7))).mul(.14).add(1)
  const spread = puff.mul(windSpeed.mul(h).mul(.18).add(1))
  mat.positionNode = attr.xyz.add(vec3(positionGeometry.x.mul(spread).mul(cos(over)).add(driftX).add(curlX), rise.add(heave).sub(positionGeometry.x.mul(spread).mul(sin(over))), positionGeometry.z.mul(spread).add(curlZ)))

  const hv = uv().y
  const view = normalize(cameraPosition.sub(positionWorld))
  const ndotv = abs(dot(normalize(normalWorldGeometry), view))
  const edge = smoothstep(0, .55, ndotv)
  const wisp = sin(hv.mul(7.5).sub(time.mul(1.1)).add(attr.x.mul(.3))).mul(.18).add(.82)
  const fade = smoothstep(0, .06, hv).mul(float(1).sub(smoothstep(.28, 1, hv)))
  mat.colorNode = vec3(.78, .83, .92)
  mat.opacityNode = fade.mul(edge).mul(wisp).mul(.38).mul(snow).div(windSpeed.mul(.1).add(1))

  const mesh = new T.InstancedMesh(geo, mat, chimneys.length)
  mesh.name = 'Chimney smoke'
  mesh.frustumCulled = false
  mesh.castShadow = mesh.receiveShadow = false
  only(mesh, true, 0)
  scene.add(mesh)
  return mesh
}
