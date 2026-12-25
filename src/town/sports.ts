import * as THREE from 'three/webgpu'
import { diffuseColor, texture, uv } from 'three/tsl'
import { beachSand, wornGround } from './kuurna.js'
import { trodden } from '../secrets/laavut.js'
import { altitude } from '../map/elevation.js'
import { drop } from '../map/levels.js'
import { merged, type Part } from '../render/merge.js'
import { frost } from '../weather/season.js'
import { paint } from '../render/stage.js'
import { rinse } from '../weather/wetness.js'
import type { Solid } from '../map/collide.js'

// Tervolan keskusurheilukenttä (400 m Novotan M track, grass soccer pitch, stands, dugouts,
// 4 floodlight masts, 2 m chain-link perimeter fence with open west vehicle gate & north
// pedestrian gate) and the Kurkiareena / huoltorakennus paved service yard; and Lapinniemen koulu's
// grounds north of the school: fenced artificial-turf pitch, gravel field, futsal pitch and playground.

// A field's local frame: +u along the unit vector (ux, uz), +n to its left on the map; yaw turns a box's local X onto +u.
type Frame = { at: (u: number, n: number) => [number, number], yaw: number }
const frame = (x: number, z: number, ux: number, uz: number): Frame =>
  ({ at: (u, n) => [x + u * ux + n * uz, z + u * uz - n * ux], yaw: -Math.atan2(uz, ux) })

// Track local frame: origin at oval centre, +u ENE along straights, +n NW towards stands.
export const TRACK_X = 1379.46
export const TRACK_Z = 324.58
const track = frame(TRACK_X, TRACK_Z, 0.89542, -0.44522)
const TRACK_YAW = track.yaw

const HALF_S = 42.2
const R_IN = 36.2
const LW = 1.22
const R_OUT4 = R_IN + 4 * LW + 0.72 // 41.80 m outer red edge of 4-lane curves/back straight

export const trackWorld = track.at

// Oval boundary helper (r metres from centreline of the two semicircles + straights).
function ovalPoly(r: number, segs = 28): [number, number][] {
  const pts: [number, number][] = []
  for (let i = 0; i <= segs; i++) {
    const a = -Math.PI / 2 + Math.PI * i / segs
    pts.push(trackWorld(HALF_S + r * Math.cos(a), r * Math.sin(a)))
  }
  for (let i = 0; i <= segs; i++) {
    const a = Math.PI / 2 + Math.PI * i / segs
    pts.push(trackWorld(-HALF_S + r * Math.cos(a), r * Math.sin(a)))
  }
  return pts
}

const rect = (f: Frame, u0: number, u1: number, n0: number, n1: number) =>
  [[u0, n0], [u1, n0], [u1, n1], [u0, n1]].map(([u, n]) => f.at(u, n))
const square = (x: number, z: number, r: number): [number, number][] => [[x - r, z - r], [x + r, z - r], [x + r, z + r], [x - r, z + r]]

// Paved yard polygon connecting parking[11], Kurkiareena south/west entrances, huoltorakennus and north gate.
const YARD_POLY: [number, number][] = [
  [1362.5, 152.5], [1386.5, 156.5], [1386.0, 161.2], [1361.5, 157.0],
]
const MAIN_YARD_POLY: [number, number][] = [
  [1352.0, 211.0], [1371.0, 200.5], [1413.0, 207.8], [1416.0, 202.0], [1423.5, 203.2],
  [1421.8, 216.8], [1407.0, 214.4], [1405.5, 224.2], [1432.5, 228.5], [1430.5, 239.8],
  [1417.0, 238.5], [1348.0, 224.0],
]
// Dark asphalt vehicle entry ramp from the west turning apron through the west gate onto the home straight.
const GATE_APRON_POLY: [number, number][] = [
  trackWorld(-89, 36.5), trackWorld(-55, 36.2), trackWorld(-55, 46.8), trackWorld(-89, 44.5),
]

// Lapinniemen koulu's fields (OSM ways 849570030 and 1458255448, NLS orthophoto, Street View Jul 2022). Origin
// mid-way along their shared side, +u NE: the artificial-turf pitch (70 x 50 m markings) lies at n 0.3..54.3,
// the unfenced gravel field at n -51..0.
export const field = frame(1352.55, -676.2, 0.7276, -0.6862)
const FU = 37.5, FN0 = -51, FN1 = 54.3
// Green ball-stop net with a low mesh fence at its foot all the way round the turf, open only at the south corner of
// the SW end where the path from the school arrives.
export const turfNet = [[-FU, 3.5], [-FU, FN1], [FU, FN1], [FU, 0.3], [-FU, 0.3]].map(([u, n]) => field.at(u, n))
// Wooden floodlight masts found from their orthophoto shadows, with the centre of the field each one lights.
const FIELD_MASTS: [u: number, n: number, aimN: number][] = [[-16, 58.5, 27], [39, 30, 27], [39, 0.8, 0], [39.7, -31.6, -25], [-39.7, -16, -25], [-16, -57.3, -25]]
// The school's boarded futsal pitch (OSM way 1458255444) behind the main block's north-west corner.
const futsal = frame(1340.15, -584.1, 0.3445, -0.9378)
const FUTSAL_BOARDS = [[-10.45, -6], [10.45, -6], [10.45, 6], [-10.45, 6], [-10.45, -6]].map(([u, n]) => futsal.at(u, n))
// Playground sand (OSM way 1458255449) east of the gravel field: two roofed play towers, a gazebo and a swing.
const PLAYGROUND: [number, number][] = [[1443.9, -655.3], [1429.2, -623.5], [1403.5, -631.5], [1409.3, -644.7], [1426.1, -662.3]]
const TOWERS: [number, number][] = [[1423, -648.5], [1426.6, -646.4]]
const GAZEBO: [number, number] = [1436.5, -646]
const swing = frame(1432, -655.5, 0.931, 0.366)

// Drivable/walkable surfaces stamped into surfaces.ts (`pavement` first, then inner `grass` soccer pitch).
export const sportsPaving: [number, number][][] = [
  ovalPoly(R_OUT4),
  rect(track, -58, 65, R_IN, 46.8),
  rect(track, 26, 48, 46.2, 49.0),
  GATE_APRON_POLY,
  YARD_POLY,
  MAIN_YARD_POLY,
  rect(field, -FU, FU, 0, FN1),
  rect(futsal, -10.45, 10.45, -6, 6),
]
// The gravel field and the playground's sand.
export const sportsGravel: [number, number][][] = [
  rect(field, -FU, FU, FN0, 0),
  PLAYGROUND,
]
export const sportsGrass: [number, number][][] = [
  rect(track, -51.5, 51.5, -34.5, 34.5),
]

