import { altitude } from './elevation.js'
import { drop } from './levels.js'

// Placement for models/kmarket-lot.sculta (matching K-Market's SW corner and heading so parking furniture stays square to the store).
export const KMARKET_LOT_X = 1164.4
export const KMARKET_LOT_Z = -470.0
export const KMARKET_LOT_Y = altitude(KMARKET_LOT_X, KMARKET_LOT_Z) - 0.66
export const KMARKET_LOT_YAW = Math.atan2(1164.4 - 1167.7, -470.0 - -494.7)

// World lamp head positions (x, y, z) for the 5 tall K-Market parking/courtyard poles and 3 Liikekeskus courtyard post lamps.
export const kmarketBackLamps: [x: number, y: number, z: number][] = [
  [1162.5, altitude(1162.5, -455.0) - 0.70 + 6.5, -455.0],
  [1161.2, altitude(1161.2, -445.0) - 0.70 + 6.5, -445.0],
  [1184.0, altitude(1184.0, -444.2) - 0.70 + 6.5, -444.2],
  [1206.5, altitude(1206.5, -455.5) - drop.land + 6.5, -455.5],
  [1211.0, altitude(1211.0, -490.5) - drop.land + 6.5, -490.5],
  [1188.23, 35.66, -506.37],
  [1190.14, 35.76, -515.99],
  [1199.03, 35.86, -517.51],
]

// Solid collision boxes [x, z, width, depth, angle] for the waste enclosure, daycare fence/gazebo and south-side pylon.
export const kmarketBackObstacles: [x: number, z: number, width: number, depth: number, angle: number][] = [
  [1208.3, -459.4, 1.8, 10.6, -KMARKET_LOT_YAW],
  [1181.0, -523.3, 1.6, 0.6, 0.05],
  [1253.0, -523.2, 3.8, 3.8, 0],
  [1245.7, -526.8, 0.5, 15.8, -0.19],
  [1259.2, -515.2, 25.5, 0.5, 0.32],
]
