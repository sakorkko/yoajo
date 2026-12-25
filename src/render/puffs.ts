import * as T from 'three/webgpu'
import { cameraPosition, float, instancedBufferAttribute, length, mix, smoothstep, uniform } from 'three/tsl'
import { indoors } from '../weather/weather.js'

type Look = Record<'position' | 'color', T.Node<'vec3'>> & Record<'scale' | 'opacity', T.Node<'float'>>
type Puff = { spawn: T.Node<'vec3'>; velocity: T.Node<'vec3'>; meta: T.Node<'vec4'>; age: T.Node<'float'>; t: T.Node<'float'> }

/** Twelve numbers for each of `count` instances, as three nodes. Each new one takes the oldest one's place, and `flush` sends a frame's new ones to the GPU. */
export function ring(count: number) {
  const parts = Array.from({ length: 3 }, () => new T.InstancedBufferAttribute(new Float32Array(count * 4).fill(-100), 4))
  let next = 0, fresh = 0
  return {
    nodes: parts.map(p => instancedBufferAttribute<'vec4'>(p, 'vec4')),
    add(...values: number[]) {
      values.forEach((n, i) => { parts[i >> 2].array[next * 4 + i % 4] = n })
      fresh = Math.min(count, fresh + 1)
      next = (next + 1) % count
    },
    flush() {
      if (!fresh) return
      const from = (next - fresh + count) % count, first = Math.min(fresh, count - from)
      for (const p of parts) {
        p.addUpdateRange(from * 4, first * 4)
        if (fresh > first) p.addUpdateRange(0, (fresh - first) * 4)
        p.needsUpdate = true
      }
      fresh = 0
    },
  }
}

/**
 * A fixed ring buffer of `count` sprites that fly by themselves, in one draw call and without lights: `look` moves and shades
 * each in the shader from what it was sent off with, its age in seconds and `t`, 0 to 1 over its life. `meta` is its size, a random
 * number, its opacity and one more of the caller's choice. Call `tick` before a frame's `emit`s and `flush` after them.
 */
export function puffs(scene: T.Object3D, count: number, look: (puff: Puff) => Look) {
  const { nodes: [aSpawn, aVel, aMeta], add, flush } = ring(count)
  const uTime = uniform(0)

  const age = uTime.sub(aSpawn.w)
  const life = aVel.w.max(.001)
  const alive = age.greaterThanEqual(0).and(age.lessThan(life)).select(float(1), float(0))
  const { position, scale, color, opacity } = look({
    spawn: aSpawn.xyz, velocity: aVel.xyz, meta: aMeta, age, t: age.div(life).clamp(0, 1),
  })
  const mat = new T.SpriteNodeMaterial({ transparent: true, depthWrite: false, fog: true })
  mat.positionNode = position
  mat.scaleNode = scale.mul(alive)
  mat.colorNode = color
  mat.opacityNode = opacity.mul(alive).mul(mix(1, smoothstep(.9, 1.6, length(position.sub(cameraPosition))), indoors))

  const mesh = new T.Sprite(mat)
  mesh.count = count
  mesh.frustumCulled = false
  scene.add(mesh)

  let time = 0, seed = 1
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0
    return seed / 4294967296
  }
  return {
    mesh,
    rand,
    tick(dt: number) { uTime.value = time += dt },
    emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, lifeS: number, size: number, alpha: number, extra = 1) {
      add(x, y, z, time, vx, vy, vz, lifeS, size, rand(), alpha, extra)
    },
    flush,
  }
}