// Perimeter chain-link fence from OSM way 1458248668 (45 vertices).
// Gap 1 (north gate): open between f44 (1423.6, 240.9) and f0 (1418.8, 239.4) — 5.0 m gap below service yard.
// Gap 2 (west vehicle gate): centred on OSM gate node 5377749834 at f16 (1281.9, 316.2) — 5.6 m open vehicle entry.
const FENCE_NORTH_TO_WEST: [number, number][] = [
  [1418.8, 239.4], [1397.0, 235.8], [1387.5, 234.5], [1376.6, 233.0], [1369.5, 232.9],
  [1363.2, 232.9], [1356.7, 234.1], [1344.6, 238.6], [1331.5, 244.7], [1324.8, 249.2],
  [1311.8, 259.5], [1302.3, 268.8], [1292.1, 279.8], [1284.6, 290.7], [1280.1, 300.6],
  [1279.9, 305.2], [1281.4, 313.4],
]
const FENCE_WEST_TO_NORTH: [number, number][] = [
  [1282.4, 319.0], [1287.3, 346.4], [1290.5, 362.8], [1293.7, 370.3], [1299.5, 378.3],
  [1308.2, 386.1], [1316.3, 391.0], [1325.4, 395.2], [1334.5, 397.7], [1342.6, 398.2],
  [1352.9, 396.7], [1359.8, 394.1], [1449.9, 347.8], [1454.9, 344.4], [1459.0, 340.3],
  [1462.8, 335.0], [1465.6, 329.8], [1469.2, 322.2], [1471.1, 313.2], [1472.4, 303.5],
  [1472.2, 298.4], [1471.1, 290.7], [1468.4, 282.2], [1456.2, 262.6], [1451.9, 257.7],
  [1446.1, 253.5], [1438.6, 248.3], [1432.0, 244.4], [1423.6, 240.9],
]
// Closed half of the north pedestrian gate (west side, 2.5 m), leaving ~2.5 m open for foot traffic.
const NORTH_GATE_CLOSED: [number, number][] = [[1418.8, 239.4], [1421.2, 240.2]]
// Swung-open west double gate wings folded inward along the asphalt apron edges (keep the 5.6 m road clear).
const WEST_GATE_LEAF_N: [number, number][] = [[1281.4, 313.4], [1284.0, 312.6]]
const WEST_GATE_LEAF_S: [number, number][] = [[1282.4, 319.0], [1285.1, 318.8]]
const NORTH_GATE_LEAF_OPEN: [number, number][] = [[1423.6, 240.9], [1423.1, 243.3]]

/** The track's fence with its gates, and the futsal boards, with their heights. */
export const sportsFences: [line: number[][], height: number][] = [
  ...[FENCE_NORTH_TO_WEST, FENCE_WEST_TO_NORTH, NORTH_GATE_CLOSED, WEST_GATE_LEAF_N, WEST_GATE_LEAF_S, NORTH_GATE_LEAF_OPEN].map((line): [number[][], number] => [line, 2]),
  [FUTSAL_BOARDS, 1],
]

// Solid outlines with their heights, stamped in surfaces.ts: the dugouts, floodlight masts, play towers, gazebo and swing.
const DUGOUTS: [u0: number, u1: number][] = [[-47, -37], [27, 37]]
const MASTS_U = [-54.0, -24.5, 5.0, 34.5]
const MAST_N = 48.2

export const sportsSolids: [outline: number[][], height: number][] = [
  ...DUGOUTS.map(([u0, u1]) => [rect(track, u0, u1, 47.1, 49.9), 2.4] as [number[][], number]),
  ...MASTS_U.map(u => [rect(track, u - 0.35, u + 0.35, MAST_N - 0.35, MAST_N + 0.35), 11.5] as [number[][], number]),
  ...FIELD_MASTS.map(([u, n]) => [square(...field.at(u, n), 0.35), 15] as [number[][], number]),
  ...TOWERS.map(([x, z]) => [square(x, z, 1.1), 4.1] as [number[][], number]),
  [square(...GAZEBO, 1.5), 3.6],
  [rect(swing, -2.2, 2.2, -0.8, 0.8), 2.45],
]
// Gravel parking lot lamps: 3 steel poles along the east edge of parking[11], facing Kurkiareena.
const PARKING_LAMPS: [number, number][] = [[1371.0, 145.0], [1365.5, 175.0], [1360.5, 205.0]]
export const parkingLampSolids = PARKING_LAMPS.map(([x, z]): Solid => [x, z, 0.21, 0.21, 6.8])

// Track texture bounds in local (u, n) metres.
const U0 = -90, U1 = 88, N0 = -44, N1 = 50
const DU = U1 - U0, DN = N1 - N0

