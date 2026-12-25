import { altitude } from '../map/elevation.js'
import { drop } from '../map/levels.js'
import type { Solid } from '../map/collide.js'

// Placement for models/kmarket-lot.sculta (matching K-Market's SW corner and heading so parking furniture stays square to the store).
export const KMARKET_LOT_X = 1164.4
export const KMARKET_LOT_Z = -470.0
export const KMARKET_LOT_Y = altitude(KMARKET_LOT_X, KMARKET_LOT_Z) - 0.66
export const KMARKET_LOT_YAW = Math.atan2(1164.4 - 1167.7, -470.0 - -494.7)

// The lot's five tall lamp poles, with how far below altitude() each one's ground lies.
const poles = [[1162.5, -455.0, 0.70], [1161.2, -445.0, 0.70], [1184.0, -444.2, 0.70], [1206.5, -455.5, drop.land], [1211.0, -490.5, drop.land]]

// World lamp head positions (x, y, z) of those and of the 3 Liikekeskus courtyard post lamps, whose poles are in landmarks.ts.
export const kmarketBackLamps: [x: number, y: number, z: number][] = [
  ...poles.map(([x, z, below]): [number, number, number] => [x, altitude(x, z) - below + 6.5, z]),
  [1188.23, 35.66, -506.37],
  [1190.14, 35.76, -515.99],
  [1199.03, 35.86, -517.51],
]

// What a car hits: the lamp poles, the waste enclosure, the daycare's fence and gazebo and the south-side pylon.
export const kmarketBackSolids: Solid[] = [
  ...poles.map(([x, z]): Solid => [x, z, 0.21, 0.21, 6.7]),
  [1208.3, -459.4, 1.8, 10.6, 1.3, -KMARKET_LOT_YAW],
  [1181.0, -523.3, 1.6, 0.6, 6, 0.05],
  [1253.0, -523.2, 3.8, 3.8, 3.3],
  [1245.7, -526.8, 0.5, 15.8, 1.14, -0.19],
  [1259.2, -515.2, 25.5, 0.5, 1.14, 0.32],
]
