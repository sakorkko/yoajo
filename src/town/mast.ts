import * as T from 'three/webgpu'
import { cameraPosition, distance, fract, instancedBufferAttribute, max, mix, smoothstep, step, time, uv, vec4 } from 'three/tsl'
import { altitude } from '../map/elevation.js'
import { drop } from '../map/levels.js'
import type { Solid } from '../map/collide.js'

// Placement for models/radiomasto.sculta: the telecom mast at the town hall's SW corner, turned square to the hall's west wall.
export const MAST_X = 1098.4
export const MAST_Z = -329.0
export const MAST_Y = altitude(MAST_X, MAST_Z) - drop.land
export const MAST_YAW = Math.atan2(1099.6 - 1096.6, -330.5 - -388.1)
// The fenced base, as high as its fence, turned with the mast; the hall's own footprint closes its NE corner.
export const mastSolid: Solid = [1098.78, -329.87, 4.35, 5.5, 1.95, -MAST_YAW]

// Red obstruction lights as additive sprites, no real lights: the whip-top lamp flashes 40 times a minute and the
// two at 18 m burn steady. Fog skips them and they never shrink below about a dozen pixels, so they read across town.
export function beacons(scene: T.Scene) {
  const lamps = [[0, 38.58, 0, 1], [-0.85, 18.1, -0.85, 0], [0.85, 18.1, 0.85, 0]]
  const at = instancedBufferAttribute<'vec4'>(new T.InstancedBufferAttribute(new Float32Array(lamps.flatMap(([u, y, v, flash]) => [MAST_X + u, MAST_Y + y, MAST_Z - v, flash])), 4))
  const material = new T.SpriteNodeMaterial({ transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false })
  material.positionNode = at.xyz
  material.scaleNode = max(1.4, distance(cameraPosition, at.xyz).mul(0.012))
  const glow = smoothstep(0.5, 0, uv().sub(0.5).length()).pow(2.2)
  material.colorNode = vec4(1, 0.09, 0.04, glow.mul(mix(1, step(fract(time.mul(2 / 3)), 0.35), at.w)).mul(1.6))
  const sprite = new T.Sprite(material)
  sprite.count = lamps.length
  sprite.frustumCulled = false
  scene.add(sprite)
}
