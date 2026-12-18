import * as THREE from 'three/webgpu'
import { diffuseColor, texture, uv } from 'three/tsl'
import { altitude } from './elevation.js'
import { paint } from './stage.js'

// Tervolan keskusurheilukenttä (400 m Novotan M track, grass soccer pitch, stands, dugouts,
// 4 floodlight masts, 2 m chain-link perimeter fence with open west vehicle gate & north
// pedestrian gate) and the Kurkiareena / huoltorakennus paved service yard.

// Track local frame: origin at oval centre, +u ENE along straights, +n NW towards stands.
export const TRACK_X = 1379.46
export const TRACK_Z = 324.58
const UX = 0.89542, UZ = -0.44522
const NX = -0.44522, NZ = -0.89542
const TRACK_YAW = -Math.atan2(UZ, UX) // rotation around Y aligning local +X with +u

const HALF_S = 42.2
const R_IN = 36.2
const LW = 1.22
const R_OUT4 = R_IN + 4 * LW + 0.72 // 41.80 m outer red edge of 4-lane curves/back straight

export function trackWorld(u: number, n: number): [number, number] {
  return [TRACK_X + u * UX + n * NX, TRACK_Z + u * UZ + n * NZ]
}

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

const rectTrack = (u0: number, u1: number, n0: number, n1: number): [number, number][] =>
  [[u0, n0], [u1, n0], [u1, n1], [u0, n1]].map(([u, n]) => trackWorld(u, n))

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

// Drivable/walkable surfaces stamped into surfaces.ts (`pavement` first, then inner `grass` soccer pitch).
export const sportsPaving: [number, number][][] = [
  ovalPoly(R_OUT4),
  rectTrack(-58, 65, R_IN, 46.8),
  rectTrack(26, 48, 46.2, 49.0),
  GATE_APRON_POLY,
  YARD_POLY,
  MAIN_YARD_POLY,
]
export const sportsGrass: [number, number][][] = [
  rectTrack(-51.5, 51.5, -34.5, 34.5),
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

export const sportsFence: [number, number][][] = [
  FENCE_NORTH_TO_WEST,
  FENCE_WEST_TO_NORTH,
  NORTH_GATE_CLOSED,
  WEST_GATE_LEAF_N,
  WEST_GATE_LEAF_S,
  NORTH_GATE_LEAF_OPEN,
]

// Solid footprint obstacles (the two dugouts and the 4 floodlight mast plinths) stamped in surfaces.ts.
const DUGOUTS: [u0: number, u1: number][] = [[-47, -37], [27, 37]]
const MASTS_U = [-54.0, -24.5, 5.0, 34.5]
const MAST_N = 48.2

export const sportsSolids: [number, number][][] = [
  ...DUGOUTS.map(([u0, u1]) => rectTrack(u0, u1, 47.1, 49.9)),
  ...MASTS_U.map(u => rectTrack(u - 0.35, u + 0.35, MAST_N - 0.35, MAST_N + 0.35)),
]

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
    let seed = 4001
    const rng = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296)
    for (let i = 0; i < 18000; i++) {
      c.fillStyle = rng() > 0.5 ? 'rgba(255,245,235,0.06)' : 'rgba(20,10,8,0.08)'
      const d = 1 + rng() * 2.5
      c.fillRect(rng() * w, rng() * h, d, d)
    }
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

