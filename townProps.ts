import * as THREE from 'three/webgpu'
import { diffuseColor, normalGeometry, positionGeometry, vec3 } from 'three/tsl'
import { paint, heading, junctions, point, centre, centreSpan, crossings, island, kerbOffset, outer, rural, ringEnd, ring, arms, polar, splitterWidth } from './stage.js'
import { altitude } from './elevation.js'
import { drop } from './levels.js'
import { boxAlong, type Solid } from './collide.js'
import { groundHeight, onGrass } from './surfaces.js'
import { bridgeHeight } from './bridge.js'
import { carriageway, causeway, gravelRoad, lehmikummuntieEast, roads, type Profile } from './roads.js'
import type { models as loaded } from './models.js'
import { only } from './season.js'
import { PIER_X, PIER_YAW, PIER_Z, WATER_Y, pierLamps } from './pier.js'
import { KMARKET_LOT_X, KMARKET_LOT_Y, KMARKET_LOT_YAW, KMARKET_LOT_Z, kmarketBackLamps } from './kmarketBack.js'
import { farmLamp, farmProps } from './farm.js'
import { addSports } from './sports.js'
import { addSawmill } from './sawmill.js'
import { MAST_X, MAST_Y, MAST_YAW, MAST_Z, beacons } from './mast.js'

const metal = 0x929da2

// A swan-neck lamp arm, its points out from the column's top, reaching 1.25 m or, scaled, further over the road.
const neck = (reach: number) => [[0, -0.1], [-0.15, 0.37], [-0.56, 0.71], [-1.25, 0.74]].map(([x, y]) => [x * reach, y])
function column(color: number, height: number, width: number, arm: number[][] = [], head?: 'bell' | 'lantern') {
  const [reach, rise] = arm.at(-1) ?? [0, 0]
  const curve = new THREE.CatmullRomCurve3(arm.map(([x, y]) => new THREE.Vector3(x, height + y, 0)))
  return { color, height, width, head, reach, top: height + rise, fixture: arm.length ? new THREE.TubeGeometry(curve, 12, 0.043 * Math.sqrt(-reach / 1.25), 8, false) : undefined }
}
const styles = {
  // Tervola's yellow 11 m columns along Kurjentie and through the centre, and the galvanised 10 m columns
  // south of the Kirkkokuja junction, round the roundabout and on Siltatie east of it.
  yellow: column(0xe8c21a, 10.3, 0.2, neck(1.6)),
  steel: column(0xa7afb2, 9.8, 0.19, neck(1.6)),
  // Weathered wood poles with a straight arm, carrying an overhead line along the regional roads.
  wood: column(0x8a7f70, 8.5, 0.27, [[0, -0.3], [-1, -0.16], [-2, -0.04]]),
  // Residential streets: dark green columns with a bell shade, grey or cream swan necks, and post-top lanterns.
  green: column(0x2f4a3f, 6.5, 0.15, [[0, -0.1], [-0.05, 0.03], [-0.17, 0.08], [-0.6, 0.08]], 'bell'),
  grey: column(metal, 6.82, 0.157, neck(1)),
  cream: column(0xe2d8bd, 6.8, 0.15, neck(1)),
  post: column(0xa7afb2, 6.6, 0.13, [], 'lantern'),
  lantern: column(0x8e9699, 3.9, 0.12, [], 'lantern'),
}

// The side roads by name, ways of one profile joined end to end; the causeway's are under 'causeway' and those of
// Paakkolantie beside its raised path under 'Paakkolantie pohjoinen'. Lehmikummuntie's unlit stretch is 'Lehmikummuntie itäinen'.
type Line = { coords: [x: number, z: number][], profile: Profile }
const lines: Record<string, Line[]> = {}
for (const { kind, name, coords, profile } of roads) {
  if (name && kind !== 'footway') (lines[profile === causeway ? 'causeway' : profile.walk ? name + ' pohjoinen' : profile === lehmikummuntieEast ? name + ' itäinen' : profile === gravelRoad ? name + ' sora' : name === 'Nelostie' && coords[0][1] < -2690 ? coords[0][0] < 7500 ? name + ' pohjoinen' : 'Loue' : name] ??= []).push({ coords, profile })
}
for (const group of Object.values(lines)) {
  for (let i = 0; i < group.length; i++) {
    const { coords, profile } = group[i]
    const before = group.find(line => line.coords !== coords && line.profile === profile && String(line.coords.at(-1)) === String(coords[0]))
    if (!before) continue
    before.coords = [...before.coords, ...coords.slice(1)]
    group.splice(i, 1)
    i = -1
  }
}
const measure = ({ coords }: Line) => coords.slice(1).reduce((sum, [x, z], i) => sum + Math.hypot(x - coords[i][0], z - coords[i][1]), 0)
// The point `d` metres along a line and `o` metres to its right, with the line's direction there.
function along({ coords }: Line, d: number, o: number) {
  for (let i = 1; ; i++) {
    const [x, z] = coords[i - 1], dx = coords[i][0] - x, dz = coords[i][1] - z, l = Math.hypot(dx, dz)
    if (d <= l || i === coords.length - 1) return { x: x + (dx * d - dz * o) / l, z: z + (dz * d + dx * o) / l, u: dx / l, w: dz / l }
    d -= l
  }
}
// The line among these that passes nearest to a point, and how far along it does.
function locate(group: Line[], [x, z]: number[]) {
  let best = Infinity, found = { line: group[0], d: 0 }
  for (const line of group) for (let d = 0; d < measure(line); d++) {
    const p = along(line, d, 0), distance = Math.hypot(x - p.x, z - p.z)
    if (distance < best) { best = distance; found = { line, d } }
  }
  return found
}
// Where the hard surface ends on a side, 1 right or -1 left. The causeway has a raised path on its left, the north.
const edge = ({ profile }: Line, side: number) => profile.walk && side < 0 ? profile.half + 0.2 + profile.walk : profile.half + profile.shoulder
// The side of a line, 1 right or -1 left, that faces a compass direction.
function facing({ coords }: Line, [x, z]: number[]) {
  const [a, b] = [coords[0], coords.at(-1)!]
  return Math.sign((b[0] - a[0]) * z - (b[1] - a[1]) * x)
}
const north = [0, -1], east = [1, 0], south = [0, 1], west = [-1, 0]

