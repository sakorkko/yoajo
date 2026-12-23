import * as T from 'three/webgpu'
import { float, instancedBufferAttribute, uniform } from 'three/tsl'

type Look = Record<'position' | 'color', T.Node<'vec3'>> & Record<'scale' | 'opacity', T.Node<'float'>>
type Puff = { spawn: T.Node<'vec3'>; velocity: T.Node<'vec3'>; meta: T.Node<'vec4'>; age: T.Node<'float'>; t: T.Node<'float'> }

/**
 * A fixed ring buffer of `count` sprites that fly by themselves, in one draw call and without lights: `look` moves and shades
 * each in the shader from what it was sent off with, its age in seconds and `t`, 0 to 1 over its life. `meta` is its size, a random
 * number, its opacity and one more of the caller's choice. Call `tick` before a frame's `emit`s and `flush` after them.
 */
export function puffs(scene: T.Scene, count: number, look: (puff: Puff) => Look) {
  const spawnData = new Float32Array(count * 4)
  const velData = new Float32Array(count * 4)
  const metaData = new Float32Array(count * 4)
  for (let i = 0; i < count; i++) spawnData[i * 4 + 3] = -100

  const spawnAttr = new T.InstancedBufferAttribute(spawnData, 4)
  const velAttr = new T.InstancedBufferAttribute(velData, 4)
  const metaAttr = new T.InstancedBufferAttribute(metaData, 4)

  const uTime = uniform(0)
  const aSpawn = instancedBufferAttribute<'vec4'>(spawnAttr, 'vec4')
  const aVel = instancedBufferAttribute<'vec4'>(velAttr, 'vec4')

  const age = uTime.sub(aSpawn.w)
  const life = aVel.w.max(.001)
  const alive = age.greaterThanEqual(0).and(age.lessThan(life)).select(float(1), float(0))
  const { position, scale, color, opacity } = look({
    spawn: aSpawn.xyz, velocity: aVel.xyz, meta: instancedBufferAttribute<'vec4'>(metaAttr, 'vec4'), age, t: age.div(life).clamp(0, 1),
  })
  const mat = new T.SpriteNodeMaterial({ transparent: true, depthWrite: false, fog: true })
  mat.positionNode = position
  mat.scaleNode = scale.mul(alive)
  mat.colorNode = color
  mat.opacityNode = opacity.mul(alive)

  const mesh = new T.Sprite(mat)
  mesh.count = count
  mesh.frustumCulled = false
  scene.add(mesh)

  let time = 0, next = 0, dirtyFrom = -1, dirtyCount = 0
  let seed = 1
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0
    return seed / 4294967296
  }
  return {
    mesh,
    rand,
    tick(dt: number) { uTime.value = time += dt },
    emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, lifeS: number, size: number, alpha: number, extra = 1) {
      const i = next, o = i * 4
      spawnData[o] = x; spawnData[o + 1] = y; spawnData[o + 2] = z; spawnData[o + 3] = time
      velData[o] = vx; velData[o + 1] = vy; velData[o + 2] = vz; velData[o + 3] = lifeS
      metaData[o] = size; metaData[o + 1] = rand(); metaData[o + 2] = alpha; metaData[o + 3] = extra
      if (dirtyCount === 0) dirtyFrom = i
      dirtyCount = Math.min(count, dirtyCount + 1)
      next = (i + 1) % count
    },
    flush() {
      if (!dirtyCount) return
      const first = Math.min(dirtyCount, count - dirtyFrom)
      const rest = dirtyCount - first
      for (const attr of [spawnAttr, velAttr, metaAttr]) {
        attr.addUpdateRange(dirtyFrom * 4, first * 4)
        if (rest > 0) attr.addUpdateRange(0, rest * 4)
        attr.needsUpdate = true
      }
      dirtyCount = 0
    },
  }
}
