import * as THREE from 'three/webgpu'
import { diffuseColor, normalGeometry, positionGeometry, vec3 } from 'three/tsl'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { paint, heading, junctions, point, centre, centreSpan, crossings, island, kerbOffset, outer, rural, ringEnd, ring, arms, polar, splitterWidth } from '../render/stage.js'
import { altitude } from '../map/elevation.js'
import { drop } from '../map/levels.js'
import { mergedLater, type Part } from '../render/merge.js'
import { breathe } from '../page/pace.js'
import { boxAlong, type Solid } from '../map/collide.js'
import { groundHeight, onGrass } from '../map/surfaces.js'
import { bridgeHeight } from '../map/bridge.js'
import { carriageway, causeway, gravelRoad, lehmikummuntieEast, roads, type Profile } from '../map/roads.js'
import type { models as loaded } from '../render/models.js'
import { only } from '../weather/season.js'
import { shovelled } from '../snow/snowpack.js'
import { PIER_X, PIER_YAW, PIER_Z, WATER_Y, pierLamps } from '../map/pier.js'
import { KMARKET_LOT_X, KMARKET_LOT_Y, KMARKET_LOT_YAW, KMARKET_LOT_Z, kmarketBackLamps } from './kmarketBack.js'
import { farmLamps, farmProps } from './farm.js'
import { kuurnaProps } from './kuurna.js'
import { WATERLINE, pier, quarryProps } from '../map/quarry.js'
import { signpost } from './signs.js'
import { rinse } from '../weather/wetness.js'
import roadside from '../map/roadside.json' with { type: 'json' }
import { addSports } from './sports.js'
import { addSawmill } from './sawmill.js'
import { addFlags, afloat, swinging } from '../weather/cloth.js'
import { MAST_X, MAST_Y, MAST_YAW, MAST_Z, beacons } from './mast.js'

const metal = 0x929da2