function pitchTexture() {
  return paint(1024, 680, (c, w, h) => {
    // Mowed alternating grass stripes on the 102 m x 68 m soccer pitch.
    const stripes = 18
    for (let i = 0; i < stripes; i++) {
      c.fillStyle = i % 2 ? '#4a6b31' : '#3f5f29'
      c.fillRect(i * w / stripes, 0, Math.ceil(w / stripes) + 1, h)
    }
    let seed = 9102
    const rng = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296)
    for (let i = 0; i < 12000; i++) {
      c.fillStyle = rng() > 0.5 ? 'rgba(220,235,170,0.05)' : 'rgba(18,32,12,0.07)'
      c.fillRect(rng() * w, rng() * h, 2, 2)
    }
    // White pitch lines (102 m x 68 m with small outer grass margin).
    const sx = w / 106, sy = h / 72
    const px = (u: number) => (u + 53) * sx
    const py = (n: number) => (36 - n) * sy
    c.strokeStyle = '#eceee6'
    c.fillStyle = '#eceee6'
    c.lineWidth = 2.4
    // Touchlines & goal lines
    c.strokeRect(px(-51), py(34), 102 * sx, 68 * sy)
    // Halfway line & centre circle (r = 9.15 m)
    c.beginPath(); c.moveTo(px(0), py(-34)); c.lineTo(px(0), py(34)); c.stroke()
    c.beginPath(); c.ellipse(px(0), py(0), 9.15 * sx, 9.15 * sy, 0, 0, Math.PI * 2); c.stroke()
    c.beginPath(); c.arc(px(0), py(0), 3.2, 0, Math.PI * 2); c.fill()
    // Penalty areas (16.5 m x 40.32 m) and goal areas (5.5 m x 18.32 m) at both ends
    for (const side of [-1, 1]) {
      const gx = side < 0 ? -51 : 51 - 16.5
      c.strokeRect(px(gx), py(20.16), 16.5 * sx, 40.32 * sy)
      const bx = side < 0 ? -51 : 51 - 5.5
      c.strokeRect(px(bx), py(9.16), 5.5 * sx, 18.32 * sy)
      const pen = side * (51 - 11)
      c.beginPath(); c.arc(px(pen), py(0), 2.5, 0, Math.PI * 2); c.fill()
      // Penalty arc outside the 16.5 m box
      const a0 = side < 0 ? -0.92 : Math.PI - 0.92
      c.beginPath(); c.ellipse(px(pen), py(0), 9.15 * sx, 9.15 * sy, 0, a0, a0 + 1.84); c.stroke()
    }
  })
}