function trackTexture() {
  return paint(2048, 1080, (c, w, h) => {
    const px = (u: number) => (u - U0) / DU * w
    const py = (n: number) => (N1 - n) / DN * h // +n at top of canvas (v=1 -> local +n)
    const sx = w / DU, sy = h / DN
    c.clearRect(0, 0, w, h)

    const ovalPath = (r: number) => {
      c.beginPath()
      c.moveTo(px(-HALF_S), py(r))
      c.lineTo(px(HALF_S), py(r))
      c.ellipse(px(HALF_S), py(0), r * sx, r * sy, 0, -Math.PI / 2, Math.PI / 2, false)
      c.lineTo(px(-HALF_S), py(-r))
      c.ellipse(px(-HALF_S), py(0), r * sx, r * sy, 0, Math.PI / 2, -Math.PI / 2, false)
      c.closePath()
    }

    // 1. Dark asphalt west vehicle entry apron (leads from west gate onto home straight).
    c.fillStyle = '#3b4045'
    c.beginPath()
    c.moveTo(px(-89), py(36.5))
    c.lineTo(px(-55), py(36.2))
    c.lineTo(px(-55), py(46.8))
    c.lineTo(px(-89), py(44.5))
    c.closePath()
    c.fill()

    // 2. Main terracotta-red Novotan M running track: 4-lane oval + 6-lane NW home straight + sprint chutes.
    c.fillStyle = '#9e3b2b'
    ovalPath(R_OUT4)
    c.fill()
    // Home straight + sprint chutes (u = -58 .. +65, n = R_IN .. 46.8) + timing pad at ENE dugout.
    c.fillRect(px(-58), py(46.8), 123 * sx, (46.8 - R_IN) * sy)
    c.fillRect(px(26), py(49.0), 22 * sx, 3.0 * sy)

    // 3. Inside the inner oval: ENE dark asphalt D-zone & WSW red long-jump D-zone.
    c.save()
    ovalPath(R_IN + 0.1)
    c.clip()
    // ENE D-zone: dark asphalt high-jump / shot-put / javelin apron inside the east curve.
    c.fillStyle = '#3c4044'
    c.fillRect(px(51.4), py(R_IN + 1), (R_IN + HALF_S - 51.4 + 2) * sx, (2 * R_IN + 2) * sy)
    // Concrete inner curb strip along the ENE asphalt edge next to the grass pitch.
    c.fillStyle = '#9b9d99'
    c.fillRect(px(51.4), py(34.5), 0.35 * sx, 69 * sy)
    // White shot-put throwing circle at the NW corner of the ENE D-zone.
    c.fillStyle = '#d4d6d2'
    c.beginPath()
    c.ellipse(px(56.5), py(27.5), 1.15 * sx, 1.15 * sy, 0, 0, Math.PI * 2)
    c.fill()
    c.strokeStyle = '#eceee9'
    c.lineWidth = 1.6
    c.beginPath()
    c.ellipse(px(56.5), py(27.5), 1.15 * sx, 1.15 * sy, 0, 0, Math.PI * 2)
    c.stroke()
    // Red Novotan javelin runway cutting across the middle of the ENE D-zone.
    c.fillStyle = '#9c3a2b'
    c.fillRect(px(51.8), py(2.1), 27.5 * sx, 4.2 * sy)
    c.strokeStyle = '#eceee8'
    c.lineWidth = 1.5
    c.strokeRect(px(51.8), py(2.0), 26.8 * sx, 4.0 * sy)
    // Dark green high-jump mat on the ENE D-zone south of the javelin runway.
    c.fillStyle = '#2d583c'
    c.fillRect(px(66.5), py(-6.0), 6.2 * sx, 4.4 * sy)
    c.strokeStyle = '#5a8267'
    c.lineWidth = 1.4
    c.strokeRect(px(66.5), py(-6.0), 6.2 * sx, 4.4 * sy)

    // WSW D-zone: red Novotan long-jump / triple-jump area inside the west curve.
    c.fillStyle = '#9c3a2b'
    c.fillRect(px(-R_IN - HALF_S - 2), py(R_IN + 1), (R_IN + HALF_S - 51.4 + 2) * sx, (2 * R_IN + 2) * sy)
    // Long-jump runways & bright warm sand landing pit.
    c.strokeStyle = '#ebeae4'
    c.lineWidth = 1.5
    for (const rn of [-17.5, -15.8, -1.2, 0.5]) {
      c.beginPath(); c.moveTo(px(-77), py(rn)); c.lineTo(px(-53), py(rn)); c.stroke()
    }
    c.fillStyle = '#d8cbb0'
    c.fillRect(px(-62.5), py(0.5), 8.5 * sx, 3.2 * sy)
    c.strokeStyle = '#b4b2aa'
    c.lineWidth = 2
    c.strokeRect(px(-62.5), py(0.5), 8.5 * sx, 3.2 * sy)
    c.restore()

    // 4. Punch out the inner grass area (soccer pitch + 2 m grass apron on NW/SE, leaving both D-zones).
    c.save()
    c.globalCompositeOperation = 'destination-out'
    c.fillStyle = '#000'
    c.fillRect(px(-51.4), py(R_IN), 102.8 * sx, 2 * R_IN * sy)
    c.restore()

    // Subtle polyurethane surface grain over all opaque areas.
    c.save()
    c.globalCompositeOperation = 'source-atop'
    speckle(c, 4001, 18000, 'rgba(255,245,235,0.06)', 'rgba(20,10,8,0.08)', 0, 0, w, h)
    c.restore()

    // 5. Crisp white painted lane lines (5 cm scale), inner curb, start/finish lines & yellow stagger ticks.
    // Inner concrete/white kerb around the entire inner oval.
    c.strokeStyle = '#d8dad5'
    c.lineWidth = 3.0
    ovalPath(R_IN)
    c.stroke()

    // 4 concentric oval lanes (5 white lines).
    c.strokeStyle = '#f2f1ec'
    c.lineWidth = 1.6
    for (let lane = 0; lane <= 4; lane++) {
      ovalPath(R_IN + 0.30 + lane * LW)
      c.stroke()
    }
    // 6-lane home straight + sprint chute extensions (u = -56.5 .. +63.5).
    for (let lane = 0; lane <= 6; lane++) {
      const n = R_IN + 0.30 + lane * LW
      c.beginPath()
      c.moveTo(px(-56.5), py(n))
      c.lineTo(px(63.5), py(n))
      c.stroke()
    }
    // Finish line (u = -36) and 100 m start line (u = +64), plus sprint chute cross-line at u = +42.2.
    c.lineWidth = 2.6
    for (const u of [-36, 63.5]) {
      c.beginPath()
      c.moveTo(px(u), py(R_IN + 0.2))
      c.lineTo(px(u), py(R_IN + 0.30 + 6 * LW))
      c.stroke()
    }
    // Yellow stagger start ticks along the ENE curve (seen in ref-kentta.jpg).
    c.strokeStyle = '#e5be3b'
    c.lineWidth = 2.0
    for (let lane = 1; lane <= 3; lane++) {
      const r = R_IN + 0.30 + (lane + 0.5) * LW
      const ang = -0.35 + lane * 0.13
      const r0 = r - LW * 0.45, r1 = r + LW * 0.45
      c.beginPath()
      c.moveTo(px(HALF_S + r0 * Math.cos(ang)), py(r0 * Math.sin(ang)))
      c.lineTo(px(HALF_S + r1 * Math.cos(ang)), py(r1 * Math.sin(ang)))
      c.stroke()
    }
  })
}

// Seeded light/dark grain dots over the canvas rectangle x, y, w, h.
function speckle(c: CanvasRenderingContext2D, seed: number, count: number, light: string, dark: string, x: number, y: number, w: number, h: number) {
  const rng = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296)
  for (let i = 0; i < count; i++) {
    c.fillStyle = rng() > 0.5 ? light : dark
    const d = 1 + rng() * 2.5
    c.fillRect(x + rng() * w, y + rng() * h, d, d)
  }
}

// Mown stripes across the canvas rectangle x, y, w, h, one every `step` pixels.
function mown(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, step: number, light: string, dark: string) {
  for (let i = 0; i * step < w; i++) {
    c.fillStyle = i % 2 ? light : dark
    c.fillRect(x + i * step, y, Math.min(step + 1, w - i * step), h)
  }
  speckle(c, 9102, w * h / 58, 'rgba(220,235,170,0.05)', 'rgba(18,32,12,0.07)', x, y, w, h)
}