// A swan-neck lamp arm, its points out from the column's top, reaching 1.25 m or, scaled, further over the road.
const neck = (reach: number) => [[0, -0.1], [-0.15, 0.37], [-0.56, 0.71], [-1.25, 0.74]].map(([x, y]) => [x * reach, y])
function column(color: number, height: number, width: number, arm: number[][] = [], head?: 'bell' | 'lantern') {
  const [reach, rise] = arm.at(-1) ?? [0, 0]
  const curve = new THREE.CatmullRomCurve3(arm.map(([x, y]) => new THREE.Vector3(x, height + y, 0)))
  return { color, height, width, head, reach, top: height + rise, fixture: arm.length ? new THREE.TubeGeometry(curve, 12, 0.043 * Math.sqrt(-reach / 1.25), 8, false) : undefined }
}
export const styles = {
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
for (const { kind, name, coords, profile, profile: { surface } } of roads) {
  if (name && (kind !== 'footway' || surface === 'chips')) (lines[profile === causeway ? 'causeway' : profile.walk ? name + ' pohjoinen' : profile === lehmikummuntieEast ? name + ' itäinen' : profile === gravelRoad ? name + ' sora' : name === 'Nelostie' && coords[0][1] < -2690 ? coords[0][0] < 7500 ? name + ' pohjoinen' : 'Loue' : name] ??= []).push({ coords, profile })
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
  for (const line of group) for (let i = 1, before = 0; i < line.coords.length; i++) {
    const [a, b] = line.coords[i - 1], u = line.coords[i][0] - a, w = line.coords[i][1] - b, length = Math.hypot(u, w)
    const d = Math.min(length, Math.max(0, ((x - a) * u + (z - b) * w) / length)), distance = Math.hypot(x - a - u * d / length, z - b - w * d / length)
    if (distance < best) { best = distance; found = { line, d: before + d } }
    before += length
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
  Nelostie: ['wood', west, 55, 1.6, [-310.8, -954.8]],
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
  Seitasaarentie: ['wood', east, 35, 0.8, [1052.3, 60]],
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
  Ossauksentie: ['wood', south, 50, 1],
  Liimatantie: ['wood', north, 45, 0.8],
  Louentie: ['wood', east, 45, 1],
  Kivalontie: ['wood', west, 45, 0.8],
  // The running tracks that are lit, by the register of sports places.
  'Valaistu kuntorata': ['wood', north, 45, 0.6],
  'Louen kuntorata': ['wood', north, 45, 0.6],
}
// Guard rails along the state's roads, from the road register: on the right, 1, or left, -1, on the way from one point to the
// other (Itäpuolentie's bridge and underpass rails are built in crossings.ts).
type Stretch = [road: string, x: number, z: number, u: number, w: number, side?: number]
const stretch = ([road, x, z, u, w, side = 1]: Stretch) => {
  const { line, d } = locate(Object.entries(lines).flatMap(([name, group]) => name.startsWith(road) || road === 'Siltatie' && name === 'causeway' || road === 'Nelostie' && name === 'Loue' ? group : []), [x, z]), end = locate([line], [u, w]).d
  return { line, start: Math.min(d, end), end: Math.max(d, end), side: d < end ? side : -side }
}
const guards = (roadside.rails as Stretch[]).map(stretch)
// Where the lit roads out of the town have no lamps, from the register too, and where they stand across the road from the rest.
const dark = (roadside.dark as Stretch[]).map(stretch), across = (roadside.across as Stretch[]).map(stretch)

// Where a piece of street furniture stands, which way it is turned and the batch it is drawn in.
type Spot = { foot: THREE.Vector3, yaw: number, chunk: number | string }
const yAxis = new THREE.Vector3(0, 1, 0)
const beside = (s: number, offset: number, rotate = 0): Spot => ({ foot: point(s, offset), yaw: rotate - heading(s), chunk: Math.floor(s / 300) })
const chunkAt = (x: number, z: number) => `${Math.floor(x / 500)},${Math.floor(z / 500)}`
// On the ground beside a side road, local -x towards (x, z) turned a quarter left of the direction (u, w).
const besideRoad = ({ x, z, u, w }: ReturnType<typeof along>, turn: number): Spot =>
  ({ foot: new THREE.Vector3(x, groundHeight(x, z), z), yaw: Math.atan2(-u * turn, -w * turn), chunk: chunkAt(x, z) })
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
    const usual = line.profile === carriageway ? 1 : facing(line, towards), length = measure(line)
    // Behind the guard rail where there is one.
    const offset = (d: number, side: number) => side * (edge(line, side) + (guards.some(r => r.line === line && r.side === side && d > r.start - 3 && d < r.end + 3) ? Math.max(out, 1.1) : out))
    let before: StreetLamp | undefined
    for (let d = pole ? locate([line], pole).d % spacing : Math.min(spacing, length) / 2; d < length; d += spacing) {
      if (dark.some(r => r.line === line && d > r.start && d < r.end)) { before = undefined; continue }
      const side = across.some(r => r.line === line && d > r.start && d < r.end) ? -usual : usual
      const spot = [0, 2, -2, 4, -4, 6, -6, 8, -8, 10, -10].map(shift => along(line, d + shift, offset(d + shift, side)))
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
  for (const { line, start, end, side } of guards) {
    const posts: (THREE.Vector3 | undefined)[] = []
    for (let d = start; d <= end; d += 4) {
      const foot = [0.5, 1, 1.5, 2, 2.5].map(out => along(line, d, side * (edge(line, side) + out))).find(({ x, z }) => bridgeHeight(x, z) === undefined && onGrass(x, z))
      posts.push(foot && new THREE.Vector3(foot.x, groundHeight(foot.x, foot.z), foot.z))
    }
    posts.forEach((foot, i) => {
      const next = posts[i + 1]
      if (!foot || !next && !posts[i - 1]) return
      if (!next) { rails.push({ foot }); return }
      const a = foot.clone(), b = next.clone()
      a.y += posts[i - 1] ? 0.57 : 0.2
      b.y += posts[i + 2] ? 0.57 : 0.2
      const beam: GuardRail['beam'] = side < 0 ? [b, a] : [a, b]
      rails.push({ foot, beam, solid: boxAlong(...beam, 0.4, 4.2, 0.73) })
    })
  }
  return rails
}

// The power lines within sight of the roads, from OpenStreetMap, as their voltage in kilovolts and the points they run through.
const powerLines = (roadside.power as number[][]).map(([kv, ...flat]) => {
  const coords = Array.from({ length: flat.length / 2 }, (_, i): [number, number] => [flat[2 * i], flat[2 * i + 1]]), xs = coords.map(p => p[0]), zs = coords.map(p => p[1])
  return { kv, coords, profile: gravelRoad, x0: Math.min(...xs) - 17, x1: Math.max(...xs) + 17, z0: Math.min(...zs) - 17, z1: Math.max(...zs) + 17 }
})
/** Whether a power line's cleared strip runs there. */
export const underPowerLine = (x: number, z: number) => powerLines.some(({ kv, coords, x0, x1, z0, z1 }) => x > x0 && x < x1 && z > z0 && z < z1 && coords.some(([u, w], i) => {
  if (!i) return false
  const [a, b] = coords[i - 1], width = kv > 100 ? 17 : 4.5
  if (x < Math.min(a, u) - width || x > Math.max(a, u) + width || z < Math.min(b, w) - width || z > Math.max(b, w) + width) return false
  const t = Math.min(1, Math.max(0, ((x - a) * (u - a) + (z - b) * (w - b)) / ((u - a) ** 2 + (w - b) ** 2)))
  return Math.hypot(x - a - t * (u - a), z - b - t * (w - b)) < width
}))
// A pole, across whose line local x lies, and the one before it on the line.
export type Pylon = Spot & { kv: number, before?: Pylon }
/** Place the power lines' poles: wooden ones every 65 m, and the tall ones of the main grid's line further apart. */
export function placePower() {
  const poles: Pylon[] = []
  for (const line of powerLines) {
    const length = measure(line), count = Math.round(length / (line.kv > 100 ? 155 : 65))
    let before: Pylon | undefined
    for (let i = 0; i <= count; i++) {
      const spot = [0, 4, -4, 8, -8, 12, -12].map(shift => along(line, Math.min(length, Math.max(0, i * length / count + shift)), 0)).find(({ x, z }) => onGrass(x, z))
      if (!spot) continue
      before = { ...besideRoad(spot, 1), kv: line.kv, before }
      poles.push(before)
    }
  }
  return poles
}
export type Mailboxes = Spot & { count: number, solid: Solid }
/** Place the mailboxes: a rack of them beside a bigger road at the mouths of most lanes. */
export function placeMailboxes() {
  const racks: Mailboxes[] = []
  const country = Object.values(lines).flat().filter(line => line.profile.ditch && line.profile !== carriageway)
  for (const { kind, coords } of roads) if (['residential', 'unclassified', 'service'].includes(kind)) for (const mouth of [coords[0], coords.at(-1)!]) {
    const luck = Math.abs(Math.sin(mouth[0] * 12.9898 + mouth[1] * 78.233) * 43758.5453) % 1, { line, d } = locate(country, mouth), road = along(line, d, 0)
    if (luck > 0.6 || Math.hypot(road.x - mouth[0], road.z - mouth[1]) > 1.5 || racks.some(({ foot }) => Math.hypot(foot.x - mouth[0], foot.z - mouth[1]) < 60)) continue
    for (const [shift, side] of [[8, 1], [-8, -1], [-8, 1], [8, -1]]) {
      const spot = along(line, d + shift, side * (edge(line, side) + 1.1)), count = 2 + Math.floor(luck * 7)
      if (d + shift < 0 || ![-1, 0, 1].every(o => onGrass(spot.x + spot.u * o, spot.z + spot.w * o))) continue
      racks.push({ ...besideRoad(spot, side), count, solid: boxAlong(spot, { x: spot.x + spot.u * 0.01, z: spot.z + spot.w * 0.01 }, 0.4, count * 0.34, 1.36) })
      break
    }
  }
  return racks
}

// Zebras over the side roads, with a sign for each direction.
export const zebras: [road: string, at: number[]][] = [
  ['Siltatie', [-203, 24]],
  ['Purotie', [-621, -85]],
  ['Paakkolantie', [-248, 471]],
  ['Paakkolantie', [-492, 1150]],
  ['Paakkolantie', [-359.6, 1656]],
]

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
/** What placement.ts has placed for this module to draw. */
// The wooden bus shelters along the way round, red unlike those in the town, where the orthophoto shows them. The origin is a back corner, 2.84 m wide.
const shelters: [x: number, z: number, yaw: number][] = [[9279.1, -7629.8, -2.905], [9385.7, -7631.5, .195], [5771.4, -3730.1, -2.916]]
export const shelterSolids = shelters.map(([x, z, yaw]): Solid => [
  x + Math.cos(yaw) * 1.71 - Math.sin(yaw) * 1.03, z - Math.sin(yaw) * 1.71 - Math.cos(yaw) * 1.03, 2.9, 1.8, 2.66, -yaw])

export type Furniture = { streetLamps: StreetLamp[], guardRails: GuardRail[], power: Pylon[], mailboxes: Mailboxes[] }
export async function townProps(scene: THREE.Scene, models: typeof loaded, { streetLamps, guardRails, power, mailboxes }: Furniture) {
  const lamps: THREE.Vector3[]=[]
  const led = new THREE.MeshBasicMaterial({color:0xfff0d7,vertexColors:true})
  const box = new THREE.BoxGeometry(1, 1, 1)
  const tube = new THREE.CylinderGeometry(0.5, 0.5, 1, 9)
  const post = new THREE.CylinderGeometry(0.29, 0.5, 1, 10)
  const rounded = new THREE.SphereGeometry(0.5, 12, 7)
  const bulb = new THREE.IcosahedronGeometry(0.5, 0)
  const planterBody = new THREE.CylinderGeometry(0.5, 0.41, 1, 13)
  // A bell shade's outline, also the cap of a post-top lantern, and a guard rail's W-section beam, 1 m long.
  const bell = new THREE.LatheGeometry([[0.26, 0], [0.22, 0.1], [0.1, 0.2], [0.04, 0.25], [0, 0.26]].map(([x, y]) => new THREE.Vector2(x, y)), 14)
  const prism = (outline: number[][]) => new THREE.ExtrudeGeometry(new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y))), { depth: 1, bevelEnabled: false }).translate(0, 0, -0.5)
  const wave = [[0, -0.155], [0.075, -0.11], [0.075, -0.06], [0, -0.015], [0, 0.015], [0.075, 0.06], [0.075, 0.11], [0, 0.155]]
  const rail = prism([...wave, ...wave.map(([x, y]) => [x - 0.02, y]).reverse()])
  // A mailbox from the side, its front towards -x, and the lid that laps over it.
  const mailbox = prism([[-0.19, -0.155], [0.19, -0.155], [0.19, 0.13], [0.1, 0.15], [-0.06, 0.14], [-0.15, 0.09], [-0.19, 0.03]])
  const flap = prism([[0.2, 0.115], [0.2, 0.14], [0.1, 0.165], [-0.065, 0.155], [-0.16, 0.103], [-0.215, 0.02], [-0.203, 0.012], [-0.15, 0.085], [-0.06, 0.135], [0.1, 0.145]])
  const structure = new THREE.MeshStandardMaterial({ roughness: 0.73, metalness: 0.13, vertexColors: true })
  const zebra = rinse(new THREE.MeshStandardNodeMaterial({ map: stripePaint(), alphaTest: 0.41, roughness: 0.94 }))
  const solid = new Set([structure, ...[...models.bench, ...models['kmarket-lot'], ...models['litter-bin'], ...models.ornament, ...models.radiomasto, ...models.venesatama].map(p => p.material)])
  const white = new THREE.Color()
  const dummy = new THREE.Object3D()
  const batches = new Map<string, { geometry: THREE.BufferGeometry, material: THREE.Material, poses: [THREE.Matrix4, number][] }>()
  // What is built of blocks and tubes is one mesh for each part of the town.
  const plain = new Map<string, { material: THREE.Material, parts: Part[] }>()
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
    if (material === structure || material === led) {
      const key = `${chunk} ${material.id}`
      if (!plain.has(key)) plain.set(key, { material, parts: [] })
      plain.get(key)!.parts.push({ geometry, matrix: dummy.matrix.clone(), color })
      return
    }
    const key = `${chunk} ${geometry.id} ${material.id}`
    if (!batches.has(key)) batches.set(key, { geometry, material, poses: [] })
    batches.get(key)!.poses.push([dummy.matrix.clone(), color])
  }
  type Pose = Parameters<typeof part> extends [unknown, ...infer A] ? A : never
  const block = (...args: Pose) => part(box, ...args)
  const cylinder = (...args: Pose) => part(tube, ...args)

  // Stretch a part's unit length along local z between two points, whatever the current pose.
  function stretch(geometry: THREE.BufferGeometry, color: number, a: THREE.Vector3, b: THREE.Vector3, width: number, height: number) {
    const to = b.clone().sub(a), length = to.length()
    origin = a.clone().add(b).multiplyScalar(0.5)
    yaw = Math.atan2(to.x, to.z)
    part(geometry, color, 0, 0, 0, width, height, length, structure, 0, -Math.asin(to.y / length))
  }
  // An overhead wire that hangs `dip` metres in the middle. All of a chunk's make one mesh.
  const wires = new Map<number | string, { position: number[], slack: number[], index: number[] }>()
  function wire(a: THREE.Vector3, b: THREE.Vector3, dip: number, width: number) {
    if (!wires.has(chunk)) wires.set(chunk, { position: [], slack: [], index: [] })
    const { position, slack, index } = wires.get(chunk)!, l = Math.hypot(b.x - a.x, b.z - a.z) || 1, turn = b.z > a.z ? 1 : -1, x = (b.z - a.z) / l * turn, z = (a.x - b.x) / l * turn, phase = (Math.abs(a.x) * 0.37 + Math.abs(b.z) * 0.23) % 6.28
    for (let i = 0; i <= 8; i++) {
      const t = i / 8, hang = 4 * dip * t * (1 - t), base = position.length / 3
      for (const [out, up] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
        position.push(a.x + (b.x - a.x) * t + x * out * width / 2, a.y + (b.y - a.y) * t - hang + up * width / 2, a.z + (b.z - a.z) * t + z * out * width / 2)
        slack.push(x, z, hang, phase)
      }
      if (i) for (let k = 0; k < 4; k++) { const n = (k + 1) % 4; index.push(base + k, base + n, base + k - 4, base + n, base + n - 4, base + k - 4) }
    }
  }
  function lay(geometry: THREE.BufferGeometry, material: THREE.Material) {
    const mesh = new THREE.Mesh(geometry, material)
    mesh.receiveShadow = true
    only(mesh, false, .1)
    scene.add(mesh)
  }
  // The bars of all zebras, which make one mesh.
  const bars: THREE.BufferGeometry[] = []
  // A patch of road paint following the surface: u runs across from `left` to `right`, v along from `from` to `to`.
  function decal(from: number, to: number, left: number, right: number) {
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
    return geometry
  }

  // One bar of a zebra on a side road, from its corners two by two.
  function stripe(corners: number[][]) {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(corners.flatMap(([u, v]) => [u, groundHeight(u, v) + 0.03, v]), 3))
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 1, 1], 2))
    geometry.setIndex([0, 1, 2, 1, 3, 2])
    geometry.computeVertexNormals()
    bars.push(geometry)
  }

  // A keep-right sign over a striped reflector post, facing local +z.
  function keepRightPost() {
    for (let i = 0; i < 6; i++) cylinder(i % 2 ? 0xf2f2ee : 0x1c5aa0, 0, 0.12 + i * 0.16, 0.02, 0.13, 0.16, 0.13)
    signpost(origin, yaw, ['D3.1'])
  }

  const crossingPost = () => signpost(origin, yaw, ['E1'])

  // Zebra bars 0.5 m wide on a 1 m pitch, 3 m long; around a refuge island they run from the island to each kerb.
  function crosswalk(s: number) {
    const refuge = island(s), splitter = s > ringEnd - 30
    const offsets = refuge ? [1.55, 2.55, 3.55, 4.55].flatMap(o => [o + refuge - 1, 1 - o - refuge]).filter(o => Math.abs(o) + 0.25 < kerbOffset(s, Math.sign(o))) : [-3, -2, -1, 0, 1, 2, 3]
    for (const [i, o] of offsets.entries()) bars.push(decal(i % 2 ? s + 1.5 : s - 1.5, i % 2 ? s - 1.5 : s + 1.5, o - 0.25, o + 0.25))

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
      if (fixture) part(fixture, lamp.style === 'wood' ? metal : color, 0, 0, 0, 1, 1, 1, structure, turn)
      const [x, y] = bulbAt(styles[lamp.style], turn)
      if (head === 'bell') {
        part(bell, color, x, y - 0.22, 0, 1, 1, 1)
        cylinder(0xc9c8bf, x, y - 0.215, 0, 0.515, 0.006, 0.515)
        part(rounded, 0xffffff, x, y - 0.22, 0, 0.46, 0.09, 0.46, led)
      } else if (head === 'lantern') {
        cylinder(0xffffff, 0, top + 0.19, 0, 0.2, 0.28, 0.2, led)
        part(bell, color, 0, top + 0.32, 0, 1.15, 0.5, 1.15)
        cylinder(0xc9c8bf, 0, top + 0.322, 0, 0.59, 0.008, 0.59)
        cylinder(color, 0, top + 0.055, 0, 0.17, 0.05, 0.17)
      } else {
        part(rounded, 0x778389, x + Math.cos(turn) * 0.04, y + 0.005, 0, 0.57, 0.132, 0.266)
        block(0x929a9c, x, y - 0.033, 0, 0.48, 0.04, 0.193)
        part(rounded, 0xffffff, x, y - 0.058, 0, 0.451, 0.041, 0.164, led)
      }
    }
    lamps.push(...lamp.heads)
    if (lamp.style === 'wood') {
      // The bands that hold the arm, the hook of the line, and a tin cap.
      for (const y of [top - 0.31, top - 0.03]) cylinder(metal, 0, y, 0, 0.18, 0.05, 0.18)
      block(0x5a5f61, 0, 8.4, 0, 0.24, 0.04, 0.05)
      cylinder(0x6d7476, 0, height + 0.07, 0, 0.19, 0.03, 0.19)
    }
    if (!lamp.wire) continue
    const [from, to] = [lamp.wire, lamp.foot].map(foot => foot.clone().setY(foot.y + 8.4))
    wire(from, to, 0.6, 0.03)
  }
  // A stay holds up the pole at either end of an overhead line.
  for (const lamp of streetLamps) if (lamp.style === 'wood') {
    const next = streetLamps.find(l => l.wire === lamp.foot), other = next ? next.foot : lamp.wire
    if (!other || next && lamp.wire) continue
    stand(lamp)
    const away = lamp.foot.clone().sub(other).setY(0).setLength(3.2).add(lamp.foot)
    if (onGrass(away.x, away.z)) stretch(box, 0x6d7476, away.setY(groundHeight(away.x, away.z)), lamp.foot.clone().setY(lamp.foot.y + 7.6), 0.025, 0.025)
  }
  await breathe()
  for (const pole of power) {
    const { kv, before } = pole, grid = kv > 100, height = grid ? 21 : 9.6, arms = grid ? [-8, 0, 8] : [-1.05, 0, 1.05]
    stand(pole)
    if (grid) {
      for (const x of [-4, 4]) { cylinder(0x8f979a, x, height / 2, 0, 0.42, height, 0.42); block(0x807d72, x, 0.2, 0, 1, 0.6, 1) }
      block(0x8f979a, 0, height, 0, 18, 0.5, 0.4)
    } else {
      cylinder(0x75695b, 0, height / 2, 0, 0.26, height + 0.6, 0.26)
      cylinder(0x6d7476, 0, height + 0.31, 0, 0.28, 0.03, 0.28)
      block(0x6b6055, 0, height - 0.25, 0.14, 2.5, 0.14, 0.12)
    }
    const on = ({ foot, yaw }: Pylon, x: number, y: number, z = 0) => new THREE.Vector3(x, y, z).applyAxisAngle(yAxis, yaw).add(foot)
    // The conductors hang from strings of insulators on the grid's line and stand on them on the others.
    for (const x of arms) if (grid) {
      cylinder(0x4c5452, x, height - 1.3, 0, 0.06, 2.2, 0.06)
      for (let i = 0; i < 9; i++) cylinder(0x59706a, x, height - 0.55 - i * 0.18, 0, 0.27, 0.07, 0.27)
    } else {
      cylinder(0x4c5452, x, height - 0.02, 0.14, 0.03, 0.34, 0.03)
      cylinder(0x5a3b2c, x, height + 0.06, 0.14, 0.14, 0.08, 0.14)
      cylinder(0x5a3b2c, x, height + 0.15, 0.14, 0.09, 0.1, 0.09)
    }
    if (grid) for (const x of [-4, 4]) stretch(box, 0x8f979a, on(pole, x, height - 10), on(pole, -x, height), 0.12, 0.12)
    else for (const x of [-0.75, 0.75]) stretch(box, 0x6d7476, on(pole, 0, height - 1, 0.14), on(pole, x, height - 0.3, 0.14), 0.05, 0.02)
    if (before) for (const x of arms) {
      const [from, to] = [before, pole].map(p => on(p, x, height + (grid ? -2.4 : 0.18))), dip = from.distanceTo(to) ** 2 / (grid ? 4200 : 2600)
      wire(from, to, dip, grid ? 0.05 : 0.025)
    }
  }
  for (const rack of mailboxes) {
    stand(rack)
    const width = rack.count * 0.34
    for (const side of [-1, 1]) block(0x6e6152, 0, 0.5, side * (width / 2 - 0.12), 0.09, 1.1, 0.09)
    block(0x7b6d5c, 0, 1.02, 0, 0.36, 0.05, width)
    block(0x6e6152, 0.06, 0.55, 0, 0.03, 0.1, width - 0.2)
    for (let i = 0; i < rack.count; i++) {
      const z = (i + 0.5) * 0.34 - width / 2, color = [0x2f5d3a, 0xd9d8d2, 0x3a3f43, 0x8c1f1c, 0xb9bdbf, 0x274a7a][(i * 5 + rack.count) % 6]
      part(mailbox, color, 0, 1.2, z, 1, 1, 0.27)
      part(flap, color, 0, 1.2, z, 1, 1, 0.295)
      block(0x25282a, -0.192, 1.19, z, 0.006, 0.022, 0.17)
      block(0x9aa0a2, -0.193, 1.11, z, 0.008, 0.035, 0.03)
    }
  }
  for (const { foot, beam } of guardRails) {
    // A folded post behind the beam, with the spacer that holds it off; the last post is turned like the one before.
    stand({ foot, yaw: beam ? Math.atan2(beam[1].x - beam[0].x, beam[1].z - beam[0].z) : yaw, chunk: chunkAt(foot.x, foot.z) })
    block(0x767f83, -0.12, 0.3, 0, 0.12, 0.7, 0.012)
    for (const x of [-0.18, -0.06]) block(0x767f83, x, 0.3, 0.025, 0.01, 0.7, 0.06)
    block(0x8b9498, -0.03, 0.57, 0.02, 0.055, 0.2, 0.09)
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

  // The gantries over Nelostie on either side of the junction at Kuksa, each arm carrying two plates over the lanes.
  for (const [spot, plates] of [
    [[-774, -85], ['%^ROVANIEMI|4 E75', '%>TERVOLA|928']],
    [[-700.6, -180.8], ['%^KEMI|4 E75', '%<TERVOLA|928']],
  ] as const) {
    const { line, d } = locate(lines.Nelostie.filter(line => line.profile === carriageway), [...spot])
    stand(besideRoad(along(line, d, edge(line, 1) + 2.4), 1))
    block(0x5f6669, 0, 3.3, 0, 0.42, 6.6, 0.42)
    block(0x5f6669, -4, 6.3, 0, 8.4, 0.24, 0.24)
    plates.forEach((plate, i) => signpost(new THREE.Vector3([-7, -3.6][i], 6.2, 0.15).applyAxisAngle(yAxis, yaw).add(origin), yaw, [plate], true))
  }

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
  model(models['venesatama-boats'].map(({ geometry, material }) => {
    const boat = afloat(material)
    if (solid.has(material)) solid.add(boat)
    return { geometry, material: boat }
  }), 0, 0)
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
  for (const prop of farmProps) {
    origin = new THREE.Vector3(prop.x, groundHeight(prop.x, prop.z), prop.z)
    yaw = prop.yaw
    chunk = chunkAt(prop.x, prop.z)
    model(models[prop.prop], 0, 0)
  }
  chunk = 'kuurna'
  for (const { prop, x, z, yaw: turn, y = groundHeight(x, z) } of kuurnaProps) {
    origin = new THREE.Vector3(x, y, z)
    yaw = turn
    model(models[prop], 0, 0)
  }
  chunk = 'quarry'
  for (const { prop, x, z, yaw: turn } of quarryProps) {
    origin = new THREE.Vector3(x, groundHeight(x, z), z)
    yaw = turn
    model(models[prop], 0, 0)
  }
  origin = new THREE.Vector3(pier.x, WATERLINE, pier.z)
  yaw = pier.yaw
  model(models['monttu-laituri'], 0, 0)
  for (const [x, z, angle] of shelters) {
    origin = new THREE.Vector3(x, groundHeight(x, z), z)
    yaw = angle
    chunk = chunkAt(x, z)
    model(models['bus-shelter-red'], 0, 0)
  }
  for (const lamp of farmLamps) lamps.push(new THREE.Vector3(...lamp))
  addSports(scene, lamps)
  await breathe()
  addSawmill(scene, lamps)
  await breathe()
  for (const s of crossings) crosswalk(s)
  for (const s of [222, 541, 705, 977]) planter(s - 3, 0)
  planter(840, -6.74)
  for (const [s, side] of [[865, -1], [1052, 1]]) {
    at(s, side * (outer(s, side) + 0.6), side < 0 ? Math.PI : 0)
    shovelled.push([origin.x, origin.z, 1.7])
    model(models.bench, 0, 0)
    model(models['litter-bin'], 0.04, -1.34)
  }
  lay(decal(ringEnd - 27, ringEnd - 23.5, 0.9, 3.3), rinse(new THREE.MeshStandardNodeMaterial({ map: giveWay(), alphaTest: 0.5, roughness: 0.9 })))
  lay(mergeGeometries(bars), zebra)

  const line = new THREE.MeshStandardNodeMaterial({ color: 0x1b1e20, roughness: 0.73, side: THREE.DoubleSide })
  line.positionNode = swinging()
  for (const { position, slack, index } of wires.values()) {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
    geometry.setAttribute('slack', new THREE.Float32BufferAttribute(slack, 4))
    geometry.setIndex(index)
    geometry.computeVertexNormals()
    const mesh = new THREE.Mesh(geometry, line)
    mesh.castShadow = mesh.receiveShadow = true
    scene.add(mesh)
  }
  // Other functions here outlive this one, and would keep these.
  wires.clear()
  await breathe()
  addFlags(scene, models)
  mergedLater(scene, plain.values(), mesh => { mesh.castShadow = solid.has(mesh.material as THREE.Material); mesh.receiveShadow = true })
  for (const [key, { geometry, material, poses }] of batches) {
    await breathe()
    const mesh = new THREE.InstancedMesh(geometry, material, poses.length)
    if (key.startsWith('boats ')) only(mesh, false, 2.5)
    for (let i = 0; i < poses.length; i++) {
      mesh.setMatrixAt(i, poses[i][0])
      mesh.setColorAt(i, white.setHex(poses[i][1]))
    }
    mesh.castShadow = solid.has(material)
    mesh.receiveShadow = true
    scene.add(mesh)
  }
  batches.clear()
  return lamps
}
