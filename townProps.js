import * as THREE from 'three'
import { paint, heading, junctions, length, point } from './stage.js'

export const crossings = [116, 246, 390, 507, 810, 1030]
const metal = 0x929da2
const frame = 0x5c6970
const timber = 0xa1845d
const concrete = 0x9a9689

function shape(c, fill, points) {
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
    function stroke(width, points) {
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

function busSign() {
  return paint(192, 256, (c, w, h) => {
    c.fillStyle = '#efc34d'
    c.fillRect(0, 0, w, h)
    c.strokeStyle = '#252923'
    c.lineWidth = 7
    c.strokeRect(8, 8, w - 16, h - 16)
    shape(c, '#222722', [[29, 121], [36, 104], [45, 98], [145, 98], [160, 107], [166, 145], [164, 164],
      [27, 164], [27, 132]])
    c.fillStyle = '#efc34d'
    for (const x of [44, 68, 92, 116]) c.fillRect(x, 109, 19, 22)
    shape(c, '#efc34d', [[140, 109], [151, 114], [156, 131], [140, 131]])
    c.fillStyle = '#222722'
    for (const x of [55, 139]) {
      c.beginPath()
      c.arc(x, 164, 12, 0, 2 * Math.PI)
      c.fill()
    }
  })
}

function timetable() {
  return paint(256, 360, (c, w, h) => {
    c.fillStyle = '#e8e8dc'
    c.fillRect(0, 0, w, h)
    c.fillStyle = '#145578'
    c.fillRect(0, 0, w, 52)
    c.font = 'bold 25px sans-serif'
    c.fillStyle = '#fff'
    c.fillText('TERVOLA', 20, 35)
    c.font = 'bold 17px sans-serif'
    c.fillStyle = '#263140'
    c.fillText('Aikataulu', 20, 83)
    for (let i = 0; i < 13; i++) {
      const row = 113 + 16 * i
      if (i % 3 === 0) {
        c.fillStyle = '#c9d6d6'
        c.fillRect(17, row - 5, w - 34, 15)
      }
      c.fillStyle = '#4c4e4c'
      c.fillRect(22, row, 30, 2)
      c.fillRect(73, row, 64 - (i % 4) * 7, 2)
      c.fillRect(153, row, 63, 2)
    }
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

function glassPaint() {
  return paint(128, 256, (c, w, h) => {
    const sheen = c.createLinearGradient(0, 0, w, h * 0.65)
    sheen.addColorStop(0, 'rgba(126,161,171,0.27)')
    sheen.addColorStop(0.5, 'rgba(111,147,153,0.13)')
    sheen.addColorStop(1, 'rgba(134,177,177,0.15)')
    c.fillStyle = sheen
    c.fillRect(0, 0, w, h)
    shape(c, 'rgba(210,227,234,0.12)', [[0, 34], [w, 0], [w, 47], [0, 76]])
    c.fillStyle = 'rgba(235,240,229,0.66)'
    for (const x of [33, 64, 95]) {
      c.beginPath()
      c.arc(x, 92, 3.8, 0, Math.PI * 2)
      c.fill()
    }
  })
}

// Place street furniture along the main road and collect streetlight positions.
export function townProps(scene) {
  const lamps=[]
  const led = new THREE.MeshBasicMaterial({color:0xfff0d7})
  const box = new THREE.BoxGeometry(1, 1, 1)
  const tube = new THREE.CylinderGeometry(0.5, 0.5, 1, 9)
  const post = new THREE.CylinderGeometry(0.29, 0.5, 1, 10)
  const rounded = new THREE.SphereGeometry(0.5, 12, 7)
  const bulb = new THREE.IcosahedronGeometry(0.5, 0)
  const plane = new THREE.PlaneGeometry(1, 1)
  const planterBody = new THREE.CylinderGeometry(0.5, 0.41, 1, 13)
  const fixture = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 6.72, 0),
    new THREE.Vector3(-0.15, 7.19, 0),
    new THREE.Vector3(-0.56, 7.53, 0),
    new THREE.Vector3(-1.25, 7.56, 0),
  ]), 12, 0.043, 8, false)
  const structure = new THREE.MeshStandardMaterial({ roughness: 0.73, metalness: 0.13 })
  const crossTexture = new THREE.MeshStandardMaterial({ map: crossingSign(), roughness: 0.68 })
  const busTexture = new THREE.MeshStandardMaterial({ map: busSign(), roughness: 0.67 })
  const schedule = new THREE.MeshStandardMaterial({ map: timetable(), roughness: 0.8 })
  const zebra = new THREE.MeshStandardMaterial({ map: stripePaint(), alphaTest: 0.41, roughness: 0.94 })
  const glass = new THREE.MeshPhysicalMaterial({
    map: glassPaint(), side: THREE.DoubleSide, transparent: true, depthWrite: false, roughness: 0.19,
    clearcoat: 0.6, clearcoatRoughness: 0.18, reflectivity: 0.55,
  })
  const white = new THREE.Color()
  const dummy = new THREE.Object3D()
  const yAxis = new THREE.Vector3(0, 1, 0)
  const batches = new Map()
  let origin, yaw, chunk
  let seed = 75
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296

  function at(s, offset, rotate = 0) {
    origin = point(s, offset)
    yaw = rotate - heading(s)
    chunk = Math.floor(s / 150)
  }
  function part(geometry, color, x, y, z, width, height, depth, material = structure, turn = 0, tilt = 0) {
    dummy.position.set(x, y, z).applyAxisAngle(yAxis, yaw).add(origin)
    dummy.rotation.set(tilt, yaw + turn, 0, 'YXZ')
    dummy.scale.set(width, height, depth)
    dummy.updateMatrix()
    if (material === glass) {
      const pane = new THREE.Mesh(geometry, material)
      pane.matrixAutoUpdate = false
      pane.matrix.copy(dummy.matrix)
      scene.add(pane)
      return
    }
    const key = `${chunk} ${geometry.id} ${material.id}`
    if (!batches.has(key)) batches.set(key, { geometry, material, poses: [] })
    batches.get(key).poses.push([dummy.matrix.clone(), color])
  }
  const block = (...args) => part(box, ...args)
  const cylinder = (...args) => part(tube, ...args)
  const sign = (...args) => part(plane, ...args)

  function lamp(s, side) {
    at(s, side * 4.12, side < 0 ? Math.PI : 0)
    cylinder(0x858d90, 0, 0.094, 0, 0.21, 0.19, 0.21)
    part(post, metal, 0, 3.47, 0, 0.157, 6.82, 0.157)
    block(0x687379, -0.07, 0.68, 0, 0.027, 0.37, 0.086)
    block(0xadada4, -0.085, 0.81, 0, 0.013, 0.025, 0.04)
    part(fixture, metal, 0, 0, 0, 1, 1, 1)
    part(rounded, 0x778389, -1.39, 7.565, 0, 0.57, 0.132, 0.266)
    block(0x929a9c, -1.43, 7.527, 0, 0.48, 0.04, 0.193)
    part(rounded, 0xffffff, -1.43, 7.502, 0, 0.451, 0.041, 0.164,led)
    lamps.push(new THREE.Vector3(-1.43,7.47,0).applyAxisAngle(yAxis,yaw).add(origin))
  }

  function crosswalk(s) {
    const vertices = [], uvs = [], indices = []
    const width = 0.43
    const squareLength = 3.0
    const cols = 8
    for (let lane = -3; lane <= 3; lane++) {
      const center = lane * 0.985
      const start = vertices.length / 3
      for (let row = 0; row <= cols; row++) {
        const d = s + (row / cols - 0.5) * squareLength
        const previous = Math.floor(d)
        const along = d - previous
        const yBefore = point(previous, 0).y
        const yAfter = point(previous + 1, 0).y
        for (const side of [-1, 1]) {
          const o = center + side * width / 2
          const p = point(d, o)
          const across = Math.abs(o) / 3.7
          const verge = Math.sign(o) * 3.7
          const edge = point(previous, verge).y
          // Interpolate on the same pair of triangles as the asphalt mesh.
          p.y = across + along < 1
            ? (1 - across - along) * yBefore + across * edge + along * yAfter
            : (1 - along) * edge + (1 - across) * yAfter + (across + along - 1) * point(previous + 1, verge).y
          p.y += 0.025
          vertices.push(p.x, p.y, p.z)
          uvs.push((side + 1) / 2, lane % 2 ? row / cols : 1 - row / cols)
        }
        if (row > 0) {
          const i = start + 2 * row
          indices.push(i - 2, i - 1, i, i, i - 1, i + 1)
        }
      }
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
    geometry.setIndex(indices)
    geometry.computeVertexNormals()
    const marks = new THREE.Mesh(geometry, zebra)
    marks.receiveShadow = true
    scene.add(marks)

    for (const side of [-1, 1]) {
      at(s - side * 1.67, side * 4.13, side < 0 ? Math.PI : 0)
      cylinder(metal, 0, 1.31, 0, 0.062, 2.62, 0.062)
      block(0x9ba5a6, 0, 2.26, 0.027, 0.55, 0.55, 0.027)
      sign(0xffffff, 0, 2.26, 0.042, 0.524, 0.524, 1, crossTexture)
      for (const height of [2.065, 2.455]) {
        block(0x788589, 0, height, -0.005, 0.19, 0.04, 0.052)
      }
      at(s, side * 4.07)
      block(0xaaa18a, 0.004, 0.008, 0, 0.31, 0.021, 2.86)
      for (let i = 0; i < 16; i++) {
        block(0xbcb19a, 0, 0.025, -1.35 + i * 0.18, 0.22, 0.009, 0.035)
      }
    }
  }

  function bench(x, z, backrest = true) {
    for (const dz of [-0.66, 0.66]) {
      block(frame, x - 0.15, 0.215, z + dz, 0.044, 0.43, 0.051)
      block(frame, x + 0.12, backrest ? 0.404 : 0.215, z + dz, 0.046, backrest ? 0.808 : 0.43, 0.046)
      block(frame, x - 0.016, 0.41, z + dz, 0.364, 0.046, 0.049)
      block(frame, x - 0.016, 0.027, z + dz, 0.337, 0.035, 0.076)
    }
    for (let i = 0; i < 5; i++) {
      block(timber, x - 0.188 + 0.084 * i, 0.45, z, 0.073, 0.045, 1.71)
    }
    if (backrest) {
      for (const y of [0.61, 0.72, 0.83]) block(timber, x + 0.115, y, z, 0.035, 0.086, 1.71)
    }
  }

  function litterBin(x, z) {
    cylinder(frame, x, 0.13, z, 0.072, 0.25, 0.072)
    cylinder(0x535f64, x, 0.46, z, 0.34, 0.49, 0.34)
    for (let i = 0; i < 16; i++) {
      const angle = i * Math.PI / 8
      block(0x768084, x + Math.cos(angle) * 0.161, 0.456, z - Math.sin(angle) * 0.161,
        0.023, 0.44, 0.041, structure, angle)
    }
    cylinder(0x272d2e, x, 0.72, z, 0.294, 0.022, 0.294)
    cylinder(0x5a686e, x, 0.745, z, 0.36, 0.055, 0.36)
    block(0x222629, x - 0.142, 0.675, z, 0.06, 0.087, 0.225)
  }

  function shelter(s) {
    at(s, 7.23)
    block(concrete, 0, -0.012, 0, 1.75, 0.078, 3.82)
    for (const x of [-0.72, 0.64]) {
      for (const z of [-1.57, 1.57]) {
        block(frame, x, 1.128, z, 0.062, 2.239, 0.071)
        block(metal, x, 0.119, z, 0.104, 0.082, 0.117)
      }
    }
    block(frame, 0.642, 1.126, 0, 0.061, 2.23, 0.057)
    block(frame, 0.657, 1.28, 0, 0.041, 0.053, 3.15)
    for (const y of [0.191, 2.184]) {
      block(frame, 0.648, y, 0, 0.073, 0.063, 3.2)
      for (const z of [-1.57, 1.57]) block(frame, -0.027, y, z, 1.374, 0.068, 0.064)
    }
    for (const z of [-0.796, 0.796]) {
      sign(0xffffff, 0.628, 1.208, z, 1.505, 1.971, 1, glass, -Math.PI / 2)
    }
    for (const z of [-1.575, 1.575]) {
      sign(0xffffff, -0.028, 1.191, z, 1.3, 1.936, 1, glass, 0)
      block(frame, -0.035, 1.287, z, 1.33, 0.049, 0.034)
    }
    block(0x3e4c53, -0.018, 2.266, 0, 1.72, 0.134, 3.58)
    block(0x68777a, -0.017, 2.342, 0, 1.84, 0.055, 3.68)
    block(0x9d8a64, -0.886, 2.249, 0, 0.031, 0.043, 3.53)
    for (const z of [-0.74, 0.74]) block(0xe4e3cf, -0.3, 2.181, z, 0.12, 0.031, 0.63)
    bench(0.34, -0.325)
    block(frame, 0.607, 1.484, 1.027, 0.061, 0.648, 0.475)
    sign(0xffffff, 0.571, 1.485, 1.027, 0.405, 0.57, 1, schedule, -Math.PI / 2)
    litterBin(-0.36, -2.02)
    at(s + 4.4, 5.98)
    cylinder(metal, 0, 1.31, 0, 0.064, 2.62, 0.064)
    block(frame, 0, 2.27, 0.018, 0.39, 0.526, 0.033)
    sign(0xffffff, 0, 2.27, 0.038, 0.362, 0.496, 1, busTexture)
    sign(0xffffff, 0, 2.27, -0.003, 0.362, 0.496, 1, busTexture, Math.PI)
  }

  function planter(s, side) {
    at(s, side * 6.74)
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

  for (let s = 8, i = 0; s < length; s += 24, i++) {
    if (junctions.some(junction => Math.abs(junction - s) < 11)) continue
    if (crossings.some(crossing => Math.abs(crossing - s) < 6)) continue
    lamp(s, i % 2 ? -1 : 1)
  }
  for (const s of crossings) crosswalk(s)
  shelter(418)
  for (const [s, side] of [[143, 1], [235, -1], [332, 1], [398, -1], [446, 1], [571, -1], [707, 1], [840, -1], [976, 1]]) {
    planter(s, side)
  }
  for (const [s, side] of [[275, -1], [593, 1], [865, -1], [1052, 1]]) {
    at(s, side * 6.24, side < 0 ? Math.PI : 0)
    bench(0, 0)
    litterBin(0.04, -1.34)
  }

  for (const { geometry, material, poses } of batches.values()) {
    const mesh = new THREE.InstancedMesh(geometry, material, poses.length)
    for (let i = 0; i < poses.length; i++) {
      mesh.setMatrixAt(i, poses[i][0])
      mesh.setColorAt(i, white.setHex(poses[i][1]))
    }
    mesh.castShadow = material === structure
    mesh.receiveShadow = true
    scene.add(mesh)
  }
  return lamps
}
