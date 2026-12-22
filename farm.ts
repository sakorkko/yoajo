import type { Solid } from './collide.js'
import { altitude } from './elevation.js'
import { drop } from './levels.js'

// What stands loose at the farm on Kaasilantie; its buildings are in landmarks.ts. The milk platform is where Street View
// shows it and the bales where the orthophoto does. The photos' tractor in the yard is an older one of another make.
type Prop = { prop: 'bale-stack' | 'maitolaituri', x: number, z: number, yaw: number }
export const farmProps: Prop[] = [
  { prop: 'bale-stack', x: 1991.3, z: -1992, yaw: 0.916 },
  { prop: 'bale-stack', x: 2010.7, z: -2021.3, yaw: 0.6 },
  { prop: 'maitolaituri', x: 2032.9, z: -1844.4, yaw: -2.27 },
]
// Width, length and how far ahead of the origin the middle is, along each model's own axes.
const sizes = { 'bale-stack': [6.4, 1.2, 0], maitolaituri: [1.5, 2.8, 0.5] }
export const farmSolids = farmProps.map(({ prop, x, z, yaw }): Solid => {
  const [width, length, ahead] = sizes[prop]
  return [x - Math.sin(yaw) * ahead, z - Math.cos(yaw) * ahead, width, length, -yaw]
})
// The player can climb into the tractor and take it (tractor.ts), so placement.ts keeps its box apart.
export const tractorAt = { x: 1998.4, z: -1974.8, yaw: 2.33 }
export const tractorSolid: Solid = [tractorAt.x - Math.sin(tractorAt.yaw) * 0.7, tractorAt.z - Math.cos(tractorAt.yaw) * 0.7, 2.3, 6.2, -tractorAt.yaw]
// The yard lamp's head, on the pole that models/kaasila-konehalli.sculta draws.
export const farmLamp: [x: number, y: number, z: number] = [1998.2, altitude(1998.2, -1954) - drop.land + 6.95, -1954]
