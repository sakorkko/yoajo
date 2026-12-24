import * as T from 'three/webgpu'
import { abs, attribute, cameraPosition, clamp, cos, dot, float, fract, instancedBufferAttribute, mix, normalWorldGeometry, normalize, positionGeometry, positionLocal, positionWorld, sin, smoothstep, time, uv, vec3 } from 'three/tsl'
import { windSpeed } from './atmosphere.js'
import { only, snow } from './season.js'
import { scale, wading } from './snowpack.js'
import { blocked } from './surfaces.js'
import type * as driving from './driving.js'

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

// Outer-road reindeer herds (14 animals total across 4 rural stretches away from the town centre).
interface HerdMember { along: number; cross: number; yawOffset: number; scale: number; speed: number; range: number; dir: number; phase: number }
interface HerdDef { name: string; x: number; z: number; dx: number; dz: number; members: HerdMember[] }
export const reindeerHerds: HerdDef[] = [
  {
    name: 'Romsinvaara', x: 1927.9, z: -707.0, dx: .95, dz: .32,
    members: [
      { along: -3.2, cross: -4.4, yawOffset: .65, scale: 1.04, speed: 0, range: 0, dir: 1, phase: .2 },
      { along: 3.8, cross: -5.3, yawOffset: 1.15, scale: .92, speed: 0, range: 0, dir: 1, phase: 2.1 },
      { along: -1.0, cross: -2.6, yawOffset: 0, scale: 1.0, speed: .62, range: 5.8, dir: 1, phase: 3.7 },
      { along: 2.2, cross: 3.4, yawOffset: 0, scale: .96, speed: .54, range: 5.6, dir: -1, phase: 5.0 },
    ],
  },
  {
    name: 'Paakontie', x: 97.1, z: -21.5, dx: .99, dz: .16,
    members: [
      { along: -2.6, cross: 4.5, yawOffset: -2.4, scale: 1.02, speed: 0, range: 0, dir: 1, phase: 1.1 },
      { along: 2.9, cross: 5.4, yawOffset: -1.8, scale: .89, speed: 0, range: 0, dir: 1, phase: 4.3 },
      { along: .4, cross: -1.8, yawOffset: 0, scale: 1.05, speed: .58, range: 5.4, dir: 1, phase: 2.6 },
    ],
  },
  {
    name: 'Lehmikummuntie', x: 1336.8, z: 455.1, dx: .94, dz: .33,
    members: [
      { along: -4.1, cross: -5.2, yawOffset: .9, scale: 1.06, speed: 0, range: 0, dir: 1, phase: .8 },
      { along: 4.2, cross: 5.5, yawOffset: -2.1, scale: .94, speed: 0, range: 0, dir: 1, phase: 3.0 },
      { along: -1.4, cross: 1.6, yawOffset: 0, scale: 1.0, speed: .65, range: 6.2, dir: -1, phase: 1.9 },
      { along: 1.9, cross: -3.2, yawOffset: 0, scale: .93, speed: .52, range: 6.0, dir: 1, phase: 4.9 },
    ],
  },
  {
    name: 'Viiantie', x: 2026.9, z: 91.9, dx: .22, dz: .97,
    members: [
      { along: -2.5, cross: 4.8, yawOffset: -2.2, scale: 1.03, speed: 0, range: 0, dir: 1, phase: 2.4 },
      { along: 2.6, cross: 5.8, yawOffset: -1.5, scale: .91, speed: 0, range: 0, dir: 1, phase: 5.5 },
      { along: .3, cross: -2.4, yawOffset: 0, scale: 1.01, speed: .56, range: 5.5, dir: 1, phase: .5 },
    ],
  },
]

interface DeerState {
  herd: HerdDef
  m: HerdMember
  x: number
  z: number
  cross: number
  dir: number
  yaw: number
  wait: number
  moving: boolean
}

const DEER_RADIUS = .58

export function deerContact(v: driving.Vehicle, x: number, z: number) {
  const dx = v.pos.x - x, dz = v.pos.z - z
  const { w, nose, tail } = v.ride.box
  const maxR = Math.hypot(w, Math.max(nose, tail)) + DEER_RADIUS
  if (dx * dx + dz * dz > maxR * maxR) return
  // Transform deer centre into vehicle local space and find nearest point on the oriented box.
  const c = Math.cos(v.angle), s = Math.sin(v.angle)
  const lx = -(dx * c + dz * s)
  const lz = dx * s - dz * c
  const cx = Math.max(-w, Math.min(w, lx))
  const cz = Math.max(-nose, Math.min(tail, lz))
  const rx = lx - cx, rz = lz - cz
  const d2 = rx * rx + rz * rz
  if (d2 >= DEER_RADIUS * DEER_RADIUS) return
  const d = Math.sqrt(d2)
  const ux = d ? rx / d : 1, uz = d ? rz / d : 0
  // Push vehicle away from deer in world space.
  return { nx: -(ux * c - uz * s), nz: -(ux * s + uz * c), depth: DEER_RADIUS - d }
}

