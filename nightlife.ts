import * as T from 'three/webgpu'
import { abs, attribute, cameraPosition, clamp, dot, float, fract, hash as scatter, instanceIndex, mix, normalWorldGeometry, normalize, positionLocal, positionWorld, pow, sin, smoothstep, time, varying, vec3 } from 'three/tsl'
import { windSpeed } from './atmosphere.js'
import { only } from './season.js'
import { blocked, groundHeight } from './surfaces.js'
import { carDims } from './walking.js'
import type * as driving from './driving.js'

// Winter chimney smoke: a single instanced mesh of thin pale plumes animated purely in the vertex shader
// and drifting along +X to match the weather wind direction in atmosphere.ts.
export function addSmoke(scene: T.Scene, chimneys: [number, number, number][]) {
  if (!chimneys.length) return
  const geo = new T.CylinderGeometry(.92, .14, 1, 6, 12, true)
  geo.translate(0, .5, 0)
  const mat = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide })

  const h = clamp(positionLocal.y, 0, 1)
  const seed = scatter(instanceIndex)
  const plumeH = mix(float(5.5), float(8.8), fract(seed.mul(7.13)))
  const rise = h.mul(plumeH).div(windSpeed.mul(.12).add(1))
  const speed = mix(float(.65), float(1.05), fract(seed.mul(3.71)))
  const phase = time.mul(speed).add(seed.mul(6.283))

  const driftX = windSpeed.mul(pow(h, float(1.4))).mul(2.15)
  const curlX = sin(h.mul(4.5).sub(phase)).mul(.22).mul(h)
  const curlZ = sin(h.mul(5.8).sub(phase.mul(1.15)).add(seed.mul(9.1))).mul(.30).mul(h)
    .add(sin(h.mul(10.3).sub(phase.mul(1.6))).mul(.12).mul(h))
  const puff = sin(h.mul(7.2).sub(phase.mul(1.3)).add(seed.mul(4.7))).mul(.14).add(1)
  mat.positionNode = vec3(positionLocal.x.mul(puff).add(driftX).add(curlX), rise, positionLocal.z.mul(puff).add(curlZ))

  const hv = varying(h, 'vSmokeH')
  const pv = varying(phase, 'vSmokeP')
  const sv = varying(seed, 'vSmokeS')
  const view = normalize(cameraPosition.sub(positionWorld))
  const edge = pow(abs(dot(normalize(normalWorldGeometry), view)), float(1.15))
  const wisp = sin(hv.mul(8.5).sub(pv.mul(1.3)).add(sv.mul(5.2))).mul(.22).add(.78)
  mat.colorNode = vec3(.68, .73, .82)
  mat.opacityNode = smoothstep(0, .06, hv).mul(smoothstep(1, .20, hv)).mul(edge).mul(wisp).mul(.30)

  const mesh = new T.InstancedMesh(geo, mat, chimneys.length)
  mesh.name = 'Chimney smoke'
  const dummy = new T.Object3D()
  for (let i = 0; i < chimneys.length; i++) {
    const [x, y, z] = chimneys[i]
    dummy.position.set(x, y, z)
    dummy.updateMatrix()
    mesh.setMatrixAt(i, dummy.matrix)
  }
  mesh.instanceMatrix.needsUpdate = true
  mesh.frustumCulled = false
  mesh.castShadow = mesh.receiveShadow = false
  only(mesh, true)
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
  const maxR = (v.bus ? 7.2 : 3.4) + DEER_RADIUS
  if (dx * dx + dz * dz > maxR * maxR) return
  const { w, l } = carDims(v)
  // Transform deer centre into vehicle local space and find nearest point on the oriented box.
  const c = Math.cos(v.angle), s = Math.sin(v.angle)
  const lx = -(dx * c + dz * s)
  const lz = dx * s - dz * c
  const cx = Math.max(-w, Math.min(w, lx))
  const cz = Math.max(-l, Math.min(l, lz))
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

  const animData = new Float32Array(deer.length * 2)
  for (let i = 0; i < deer.length; i++) {
    animData[i * 2] = deer[i].m.phase
    animData[i * 2 + 1] = deer[i].m.speed > 0 ? 1 : 0
  }
  baseGeo.setAttribute('anim', new T.InstancedBufferAttribute(animData, 2))

  // Dedicated node material for instanced reindeer: vertex-shader walk bob & leg stride driven purely by `time`.
  const mat = new T.MeshStandardNodeMaterial({ vertexColors: true })
  const pbr = attribute<'vec2'>('pbr', 'vec2')
  const anim = attribute<'vec2'>('anim', 'vec2')
  mat.roughnessNode = pbr.x
  mat.metalnessNode = pbr.y
  const t = time.mul(5.2).add(anim.x)
  const walk = anim.y
  const bodyMask = smoothstep(.38, .65, positionLocal.y)
  const legMask = smoothstep(.66, .36, positionLocal.y)
  const headMask = smoothstep(.8, -.3, positionLocal.z).mul(smoothstep(1.05, 1.35, positionLocal.y))
  const bobY = abs(sin(t)).mul(.055).mul(bodyMask).mul(walk)
    .add(sin(time.mul(1.3).add(anim.x)).mul(.014).mul(bodyMask).mul(float(1).sub(walk)))
  const nodY = sin(time.mul(1.7).add(anim.x)).mul(.04).mul(headMask)
  const diag = positionLocal.x.mul(positionLocal.z).greaterThan(0).select(float(0), float(3.14159))
  const strideZ = sin(t.add(diag)).mul(.15).mul(legMask).mul(walk)
  mat.positionNode = positionLocal.add(vec3(0, bobY.add(nodY), strideZ))

  const mesh = new T.InstancedMesh(baseGeo, mat, deer.length)
  mesh.name = 'Reindeer'
  mesh.castShadow = mesh.receiveShadow = true
  const dummy = new T.Object3D()
  const writeMatrix = (i: number) => {
    const d = deer[i]
    dummy.position.set(d.x, groundHeight(d.x, d.z) - .02, d.z)
    dummy.rotation.set(0, d.yaw, 0)
    dummy.scale.setScalar(d.m.scale)
    dummy.updateMatrix()
    mesh.setMatrixAt(i, dummy.matrix)
  }
  for (let i = 0; i < deer.length; i++) writeMatrix(i)
  mesh.instanceMatrix.needsUpdate = true
  mesh.computeBoundingSphere()
  scene.add(mesh)

  return {
    deer,
    step(dt: number, v: driving.Vehicle, nearest: typeof driving.nearest) {
      let dirty = false
      const p = v.pos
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
            }
            d.x = herd.x + herd.dx * m.along + nx * d.cross
            d.z = herd.z + herd.dz * m.along + nz * d.cross
            d.yaw = Math.atan2(-(nx * d.dir), -(nz * d.dir))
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
    },
  }
}