// White football markings for a len x wid pitch whose centre spot is at px(0), py(0) (sx, sy pixels per metre):
// penalty and goal areas of the given depth and width, penalty spot and arcs, centre circle of radius `circle`.
function pitchLines(c: CanvasRenderingContext2D, px: (u: number) => number, py: (n: number) => number, sx: number, sy: number,
  len: number, wid: number, box: number, boxW: number, goal: number, goalW: number, spot: number, circle: number) {
  const l = len / 2, arc = Math.acos((box - spot) / circle)
  c.strokeStyle = c.fillStyle = '#eceee6'
  c.strokeRect(px(-l), py(wid / 2), len * sx, wid * sy)
  c.beginPath(); c.moveTo(px(0), py(-wid / 2)); c.lineTo(px(0), py(wid / 2)); c.stroke()
  c.beginPath(); c.ellipse(px(0), py(0), circle * sx, circle * sy, 0, 0, Math.PI * 2); c.stroke()
  c.beginPath(); c.arc(px(0), py(0), 3.2, 0, Math.PI * 2); c.fill()
  for (const side of [-1, 1]) {
    c.strokeRect(px(side < 0 ? -l : l - box), py(boxW / 2), box * sx, boxW * sy)
    c.strokeRect(px(side < 0 ? -l : l - goal), py(goalW / 2), goal * sx, goalW * sy)
    const pen = side * (l - spot), a0 = side < 0 ? -arc : Math.PI - arc
    c.beginPath(); c.arc(px(pen), py(0), 2.5, 0, Math.PI * 2); c.fill()
    c.beginPath(); c.ellipse(px(pen), py(0), circle * sx, circle * sy, 0, a0, a0 + 2 * arc); c.stroke()
  }
}

function pitchTexture() {
  return paint(1024, 680, (c, w, h) => {
    // Mowed alternating grass stripes on the 102 m x 68 m soccer pitch, with a small outer grass margin.
    mown(c, 0, 0, w, h, w / 18, '#4a6b31', '#3f5f29')
    const sx = w / 106, sy = h / 72
    c.lineWidth = 2.4
    pitchLines(c, u => (u + 53) * sx, n => (36 - n) * sy, sx, sy, 102, 68, 16.5, 40.32, 5.5, 18.32, 11, 9.15)
  })
}

// Lapinniemi fields on one canvas over u -FU..FU, n FN0..FN1: artificial turf with 8-a-side markings above the
// gravel field, whose winter drift rings still show in the orthophoto.
function fieldTexture() {
  return paint(1024, Math.round(1024 * (FN1 - FN0) / (2 * FU)), (c, w, h) => {
    const s = w / (2 * FU), px = (u: number) => (u + FU) * s, py = (n: number) => (FN1 - n) * s
    c.fillStyle = '#9a917f'
    c.fillRect(0, 0, w, h)
    speckle(c, 77, 20000, 'rgba(240,232,214,0.12)', 'rgba(42,36,30,0.12)', 0, 0, w, h)
    c.strokeStyle = 'rgba(226,220,204,0.3)'
    c.lineWidth = 2
    for (const [u, n, a, b] of [[-5, -24, 14, 11], [3, -28, 10, 13], [-15, -32, 9, 8], [9, -19, 12, 9], [-25, -39, 6, 6]]) {
      c.beginPath(); c.ellipse(px(u), py(n), a * s, b * s, 0, 0, Math.PI * 2); c.stroke()
    }
    mown(c, 0, 0, w, py(0.3), 5 * s, '#3d7536', '#346a2f')
    c.lineWidth = 1.8
    pitchLines(c, px, n => py(n + 27.3), s, s, 70, 50, 11, 31, 5, 16, 8, 5)
  })
}

// Futsal pitch, 21 x 12 m: outline, halfway line, centre circle and the D-shaped penalty areas.
function futsalTexture() {
  return paint(448, 256, (c, w, h) => {
    c.fillStyle = '#4f7b49'
    c.fillRect(0, 0, w, h)
    speckle(c, 9102, 2000, 'rgba(220,235,170,0.05)', 'rgba(18,32,12,0.07)', 0, 0, w, h)
    const s = w / 21, px = (u: number) => (u + 10.5) * s, py = (n: number) => (6 - n) * s
    c.strokeStyle = '#e6e8e0'
    c.lineWidth = 2
    c.strokeRect(px(-10), py(5.6), 20 * s, 11.2 * s)
    c.beginPath(); c.moveTo(px(0), py(-5.6)); c.lineTo(px(0), py(5.6)); c.stroke()
    c.beginPath(); c.arc(px(0), py(0), 2 * s, 0, Math.PI * 2); c.stroke()
    for (const side of [-1, 1]) {
      c.beginPath(); c.arc(px(side * 10), py(0), 4 * s, side * Math.PI / 2, -side * Math.PI / 2); c.stroke()
    }
  })
}

function yardTexture(ground: string) {
  return paint(256, 256, (c, w, h) => {
    c.fillStyle = ground
    c.fillRect(0, 0, w, h)
    speckle(c, 2024, 4500, 'rgba(220,218,210,0.09)', 'rgba(22,22,20,0.11)', 0, 0, w, h)
  })
}

// Procedural diamond chain-link fence texture (1 m tile) for transparent fence panels.
function chainLinkTexture() {
  return paint(128, 128, (c, w, h) => {
    c.clearRect(0, 0, w, h)
    c.strokeStyle = '#aeb6bc'
    c.lineWidth = 2.2
    const step = 16
    for (let i = -h; i < w + h; i += step) {
      c.beginPath(); c.moveTo(i, 0); c.lineTo(i + h, h); c.stroke()
      c.beginPath(); c.moveTo(i + h, 0); c.lineTo(i, h); c.stroke()
    }
  })
}