// Lamps on the side roads as surveyed: style, side of the road, spacing, distance out from the hard surface and,
// where the aerial photo shows them, a pole to count the spacing from. Elsewhere 40 m is a guess. The green lamps
// from M.A. Castrenintie down are a guess too: no photo shows a lamp there. Roads left out have no lamps.
const lit: Record<string, [style: keyof typeof styles, side: number[], spacing: number, out: number, pole?: number[]]> = {
  Itäpuolentie: ['wood', west, 35, 0.6, [1434, -473]],
  causeway: ['wood', north, 36, 1.1, [-48, -3]],
  Siltatie: ['steel', north, 35, 1, [1050, 356]],
  Nelostie: ['wood', west, 55, 1.6],
  Loue: ['wood', west, 55, 1.6],
  'Paakkolantie pohjoinen': ['wood', east, 45, 0.8],
  Paakkolantie: ['wood', west, 50, 1.2, [-465, 1375]],
  Asemantie: ['wood', north, 50, 1],
  Konepajantie: ['green', west, 45, 0.9],
  Purotie: ['green', east, 45, 0.9],
  Lehmikummuntie: ['wood', north, 55, 2.1, [1362, 464]],
  Keskustie: ['wood', west, 32, 1.2, [892, 466]],
  Viiantie: ['wood', north, 40, 1.3],
  Asevelitie: ['wood', south, 40, 0.8],
  Paloasemantie: ['wood', east, 40, 0.8],
  Välikuja: ['cream', north, 40, 0.8],
  Päiväkodintie: ['post', south, 40, 0.8],
  Seurantie: ['lantern', west, 40, 0.8, [1292, -755]],
  Hannulantie: ['grey', north, 40, 0.8],
  Hakalantie: ['grey', north, 40, 0.8],
  Vaatturintie: ['grey', north, 40, 0.8],
  Saareksentie: ['green', east, 40, 0.8],
  Kolhikontie: ['green', south, 40, 0.8],
  Vuolukantie: ['green', north, 40, 0.8],
  Ahontie: ['green', north, 40, 0.8],
  Romsintie: ['green', south, 40, 0.8],
  Löökintie: ['green', east, 40, 0.8],
  'M.A. Castrenintie': ['green', north, 40, 0.8],
  Seitasaarentie: ['green', east, 40, 0.8],
  Hakkauksentie: ['green', east, 40, 0.8],
  Lapinniementie: ['green', north, 40, 0.8],
  Jurvantie: ['green', south, 40, 0.8],
  Lukiontie: ['green', east, 40, 0.8],
  Museotie: ['grey', west, 40, 0.8],
  Annalantie: ['grey', north, 40, 0.8],
  Hermannintie: ['wood', north, 45, 0.8],
  Tervolahovi: ['wood', north, 45, 0.8],
  Marjamiehentie: ['wood', north, 45, 0.8],
  Kiviahontie: ['wood', east, 45, 0.8],
  Karpalopolku: ['wood', east, 45, 0.8],
}
// Guard rails on both sides of the causeway's two halves (Itäpuolentie's bridge and underpass rails are built in crossings.ts).
const guarded: [road: string, from: number[], to: number[]][] = [
  ['causeway', [-88, -1], [220, 71]],
  ['causeway', [729, 245], [765, 258]],
  // Up to the bridges over Kaisajoki, on Paakkolantie and on Nelostie.
  ['Paakkolantie', [-288.3, 564.9], [-270, 522]],
  ['Paakkolantie', [-332, 668], [-307.7, 610]],
  ['Nelostie', [-1270, 1075], [-1273.9, 1050.2]],
  ['Nelostie', [-1277.4, 1011.4], [-1279, 985]],
  // And over Varejoki and Vaajoki, on the way to Loue.
  ['Nelostie pohjoinen', [3018, -4298], [3046.8, -4325.7]],
  ['Nelostie pohjoinen', [3068.1, -4345.9], [3100, -4373]],
  ['Nelostie pohjoinen', [7150, -6277.6], [7185.6, -6301.9]],
  ['Nelostie pohjoinen', [7218.2, -6324.9], [7255, -6350]],
]
const guards = guarded.map(([road, from, to]) => {
  const { line, d } = locate(lines[road], from)
  return { line, start: d, end: locate([line], to).d }
})

// Where a piece of street furniture stands, which way it is turned and the batch it is drawn in.
type Spot = { foot: THREE.Vector3, yaw: number, chunk: number | string }
const yAxis = new THREE.Vector3(0, 1, 0)
const beside = (s: number, offset: number, rotate = 0): Spot => ({ foot: point(s, offset), yaw: rotate - heading(s), chunk: Math.floor(s / 300) })
const chunkAt = (x: number, z: number) => `${Math.floor(x / 500)},${Math.floor(z / 500)}`
// On the ground beside a side road, local -x towards (x, z) turned a quarter left of the direction (u, w).
const besideRoad = ({ x, z, u, w }: ReturnType<typeof along>, turn: number): Spot =>
  ({ foot: new THREE.Vector3(x, groundHeight(x, z, undefined, false), z), yaw: Math.atan2(-u * turn, -w * turn), chunk: chunkAt(x, z) })
const ringGround = (x: number, z: number) => altitude(x, z) - drop.street

// A street lamp's column, whose arm reaches along local -x (and a second one along +x where it has two `heads`).
// `heads` are where it shines from; a wood pole's `wire` runs from the foot of the one before.
export type StreetLamp = Spot & { style: keyof typeof styles, heads: THREE.Vector3[], wire?: THREE.Vector3 }
// The middle of a column's lamp in its own frame, for the arm turned by `turn`.
const bulbAt = ({ head, reach, top }: typeof styles.wood, turn: number) =>
  head === 'bell' ? [reach, top] : head === 'lantern' ? [0, top + 0.3] : [Math.cos(turn) * (reach - 0.18), top]