function yardTexture() {
  return paint(256, 256, (c, w, h) => {
    c.fillStyle = '#535552'
    c.fillRect(0, 0, w, h)
    let seed = 2024
    const rng = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296)
    for (let i = 0; i < 4500; i++) {
      c.fillStyle = rng() > 0.5 ? 'rgba(220,218,210,0.09)' : 'rgba(22,22,20,0.11)'
      const d = 1 + rng() * 2.5
      c.fillRect(rng() * w, rng() * h, d, d)
    }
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

// Terrain-following subdivided grid mesh in local track (u, n) coordinates.
function localGridMesh(u0: number, u1: number, n0: number, n1: number, cols: number, rows: number, lift: number, material: THREE.Material) {
  const pos: number[] = [], uvs: number[] = [], idx: number[] = []
  for (let r = 0; r <= rows; r++) {
    const v = r / rows, n = n0 + (n1 - n0) * v
    for (let col = 0; col <= cols; col++) {
      const uFrac = col / cols, u = u0 + (u1 - u0) * uFrac
      const [x, z] = trackWorld(u, n)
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

// Soft warm floodlight spill map in local (u, n) bounds so the 4 stadium masts wash the track & pitch at night.
function floodSpillTexture(u0: number, u1: number, n0: number, n1: number) {
  const tex = paint(256, 128, (c, w, h) => {
    c.fillStyle = '#000'
    c.fillRect(0, 0, w, h)
    const du = u1 - u0, dn = n1 - n0
    for (const u of MASTS_U) {
      const cx = (u - u0) / du * w, cy = (n1 - 38) / dn * h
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
  const trackSpill = floodSpillTexture(U0, U1, N0, N1)
  const trackMat = new THREE.MeshStandardNodeMaterial({
    map: trackMap, alphaTest: 0.4, roughness: 0.86, side: THREE.DoubleSide,
  })
  trackMat.emissiveNode = texture(trackSpill, uv()).rgb.mul(diffuseColor.rgb).mul(0.85)
  scene.add(localGridMesh(U0, U1, N0, N1, 72, 38, -0.685, trackMat))

  const pitchMap = pitchTexture()
  pitchMap.wrapS = pitchMap.wrapT = THREE.ClampToEdgeWrapping
  const pitchSpill = floodSpillTexture(-53, 53, -36, 36)
  const pitchMat = new THREE.MeshStandardNodeMaterial({
    map: pitchMap, roughness: 0.96, side: THREE.DoubleSide,
  })
  pitchMat.emissiveNode = texture(pitchSpill, uv()).rgb.mul(diffuseColor.rgb).mul(0.65)
  scene.add(localGridMesh(-53, 53, -36, 36, 36, 24, -0.766, pitchMat))

  const yardMat = new THREE.MeshStandardMaterial({
    map: yardTexture(), roughness: 0.88, side: THREE.DoubleSide,
  })
  scene.add(polySurfaceMesh([YARD_POLY, MAIN_YARD_POLY], -0.674, yardMat))

  // 2. Instanced geometry helper for all posts, rails, masts, stands, dugouts and goals.
  const boxGeo = new THREE.BoxGeometry()
  const cylGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, 10)
  const metalMat = new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0.35 })
  const solidMat = new THREE.MeshStandardMaterial({ roughness: 0.85 })
  const glowMat = new THREE.MeshBasicMaterial({ color: 0xfff4d8 })
  const batches = new Map<string, { geo: THREE.BufferGeometry, mat: THREE.Material, items: [THREE.Matrix4, number][], shadow: boolean }>()
  const dummy = new THREE.Object3D()
  const color = new THREE.Color()

  function push(key: string, geo: THREE.BufferGeometry, mat: THREE.Material, m: THREE.Matrix4, hex: number, shadow = true) {
    let b = batches.get(key)
    if (!b) batches.set(key, b = { geo, mat, items: [], shadow })
    b.items.push([m.clone(), hex])
  }

  function placeBox(x: number, y: number, z: number, sx: number, sy: number, sz: number, yaw: number, hex: number, mat: THREE.Material = solidMat, key = 'solid', shadow = true) {
    dummy.position.set(x, y, z)
    dummy.rotation.set(0, yaw, 0)
    dummy.scale.set(sx, sy, sz)
    dummy.updateMatrix()
    push(key, boxGeo, mat, dummy.matrix, hex, shadow)
  }

  function placeCyl(x: number, y: number, z: number, d: number, h: number, hex: number, key = 'cyl', mat = metalMat, shadow = true) {
    dummy.position.set(x, y, z)
    dummy.rotation.set(0, 0, 0)
    dummy.scale.set(d, h, d)
    dummy.updateMatrix()
    push(key, cylGeo, mat, dummy.matrix, hex, shadow)
  }

  function placeSpan(ax: number, ay: number, az: number, bx: number, by: number, bz: number, w: number, h: number, hex: number, key = 'span', mat = metalMat) {
    const dx = bx - ax, dy = by - ay, dz = bz - az, len = Math.hypot(dx, dy, dz)
    if (len < 0.05) return
    dummy.position.set((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2)
    dummy.lookAt(bx, by, bz)
    dummy.scale.set(w, h, len)
    dummy.updateMatrix()
    push(key, boxGeo, mat, dummy.matrix, hex, false)
  }

  // 3. Perimeter 2.0 m galvanised chain-link fence & open gates (instanced posts/rails + 1 merged chain-link mesh).
  const fenceH = 2.0
  const meshPos: number[] = [], meshUv: number[] = [], meshIdx: number[] = []
  const addFenceChain = (pts: [number, number][], isGateLeaf = false) => {
    for (let i = 0; i < pts.length - 1; i++) {
      const [x0, z0] = pts[i], [x1, z1] = pts[i + 1]
      const len = Math.hypot(x1 - x0, z1 - z0)
      if (len < 0.1) continue
      const steps = isGateLeaf ? 1 : Math.max(1, Math.round(len / 3.0))
      for (let s = 0; s < steps; s++) {
        const f0 = s / steps, f1 = (s + 1) / steps
        const ax = x0 + (x1 - x0) * f0, az = z0 + (z1 - z0) * f0
        const bx = x0 + (x1 - x0) * f1, bz = z0 + (z1 - z0) * f1
        const ay = altitude(ax, az) - 0.78, by = altitude(bx, bz) - 0.78
        const segLen = Math.hypot(bx - ax, bz - az)
        // Posts at segment start (and end of whole polyline); heavier posts at gate ends.
        const gateEnd = isGateLeaf || (i === 0 && s === 0) || (i === pts.length - 2 && s === steps - 1)
        const postD = gateEnd ? 0.095 : 0.055
        if (!isGateLeaf || s === 0) placeCyl(ax, ay + fenceH / 2, az, postD, fenceH + 0.12, 0x9aa3a8)
        if (i === pts.length - 2 && s === steps - 1) placeCyl(bx, by + fenceH / 2, bz, postD, fenceH + 0.12, 0x9aa3a8)
        // Top & bottom galvanised rails (and mid bar on gate leaves).
        placeSpan(ax, ay + fenceH - 0.04, az, bx, by + fenceH - 0.04, bz, 0.045, 0.045, 0x9da6ab)
        placeSpan(ax, ay + 0.12, az, bx, by + 0.12, bz, 0.04, 0.04, 0x8f989d)
        if (isGateLeaf) placeSpan(ax, ay + fenceH * 0.5, az, bx, by + fenceH * 0.5, bz, 0.04, 0.04, 0x9da6ab)
        // Chain-link quad
        const base = meshPos.length / 3
        meshPos.push(ax, ay + 0.1, az, bx, by + 0.1, bz, ax, ay + fenceH - 0.05, az, bx, by + fenceH - 0.05, bz)
        meshUv.push(0, 0, segLen, 0, 0, fenceH, segLen, fenceH)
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

  const linkGeo = new THREE.BufferGeometry()
  linkGeo.setAttribute('position', new THREE.Float32BufferAttribute(meshPos, 3))
  linkGeo.setAttribute('uv', new THREE.Float32BufferAttribute(meshUv, 2))
  linkGeo.setIndex(meshIdx)
  linkGeo.computeVertexNormals()
  const linkMat = new THREE.MeshStandardMaterial({
    map: chainLinkTexture(), transparent: true, opacity: 0.88, depthWrite: false, roughness: 0.55, metalness: 0.4, side: THREE.DoubleSide,
  })
  const linkMesh = new THREE.Mesh(linkGeo, linkMat)
  linkMesh.receiveShadow = true
  scene.add(linkMesh)

  // 4. 4 tall galvanised stadium floodlight masts along the NW home straight (ref-kentta.jpg).
  const mastH = 11.4
  for (const u of MASTS_U) {
    const [mx, mz] = trackWorld(u, MAST_N)
    const gy = altitude(mx, mz) - 0.78
    // Concrete plinth + tall round steel pole + top round cap
    placeCyl(mx, gy + 0.25, mz, 0.48, 0.7, 0x8a8c88, 'plinth', solidMat)
    placeCyl(mx, gy + mastH / 2, mz, 0.22, mastH, 0xa8b0b5)
    placeCyl(mx, gy + mastH + 0.06, mz, 1.05, 0.12, 0x5c6368)
    // Crossbar + twin dark floodlight housings angled down towards the track (-n)
    const [cx, cz] = trackWorld(u, MAST_N - 0.18)
    placeBox(cx, gy + mastH - 0.28, cz, 1.15, 0.09, 0.09, TRACK_YAW, 0x4b5156, metalMat, 'metalBox')
    for (const side of [-0.36, 0.36]) {
      const [fx, fz] = trackWorld(u + side, MAST_N - 0.32)
      dummy.position.set(fx, gy + mastH - 0.34, fz)
      dummy.rotation.set(0.55, TRACK_YAW, 0, 'YXZ')
      dummy.scale.set(0.42, 0.34, 0.26)
      dummy.updateMatrix()
      push('metalBox', boxGeo, metalMat, dummy.matrix.clone(), 0x262a2e, false)
      // Bright luminaire lens facing towards the track/field
      const [lx, lz] = trackWorld(u + side, MAST_N - 0.44)
      dummy.position.set(lx, gy + mastH - 0.42, lz)
      dummy.scale.set(0.36, 0.26, 0.04)
      dummy.updateMatrix()
      push('glow', boxGeo, glowMat, dummy.matrix.clone(), 0xffffff, false)
    }
    const [lx, lz] = trackWorld(u, MAST_N - 0.8)
    lamps.push(new THREE.Vector3(lx, gy + mastH - 0.6, lz))
  }

  // 5. White tubular barrier rail along the NW outer track edge (seen in ref-kentta.jpg).
  const railRanges: [number, number][] = [[-56, -47.5], [-36.5, 26.5], [37.5, 45]]
  for (const [u0, u1] of railRanges) {
    const steps = Math.max(1, Math.round((u1 - u0) / 2.8))
    for (let i = 0; i <= steps; i++) {
      const u = u0 + (u1 - u0) * i / steps
      const [rx, rz] = trackWorld(u, 46.9)
      const gy = altitude(rx, rz) - 0.72
      placeCyl(rx, gy + 0.48, rz, 0.055, 0.96, 0xe8eae6, 'whiteCyl', solidMat)
      if (i < steps) {
        const uNext = u0 + (u1 - u0) * (i + 1) / steps
        const [nx2, nz2] = trackWorld(uNext, 46.9)
        const gy2 = altitude(nx2, nz2) - 0.72
        placeSpan(rx, gy + 0.90, rz, nx2, gy2 + 0.90, nz2, 0.05, 0.05, 0xedece8, 'whiteSpan', solidMat)
        placeSpan(rx, gy + 0.50, rz, nx2, gy2 + 0.50, nz2, 0.04, 0.04, 0xedece8, 'whiteSpan', solidMat)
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
      placeBox(px, gy + 1.25, pz, 0.10, 2.40, 0.10, TRACK_YAW, 0x9aa2a8, metalMat, 'metalBox')
    }
    // Sloped pale-grey metal roof (higher at front facing track, lower at back)
    dummy.position.set(cx, gy + 2.32, cz)
    dummy.rotation.set(-0.11, TRACK_YAW, 0, 'YXZ')
    dummy.scale.set(len + 0.5, 0.12, dep + 0.55)
    dummy.updateMatrix()
    push('metalBox', boxGeo, metalMat, dummy.matrix.clone(), 0xc2c8cc)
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
      const gy = altitude(sx, sz) - 0.78
      // Low concrete curb riser + weathered pale timber bench top
      placeBox(sx, gy + 0.18, sz, segL + 0.04, 0.46, 0.56, TRACK_YAW, 0x9a9c96, solidMat, 'solid', false)
      placeBox(sx, gy + 0.44, sz, segL + 0.04, 0.07, 0.44, TRACK_YAW, 0xb8a88c, solidMat, 'solid', false)
    }
  }

  // 8. Two full-size white football goals on the grass pitch (7.32 m x 2.44 m).
  for (const side of [-1, 1]) {
    const gu = side * 51.0, back = side * 52.8
    const [cx, cz] = trackWorld(gu, 0)
    const gy = altitude(cx, cz) - 0.766
    // Crossbar & two posts
    placeBox(cx, gy + 2.44, cz, 0.11, 0.11, 7.36, TRACK_YAW, 0xf2f4f0, solidMat, 'solid', false)
    for (const s of [-3.66, 3.66]) {
      const [px, pz] = trackWorld(gu, s)
      placeCyl(px, gy + 1.22, pz, 0.11, 2.44, 0xf2f4f0, 'whiteCyl', solidMat, false)
      const [bx, bz] = trackWorld(back, s)
      placeSpan(px, gy + 2.44, pz, bx, gy + 0.08, bz, 0.05, 0.05, 0xd8dcd8, 'whiteSpan', solidMat)
      placeSpan(px, gy + 0.08, pz, bx, gy + 0.08, bz, 0.05, 0.05, 0xd8dcd8, 'whiteSpan', solidMat)
    }
    const [blx, blz] = trackWorld(back, -3.66), [brx, brz] = trackWorld(back, 3.66)
    placeSpan(blx, gy + 0.08, blz, brx, gy + 0.08, brz, 0.05, 0.05, 0xd8dcd8, 'whiteSpan', solidMat)
  }

  // 9. Gravel parking lot lamps (3 steel poles along east edge of parking[11] facing Kurkiareena) + yard lamps.
  for (const [lx, lz] of [[1371.0, 145.0], [1365.5, 175.0], [1360.5, 205.0]] as const) {
    const gy = altitude(lx, lz) - 0.74
    placeCyl(lx, gy + 3.4, lz, 0.14, 6.8, 0x9aa3a8)
    placeBox(lx + 0.45, gy + 6.72, lz, 0.95, 0.12, 0.24, 0, 0x5c6368, metalMat, 'metalBox', false)
    placeBox(lx + 0.65, gy + 6.64, lz, 0.45, 0.04, 0.18, 0, 0xffffff, glowMat, 'glow', false)
    lamps.push(new THREE.Vector3(lx + 0.65, gy + 6.5, lz))
  }
  // Yard light at Kurkiareena south entrance / service building forecourt.
  lamps.push(new THREE.Vector3(1399, altitude(1399, 212) + 4.0, 212))

  // Emit all instanced batches.
  for (const { geo, mat, items, shadow } of batches.values()) {
    const mesh = new THREE.InstancedMesh(geo, mat, items.length)
    items.forEach(([m, hex], i) => {
      mesh.setMatrixAt(i, m)
      mesh.setColorAt(i, color.setHex(hex))
    })
    mesh.castShadow = shadow
    mesh.receiveShadow = true
    scene.add(mesh)
  }
}