// Terrain-following subdivided grid mesh in a field's local (u, n) coordinates.
function localGridMesh(f: Frame, u0: number, u1: number, n0: number, n1: number, cols: number, rows: number, lift: number, material: THREE.Material) {
  const pos: number[] = [], uvs: number[] = [], idx: number[] = []
  for (let r = 0; r <= rows; r++) {
    const v = r / rows, n = n0 + (n1 - n0) * v
    for (let col = 0; col <= cols; col++) {
      const uFrac = col / cols, u = u0 + (u1 - u0) * uFrac
      const [x, z] = f.at(u, n)
      pos.push(x, altitude(x, z) + lift, z)
      uvs.push(uFrac, v)
    }
  }
  const stride = cols + 1
  for (let r = 0; r < rows; r++) for (let col = 0; col < cols; col++) {
    const a = r * stride + col, b = a + 1, c = a + stride, d = c + 1
    idx.push(a, b, c, b, d, c)
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geo.setIndex(idx)
  geo.computeVertexNormals()
  const mesh = new THREE.Mesh(geo, material)
  mesh.receiveShadow = true
  return mesh
}

// Terrain-following subdivided polygon mesh (clipped to 3 m cells) for the Kurkiareena service yard.
function polySurfaceMesh(polys: [number, number][][], lift: number, material: THREE.Material) {
  const pos: number[] = [], uvs: number[] = [], idx: number[] = []
  for (const coords of polys) {
    const xs = coords.map(p => p[0]), zs = coords.map(p => p[1])
    const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs)
    for (let x = x0; x < x1; x += 3) for (let z = z0; z < z1; z += 3) {
      let cell: [number, number][] = coords
      for (const [axis, limit, sign] of [[0, x, 1], [0, x + 3, -1], [1, z, 1], [1, z + 3, -1]] as const) {
        const cut: [number, number][] = []
        cell.forEach((a, i) => {
          const b = cell[(i + 1) % cell.length]
          const p = (a[axis] - limit) * sign, q = (b[axis] - limit) * sign
          if (p >= 0) cut.push(a)
          if (p * q < 0) cut.push([a[0] + (b[0] - a[0]) * p / (p - q), a[1] + (b[1] - a[1]) * p / (p - q)])
        })
        cell = cut
      }
      if (cell.length < 3) continue
      const base = pos.length / 3
      for (const [px, pz] of cell) {
        pos.push(px, altitude(px, pz) + lift, pz)
        uvs.push(px / 8, pz / 8)
      }
      for (const tri of THREE.ShapeUtils.triangulateShape(cell.map(([px, pz]) => new THREE.Vector2(px, pz)), [])) {
        idx.push(base + tri[0], base + tri[2], base + tri[1])
      }
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geo.setIndex(idx)
  geo.computeVertexNormals()
  const mesh = new THREE.Mesh(geo, material)
  mesh.receiveShadow = true
  return mesh
}

// Soft warm floodlight spill map in local (u, n) bounds so floodlights at the (u, n) spots wash a surface at night.
function floodSpillTexture(u0: number, u1: number, n0: number, n1: number, spots: [number, number][]) {
  const du = u1 - u0, dn = n1 - n0
  const tex = paint(256, Math.round(256 * dn / du), (c, w, h) => {
    c.fillStyle = '#000'
    c.fillRect(0, 0, w, h)
    for (const [u, n] of spots) {
      const cx = (u - u0) / du * w, cy = (n1 - n) / dn * h
      const r = 34 / du * w
      const g = c.createRadialGradient(cx, cy, 0, cx, cy, r)
      g.addColorStop(0, '#ffd8a2')
      g.addColorStop(0.42, '#a87e4d')
      g.addColorStop(1, '#00000000')
      c.fillStyle = g
      c.fillRect(cx - r, cy - r, r * 2, r * 2)
    }
  })
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping
  return tex
}

export function addSports(scene: THREE.Scene, lamps: THREE.Vector3[]) {
  // 1. Ground surfaces: Novotan M running track + D-zones + west gate apron, grass soccer pitch, and service yard.
  const trackMap = trackTexture()
  trackMap.wrapS = trackMap.wrapT = THREE.ClampToEdgeWrapping
  const spots = MASTS_U.map((u): [number, number] => [u, 38])
  const trackSpill = floodSpillTexture(U0, U1, N0, N1, spots)
  const trackMat = new THREE.MeshStandardNodeMaterial({
    map: trackMap, alphaTest: 0.4, roughness: 0.86, side: THREE.DoubleSide,
  })
  trackMat.emissiveNode = texture(trackSpill, uv()).rgb.mul(diffuseColor.rgb).mul(0.85)
  scene.add(localGridMesh(track, U0, U1, N0, N1, 72, 38, -0.685, trackMat))

  const pitchMap = pitchTexture()
  pitchMap.wrapS = pitchMap.wrapT = THREE.ClampToEdgeWrapping
  const pitchSpill = floodSpillTexture(-53, 53, -36, 36, spots)
  const pitchMat = new THREE.MeshStandardNodeMaterial({
    map: pitchMap, roughness: 0.96, side: THREE.DoubleSide,
  })
  pitchMat.emissiveNode = texture(pitchSpill, uv()).rgb.mul(diffuseColor.rgb).mul(0.65)
  scene.add(localGridMesh(track, -53, 53, -36, 36, 36, 24, -0.766, pitchMat))

  const yardMat = new THREE.MeshStandardNodeMaterial({
    map: yardTexture('#535552'), roughness: 0.88, side: THREE.DoubleSide,
  })
  scene.add(polySurfaceMesh([YARD_POLY, MAIN_YARD_POLY], -0.674, yardMat))

  // Lapinniemi: turf and gravel fields under their masts' spill, the futsal pitch and the playground sand.
  const fieldMat = new THREE.MeshStandardNodeMaterial({ map: fieldTexture(), roughness: 0.92, side: THREE.DoubleSide })
  fieldMat.emissiveNode = texture(floodSpillTexture(-FU, FU, FN0, FN1, FIELD_MASTS.map(([u, n]) => [u, n])), uv()).rgb.mul(diffuseColor.rgb).mul(0.7)
  scene.add(localGridMesh(field, -FU, FU, FN0, FN1, 30, 42, -0.7, fieldMat))
  const futsalMat = new THREE.MeshStandardNodeMaterial({ map: futsalTexture(), roughness: 0.9 })
  const sandMat = new THREE.MeshStandardNodeMaterial({ map: yardTexture('#b3a07c'), roughness: 0.95 })
  scene.add(localGridMesh(futsal, -10.45, 10.45, -6, 6, 6, 4, -0.7, futsalMat))
  scene.add(polySurfaceMesh([PLAYGROUND], -0.7, sandMat))
  const beachMat = new THREE.MeshStandardNodeMaterial({ map: yardTexture('#d8c49c'), roughness: 0.95 })
  const wornMat = new THREE.MeshStandardNodeMaterial({ map: yardTexture('#93845f'), roughness: 0.95 })
  scene.add(polySurfaceMesh([beachSand], -0.7, beachMat), polySurfaceMesh([...wornGround, ...trodden], -0.73, wornMat))

  // 2. Merged shapes for all posts, rails, masts, stands, dugouts and goals.
  const boxGeo = new THREE.BoxGeometry()
  const cylGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, 10)
  const metalMat = new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0.35, vertexColors: true })
  const solidMat = new THREE.MeshStandardMaterial({ roughness: 0.85, vertexColors: true })
  const glowMat = new THREE.MeshBasicMaterial({ color: 0xfff4d8, vertexColors: true })
  for (const material of [trackMat, pitchMat, yardMat, fieldMat, futsalMat, sandMat, beachMat, wornMat, metalMat, solidMat]) frost(material)
  for (const material of [trackMat, yardMat, futsalMat]) rinse(material)
  for (const material of [pitchMat, fieldMat, sandMat, beachMat, wornMat]) rinse(material, .8)
  const batches = new Map<string, { mat: THREE.Material, parts: Part[], shadow: boolean }>()
  const dummy = new THREE.Object3D()
  const color = new THREE.Color()

  function push(geo: THREE.BufferGeometry, mat: THREE.Material, m: THREE.Matrix4, hex: number, shadow = true) {
    const key = `${mat.id} ${shadow} ${Math.round(m.elements[12] / 400)}`
    if (!batches.has(key)) batches.set(key, { mat, parts: [], shadow })
    batches.get(key)!.parts.push({ geometry: geo, matrix: m.clone(), color: hex })
  }

  function placeBox(x: number, y: number, z: number, sx: number, sy: number, sz: number, yaw: number, hex: number, mat: THREE.Material = solidMat, shadow = true) {
    dummy.position.set(x, y, z)
    dummy.rotation.set(0, yaw, 0)
    dummy.scale.set(sx, sy, sz)
    dummy.updateMatrix()
    push(boxGeo, mat, dummy.matrix, hex, shadow)
  }

  function placeCyl(x: number, y: number, z: number, d: number, h: number, hex: number, mat = metalMat, shadow = true) {
    dummy.position.set(x, y, z)
    dummy.rotation.set(0, 0, 0)
    dummy.scale.set(d, h, d)
    dummy.updateMatrix()
    push(cylGeo, mat, dummy.matrix, hex, shadow)
  }

  function placeSpan(ax: number, ay: number, az: number, bx: number, by: number, bz: number, w: number, h: number, hex: number, mat = metalMat) {
    const dx = bx - ax, dy = by - ay, dz = bz - az, len = Math.hypot(dx, dy, dz)
    if (len < 0.05) return
    dummy.position.set((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2)
    dummy.lookAt(bx, by, bz)
    dummy.scale.set(w, h, len)
    dummy.updateMatrix()
    push(boxGeo, mat, dummy.matrix, hex, false)
  }

  // 3. Chain-link fences & open gates (instanced posts/rails + 1 merged chain-link mesh tinted per fence by vertex
  // colour): the track's 2.0 m galvanised perimeter, and Lapinniemi's green turf fence and ball-stop net.
  const fenceH = 2.0
  const meshPos: number[] = [], meshUv: number[] = [], meshCol: number[] = [], meshIdx: number[] = []
  const addFenceChain = (pts: [number, number][], isGateLeaf = false, h = fenceH, post = 0x9aa3a8, link = 0xffffff) => {
    // Ball-stop nets hang between posts 5 m apart, fences between posts every 3 m.
    const spacing = h > 3 ? 5 : 3
    color.setHex(link)
    for (let i = 0; i < pts.length - 1; i++) {
      const [x0, z0] = pts[i], [x1, z1] = pts[i + 1]
      const len = Math.hypot(x1 - x0, z1 - z0)
      if (len < 0.1) continue
      const steps = isGateLeaf ? 1 : Math.max(1, Math.round(len / spacing))
      for (let s = 0; s < steps; s++) {
        const f0 = s / steps, f1 = (s + 1) / steps
        const ax = x0 + (x1 - x0) * f0, az = z0 + (z1 - z0) * f0
        const bx = x0 + (x1 - x0) * f1, bz = z0 + (z1 - z0) * f1
        const ay = altitude(ax, az) - drop.land, by = altitude(bx, bz) - drop.land
        const segLen = Math.hypot(bx - ax, bz - az)
        // Posts at segment start (and end of whole polyline); heavier posts at gate ends.
        const gateEnd = isGateLeaf || (i === 0 && s === 0) || (i === pts.length - 2 && s === steps - 1)
        const postD = gateEnd || h > 3 ? 0.095 : 0.055
        if (!isGateLeaf || s === 0) placeCyl(ax, ay + h / 2, az, postD, h + 0.12, post)
        if (i === pts.length - 2 && s === steps - 1) placeCyl(bx, by + h / 2, bz, postD, h + 0.12, post)
        // Top & bottom rails (and mid bar on gate leaves).
        placeSpan(ax, ay + h - 0.04, az, bx, by + h - 0.04, bz, 0.045, 0.045, post)
        placeSpan(ax, ay + 0.12, az, bx, by + 0.12, bz, 0.04, 0.04, post)
        if (isGateLeaf) placeSpan(ax, ay + h * 0.5, az, bx, by + h * 0.5, bz, 0.04, 0.04, post)
        // Chain-link quad
        const base = meshPos.length / 3
        meshPos.push(ax, ay + 0.1, az, bx, by + 0.1, bz, ax, ay + h - 0.05, az, bx, by + h - 0.05, bz)
        meshUv.push(0, 0, segLen, 0, 0, h, segLen, h)
        meshCol.push(color.r, color.g, color.b, color.r, color.g, color.b, color.r, color.g, color.b, color.r, color.g, color.b)
        meshIdx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2)
      }
    }
  }
  addFenceChain(FENCE_NORTH_TO_WEST)
  addFenceChain(FENCE_WEST_TO_NORTH)
  addFenceChain(NORTH_GATE_CLOSED, true)
  addFenceChain(WEST_GATE_LEAF_N, true)
  addFenceChain(WEST_GATE_LEAF_S, true)
  addFenceChain(NORTH_GATE_LEAF_OPEN, true)
  addFenceChain(turfNet, false, 1.1, 0x1f5a35, 0x2fd464)
  addFenceChain(turfNet, false, 6.5, 0x1f5a35, 0x2fd464)

  const linkGeo = new THREE.BufferGeometry()
  linkGeo.setAttribute('position', new THREE.Float32BufferAttribute(meshPos, 3))
  linkGeo.setAttribute('uv', new THREE.Float32BufferAttribute(meshUv, 2))
  linkGeo.setAttribute('color', new THREE.Float32BufferAttribute(meshCol, 3))
  linkGeo.setIndex(meshIdx)
  linkGeo.computeVertexNormals()
  const linkMat = new THREE.MeshStandardMaterial({
    map: chainLinkTexture(), vertexColors: true, transparent: true, opacity: 0.88, depthWrite: false, roughness: 0.55, metalness: 0.4, side: THREE.DoubleSide,
  })
  const linkMesh = new THREE.Mesh(linkGeo, linkMat)
  linkMesh.receiveShadow = true
  scene.add(linkMesh)

  // 4. Floodlight mast at (x, z), h m tall on a concrete plinth: cap, crossbar and twin dark housings with bright lenses
  // tilted down towards the unit direction (fx, fz).
  const floodMast = (x: number, z: number, h: number, fx: number, fz: number, d: number, hex: number) => {
    const gy = altitude(x, z) - drop.land, yaw = Math.atan2(fx, fz)
    placeCyl(x, gy + 0.25, z, d + 0.26, 0.7, 0x8a8c88, solidMat)
    placeCyl(x, gy + h / 2, z, d, h, hex)
    placeCyl(x, gy + h + 0.06, z, 1.05, 0.12, 0x5c6368)
    placeBox(x + fx * 0.18, gy + h - 0.28, z + fz * 0.18, 1.15, 0.09, 0.09, yaw, 0x4b5156, metalMat)
    for (const side of [-0.36, 0.36]) {
      dummy.position.set(x + fz * side + fx * 0.32, gy + h - 0.34, z - fx * side + fz * 0.32)
      dummy.rotation.set(0.55, yaw, 0, 'YXZ')
      dummy.scale.set(0.42, 0.34, 0.26)
      dummy.updateMatrix()
      push(boxGeo, metalMat, dummy.matrix.clone(), 0x262a2e, false)
      dummy.position.set(x + fz * side + fx * 0.44, gy + h - 0.42, z - fx * side + fz * 0.44)
      dummy.scale.set(0.36, 0.26, 0.04)
      dummy.updateMatrix()
      push(boxGeo, glowMat, dummy.matrix.clone(), 0xffffff, false)
    }
    lamps.push(new THREE.Vector3(x + fx * 0.8, gy + h - 0.6, z + fz * 0.8))
  }
  // 4 tall galvanised stadium masts along the track's NW home straight (ref-kentta.jpg), facing -n.
  for (const u of MASTS_U) floodMast(...trackWorld(u, MAST_N), 11.4, 0.44522, 0.89542, 0.22, 0xa8b0b5)
  // Lapinniemi's 15 m wooden poles (Street View), each aimed at the middle of its field.
  for (const [u, n, aimN] of FIELD_MASTS) {
    const [x, z] = field.at(u, n), [ax, az] = field.at(0, aimN), l = Math.hypot(ax - x, az - z)
    floodMast(x, z, 15, (ax - x) / l, (az - z) / l, 0.32, 0x6e6458)
  }

  // 5. White tubular barrier rail along the NW outer track edge (seen in ref-kentta.jpg).
  const railRanges: [number, number][] = [[-56, -47.5], [-36.5, 26.5], [37.5, 45]]
  for (const [u0, u1] of railRanges) {
    const steps = Math.max(1, Math.round((u1 - u0) / 2.8))
    for (let i = 0; i <= steps; i++) {
      const u = u0 + (u1 - u0) * i / steps
      const [rx, rz] = trackWorld(u, 46.9)
      const gy = altitude(rx, rz) - 0.72
      placeCyl(rx, gy + 0.48, rz, 0.055, 0.96, 0xe8eae6, solidMat)
      if (i < steps) {
        const uNext = u0 + (u1 - u0) * (i + 1) / steps
        const [nx2, nz2] = trackWorld(uNext, 46.9)
        const gy2 = altitude(nx2, nz2) - 0.72
        placeSpan(rx, gy + 0.90, rz, nx2, gy2 + 0.90, nz2, 0.05, 0.05, 0xedece8, solidMat)
        placeSpan(rx, gy + 0.50, rz, nx2, gy2 + 0.50, nz2, 0.04, 0.04, 0xedece8, solidMat)
      }
    }
  }

  // 6. Two low metal-roofed trackside dugouts / shelters along the NW straight (ortho-track.png).
  for (const [u0, u1] of DUGOUTS) {
    const uc = (u0 + u1) / 2, len = u1 - u0, dep = 2.7
    const [cx, cz] = trackWorld(uc, 48.5)
    const gy = altitude(cx, cz) - 0.74
    // Concrete floor slab
    placeBox(cx, gy + 0.06, cz, len, 0.22, dep, TRACK_YAW, 0x7c7e7a)
    // Back wall (towards stands, +n) & two side walls
    const [bx, bz] = trackWorld(uc, 49.8)
    placeBox(bx, gy + 1.15, bz, len, 2.15, 0.12, TRACK_YAW, 0x4a5056)
    for (const end of [u0 + 0.06, u1 - 0.06]) {
      const [ex, ez] = trackWorld(end, 48.5)
      placeBox(ex, gy + 1.18, ez, 0.12, 2.20, dep, TRACK_YAW, 0x4a5056)
      // Front steel corner posts
      const [px, pz] = trackWorld(end, 47.2)
      placeBox(px, gy + 1.25, pz, 0.10, 2.40, 0.10, TRACK_YAW, 0x9aa2a8, metalMat)
    }
    // The steel frame outside the plates: uprights, rails and a kickboard, and a beam that carries the roof's front.
    for (let u = u0; u <= u1; u += len / 5) {
      const [x, z] = trackWorld(u, 49.88)
      placeBox(x, gy + 1.15, z, 0.07, 2.15, 0.08, TRACK_YAW, 0x9aa2a8, metalMat, false)
    }
    const [ox, oz] = trackWorld(uc, 49.88), [fx, fz] = trackWorld(uc, 47.2)
    for (const h of [0.75, 1.5]) placeBox(ox, gy + h, oz, len, 0.05, 0.06, TRACK_YAW, 0x9aa2a8, metalMat, false)
    placeBox(ox, gy + 0.22, oz, len, 0.3, 0.05, TRACK_YAW, 0x8a7a62, solidMat, false)
    placeBox(fx, gy + 2.36, fz, len, 0.12, 0.08, TRACK_YAW, 0x9aa2a8, metalMat)
    for (const end of [u0 - 0.03, u1 + 0.03]) for (const h of [0.75, 1.5]) {
      const [x, z] = trackWorld(end, 48.5)
      placeBox(x, gy + h, z, 0.06, 0.05, dep, TRACK_YAW, 0x9aa2a8, metalMat, false)
    }
    // Sloped pale-grey metal roof (higher at front facing track, lower at back)
    dummy.position.set(cx, gy + 2.32, cz)
    dummy.rotation.set(-0.11, TRACK_YAW, 0, 'YXZ')
    dummy.scale.set(len + 0.5, 0.12, dep + 0.55)
    dummy.updateMatrix()
    push(boxGeo, metalMat, dummy.matrix.clone(), 0xc2c8cc)
    // Wooden bench inside each dugout
    const [benchX, benchZ] = trackWorld(uc, 49.25)
    placeBox(benchX, gy + 0.50, benchZ, len - 0.8, 0.07, 0.45, TRACK_YAW, 0x9a7d58)
  }

  // 7. 4-tier spectator stands (katsomo) stepping up the NW grassy embankment (ref-kentta.jpg & ortho-track.png).
  const tiers: [n: number, u0: number, u1: number][] = [
    [52.2, -56, 44],
    [53.8, -44, 42],
    [55.4, -42, 41],
    [57.0, -40, 40],
  ]
  for (const [tn, u0, u1] of tiers) {
    const segs = Math.round((u1 - u0) / 5)
    for (let i = 0; i < segs; i++) {
      const ua = u0 + (u1 - u0) * i / segs, ub = u0 + (u1 - u0) * (i + 1) / segs
      const um = (ua + ub) / 2, segL = ub - ua
      const [sx, sz] = trackWorld(um, tn)
      const gy = altitude(sx, sz) - drop.land
      // Low concrete curb riser + weathered pale timber bench top
      placeBox(sx, gy + 0.18, sz, segL + 0.04, 0.46, 0.56, TRACK_YAW, 0x9a9c96, solidMat, false)
      placeBox(sx, gy + 0.44, sz, segL + 0.04, 0.07, 0.44, TRACK_YAW, 0xb8a88c, solidMat, false)
    }
  }

  // 8. White goal w x h with its goal line across frame f at (u, n), the net frame reaching back to u + back.
  const goal = (f: Frame, u: number, n: number, back: number, w: number, h: number) => {
    const [cx, cz] = f.at(u, n), gy = altitude(cx, cz) - 0.766
    placeBox(cx, gy + h, cz, 0.11, 0.11, w + 0.04, f.yaw, 0xf2f4f0, solidMat, false)
    for (const s of [-w / 2, w / 2]) {
      const [px, pz] = f.at(u, n + s), [bx, bz] = f.at(u + back, n + s)
      placeCyl(px, gy + h / 2, pz, 0.11, h, 0xf2f4f0, solidMat, false)
      placeSpan(px, gy + h, pz, bx, gy + 0.08, bz, 0.05, 0.05, 0xd8dcd8, solidMat)
      placeSpan(px, gy + 0.08, pz, bx, gy + 0.08, bz, 0.05, 0.05, 0xd8dcd8, solidMat)
    }
    const [blx, blz] = f.at(u + back, n - w / 2), [brx, brz] = f.at(u + back, n + w / 2)
    placeSpan(blx, gy + 0.08, blz, brx, gy + 0.08, brz, 0.05, 0.05, 0xd8dcd8, solidMat)
  }
  // Full-size goals (7.32 m x 2.44 m) on the track's grass pitch; 5 x 2 m ones on Lapinniemi's turf, a spare
  // standing mid-pitch; two full-size goals stored on the gravel facing the turf fence; 3 x 2 m futsal goals.
  for (const side of [-1, 1]) {
    goal(track, side * 51, 0, side * 1.8, 7.32, 2.44)
    goal(field, side * 35, 27.3, side * 1.5, 5, 2)
    goal(futsal, side * 10, 0, side * 0.9, 3, 2)
  }
  goal(field, -13.5, 27.3, -1.5, 5, 2)
  const store = frame(...field.at(-24, -2.4), 0.6862, 0.7276)
  for (const n of [-3.9, 3.9]) goal(store, 0, n, 1.8, 7.32, 2.44)

  // 9. Gravel parking lot lamps + yard lamps.
  for (const [lx, lz] of PARKING_LAMPS) {
    const gy = altitude(lx, lz) - 0.74
    placeCyl(lx, gy + 3.4, lz, 0.14, 6.8, 0x9aa3a8)
    placeBox(lx + 0.45, gy + 6.72, lz, 0.95, 0.12, 0.24, 0, 0x5c6368, metalMat, false)
    placeBox(lx + 0.65, gy + 6.64, lz, 0.45, 0.04, 0.18, 0, 0xffffff, glowMat, false)
    lamps.push(new THREE.Vector3(lx + 0.65, gy + 6.5, lz))
  }
  // Yard light at Kurkiareena south entrance / service building forecourt.
  lamps.push(new THREE.Vector3(1399, altitude(1399, 212) + 4.0, 212))

  // 10. The futsal pitch's 1 m dark green boards.
  for (let i = 0; i < 4; i++) {
    const [ax, az] = FUTSAL_BOARDS[i], [bx, bz] = FUTSAL_BOARDS[i + 1]
    placeSpan(ax, altitude(ax, az) - 0.28, az, bx, altitude(bx, bz) - 0.28, bz, 0.07, 1, 0x2f4d3b, solidMat)
  }

  // 11. Lapinniemi playground: two timber play towers with pale pyramid roofs, a bridge and a red slide, a gazebo
  // with a dark roof, and a yellow swing frame.
  const pyramid = new THREE.ConeGeometry(Math.SQRT1_2, 1, 4).rotateY(Math.PI / 4)
  const roof = (x: number, y: number, z: number, w: number, h: number, hex: number) => {
    dummy.position.set(x, y + h / 2, z)
    dummy.rotation.set(0, 0, 0)
    dummy.scale.set(w, h, w)
    dummy.updateMatrix()
    push(pyramid, solidMat, dummy.matrix, hex)
  }
  const corners = (x: number, z: number, r: number, gy: number, h: number, hex: number) => {
    for (const [dx, dz] of [[-r, -r], [r, -r], [r, r], [-r, r]]) placeBox(x + dx, gy + h / 2, z + dz, 0.12, h, 0.12, 0, hex)
  }
  const deck = TOWERS.map(([x, z]) => altitude(x, z) - 0.7 + 1.4)
  TOWERS.forEach(([x, z], i) => {
    corners(x, z, 0.85, deck[i] - 1.4, 3, 0x7a5a3c)
    placeBox(x, deck[i], z, 1.9, 0.1, 1.9, 0, 0x8b6b48)
    roof(x, deck[i] + 1.6, z, 2.4, 1.1, 0xd9d5ca)
  })
  const [[ax, az], [bx, bz]] = TOWERS
  placeSpan(ax, deck[0], az, bx, deck[1], bz, 0.9, 0.08, 0x8b6b48, solidMat)
  placeSpan(ax - 0.95, deck[0] - 0.1, az, ax - 3.4, deck[0] - 1.3, az, 0.55, 0.06, 0xb03a2e, solidMat)
  const gy = altitude(...GAZEBO) - 0.7
  corners(GAZEBO[0], GAZEBO[1], 1.35, gy, 2.3, 0x6b5038)
  roof(GAZEBO[0], gy + 2.3, GAZEBO[1], 3.4, 1.3, 0x4a4d50)
  for (const u of [-2, 2]) for (const n of [-0.8, 0.8]) {
    const [tx, tz] = swing.at(u, 0), [fx, fz] = swing.at(u, n), sy = altitude(tx, tz) - 0.7
    placeSpan(tx, sy + 2.4, tz, fx, sy, fz, 0.09, 0.09, 0xd9a521, solidMat)
  }
  const [s0x, s0z] = swing.at(-2, 0), [s1x, s1z] = swing.at(2, 0), sy = altitude(s0x, s0z) - 0.7
  placeSpan(s0x, sy + 2.4, s0z, s1x, sy + 2.4, s1z, 0.1, 0.1, 0xd9a521, solidMat)
  for (const u of [-0.9, 0.9]) {
    const [x, z] = swing.at(u, 0)
    placeSpan(x, sy + 2.4, z, x, sy + 0.45, z, 0.02, 0.02, 0x3a3c3e, metalMat)
    placeBox(x, sy + 0.42, z, 0.45, 0.05, 0.2, swing.yaw, 0x2b2b2b)
  }

  for (const { mat, parts, shadow } of batches.values()) {
    const mesh = new THREE.Mesh(merged(parts), mat)
    mesh.castShadow = shadow
    mesh.receiveShadow = true
    scene.add(mesh)
  }
}