/** Place every street lamp. They keep clear of whatever `onGrass` sees, so the trees have to be solid first. */
export function placeLamps() {
  const lamps: StreetLamp[] = []
  function light(spot: Spot, style: StreetLamp['style'], turns = [0]) {
    const heads = turns.map(turn => {
      const [x, y] = bulbAt(styles[style], turn)
      return new THREE.Vector3(x, y - 0.09, 0).applyAxisAngle(yAxis, spot.yaw).add(spot.foot)
    })
    const lamp: StreetLamp = { ...spot, style, heads }
    lamps.push(lamp)
    return lamp
  }
  const main = (s: number, side: number, offset: number, style: StreetLamp['style']) => light(beside(s, side * offset, side < 0 ? Math.PI : 0), style)

  // Kurjentie's yellow columns, 54 m apart behind the south path.
  for (const s of [-51, 3, 57, 111]) main(s, -1, outer(s, -1) + 0.5, 'yellow')
  // Columns every 45 m on the west side, nudged clear of side streets, islands and zebras: yellow ones on
  // the verge to the Kirkkokuja corner, then galvanised ones on the shoulder.
  for (let s = centreSpan[0] + 10; s < 1250; s += 45) {
    while ((centre(s) ? kerbOffset(s, 1) > 5.1 : junctions.some(junction => Math.abs(junction - s) < 9)) || crossings.some(crossing => Math.abs(crossing - s) < 6)) s += 3
    if (s < 1250) main(s, 1, rural(s, 1) ? 5.3 : centre(s) ? kerbOffset(s, 1) + 1.25 : 5.9, s < 1092 ? 'yellow' : 'steel')
  }
  // The town's yellow twin-arm column on the north splitter and galvanised columns round the ring between the arms.
  const { chunk } = light(beside(ringEnd - 17, 0), 'yellow', [0, Math.PI])
  for (const bearing of [45, 80, 158, 243, 258, 338]) {
    const [x, z] = polar(bearing, 20.4), a = bearing * Math.PI / 180
    light({ foot: new THREE.Vector3(x, ringGround(x, z) + 0.13, z), yaw: Math.atan2(Math.cos(a), Math.sin(a)), chunk }, 'steel')
  }

  // Side-road lamps, nudged along to stand clear of anything but grass: side streets, drives, paths and trees.
  const clear = (x: number, z: number) => bridgeHeight(x, z) === undefined && Math.hypot(x - ring.x, z - ring.z) > 50
    && [[0, 0], [0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]].every(([a, b]) => onGrass(x + a, z + b))
  for (const [road, [style, towards, spacing, out, pole]] of Object.entries(lit)) for (const line of lines[road]) {
    // One-way carriageways have them on their right, so that none stands on the median.
    const side = line.profile === carriageway ? 1 : facing(line, towards), length = measure(line)
    // Behind the guard rail where there is one.
    const offset = (d: number) => side * (edge(line, side) + (guards.some(r => r.line === line && d > r.start - 3 && d < r.end + 3) ? Math.max(out, 1.1) : out))
    let before: StreetLamp | undefined
    for (let d = pole ? locate([line], pole).d % spacing : Math.min(spacing, length) / 2; d < length; d += spacing) {
      const spot = [0, 2, -2, 4, -4, 6, -6, 8, -8, 10, -10].map(shift => along(line, d + shift, offset(d + shift)))
        .find(({ x, z }) => clear(x, z) && lamps.every(l => l.heads.every(h => Math.hypot(h.x - x, h.z - z) > 18)))
      if (!spot) { before = undefined; continue }
      const lamp = light(besideRoad(spot, side), style)
      if (style === 'wood') lamp.wire = before?.foot
      before = lamp
    }
  }
  return lamps
}

// A guard rail's post, and the beam from its top to the next post's.
export type GuardRail = { foot: THREE.Vector3, beam?: [THREE.Vector3, THREE.Vector3], solid?: Solid }
/** Place the guard rails half a metre outside the hard surface and any path beside it, on posts every 4 m, broken at
 * side roads and dipping to the ground at loose ends. They too keep to grass that is clear, so the lamps come first. */
export function placeRails() {
  const rails: GuardRail[] = []
  for (const { line, start, end } of guards) {
    for (const side of [-1, 1]) {
      const posts: (THREE.Vector3 | undefined)[] = []
      for (let d = start; d <= end; d += 4) {
        const foot = [0.5, 1, 1.5, 2, 2.5].map(out => along(line, d, side * (edge(line, side) + out))).find(({ x, z }) => bridgeHeight(x, z) === undefined && onGrass(x, z))
        posts.push(foot && new THREE.Vector3(foot.x, groundHeight(foot.x, foot.z, undefined, false), foot.z))
      }
      posts.forEach((foot, i) => {
        const next = posts[i + 1]
        if (!foot || !next && !posts[i - 1]) return
        if (!next) { rails.push({ foot }); return }
        const a = foot.clone(), b = next.clone()
        a.y += posts[i - 1] ? 0.57 : 0.2
        b.y += posts[i + 2] ? 0.57 : 0.2
        const beam: GuardRail['beam'] = side < 0 ? [b, a] : [a, b]
        rails.push({ foot, beam, solid: boxAlong(...beam, 0.4, 4.2, true) })
      })
    }
  }
  return rails
}

