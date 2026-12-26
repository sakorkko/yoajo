// Tervolan venesatama: local pier coordinates, walkable deck/gangway heights, harbour basin bed cut and lamps.
export const WATER_Y = 27.04
export const DECK_Y = WATER_Y + 0.42
// Below this a vehicle over the river is down on the ice in winter, not on a bridge or a bank above it.
export const ICE_LEVEL = WATER_Y + 1.5
export const PIER_X = 1065.5
export const PIER_Z = -228.1
const UX = 0.6027, UZ = 0.7980, YX = UZ, YZ = -UX
export const PIER_YAW = -Math.atan2(UZ, UX)

function toLocal(x: number, z: number): [number, number] {
  const dx = x - PIER_X, dz = z - PIER_Z
  return [dx * UX + dz * UZ, dx * YX + dz * YZ]
}

function toWorld(sx: number, sy: number): [number, number] {
  return [PIER_X + sx * UX + sy * YX, PIER_Z + sx * UZ + sy * YZ]
}

const rect = (x0: number, y0: number, x1: number, y1: number) =>
  [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => toWorld(x, y))

// Walkable surfaces stamped into surfaces.ts after town.river: main jetty, both returns and both gangways.
// Gangways are 1.65 m wide (walkable on foot, narrower than a car's 1.8 m track).
export const pierWalkable: [number, number][][] = [
  rect(-24.2, -1.25, 24.8, 1.25),
  rect(-24.2, -5.6, -21.8, -1.25),
  rect(22.4, -8.3, 24.8, -1.25),
  rect(-9.275, 1.1, -7.625, 7.2),
  rect(18.425, 1.1, 20.075, 8.6),
]

/** Whether a place on the river is among the moored boats, where nobody rides. */
export function berth(x: number, z: number) {
  const [sx, sy] = toLocal(x, z)
  return Math.abs(sx) < 26 && Math.abs(sy) < 8.5
}

// Deck height for the floating jetty, both sloping gangways and the concrete boat launch ramp.
export function pierHeight(x: number, z: number) {
  const [sx, sy] = toLocal(x, z)
  if (sx >= -24.2 && sx <= 24.8 && sy >= -1.25 && sy <= 1.25) return DECK_Y
  if (sx >= -24.2 && sx <= -21.8 && sy >= -5.6 && sy <= -1.25) return DECK_Y
  if (sx >= 22.4 && sx <= 24.8 && sy >= -8.3 && sy <= -1.25) return DECK_Y
  if (Math.abs(sx + 8.45) <= 0.85 && sy >= 1.1 && sy <= 6.8)
    return WATER_Y + 0.42 + 1.12 * Math.min(1, Math.max(0, (sy - 1.2) / 5.4))
  if (Math.abs(sx - 19.25) <= 0.85 && sy >= 1.1 && sy <= 8.2)
    return WATER_Y + 0.42 + 0.90 * Math.min(1, Math.max(0, (sy - 1.2) / 6.8))
  if (sx >= 31.9 && sx <= 35.9 && sy >= -4.8 && sy <= 8.4)
    return WATER_Y - 0.18 + 1.33 * Math.min(1, Math.max(0, (sy + 5.6) / 14.0))
}

const smoothstep = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)))
  return t * t * (3 - 2 * t)
}

// Smooth bed cut in elevation.ts so the 10 m DEM bank does not poke above the harbour basin water.
export function basinCut(x: number, z: number) {
  const [sx, sy] = toLocal(x, z)
  const along = smoothstep(-32, -26, sx) * (1 - smoothstep(25, 31, sx))
  const across = smoothstep(-18, -12, sy) * (1 - smoothstep(1.5, 5.2, sy))
  return along * across
}

// World positions of the two low jetty lamps (invented) and the shore-path lamp (Street View).
export const pierLamps: [number, number, number][] = [
  [-7.3, 1.05, 2.86],
  [18.0, 1.05, 2.86],
  [18.9, 14.4, 5.34],
].map(([sx, sy, sz]) => {
  const [x, z] = toWorld(sx, sy)
  return [x, WATER_Y + sz, z]
})
