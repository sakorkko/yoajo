import * as THREE from 'three/webgpu'
import { diffuseColor, normalGeometry, positionGeometry, vec3 } from 'three/tsl'
import { paint, heading, junctions, point, centre, centreSpan, crossings, island, kerbOffset, rural, ringEnd, ring, arms, polar, splitterWidth } from './stage.js'
import { altitude } from './elevation.js'
import { groundHeight, onGrass } from './surfaces.js'
import { bench, litterBin, ornament } from './models.js'

const metal = 0x929da2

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

// A give-way triangle in a lane, its point towards v = 0.
function giveWay() {
  return paint(256, 384, (c, w, h) => {
    c.strokeStyle = '#edede9'; c.lineWidth = 34; c.lineJoin = 'miter'
    c.beginPath(); c.moveTo(w / 2, h - 22); c.lineTo(22, 22); c.lineTo(w - 22, 22); c.closePath(); c.stroke()
  })
}

// Lengthwise road legend reading towards v = 0 with its letter tops towards u = 1.
function legend(text: string) {
  return paint(128, 512, (c, w, h) => {
    c.translate(w / 2, h / 2); c.rotate(Math.PI / 2)
    c.fillStyle = '#edede9'; c.font = '600 118px Barlow'; c.textAlign = 'center'; c.textBaseline = 'middle'
    c.fillText(text, 0, 4, h - 16)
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

// Place street furniture along the main road and collect streetlight positions.
export function townProps(scene: THREE.Scene) {
  const lamps: THREE.Vector3[]=[]
  const led = new THREE.MeshBasicMaterial({color:0xfff0d7})
  const box = new THREE.BoxGeometry(1, 1, 1)
  const tube = new THREE.CylinderGeometry(0.5, 0.5, 1, 9)
  const post = new THREE.CylinderGeometry(0.29, 0.5, 1, 10)
  const rounded = new THREE.SphereGeometry(0.5, 12, 7)
  const bulb = new THREE.IcosahedronGeometry(0.5, 0)
  const plane = new THREE.PlaneGeometry(1, 1)
  const planterBody = new THREE.CylinderGeometry(0.5, 0.41, 1, 13)
  // Grey generic columns, Tervola's yellow 11 m columns on the west verge of Keskustie, and the galvanised
  // 10 m columns south of the Kirkkokuja junction and round the roundabout.
  const styles = [{ color: metal, base: 0x858d90, height: 6.82, width: 0.157, reach: 1 }, { color: 0xe8c21a, base: 0xe8c21a, height: 10.3, width: 0.2, reach: 1.6 }, { color: 0xa7afb2, base: 0x8e9699, height: 9.8, width: 0.19, reach: 1.6 }].map(style => ({
    ...style,
    fixture: new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0, -0.1], [-0.15, 0.37], [-0.56, 0.71], [-1.25, 0.74]]
      .map(([x, y]) => new THREE.Vector3(x * style.reach, style.height + y, 0))), 12, 0.043 * Math.sqrt(style.reach), 8, false),
  }))
  const structure = new THREE.MeshStandardMaterial({ roughness: 0.73, metalness: 0.13 })
  const crossTexture = new THREE.MeshStandardMaterial({ map: crossingSign(), roughness: 0.68 })
  const keepTexture = new THREE.MeshStandardMaterial({ map: keepRight(), alphaTest: 0.5, roughness: 0.68 })
  const zebra = new THREE.MeshStandardMaterial({ map: stripePaint(), alphaTest: 0.41, roughness: 0.94 })
  const solid = new Set([structure, ...[...bench, ...litterBin, ...ornament].map(p => p.material)])
  const white = new THREE.Color()
  const dummy = new THREE.Object3D()
  const yAxis = new THREE.Vector3(0, 1, 0)
  const batches = new Map<string, { geometry: THREE.BufferGeometry, material: THREE.Material, poses: [THREE.Matrix4, number][] }>()
  let origin: THREE.Vector3, yaw: number, chunk: number
  let seed = 75
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296

  function at(s: number, offset: number, rotate = 0) {
    origin = point(s, offset)
    yaw = rotate - heading(s)
    chunk = Math.floor(s / 150)
  }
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

  function lamp(s: number, side: number, offset: number, style = styles[0], twin = false) {
    at(s, side * offset, side < 0 ? Math.PI : 0)
    column(style, twin)
  }
  // A column at the current pose, its arm reaching along local -x (and +x too for a twin-arm column).
  function column({ color, base, height, width, reach, fixture }: typeof styles[0], twin = false) {
    cylinder(base, 0, 0.094, 0, 0.21, 0.19, 0.21)
    part(post, color, 0, height / 2 + 0.06, 0, width, height, width)
    block(0x687379, -0.07, 0.68, 0, 0.027, 0.37, 0.086)
    block(0xadada4, -0.085, 0.81, 0, 0.013, 0.025, 0.04)
    for (const turn of twin ? [0, Math.PI] : [0]) {
      part(fixture, color, 0, 0, 0, 1, 1, 1, structure, turn)
      const x = Math.cos(turn) * (-1.25 * reach - 0.18), y = height + 0.74
      part(rounded, 0x778389, x + Math.cos(turn) * 0.04, y + 0.005, 0, 0.57, 0.132, 0.266)
      block(0x929a9c, x, y - 0.033, 0, 0.48, 0.04, 0.193)
      part(rounded, 0xffffff, x, y - 0.058, 0, 0.451, 0.041, 0.164, led)
      lamps.push(new THREE.Vector3(x, y - 0.09, 0).applyAxisAngle(yAxis, yaw).add(origin))
    }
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
      at(s - side * 1.67, side * (kerb + 0.38), side < 0 ? Math.PI : 0)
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

  function model(parts: typeof bench, x: number, z: number) {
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

  for (let s = 8, i = 0; s < centreSpan[0]; s += 24, i++) {
    if (junctions.some(junction => Math.abs(junction - s) < 11)) continue
    if (crossings.some(crossing => Math.abs(crossing - s) < 6)) continue
    lamp(s, i % 2 ? -1 : 1, 4.12)
  }
  // Columns every 45 m on the west side, nudged clear of side streets, islands and zebras: yellow ones on
  // the verge to the Kirkkokuja corner, then galvanised ones on the shoulder.
  for (let s = centreSpan[0] + 10; s < 1250; s += 45) {
    while ((centre(s) ? kerbOffset(s, 1) > 5.1 : junctions.some(junction => Math.abs(junction - s) < 9)) || crossings.some(crossing => Math.abs(crossing - s) < 6)) s += 3
    if (s < 1250) lamp(s, 1, rural(s, 1) ? 5.3 : centre(s) ? kerbOffset(s, 1) + 1.25 : 5.9, styles[s < 1092 ? 1 : 2])
  }
  // The town's yellow twin-arm column on the north splitter, galvanised columns round the ring between
  // the arms, a keep-right sign at each side arm's nose and a zebra across each side arm 6 m out.
  at(ringEnd - 17, 0)
  column(styles[1], true)
  const ground = (x: number, z: number) => altitude(x, z) - 0.62
  for (const bearing of [45, 80, 158, 243, 258, 338]) {
    const [x, z] = polar(bearing, 20.4), a = bearing * Math.PI / 180
    origin = new THREE.Vector3(x, ground(x, z) + 0.13, z)
    yaw = Math.atan2(Math.cos(a), Math.sin(a))
    column(styles[2])
  }
  for (const [bearing, nose] of arms.slice(1)) {
    const [x, z] = polar(bearing, nose - 0.6)
    origin = new THREE.Vector3(x, ground(x, z) + 0.12, z)
    yaw = Math.PI - bearing * Math.PI / 180
    keepRightPost()
    for (let o = splitterWidth(nose, 23.5) + 0.6; o < 7.5; o++) for (const across of [o, -o]) {
      const corners = [23.5, 26.5].flatMap(r => [-0.25, 0.25].map(d => polar(bearing, r, across + d)))
      const [cx, cz] = polar(bearing, 25, across)
      if (onGrass(cx, cz)) continue
      const geometry = new THREE.BufferGeometry()
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(corners.flatMap(([u, v]) => [u, groundHeight(u, v) + 0.03, v]), 3))
      geometry.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 1, 1], 2))
      geometry.setIndex([0, 1, 2, 1, 3, 2])
      geometry.computeVertexNormals()
      scene.add(new THREE.Mesh(geometry, zebra))
    }
  }
  // The crane with an onion on the island's crown walks west-south-west, side-on to Keskustie and three-quarters
  // to the bridge road. Its ground spots wash only its own materials, strongest low down and on undersides.
  const wash = diffuseColor.rgb.mul(vec3(1.5, 1.2, 0.85)).mul(normalGeometry.y.mul(-0.6).add(0.65)).mul(positionGeometry.y.mul(-0.16).add(0.9))
  for (const { material } of ornament) if (['crane', 'onion'].includes(material.name)) Object.assign(material, { emissiveNode: wash })
  origin = new THREE.Vector3(ring.x, ground(ring.x, ring.z) + 0.5, ring.z)
  yaw = -165 * Math.PI / 180
  model(ornament, 0, 0)
  for (const s of crossings) crosswalk(s)
  for (const s of [222, 541, 705, 977]) planter(s - 3, 0)
  for (const [s, side] of [[143, 1], [840, -1]]) planter(s, side * 6.74)
  for (const [s, side] of [[865, -1], [1052, 1]]) {
    at(s, side * 6.24, side < 0 ? Math.PI : 0)
    model(bench, 0, 0)
    model(litterBin, 0.04, -1.34)
  }
  decal(ringEnd - 27, ringEnd - 23.5, 0.9, 3.3, new THREE.MeshStandardMaterial({ map: giveWay(), alphaTest: 0.5, roughness: 0.9 }))
  // Road number legends in the west lane read northwards, the street name southwards.
  for (const [text, stations, flip] of [['19571', [229, 353, 465, 603], false], ['Keskustie', [380, 515], true]] as const) {
    const material = new THREE.MeshStandardMaterial({ map: legend(text), alphaTest: 0.5, roughness: 0.9 })
    for (const s of stations) decal(flip ? s + 1.4 : s - 1.4, flip ? s - 1.4 : s + 1.4, flip ? 2.35 : 1.45, flip ? 1.45 : 2.35, material)
  }

  for (const { geometry, material, poses } of batches.values()) {
    const mesh = new THREE.InstancedMesh(geometry, material, poses.length)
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