type Face = 'limit' | 'zone' | 'town' | 'street'
// Signs seen in Street View; west of the river and north of Vuolukantie the limits are OpenStreetMap's and the
// street names stand at their junctions. Each stands on its road's right-hand side for the traffic that it faces.
const signs: [road: string, at: number[], side: number[], face: Face, text: string][] = [
  ['Itäpuolentie', [1160, 325], east, 'limit', '60'],
  ['causeway', [-46, -3], north, 'limit', '60'],
  ['Seurantie', [1292, -753], west, 'limit', '30'],
  ['Viiantie', [1463, -507], south, 'zone', '40'],
  ['Siltatie', [1091, 369], north, 'town', 'TERVOLA'],
  ['Nelostie', [-1250, 654], east, 'limit', '80'],
  ['Loue', [7700, -6615], east, 'limit', '80'],
  ['Loue', [8036, -6867], east, 'street', 'Louentie'],
  ['Nelostie', [-1250, 654], west, 'limit', '100'],
  ['Siltatie', [-660, -89], south, 'limit', '60'],
  ['Paakkolantie pohjoinen', [-185, 45], west, 'limit', '60'],
  ['Paakkolantie', [-265, 510], west, 'limit', '50'],
  ['Paakkolantie', [-340, 685], east, 'limit', '60'],
  ['Asemantie', [-268, 436], north, 'limit', '40'],
  ['Konepajantie', [-630, -45], west, 'limit', '40'],
  ['Purotie', [-614, -100], east, 'limit', '40'],
  ['causeway', [-176, 20], north, 'street', 'Paakkolantie'],
  ['Siltatie', [-617, -71], north, 'street', 'Purotie'],
  ['Siltatie', [-637, -79], south, 'street', 'Konepajantie'],
  ['Paakkolantie pohjoinen', [-236, 437], west, 'street', 'Asemantie'],
  ['Paakkolantie', [-491, 1159], west, 'street', 'Tuunivaarantie'],
  ['Nelostie', [-1157, 394], east, 'street', 'Konepajantie'],
  ['Itäpuolentie', [1939, -1703], east, 'street', 'Pelimanninkuja'],
  ['Itäpuolentie', [2024, -1824], east, 'street', 'Kaasilantie'],
  ['Itäpuolentie', [2323, -2133], east, 'street', 'Riiheläntie'],
  ['Keskustie', [878, 609], west, 'street', 'Annalantie'],
  ['Keskustie', [901, 936], west, 'street', 'Lainranta'],
  ['Keskustie', [939, 1096], west, 'street', 'Hermannintie'],
  ['Itäpuolentie', [1090, 528], east, 'street', 'Marjamiehentie'],
  ['Lehmikummuntie', [1390, 474], south, 'street', 'Kiviahontie'],
  ['Lehmikummuntie itäinen', [1735, 650], south, 'street', 'Kiviahontie'],
  ['Lehmikummuntie itäinen', [1840, 697], north, 'street', 'Viiantie'],
]
// Zebras over the side roads, with a sign for each direction.
export const zebras: [road: string, at: number[]][] = [
  ['Siltatie', [-203, 24]],
  ['Purotie', [-621, -85]],
  ['Paakkolantie', [-248, 471]],
  ['Paakkolantie', [-492, 1150]],
  ['Paakkolantie', [-359.6, 1656]],
]

function shape(c: CanvasRenderingContext2D, fill: string, points: [number, number][]) {
  c.fillStyle = fill
  c.beginPath()
  c.moveTo(...points[0])
  for (const point of points.slice(1)) c.lineTo(...point)
  c.closePath()
  c.fill()
}

function crossingSign() {
  return paint(256, 256, (c, w, h) => {
    c.fillStyle = '#07588d'
    c.fillRect(0, 0, w, h)
    c.lineWidth = 2
    c.strokeStyle = '#6190a9'
    c.strokeRect(4, 4, w - 8, h - 8)
    shape(c, '#f3f5ef', [[128, 27], [228, 213], [28, 213]])
    for (let x = 56; x <= 183; x += 31) {
      shape(c, '#192126', [[x, 199], [x + 25, 199], [x + 14, 179], [x + 3, 179]])
    }
    c.fillStyle = '#192126'
    c.beginPath()
    c.arc(143, 88, 14, 0, 2 * Math.PI)
    c.fill()
    c.strokeStyle = '#192126'
    c.lineCap = 'round'
    c.lineJoin = 'round'
    function stroke(width: number, points: [number, number][]) {
      c.lineWidth = width
      c.beginPath()
      c.moveTo(...points[0])
      for (const point of points.slice(1)) c.lineTo(...point)
      c.stroke()
    }
    stroke(21, [[136, 111], [125, 141]])
    stroke(14, [[123, 140], [108, 167], [98, 182]])
    stroke(14, [[127, 141], [143, 158], [151, 181]])
    stroke(10, [[136, 112], [151, 130], [163, 128]])
    stroke(10, [[134, 111], [117, 118], [108, 137]])
  })
}

function keepRight() {
  return paint(128, 128, (c) => {
    c.fillStyle = '#f3f5ef'
    c.beginPath(); c.arc(64, 64, 63, 0, 2 * Math.PI); c.fill()
    c.fillStyle = '#0a5aa0'
    c.beginPath(); c.arc(64, 64, 58, 0, 2 * Math.PI); c.fill()
    c.translate(64, 64); c.rotate(-Math.PI / 4)
    shape(c, '#f3f5ef', [[-9, -38], [9, -38], [9, 14], [24, 14], [0, 40], [-24, 14], [-9, 14]])
  })
}

// A speed limit, alone or on a zone sign's square plate.
function speedLimit(text: string, zone: boolean) {
  return paint(256, zone ? 320 : 256, (c, w, h) => {
    if (zone) {
      c.fillStyle = '#f2b51d'; c.fillRect(0, 0, w, h)
      c.strokeStyle = '#1b1c1c'; c.lineWidth = 5; c.strokeRect(6, 6, w - 12, h - 12)
      c.fillStyle = '#1b1c1c'; c.font = '600 56px Barlow'; c.textAlign = 'center'; c.fillText('ALUE', w / 2, 298)
    }
    const r = zone ? 108 : 126
    c.fillStyle = '#b5202b'; c.beginPath(); c.arc(128, 128, r, 0, 2 * Math.PI); c.fill()
    c.fillStyle = '#f2b51d'; c.beginPath(); c.arc(128, 128, r * 0.8, 0, 2 * Math.PI); c.fill()
    c.fillStyle = '#1b1c1c'; c.font = `600 ${r * 1.12}px Barlow`; c.textAlign = 'center'; c.textBaseline = 'middle'
    c.fillText(text, 128, 136)
  })
}

