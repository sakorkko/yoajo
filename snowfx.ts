import * as T from 'three/webgpu'
import { cos, dot, exp, float, instancedBufferAttribute, length, mix, sin, smoothstep, uniform, uv, vec3 } from 'three/tsl'
import { cover, groundHeight } from './surfaces.js'
import { bankHeight } from './sideroads.js'
import { mainBankHeight } from './stage.js'
import { only, winter } from './season.js'
import type { Vehicle } from './driving.js'

// Fixed GPU ring-buffer snow spray for winter driving. One instanced Sprite draw call, no lights,
// no DynamicDrawUsage: particles integrate drag and gravity in the vertex shader from spawn attributes.
const N = 768
type Wheel = [lx: number, lz: number]

export function createSnowFx(scene: T.Scene) {
  const spawnData = new Float32Array(N * 4)
  const velData = new Float32Array(N * 4)
  const metaData = new Float32Array(N * 4)
  for (let i = 0; i < N; i++) spawnData[i * 4 + 3] = -100

  const spawnAttr = new T.InstancedBufferAttribute(spawnData, 4)
  const velAttr = new T.InstancedBufferAttribute(velData, 4)
  const metaAttr = new T.InstancedBufferAttribute(metaData, 4)

  const uTime = uniform(0)
  const uTailPos = uniform(new T.Vector3())
  const uTailCol = uniform(new T.Vector3(1, .16, .2))
  const uTailStr = uniform(0)

  const aSpawn = instancedBufferAttribute<'vec4'>(spawnAttr, 'vec4')
  const aVel = instancedBufferAttribute<'vec4'>(velAttr, 'vec4')
  const aMeta = instancedBufferAttribute<'vec4'>(metaAttr, 'vec4')

  const age = uTime.sub(aSpawn.w)
  const life = aVel.w.max(.001)
  const t = age.div(life).clamp(0, 1)
  const alive = age.greaterThanEqual(0).and(age.lessThan(life)).select(float(1), float(0))
  // Soft horizontal air-drag (k = 1.6 /s) and buoyant rising powder arc so plumes stay above the bumper.
  const hDrag = float(1).sub(exp(age.mul(-1.6))).div(1.6)
  const rise = aVel.y.mul(age).mul(exp(age.mul(-.7))).sub(age.mul(age).mul(.45))
  const pos = aSpawn.xyz.add(vec3(aVel.x.mul(hDrag), rise, aVel.z.mul(hDrag)))

  const mat = new T.SpriteNodeMaterial({ transparent: true, depthWrite: false, fog: true })
  mat.positionNode = pos
  mat.scaleNode = aMeta.x.mul(t.mul(1.75).add(.7)).mul(alive)

  const q = uv().sub(.5)
  const puff = smoothstep(.5, .02, length(q)).pow(1.65)
  const wisp = sin(q.x.mul(13).add(aMeta.y.mul(6.283))).mul(cos(q.y.mul(11).sub(aMeta.y.mul(4.1)))).mul(.18).add(.9)
  const fade = smoothstep(0, .06, t).mul(smoothstep(.22, 1, t).oneMinus())
  const delta = pos.sub(uTailPos)
  const tailGlow = exp(dot(delta, delta).mul(-.09)).mul(uTailStr).mul(aMeta.w).clamp(0, .62)
  mat.colorNode = mix(vec3(.84, .89, .97), uTailCol, tailGlow)
  mat.opacityNode = puff.mul(wisp).mul(fade).mul(aMeta.z).mul(alive)

  const mesh = new T.Sprite(mat)
  mesh.count = N
  mesh.frustumCulled = false
  only(mesh, true)
  scene.add(mesh)

  let time = 0, next = 0, dirtyFrom = -1, dirtyCount = 0
  let seed = 1
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0
    return seed / 4294967296
  }
  const emit = (x: number, y: number, z: number, vx: number, vy: number, vz: number, lifeS: number, size: number, alpha: number, tail = 1) => {
    const i = next, o = i * 4
    spawnData[o] = x; spawnData[o + 1] = y; spawnData[o + 2] = z; spawnData[o + 3] = time
    velData[o] = vx; velData[o + 1] = vy; velData[o + 2] = vz; velData[o + 3] = lifeS
    metaData[o] = size; metaData[o + 1] = rand(); metaData[o + 2] = alpha; metaData[o + 3] = tail
    if (dirtyCount === 0) dirtyFrom = i
    dirtyCount = Math.min(N, dirtyCount + 1)
    next = (i + 1) % N
  }
  const flush = () => {
    if (!dirtyCount) return
    const first = Math.min(dirtyCount, N - dirtyFrom)
    const rest = dirtyCount - first
    for (const attr of [spawnAttr, velAttr, metaAttr]) {
      attr.addUpdateRange(dirtyFrom * 4, first * 4)
      if (rest > 0) attr.addUpdateRange(0, rest * 4)
      attr.needsUpdate = true
    }
    dirtyCount = 0
  }

  // Ground snow factor at a wheel contact: highest on snowbanks and off-road snow, subtle on ploughed road/ice.
  const snowAt = (x: number, z: number, y: number, ox = 0, oz = 0) => {
    const ground = cover(x, z, y)
    if (ground === 'solid') return 0
    const bank = Math.max(bankHeight(x, z), mainBankHeight(x, z), ox || oz ? mainBankHeight(x + ox, z + oz) : -Infinity)
    if (Number.isFinite(bank)) return 1.45
    if (ground === 'snow') return 1.25
    if (ground === 'ice') return .55
    return .38
  }

  const acc: number[] = []
  let sledRear = 1.05
  let tailZ = 2.35
  const sledOffsets: Partial<Record<'skidoo' | 'lynx', number>> = {}

  return {
    setSled(name: 'skidoo' | 'lynx', group: T.Group) {
      const idler = group.getObjectByName('wheel_idler')
      if (idler) sledOffsets[name] = idler.position.z + .16
    },
    burst(x: number, y: number, z: number, vx: number, vy: number, vz: number, count = 8, size = .44) {
      if (!winter) return
      for (let i = 0; i < count; i++) {
        const s = .7 + rand() * .7
        emit(
          x + (rand() - .5) * .32,
          y + .1 + rand() * .18,
          z + (rand() - .5) * .32,
          vx * s + (rand() - .5) * 2.2,
          vy * s + .9 + rand() * 1.9,
          vz * s + (rand() - .5) * 2.2,
          .45 + rand() * .38,
          size * (.85 + rand() * .5),
          .46 + rand() * .2,
          1,
        )
      }
    },
    update(v: Vehicle, wheels: T.Object3D[], dt: number, braking: boolean, throttle: boolean, flying: boolean, clipL: number, clipR: number, sledName?: 'skidoo' | 'lynx') {
      if (!winter) {
        acc.length = 0
        return
      }
      time += dt
      uTime.value = time
      const p = v.pos, speed = Math.abs(v.speed)
      const c = Math.cos(v.angle), s = Math.sin(v.angle)
      const dir = v.angle - v.slip
      const tx = Math.sin(dir), tz = -Math.cos(dir)
      const backX = -tx * Math.sign(v.speed || 1), backZ = -tz * Math.sign(v.speed || 1)
      const rightX = Math.cos(dir), rightZ = Math.sin(dir)

      // Update tail-lamp glow origin once per frame (free shader tint on nearby puffs).
      tailZ = v.sled ? 1.55 : v.bus ? 6.05 : v.cycling ? .85 : 2.35
      uTailPos.value.set(p.x - s * tailZ, p.y + (v.bus ? .94 : .68), p.z + c * tailZ)
      uTailStr.value = braking ? .95 : .52
      uTailCol.value.set(1, braking ? .24 : .14, braking ? .18 : .18)

      if (!flying && !v.airborne && speed > .8) {
        const slipBoost = Math.min(2.6, Math.abs(v.slip) * 4.4)
        const speedNorm = Math.min(1.8, speed / 16)
        let emitters: Wheel[]
        if (v.sled) {
          sledRear = sledOffsets[sledName ?? 'skidoo'] ?? 1.05
          emitters = [[0, sledRear]]
        } else if (v.cycling) {
          const rw = wheels[2]
          emitters = rw ? [[rw.position.x, rw.position.z]] : []
        } else {
          // Emit behind the rear driven wheels; front wheels burst separately when clipping a bank.
          emitters = []
          if (wheels[2]) emitters.push([wheels[2].position.x, wheels[2].position.z])
          if (wheels[3]) emitters.push([wheels[3].position.x, wheels[3].position.z])
        }

        const power = v.sled && throttle ? 1.45 : 1
        emitters.forEach(([lx, lz], i) => {
          const wx = p.x + lx * c - lz * s
          const wz = p.z + lx * s + lz * c
          const sideSign = lx < 0 ? -1 : lx > 0 ? 1 : 0
          const surf = snowAt(wx, wz, p.y, sideSign * .22 * c, sideSign * .22 * s)
          if (surf <= 0) { acc[i] = 0; return }
          const rate = (v.sled ? 48 : v.bus ? 30 : 34) * surf * (speedNorm * .95 + slipBoost * 1.05) * power
          acc[i] = Math.min(16, (acc[i] ?? 0) + rate * dt)
          const n = Math.floor(acc[i])
          acc[i] -= n
          const wy = groundHeight(wx, wz, p.y)
          for (let k = 0; k < n; k++) {
            const kick = (v.sled ? .34 : .16) * speed + slipBoost * 1.3 + rand() * 1.2
            const out = (sideSign * (.75 + surf * .85) + (rand() - .5) * (v.sled ? 1.6 : 1.15)) * (.72 + speedNorm * .6)
            const lift = (1.35 + speedNorm * 1.1 + surf * .8 + slipBoost * .45) * (v.sled ? 1.35 : 1) * (.8 + rand() * .42)
            const wide = v.sled ? .34 : v.bus ? .32 : .2
            emit(
              wx + sideSign * .14 * c + backX * (.55 + rand() * .4) + rightX * (rand() - .5) * wide,
              wy + .16 + rand() * .14,
              wz + sideSign * .14 * s + backZ * (.55 + rand() * .4) + rightZ * (rand() - .5) * wide,
              backX * kick + rightX * out,
              lift,
              backZ * kick + rightZ * out,
              (.38 + rand() * .3) * (v.sled ? 1.2 : 1),
              (v.sled ? .48 : v.bus ? .58 : .38) * (.82 + surf * .3 + slipBoost * .12) * (.84 + rand() * .36),
              Math.min(.58, (.2 + surf * .2 + slipBoost * .09) * (v.sled ? 1.15 : 1)),
              1,
            )
          }
        })

        // Bank-clip bursts from the front wheels when driving into a snowbank at speed.
        const clips: [number, number][] = [[0, clipL], [1, clipR]]
        for (const [wi, strength] of clips) {
          if (strength <= .08 || !wheels[wi]) continue
          const lw = wheels[wi].position
          const wx = p.x + lw.x * c - lw.z * s, wz = p.z + lw.x * s + lw.z * c
          const wy = groundHeight(wx, wz, p.y)
          const sideSign = lw.x < 0 ? -1 : 1
          const out = sideSign * (1.2 + strength * 2.2)
          const kick = .18 * speed + 1.2
          this.burst(wx, wy, wz, backX * kick + rightX * out, 1.4 + strength * 1.8, backZ * kick + rightZ * out, Math.max(2, Math.round(strength * 6)), .34 + strength * .16)
        }
      } else {
        acc.length = 0
      }
      flush()
    },
  }
}
