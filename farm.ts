import type { Solid } from './collide.js'
import { altitude } from './elevation.js'
import { drop } from './levels.js'
import type { Spot } from './parked.js'
import town from './town.js'
import type { Tree } from './trees.js'

// What stands loose at the farms on Kaasilantie and by Varejoki; their buildings are in landmarks.ts. Kaasilantie's milk platform is where Street View
// shows it and the bales where the orthophoto does. The photos' tractor in the yard is an older one of another make.
type Prop = { prop: keyof typeof sizes, x: number, z: number, yaw: number }
// Width, length, height and how far ahead of the origin the middle is, along each model's own axes.
const sizes = {
  'bale-stack': [6.4, 1.2, 2.3, 0], maitolaituri: [1.5, 2.8, 3, 0.5], bale: [1.2, 1.2, 1.2, 0], 'silage-clamp': [8.6, 34.6, 1.8, 0],
  'slurry-tanker': [2.4, 7.4, 3.1, 0.2], 'farm-trailer': [2.4, 6, 1.85, 0.6], woodpile: [6, 4, 1.55, 0],
}
export const farmProps: Prop[] = [
  { prop: 'bale-stack', x: 1991.3, z: -1992, yaw: 0.916 },
  { prop: 'bale-stack', x: 2010.7, z: -2021.3, yaw: 0.6 },
  { prop: 'maitolaituri', x: 2032.9, z: -1844.4, yaw: -2.27 },
  // By Varejoki, from the orthophoto and Street View: the yard, the bales over the road, and the clamps on the field and by Forssellintie.
  { prop: 'slurry-tanker', x: -989.5, z: -4491.9, yaw: 1.356 },
  { prop: 'farm-trailer', x: -1017.3, z: -4488, yaw: 0.15 },
  { prop: 'woodpile', x: -1034.5, z: -4508.5, yaw: -0.23 },
  { prop: 'bale-stack', x: -989.2, z: -4502.4, yaw: -0.335 },
  { prop: 'bale-stack', x: -976.2, z: -4544.7, yaw: 1.3 },
  { prop: 'bale-stack', x: -918.8, z: -4545.4, yaw: -0.25 },
  { prop: 'bale-stack', x: -919.2, z: -4543.6, yaw: -0.25 },
  ...[[-983.9, -4554.9], [-966, -4544], [-968.2, -4541.9], [-965, -4540.5], [-960.7, -4539.4], [-953.1, -4539.4], [-947.8, -4538.8], [-944.4, -4540.8], [-942.5, -4537.4], [-944.4, -4534.9], [-947.5, -4531.7], [-959.4, -4533.2], [-964.6, -4533.2], [-967.9, -4536], [-971.2, -4535.9], [-972.4, -4539.4], [-976.8, -4536.2], [-972.7, -4542.9], [-955.5, -4535.7], [-963.5, -4536.9]].map(([x, z]): Prop => ({ prop: 'bale', x, z, yaw: x + z })),
  { prop: 'silage-clamp', x: -1242.8, z: -4560.5, yaw: -0.294 },
  { prop: 'silage-clamp', x: -1265.5, z: -4538.5, yaw: -0.294 },
  { prop: 'silage-clamp', x: -1038.6, z: -4224.4, yaw: -1.247 },
  { prop: 'silage-clamp', x: -1005.4, z: -4235.6, yaw: -1.247 },
]
export const farmSolids = farmProps.map(({ prop, x, z, yaw }): Solid => {
  const [width, length, height, ahead] = sizes[prop]
  return [x - Math.sin(yaw) * ahead, z - Math.cos(yaw) * ahead, width, length, height, -yaw]
})
export const tractorAt: Spot = { name: 'tractor', x: 1998.4, z: -1974.8, angle: -2.33, scale: 1, paint: 0xffffff, drawn: [] }
// In the open bay of the red barn at the farm before the end of Kivalontie (1076 in houses.ts), with its nose to the yard.
export const lynxAt: Spot = { name: 'lynx', x: 10194.3, z: 8549.25, angle: 1.59, scale: 1, paint: 0xffffff, drawn: [] }
// The birches in the yard by Varejoki and the round willow behind the house, from the orthophoto and Street View: [x, z, height, kind].
const yardTrees: [x: number, z: number, h: number, kind: Tree['kind']][] = [
  [-1023.6, -4511, 15, 'birch'], [-1025.4, -4507.6, 13, 'birch'], [-1022.4, -4506.4, 11, 'birch'], [-1019.6, -4466.6, 14, 'birch'], [-1012.2, -4467.4, 15.5, 'birch'],
  [-1046.6, -4464.4, 14, 'birch'], [-1062.5, -4431, 5.5, 'leafy'], [-1066, -4428, 9, 'birch'],
]
// The strips' invented woods keep out of the yard, where only those stand.
export const inYard = (x: number, z: number) => x > -1070 && x < -952 && z > -4527 && z < -4415
export const farmTrees = yardTrees.map(([x, z, h, kind]): Tree => ({ x, z, h, r: h * (kind === 'leafy' ? 0.5 : 0.23), kind }))
// Cars standing at the farms by Varejoki, drawn with those of the parking bays.
export const farmCars: (Spot & { name: 'car-estate' | 'car-suv' })[] = [
  { name: 'car-estate', x: -1040, z: -4467.3, angle: 1.35, scale: 1, paint: 0xe6e8ea, drawn: [] },
  { name: 'car-suv', x: -1003.5, z: -4280, angle: 0.35, scale: 1, paint: 0x495562, drawn: [] },
]
// The yard lamps' heads: the one on the pole that models/kaasila-konehalli.sculta draws, and those on the walls of the farms
// by Varejoki, placed in their models' own frames.
const onWall = (name: string, a: number, b: number, c: number): [x: number, y: number, z: number] => {
  const [[x, z], [u, v]] = town.buildings.find(b => b[1] === name)![2], yaw = Math.atan2(x - u, z - v), sin = Math.sin(yaw), cos = Math.cos(yaw)
  return [x + a * cos - b * sin, altitude(x, z) - 0.66 + c, z - a * sin - b * cos]
}
export const farmLamps: [x: number, y: number, z: number][] = [
  [1998.2, altitude(1998.2, -1954) - drop.land + 6.95, -1954],
  onWall('Löylyvaarantie, navetta', -0.6, 11.5, 4.1), onWall('Löylyvaarantie, navetta', 24.5, 10.6, 2.8), onWall('Löylyvaarantie, konehalli', 8.3, 12.6, 3.3),
  onWall('Forssellintie, konehalli', -0.6, 13.6, 4.9), onWall('Forssellintie, navetta', 5.3, -0.6, 3.5),
]