// The built-up area sign: a skyline on yellow, over the town's name where it has one.
function builtUpArea(name: string) {
  return paint(512, name ? 420 : 300, (c, w) => {
    const plate = (y: number, h: number) => {
      c.fillStyle = '#f2b51d'; c.fillRect(0, y, w, h)
      c.strokeStyle = '#1b1c1c'; c.lineWidth = 8; c.strokeRect(10, y + 10, w - 20, h - 20)
    }
    plate(0, 300)
    shape(c, '#1b1c1c', [[40, 262], [40, 176], [78, 148], [116, 176], [116, 196], [146, 196], [146, 150], [172, 34], [198, 150], [198, 186], [236, 186], [236, 168], [276, 142], [316, 168], [316, 186], [336, 186], [336, 160], [374, 138], [412, 160], [412, 120], [472, 120], [472, 262]])
    if (!name) return
    plate(304, 116)
    c.fillStyle = '#1b1c1c'; c.font = '600 76px Barlow'; c.textAlign = 'center'; c.fillText(name, w / 2, 388)
  })
}

/** A street's name on its blue plate, 2.15 m by .37 m. */
export function streetPlate(name: string) {
  return paint(640, 110, (c, w, h) => {
    c.fillStyle = '#153969'; c.fillRect(0, 0, w, h)
    c.strokeStyle = 'white'; c.lineWidth = 5; c.strokeRect(5, 5, w - 10, h - 10)
    c.fillStyle = 'white'; c.font = '600 74px Barlow'; c.textAlign = 'center'
    c.fillText(name, w / 2, 80, w - 46)
  })
}

// One plate of the gantry at Kuksa: a place over an arrow, straight on or to the right, and road numbers.
function guide(place: string, right: boolean, numbers: [text: string, color: string, ink: string][]) {
  return paint(384, 192, (c, w, h) => {
    c.fillStyle = '#0b4a94'; c.fillRect(0, 0, w, h)
    c.strokeStyle = c.fillStyle = 'white'; c.lineWidth = 5; c.strokeRect(5, 5, w - 10, h - 10)
    c.font = '600 62px Barlow'; c.textAlign = 'center'; c.fillText(place, w / 2, 76, w - 40)
    const x = right ? 90 : w / 2
    c.lineWidth = 13; c.beginPath()
    if (right) { c.moveTo(x - 30, 174); c.lineTo(x - 30, 128); c.lineTo(x + 16, 128) } else { c.moveTo(x, 174); c.lineTo(x, 126) }
    c.stroke()
    shape(c, 'white', right ? [[x + 12, 104], [x + 44, 128], [x + 12, 152]] : [[x - 24, 132], [x, 98], [x + 24, 132]])
    numbers.forEach(([text, color, ink], i) => {
      const middle = right ? 260 : [70, 306][i]
      c.fillStyle = color; c.fillRect(middle - 46, 110, 92, 58)
      c.fillStyle = ink; c.font = '600 48px Barlow'; c.fillText(text, middle, 156, 84)
    })
  })
}

// A give-way triangle in a lane, its point towards v = 0.
function giveWay() {
  return paint(256, 384, (c, w, h) => {
    c.strokeStyle = '#edede9'; c.lineWidth = 34; c.lineJoin = 'miter'
    c.beginPath(); c.moveTo(w / 2, h - 22); c.lineTo(22, 22); c.lineTo(w - 22, 22); c.closePath(); c.stroke()
  })
}

function stripePaint() {
  return paint(96, 512, (c, w, h) => {
    c.fillStyle = '#dddcd3'
    c.fillRect(0, 0, w, h)
    let seed = 55221
    const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
    for (let i = 0; i < 3300; i++) {
      const x = random() * w
      const y = random() * h
      const wear = 1 - Math.min(x, w - x, y, h - y, 16) / 16
      if (random() < 0.15 + wear * 0.65) c.clearRect(x, y, 0.4 + random() * (3 + wear * 8), 0.3 + random() * 4)
      else {
        c.fillStyle = `rgba(97,94,83,${0.04 + random() * 0.21})`
        c.fillRect(x, y, 0.5 + random() * 1.6, 0.6 + random() * 2.8)
      }
    }
  })
}