export function addReindeer(scene: T.Scene, parts: { geometry: T.BufferGeometry; material: T.Material }[]) {
  const baseGeo = parts[0].geometry.clone()
  const deer: DeerState[] = []
  for (const herd of reindeerHerds) {
    const nx = -herd.dz, nz = herd.dx
    for (const m of herd.members) {
      const x = herd.x + herd.dx * m.along + nx * m.cross
      const z = herd.z + herd.dz * m.along + nz * m.cross
      const yaw = m.speed > 0
        ? Math.atan2(-(nx * m.dir), -(nz * m.dir))
        : Math.atan2(-herd.dx, -herd.dz) + m.yawOffset
      deer.push({ herd, m, x, z, cross: m.cross, dir: m.dir, yaw, wait: 0, moving: m.speed > 0 })
    }
  }

  const animData = new Float32Array(deer.length * 4)
  const writeAnim = (i: number) => {
    const d = deer[i]
    animData[i * 4] = d.m.phase
    animData[i * 4 + 1] = d.m.speed > 0 ? 1 : 0
    animData[i * 4 + 2] = -Math.sin(d.yaw)
    animData[i * 4 + 3] = -Math.cos(d.yaw)
  }
  for (let i = 0; i < deer.length; i++) writeAnim(i)
  const animAttr = new T.InstancedBufferAttribute(animData, 4)

  // Dedicated node material for instanced reindeer: apply walk bob & stride onto `positionLocal`
  // (after `instanceMatrix`) using each animal's world forward vector.
  const mat = new T.MeshStandardNodeMaterial({ vertexColors: true })
  const pbr = attribute<'vec2'>('pbr', 'vec2')
  const anim = instancedBufferAttribute<'vec4'>(animAttr, 'vec4')
  mat.roughnessNode = pbr.x
  mat.metalnessNode = pbr.y
  const t = time.mul(5.2).add(anim.x)
  const walk = anim.y
  const bodyMask = smoothstep(.38, .65, positionGeometry.y)
  const legMask = float(1).sub(smoothstep(.36, .66, positionGeometry.y))
  const headMask = float(1).sub(smoothstep(-.3, .8, positionGeometry.z)).mul(smoothstep(1.05, 1.35, positionGeometry.y))
  const bobY = abs(sin(t)).mul(.055).mul(bodyMask).mul(walk)
    .add(sin(time.mul(1.3).add(anim.x)).mul(.014).mul(bodyMask).mul(float(1).sub(walk)))
  const nodY = sin(time.mul(1.7).add(anim.x)).mul(.04).mul(headMask)
  const diag = positionGeometry.x.mul(positionGeometry.z).greaterThan(0).select(float(0), float(3.14159))
  const stride = sin(t.add(diag)).mul(.13).mul(legMask).mul(walk)
  mat.positionNode = positionLocal.add(vec3(anim.z.mul(stride), bobY.add(nodY), anim.w.mul(stride)))

  const mesh = new T.InstancedMesh(baseGeo, mat, deer.length)
  mesh.name = 'Reindeer'
  mesh.castShadow = mesh.receiveShadow = true
  const dummy = new T.Object3D()
  const writeMatrix = (i: number) => {
    const d = deer[i]
    dummy.position.set(d.x, wading(d.x, d.z) - .02, d.z)
    dummy.rotation.set(0, d.yaw, 0)
    dummy.scale.setScalar(d.m.scale)
    dummy.updateMatrix()
    mesh.setMatrixAt(i, dummy.matrix)
  }
  for (let i = 0; i < deer.length; i++) writeMatrix(i)
  mesh.instanceMatrix.needsUpdate = true
  mesh.computeBoundingSphere()
  scene.add(mesh)

  let lay = scale(0)
  return {
    deer,
    step(dt: number, v: driving.Vehicle, nearest: typeof driving.nearest) {
      let dirty = false, animDirty = false
      // The snow rises and sinks under those that stand, too.
      if (lay !== scale(0)) {
        lay = scale(0)
        for (let i = 0; i < deer.length; i++) writeMatrix(i)
        dirty = true
      }
      const p = v.pos
      // One mesh holds the herds all over the map, so the camera alone would never cull it.
      mesh.visible = deer.some(d => Math.hypot(d.x - p.x, d.z - p.z) < 400)
      for (let i = 0; i < deer.length; i++) {
        const d = deer[i]
        const { herd, m } = d
        if (m.speed > 0) {
          d.wait = Math.max(0, d.wait - dt)
          const nx = -herd.dz, nz = herd.dx
          const toCarX = p.x - d.x, toCarZ = p.z - d.z
          const carDist2 = toCarX * toCarX + toCarZ * toCarZ
          const ahead = toCarX * nx * d.dir + toCarZ * nz * d.dir
          const pauseForCar = carDist2 < 6.5 ** 2 && ahead > 0 && Math.abs(v.speed) < 12
          if (!d.wait && !pauseForCar) {
            d.cross += m.speed * d.dir * dt
            if (Math.abs(d.cross) >= m.range) {
              d.cross = Math.sign(d.cross) * m.range
              d.dir = -d.dir
              d.wait = 1.4
              d.yaw = Math.atan2(-(nx * d.dir), -(nz * d.dir))
              writeAnim(i)
              animDirty = true
            }
            d.x = herd.x + herd.dx * m.along + nx * d.cross
            d.z = herd.z + herd.dz * m.along + nz * d.cross
            writeMatrix(i)
            dirty = true
          }
        }
        const hit = deerContact(v, d.x, d.z)
        if (!hit) continue
        const x = p.x + hit.nx * (hit.depth + .04), z = p.z + hit.nz * (hit.depth + .04)
        if (!blocked(x, z, v.angle, v, p.y)) {
          p.x = x; p.z = z; v.road = nearest(x, z)
        }
        v.speed = v.lift = v.slip = 0
        d.wait = 2.5
      }
      if (dirty) mesh.instanceMatrix.needsUpdate = true
      if (animDirty) animAttr.needsUpdate = true
    },
  }
}