// Draw the street furniture, with the lamps and guard rails that placement.ts placed, and collect streetlight positions.
export function townProps(scene: THREE.Scene, models: typeof loaded, streetLamps: StreetLamp[], guardRails: GuardRail[]) {
  const lamps: THREE.Vector3[]=[]
  const led = new THREE.MeshBasicMaterial({color:0xfff0d7})
  const box = new THREE.BoxGeometry(1, 1, 1)
  const tube = new THREE.CylinderGeometry(0.5, 0.5, 1, 9)
  const post = new THREE.CylinderGeometry(0.29, 0.5, 1, 10)
  const rounded = new THREE.SphereGeometry(0.5, 12, 7)
  const bulb = new THREE.IcosahedronGeometry(0.5, 0)
  const plane = new THREE.PlaneGeometry(1, 1)
  const planterBody = new THREE.CylinderGeometry(0.5, 0.41, 1, 13)
  // A bell shade's outline, also the cap of a post-top lantern, and a guard rail's W-section beam, 1 m long.
  const bell = new THREE.LatheGeometry([[0.26, 0], [0.22, 0.1], [0.1, 0.2], [0.04, 0.25], [0, 0.26]].map(([x, y]) => new THREE.Vector2(x, y)), 14)
  const wave = [[0, -0.155], [0.075, -0.11], [0.075, -0.06], [0, -0.015], [0, 0.015], [0.075, 0.06], [0.075, 0.11], [0, 0.155]]
  const rail = new THREE.ExtrudeGeometry(new THREE.Shape([...wave, ...wave.map(([x, y]) => [x - 0.02, y]).reverse()].map(([x, y]) => new THREE.Vector2(x, y))), { depth: 1, bevelEnabled: false }).translate(0, 0, -0.5)
  const structure = new THREE.MeshStandardMaterial({ roughness: 0.73, metalness: 0.13 })
  const crossTexture = new THREE.MeshStandardMaterial({ map: crossingSign(), roughness: 0.68 })
  const keepTexture = new THREE.MeshStandardMaterial({ map: keepRight(), alphaTest: 0.5, roughness: 0.68 })
  const zebra = new THREE.MeshStandardMaterial({ map: stripePaint(), alphaTest: 0.41, roughness: 0.94 })
  const solid = new Set([structure, ...[...models.bench, ...models['kmarket-lot'], ...models['litter-bin'], ...models.ornament, ...models.radiomasto, ...models.venesatama].map(p => p.material)])
  const white = new THREE.Color()
  const dummy = new THREE.Object3D()
  const batches = new Map<string, { geometry: THREE.BufferGeometry, material: THREE.Material, poses: [THREE.Matrix4, number][] }>()
  let origin = new THREE.Vector3(), yaw = 0, chunk: number | string = 0
  let seed = 75
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296

  const stand = (spot: Spot) => { origin = spot.foot; yaw = spot.yaw; chunk = spot.chunk }
  const at = (...args: Parameters<typeof beside>) => stand(beside(...args))
  function part(geometry: THREE.BufferGeometry, color: number, x: number, y: number, z: number, width: number, height: number, depth: number, material: THREE.Material = structure, turn = 0, tilt = 0) {
    dummy.position.set(x, y, z).applyAxisAngle(yAxis, yaw).add(origin)
    dummy.rotation.set(tilt, yaw + turn, 0, 'YXZ')
    dummy.scale.set(width, height, depth)
    dummy.updateMatrix()
    const key = `${chunk} ${geometry.id} ${material.id}`
    if (!batches.has(key)) batches.set(key, { geometry, material, poses: [] })
    batches.get(key)!.poses.push([dummy.matrix.clone(), color])
  }
  type Pose = Parameters<typeof part> extends [unknown, ...infer A] ? A : never
  const block = (...args: Pose) => part(box, ...args)
  const cylinder = (...args: Pose) => part(tube, ...args)
  const sign = (...args: Pose) => part(plane, ...args)

  // Stretch a part's unit length along local z between two points, whatever the current pose.
  function stretch(geometry: THREE.BufferGeometry, color: number, a: THREE.Vector3, b: THREE.Vector3, width: number, height: number) {
    const to = b.clone().sub(a), length = to.length()
    origin = a.clone().add(b).multiplyScalar(0.5)
    yaw = Math.atan2(to.x, to.z)
    part(geometry, color, 0, 0, 0, width, height, length, structure, 0, -Math.asin(to.y / length))
  }
  // A patch of road paint following the surface: u runs across from `left` to `right`, v along from `from` to `to`.
  function decal(from: number, to: number, left: number, right: number, material: THREE.Material) {
    const vertices: number[] = [], uvs: number[] = [], indices: number[] = []
    const rows = Math.ceil(Math.abs(to - from)) * 2, flip = (to - from) * (right - left) < 0
    for (let row = 0; row <= rows; row++) {
      for (const u of [0, 1]) {
        const p = point(from + (to - from) * row / rows, left + (right - left) * u)
        vertices.push(p.x, p.y + 0.03, p.z)
        uvs.push(u, row / rows)
      }
      const quad = [2 * row - 2, 2 * row - 1, 2 * row, 2 * row, 2 * row - 1, 2 * row + 1]
      if (row) indices.push(...flip ? quad.reverse() : quad)
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
    geometry.setIndex(indices)
    geometry.computeVertexNormals()
    const mesh = new THREE.Mesh(geometry, material)
    mesh.receiveShadow = true
    only(mesh, false)
    scene.add(mesh)
  }

  // One bar of a zebra on a side road, from its corners two by two.
  function stripe(corners: number[][]) {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(corners.flatMap(([u, v]) => [u, groundHeight(u, v, undefined, false) + 0.03, v]), 3))
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 1, 1], 2))
    geometry.setIndex([0, 1, 2, 1, 3, 2])
    geometry.computeVertexNormals()
    const mesh = new THREE.Mesh(geometry, zebra)
    only(mesh, false)
    scene.add(mesh)
  }

  // A keep-right sign over a striped reflector post, facing local +z.
  function keepRightPost() {
    cylinder(metal, 0, 1.1, 0, 0.05, 2.2, 0.05)
    for (let i = 0; i < 6; i++) cylinder(i % 2 ? 0xf2f2ee : 0x1c5aa0, 0, 0.12 + i * 0.16, 0.02, 0.13, 0.16, 0.13)
    sign(0xffffff, 0, 1.85, 0.03, 0.62, 0.62, 1, keepTexture)
  }

  function crossingPost() {
    cylinder(metal, 0, 1.31, 0, 0.062, 2.62, 0.062)
    block(0x9ba5a6, 0, 2.26, 0.027, 0.55, 0.55, 0.027)
    sign(0xffffff, 0, 2.26, 0.042, 0.524, 0.524, 1, crossTexture)
    for (const height of [2.065, 2.455]) {
      block(0x788589, 0, height, -0.005, 0.19, 0.04, 0.052)
    }
  }

  // Zebra bars 0.5 m wide on a 1 m pitch, 3 m long; around a refuge island they run from the island to each kerb.
  function crosswalk(s: number) {
    const refuge = island(s), splitter = s > ringEnd - 30
    const bars = refuge ? [1.55, 2.55, 3.55, 4.55].flatMap(o => [o + refuge - 1, 1 - o - refuge]).filter(o => Math.abs(o) + 0.25 < kerbOffset(s, Math.sign(o))) : [-3, -2, -1, 0, 1, 2, 3]
    for (const [i, o] of bars.entries()) decal(i % 2 ? s + 1.5 : s - 1.5, i % 2 ? s - 1.5 : s + 1.5, o - 0.25, o + 0.25, zebra)

    for (const side of [-1, 1]) {
      const kerb = kerbOffset(s, side)
      // On the verge through the centre, elsewhere behind the path that follows the kerb.
      at(s - side * 1.67, side * (centre(s) ? kerb + 0.38 : outer(s, side) + 0.5), side < 0 ? Math.PI : 0)
      crossingPost()
      at(s, side * (kerb + 0.16))
      block(0xaaa18a, 0.004, 0.008, 0, 0.31, 0.021, 2.86)
      for (let i = 0; i < 16; i++) {
        block(0xbcb19a, 0, 0.025, -1.35 + i * 0.18, 0.22, 0.009, 0.035)
      }
      if (!refuge || splitter && side < 0) continue
      // Keep-right sign at each nose, facing its oncoming lane; a splitter has one, at its nose.
      at(splitter ? ringEnd - 27.5 : s - side * 4.7, 0, side < 0 ? Math.PI : 0)
      keepRightPost()
    }
    if (refuge) {
      at(s + 2.6, 0)
      crossingPost()
    }
  }

  function model(parts: typeof loaded.bench, x: number, z: number) {
    for (const { geometry, material } of parts) part(geometry, 0xffffff, x, 0, z, 1, 1, 1, material)
  }

  function planter(s: number, offset: number) {
    at(s, offset)
    part(planterBody, 0x807d72, 0, 0.239, 0, 0.91, 0.476, 0.91)
    cylinder(0xa6a090, 0, 0.482, 0, 0.925, 0.062, 0.925)
    cylinder(0x423e2f, 0, 0.516, 0, 0.835, 0.013, 0.835)
    for (let i = 0; i < 25; i++) {
      const a = i * 2.39996323
      const radius = 0.365 * Math.sqrt((i + 1) / 26)
      const x = Math.cos(a) * radius
      const z = Math.sin(a) * radius
      const height = 0.055 + random() * 0.11
      part(rounded, [0x385d32, 0x557638, 0x648849][i % 3], x, 0.515 + height * 0.5, z, 0.188, 0.083 + height, 0.105, structure, a)
      if (i % 7 === 0) continue
      const y = 0.565 + height * 1.22
      const bloom = [0x9d579d, 0xab446a, 0xec927b, 0xb69bc5, 0xf2bc62][(i + Math.floor(s)) % 5]
      cylinder(0x54713b, x, (y + 0.506) * 0.5, z, 0.014, y - 0.5, 0.014)
      for (let petal = 0; petal < 5; petal++) {
        const p = petal * 1.25663 + a
        part(bulb, bloom, x + Math.sin(p) * 0.024, y, z + Math.cos(p) * 0.024, 0.048, 0.033, 0.042)
      }
      part(bulb, 0xe4b961, x, y + 0.016, z, 0.033, 0.024, 0.033)
    }
  }

  for (const lamp of streetLamps) {
    const { color, height, width, head, top, fixture } = styles[lamp.style]
    stand(lamp)
    cylinder(color, 0, 0.094, 0, Math.max(0.21, width), 0.19, Math.max(0.21, width))
    part(post, color, 0, height / 2 + 0.06, 0, width, height, width)
    block(0x687379, -0.07, 0.68, 0, 0.027, 0.37, 0.086)
    block(0xadada4, -0.085, 0.81, 0, 0.013, 0.025, 0.04)
    for (const turn of lamp.heads.map((_, i) => i * Math.PI)) {
      if (fixture) part(fixture, color, 0, 0, 0, 1, 1, 1, structure, turn)
      const [x, y] = bulbAt(styles[lamp.style], turn)
      if (head === 'bell') {
        part(bell, color, x, y - 0.22, 0, 1, 1, 1)
        part(rounded, 0xffffff, x, y - 0.22, 0, 0.46, 0.09, 0.46, led)
      } else if (head === 'lantern') {
        cylinder(0xffffff, 0, top + 0.19, 0, 0.2, 0.28, 0.2, led)
        part(bell, color, 0, top + 0.32, 0, 1.15, 0.5, 1.15)
      } else {
        part(rounded, 0x778389, x + Math.cos(turn) * 0.04, y + 0.005, 0, 0.57, 0.132, 0.266)
        block(0x929a9c, x, y - 0.033, 0, 0.48, 0.04, 0.193)
        part(rounded, 0xffffff, x, y - 0.058, 0, 0.451, 0.041, 0.164, led)
      }
    }
    lamps.push(...lamp.heads)
    if (!lamp.wire) continue
    const [from, to] = [lamp.wire, lamp.foot].map(foot => foot.clone().setY(foot.y + 8.4))
    const sag = [0, 0.25, 0.5, 0.75, 1].map(t => from.clone().lerp(to, t).setY(THREE.MathUtils.lerp(from.y, to.y, t) - 2.4 * t * (1 - t)))
    for (let i = 1; i < sag.length; i++) stretch(box, 0x15181a, sag[i - 1], sag[i], 0.03, 0.03)
  }
  for (const { foot, beam } of guardRails) {
    stand({ foot, yaw, chunk: chunkAt(foot.x, foot.z) })
    block(0x767f83, 0, 0.3, 0, 0.1, 0.7, 0.1)
    if (beam) stretch(rail, 0xa9b1b4, ...beam, 1, 1)
  }
  // A keep-right sign at each side arm's nose and a zebra across each side arm 6 m out.
  chunk = beside(ringEnd - 17, 0).chunk
  for (const [bearing, nose] of arms.slice(1)) {
    const [x, z] = polar(bearing, nose - 0.6)
    origin = new THREE.Vector3(x, ringGround(x, z) + 0.12, z)
    yaw = Math.PI - bearing * Math.PI / 180
    keepRightPost()
    for (let o = splitterWidth(nose, 23.5) + 0.6; o < 7.5; o++) for (const across of [o, -o]) {
      const corners = [23.5, 26.5].flatMap(r => [-0.25, 0.25].map(d => polar(bearing, r, across + d)))
      const [cx, cz] = polar(bearing, 25, across)
      if (onGrass(cx, cz)) continue
      stripe(corners)
    }
  }
  for (const [road, spot] of zebras) {
    const { line, d } = locate(lines[road], spot), { half } = line.profile
    for (let o = 0.5 - Math.floor(half); o < half - 0.3; o++) stripe([d - 1.5, d + 1.5].flatMap(at => [o - 0.25, o + 0.25].map(across => {
      const { x, z } = along(line, at, across)
      return [x, z]
    })))
    for (const side of [-1, 1]) {
      stand(besideRoad(along(line, d - side * 2, side * (edge(line, side) + 0.6)), side))
      crossingPost()
    }
  }

  // Signs on grey posts, facing the traffic that has them on its right.
  function board(face: Face, text: string) {
    if (face === 'street') {
      cylinder(metal, 0, 1.26, 0, 0.08, 2.52, 0.08)
      sign(0xffffff, 0, 2.45, 0.05, 2.15, 0.37, 1, new THREE.MeshStandardMaterial({ map: streetPlate(text), side: THREE.DoubleSide }))
      return
    }
    const town = face === 'town', [width, height] = town ? [1.2, text ? 0.98 : 0.7] : [0.64, face === 'zone' ? 0.8 : 0.64], middle = 2 + height / 2
    const material = new THREE.MeshStandardMaterial({ map: town ? builtUpArea(text) : speedLimit(text, face === 'zone'), alphaTest: 0.5, roughness: 0.68 })
    for (const x of town ? [-0.35, 0.35] : [0]) cylinder(metal, x, middle / 2, 0, 0.06, middle, 0.06)
    if (face === 'limit') cylinder(0x9ba5a6, 0, middle, 0.035, width - 0.02, 0.015, width - 0.02, structure, 0, Math.PI / 2)
    else block(0x9ba5a6, 0, middle, 0.035, width, height, 0.015)
    sign(0xffffff, 0, middle, 0.045, width, height, 1, material)
  }
  for (const [road, spot, towards, face, text] of signs) {
    const { line, d } = locate(lines[road], spot), side = facing(line, towards)
    stand(besideRoad(along(line, d, side * (edge(line, side) + (face === 'town' ? 2 : 1))), side))
    board(face, text)
  }
  // The mast beside Nelostie at Kuksa, its arm carrying two plates over the northbound lanes.
  const kuksa = locate(lines.Nelostie.filter(line => line.profile === carriageway), [-787, -70])
  stand(besideRoad(along(kuksa.line, kuksa.d, edge(kuksa.line, 1) + 2.4), 1))
  block(0x5f6669, 0, 3.3, 0, 0.42, 6.6, 0.42)
  block(0x5f6669, -4, 6.3, 0, 8.4, 0.24, 0.24)
  for (const [x, map] of [[-7, guide('ROVANIEMI', false, [['4', '#b5202b', 'white'], ['E75', '#1d7a3c', 'white']])], [-3.6, guide('TERVOLA', true, [['928', 'white', '#1b1c1c']])]] as const) {
    block(0x9ba5a6, x, 6.6, 0.15, 2.4, 1.2, 0.04)
    sign(0xffffff, x, 6.6, 0.18, 2.4, 1.2, 1, new THREE.MeshStandardMaterial({ map, roughness: 0.68 }))
  }
  at(-44, outer(-44, 1) + 1.2)
  board('town', '')

  // The crane with an onion on the island's crown walks west-south-west, side-on to Keskustie and three-quarters
  // to the bridge road. Its ground spots wash only its own materials, strongest low down and on undersides.
  const wash = diffuseColor.rgb.mul(vec3(1.5, 1.2, 0.85)).mul(normalGeometry.y.mul(-0.6).add(0.65)).mul(positionGeometry.y.mul(-0.16).add(0.9))
  for (const { material } of models.ornament) if (['crane', 'onion'].includes(material.name)) Object.assign(material, { emissiveNode: wash })
  origin = new THREE.Vector3(ring.x, ringGround(ring.x, ring.z) + 0.5, ring.z)
  yaw = -165 * Math.PI / 180
  model(models.ornament, 0, 0)
  chunk = 'pier'
  origin = new THREE.Vector3(PIER_X, WATER_Y, PIER_Z)
  yaw = PIER_YAW
  model(models.venesatama, 0, 0)
  // The boats are hauled out for the winter.
  chunk = 'boats'
  model(models['venesatama-boats'], 0, 0)
  for (const [x, y, z] of pierLamps) lamps.push(new THREE.Vector3(x, y, z))
  chunk = 'kmarket-back'
  origin = new THREE.Vector3(KMARKET_LOT_X, KMARKET_LOT_Y, KMARKET_LOT_Z)
  yaw = KMARKET_LOT_YAW
  model(models['kmarket-lot'], 0, 0)
  lamps.push(new THREE.Vector3(-654.8, 44.4, -186.1)) // Tervakuksa's floodlight mast, modelled in kuksa.sculta
  for (const [x, y, z] of kmarketBackLamps) lamps.push(new THREE.Vector3(x, y, z))
  chunk = 'mast'
  origin = new THREE.Vector3(MAST_X, MAST_Y, MAST_Z)
  yaw = MAST_YAW
  model(models.radiomasto, 0, 0)
  beacons(scene)
  chunk = 'farm'
  for (const prop of farmProps) {
    origin = new THREE.Vector3(prop.x, groundHeight(prop.x, prop.z, undefined, false), prop.z)
    yaw = prop.yaw
    model(models[prop.prop], 0, 0)
  }
  lamps.push(new THREE.Vector3(...farmLamp))
  addSports(scene, lamps)
  addSawmill(scene, lamps)
  for (const s of crossings) crosswalk(s)
  for (const s of [222, 541, 705, 977]) planter(s - 3, 0)
  planter(840, -6.74)
  for (const [s, side] of [[865, -1], [1052, 1]]) {
    at(s, side * (outer(s, side) + 0.6), side < 0 ? Math.PI : 0)
    model(models.bench, 0, 0)
    model(models['litter-bin'], 0.04, -1.34)
  }
  decal(ringEnd - 27, ringEnd - 23.5, 0.9, 3.3, new THREE.MeshStandardMaterial({ map: giveWay(), alphaTest: 0.5, roughness: 0.9 }))

  for (const [key, { geometry, material, poses }] of batches) {
    const mesh = new THREE.InstancedMesh(geometry, material, poses.length)
    if (key.startsWith('boats ')) only(mesh, false)
    for (let i = 0; i < poses.length; i++) {
      mesh.setMatrixAt(i, poses[i][0])
      mesh.setColorAt(i, white.setHex(poses[i][1]))
    }
    mesh.castShadow = solid.has(material)
    mesh.receiveShadow = true
    scene.add(mesh)
  }
  return lamps
}
