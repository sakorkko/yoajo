import * as THREE from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { TessellateModifier } from 'three/addons/modifiers/TessellateModifier.js'

const axlePositions = [-1.25, 1.24]
const tireRadius = 0.348

function paintTexture(width: number, height: number, paint: (c: CanvasRenderingContext2D, w: number, h: number) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')!
  paint(context, width, height)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4
  return texture
}

function polygon(context: CanvasRenderingContext2D, color: string, points: number[][]) {
  context.fillStyle = color
  context.beginPath()
  points.forEach(([x, y], i) => i ? context.lineTo(x, y) : context.moveTo(x, y))
  context.closePath()
  context.fill()
}

function carbonPaint() {
  const texture = paintTexture(128, 128, (c, w, h) => {
    c.fillStyle = '#25282b'
    c.fillRect(0, 0, w, h)
    for (let y = 0; y < h; y += 8) {
      for (let x = 0; x < w; x += 8) {
        const horizontal = (y / 8 + x / 8) % 4 < 2
        c.fillStyle = horizontal ? '#34373c' : '#2c2e32'
        c.fillRect(x, y, 7, 7)
        c.fillStyle = horizontal ? '#25272a' : '#222427'
        for (let gap = 2; gap < 7; gap += 2) {
          if (horizontal) c.fillRect(x, y + gap, 7, 1)
          else c.fillRect(x + gap, y, 1, 7)
        }
      }
    }
  })
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.repeat.set(3, 2)
  return texture
}

function grillePaint() {
  return paintTexture(512, 96, (c, w, h) => {
    c.fillStyle = '#141719'
    c.fillRect(0, 0, w, h)
    for (let row = -1; row < 7; row++) {
      for (let column = -1; column < 20; column++) {
        const x = column * 29 + (row % 2) * 14.5
        const y = row * 16
        polygon(c, '#495055', [[x - 11, y], [x - 6, y - 7], [x + 6, y - 7], [x + 11, y],
          [x + 6, y + 7], [x - 6, y + 7]])
        polygon(c, '#0f1215', [[x - 9, y + 1], [x - 5, y - 4], [x + 5, y - 4], [x + 9, y + 1],
          [x + 5, y + 6], [x - 5, y + 6]])
      }
    }
  })
}

function gridMesh(material: THREE.Material, rows: number, columns: number, point: (u: number, v: number) => number[], reverse = false) {
  const positions = []
  const uvs = []
  const indices = []
  for (let row = 0; row <= rows; row++) {
    for (let column = 0; column <= columns; column++) {
      const u = column / columns
      const v = row / rows
      const [x, y, z, mapU = u, mapV = v] = point(u, v)
      positions.push(x, y, z)
      uvs.push(mapU, mapV)
      if (row === rows || column === columns) continue
      const a = row * (columns + 1) + column
      const b = a + columns + 1
      if (reverse) indices.push(a, b, a + 1, a + 1, b, b + 1)
      else indices.push(a, a + 1, b, a + 1, b + 1, b)
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  const mesh = new THREE.Mesh(geometry, material)
  mesh.castShadow = true
  mesh.receiveShadow = true
  return mesh
}

function box(material: THREE.Material, width: number, height: number, length: number, x: number, y: number, z: number) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, length), material)
  mesh.position.set(x, y, z)
  mesh.castShadow = true
  mesh.receiveShadow = true
  return mesh
}

function rod(material: THREE.Material, start: number[], end: number[], radius: number, sides = 8) {
  const a = new THREE.Vector3(...start)
  const b = new THREE.Vector3(...end)
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, a.distanceTo(b), sides), material)
  mesh.position.copy(a).lerp(b, 0.5)
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.sub(a).normalize())
  mesh.castShadow = true
  return mesh
}

function flatFace(material: THREE.Material, points: number[][], baseZ: number, direction: number) {
  const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x * direction, y)))
  const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shape), material)
  mesh.position.z = baseZ
  if (direction < 0) mesh.rotation.y = Math.PI
  return mesh
}

const tessellate = new TessellateModifier(0.08, 4)

function rearDetail(material: THREE.Material, points: number[][], offset: number) {
  const mesh = flatFace(material, points, 0, 1)
  mesh.geometry = tessellate.modify(mesh.geometry)
  const vertices = mesh.geometry.attributes.position
  for (let i = 0; i < vertices.count; i++) {
    vertices.setZ(i, rearSurfaceZ(vertices.getX(i), vertices.getY(i)) + offset)
  }
  mesh.geometry.computeVertexNormals()
  return mesh
}

// Meshes that move together can share a draw call when their materials match.
function batchMeshes(group: THREE.Group) {
  const batches = new Map<string, THREE.Mesh<THREE.BufferGeometry, THREE.Material>[]>()
  for (const mesh of group.children as THREE.Mesh<THREE.BufferGeometry, THREE.Material>[]) {
    const key = `${mesh.material.id}:${mesh.castShadow}:${mesh.receiveShadow}:${Boolean(mesh.geometry.index)}`
    if (!batches.has(key)) batches.set(key, [])
    batches.get(key)!.push(mesh)
  }
  for (const meshes of batches.values()) {
    if (meshes.length === 1) continue
    const geometry = mergeGeometries(meshes.map(mesh => {
      mesh.updateMatrix()
      return mesh.geometry.applyMatrix4(mesh.matrix)
    }))
    const { material, castShadow, receiveShadow } = meshes[0]
    const batch = new THREE.Mesh(geometry, material)
    batch.castShadow = castShadow
    batch.receiveShadow = receiveShadow
    group.remove(...meshes)
    group.add(batch)
  }
}

// Hull stations are [longitudinal position, half width, shoulder height].
const stations = [
  [-2.215, .83, .63], [-2.10, .943, .68], [-1.77, .998, .747],
  [-1.35, 1.043, .806], [-1.07, 1.026, .81], [-.65, .954, .792],
  [.04, .934, .81], [.62, .978, .858], [1.12, 1.056, .906],
  [1.46, 1.06, .912], [1.81, 1.017, .906], [2.03, .962, .88],
]
const rearCornerZ = 2.03
const [rearWidth, rearShoulder] = hullProfile(rearCornerZ)

function rearSurfaceZ(x: number, y: number) {
  const height = THREE.MathUtils.clamp((y - 0.14) / (rearShoulder - 0.14), 0, 1)
  const corner = Math.min(1, Math.abs(x) / (rearWidth - 0.037 * (1 - height) ** 2))
  return rearCornerZ + (0.193 - 0.038 * Math.max(0, 0.36 - y) / 0.125) * (1 - corner ** 3.2)
}

function hullProfile(z: number) {
  const end = stations.findIndex(([station]) => station >= z)
  if (end <= 0) return stations[end === 0 ? 0 : stations.length - 1].slice(1)
  const [startZ, startWidth, startHeight] = stations[end - 1]
  const [endZ, endWidth, endHeight] = stations[end]
  const t = (z - startZ) / (endZ - startZ)
  return [THREE.MathUtils.lerp(startWidth, endWidth, t), THREE.MathUtils.lerp(startHeight, endHeight, t)]
}

function hullSide(z: number, v: number, side: number) {
  const [width, height] = hullProfile(z)
  const axleDistance = Math.min(...axlePositions.map(axle => Math.abs(z - axle)))
  const arch = Math.sqrt(Math.max(0, .382 ** 2 - axleDistance ** 2))
  const lower = .14 + arch + .207 * THREE.MathUtils.smoothstep(.403 - axleDistance, 0, .021)
  return [side * (width - .037 * (1 - v) ** 2), THREE.MathUtils.lerp(lower, height, v), z]
}

function tirePaint() {
  return paintTexture(1024, 192, (c, w, h) => {
    c.fillStyle = '#2c2d30'
    c.fillRect(0, 0, w, h)
    for (let x = -48; x < w + 48; x += 32) {
      polygon(c, '#121313', [[x, 0], [x + 7, 0], [x + 30, 60], [x + 22, 111], [x + 31, 180], [x + 24, 192], [x + 15, 167], [x + 14, 108], [x + 19, 62]])
      polygon(c, '#3f3c38', [[x + 8, 0], [x + 12, 0], [x + 33, 54], [x + 30, 58]])
      polygon(c, '#3c3a36', [[x + 23, 100], [x + 28, 99], [x + 24, 124], [x + 28, 159], [x + 25, 167]])
    }
    c.fillStyle = '#141516'
    for (const y of [47, 96, 142]) c.fillRect(0, y, w, 6)
  })
}

function wingElement(material: THREE.Material, span: number, z: number, y: number, chord: number) {
  const section = [[1, -0.07], [0.83, 0.04], [0.48, 0.12], [0.19, 0.135], [0.03, 0.07], [0, 0.02],
    [0.02, -0.035], [0.13, -0.073], [0.41, -0.076], [0.76, -0.07], [1, -0.07]]
  return gridMesh(material, section.length - 1, 24, (u, v) => {
    const edge = Math.abs(u * 2 - 1) ** 3
    const [long, lift] = section[Math.round(v * (section.length - 1))]
    return [span * (u - 0.5), y + (lift + .19 * (long - .5)) * chord + .033 * edge, z + (long - 0.5) * chord - 0.054 * edge]
  })
}

function makeWheel(side: number, z: number, materials: Record<'tread' | 'rubber' | 'rim' | 'hub' | 'rotor', THREE.Material>) {
  const { tread, rubber, rim, hub, rotor } = materials
  const wheel = new THREE.Group()
  wheel.position.set(side * 0.893, tireRadius, z)
  const profile = [
    [0.264, -0.125], [0.273, -0.132], [0.317, -0.137], [0.344, -0.105],
    [0.344, 0.105], [0.317, 0.137], [0.273, 0.132], [0.264, 0.125],
  ]
  const sidewalls = new THREE.Mesh(new THREE.LatheGeometry(profile.map(([r, x]) => new THREE.Vector2(r, x)), 24), rubber)
  sidewalls.rotation.z = Math.PI / 2
  sidewalls.castShadow = true
  wheel.add(sidewalls)
  const tire = new THREE.Mesh(new THREE.CylinderGeometry(tireRadius, tireRadius, 0.207, 32, 1, true), tread)
  tire.rotation.z = Math.PI / 2
  tire.castShadow = true
  wheel.add(tire)
  const cylinder = (material: THREE.Material, radius: number, depth: number, x: number) => {
    const face = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, depth, 24), material)
    face.rotation.z = Math.PI / 2
    face.position.x = x * side
    wheel.add(face)
  }
  cylinder(hub, 0.27, 0.13, 0.01)
  cylinder(rotor, 0.213, 0.018, 0.08)
  cylinder(hub, 0.104, 0.013, 0.09)
  cylinder(rim, 0.077, 0.062, 0.101)
  cylinder(hub, 0.03, 0.018, 0.142)
  const lip = new THREE.Mesh(new THREE.TorusGeometry(0.259, 0.012, 8, 48), rim)
  lip.rotation.y = Math.PI / 2
  lip.position.x = side * 0.127
  wheel.add(lip)
  for (let spoke = 0; spoke < 10; spoke++) {
    const angle = spoke * Math.PI / 5
    const piece = box(rim, 0.026, 0.206, 0.019, side * 0.122, Math.cos(angle) * 0.154, Math.sin(angle) * 0.154)
    piece.rotation.x = angle + (spoke % 2 ? .17 : -.17)
    wheel.add(piece)
  }
  for (let lug = 0; lug < 5; lug++) {
    const angle = lug * Math.PI * 0.4
    wheel.add(box(hub, 0.013, 0.018, 0.018, side * 0.139, Math.cos(angle) * 0.051, Math.sin(angle) * 0.051))
  }
  batchMeshes(wheel)
  return wheel
}

// Quarter lights and pillars share the same curved fastback surface.
function cabinPoint(z: number, v: number, side: number) {
  const rise = THREE.MathUtils.smoothstep(z, -1.23, -.13)
  const fall = 1 - THREE.MathUtils.smoothstep(z, .41, 1.65)
  const height = rise * fall
  const base = .76 + .039 * (z + 1.23)
  return [side * (.837 - .173 * v * height - .04 * v),
    base + v * (.035 + height * (1.292 - base)), z]
}

export function createCar() {
  const group = new THREE.Group()
  const finish = (color: THREE.ColorRepresentation, roughness: number, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness })
  const lit = (color: THREE.ColorRepresentation) => new THREE.MeshBasicMaterial({ color, toneMapped: false })
  const paint = new THREE.MeshPhysicalMaterial({
    roughness: .23, metalness: .36, clearcoat: 1, clearcoatRoughness: .105, envMapIntensity: 1.45,
  })
  function setPaint(hexString: THREE.ColorRepresentation) {
    paint.color.set(hexString)
    paint.emissive.copy(paint.color).multiplyScalar(.115)
  }
  setPaint('#246dff')
  const glass = new THREE.MeshPhysicalMaterial({
    color: '#0c182b', roughness: .11, metalness: .52, clearcoat: 1, clearcoatRoughness: .09,
    emissive: '#081126',
  })
  const carbon = new THREE.MeshStandardMaterial({ map: carbonPaint(), roughness: .36, metalness: .32 })
  const grille = finish('#070911', .63)
  const meshVents = new THREE.MeshStandardMaterial({ map: grillePaint(), roughness: .64 })
  const chrome = finish('#e1eeff', .17, .78)
  chrome.emissive.set('#444b59')
  const brakes = lit('#ff0827')
  const core = lit('#ff5559')
  const leds = lit('#ecfbff')
  const lens = finish('#420415', .16, .28)
  lens.emissive.set('#660217')
  const frontZ = stations[0][0]
  const hullZ = (t: number) => THREE.MathUtils.lerp(frontZ, rearCornerZ, t)

  for (const side of [-1, 1]) {
    group.add(gridMesh(paint, 8, 240, (u, v) => hullSide(hullZ(u), v, side), side > 0))
    for (const axle of axlePositions) {
      group.add(gridMesh(grille, 1, 64, (u, v) => {
        const [x, y, z] = hullSide(axle + .403 * (2 * u - 1), 0, side)
        return [x - side * .31 * v, y, z]
      }, side < 0))
      group.add(gridMesh(paint, 3, 64, (u, v) => {
        const z = axle + .403 * (2 * u - 1)
        const [x, y] = hullSide(z, v * .55, side)
        return [x + side * (.024 * (1 - v) ** 2 + .001), y, z]
      }, side > 0))
    }
    group.add(box(carbon, .206, .058, 1.69, side * .903, .126, 0))
    group.add(box(paint, .146, .07, 1.67, side * .912, .17, 0))
    for (const [material, base, thickness] of [[carbon, .18, .24], [chrome, .465, .023]] as const) {
      group.add(gridMesh(material, 1, 40, (u, v) => {
        const [x, y, z] = hullSide(-.83 + 1.65 * u, base + .105 * u ** 4 + thickness * u * v, side)
        return [x + .003 * side, y, z]
      }, side > 0))
    }
    group.add(box(carbon, .032, .027, .155, side * .956, .73, .4))
    group.add(rod(carbon, [side * .79, .853, -.74], [side * 1.018, .914, -.684], .022))
    const mirror = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10), paint)
    mirror.scale.set(.123, .054, .081)
    mirror.position.set(side * 1.023, .925, -.69)
    group.add(mirror, box(chrome, .161, .051, .012, side * 1.023, .925, -.625))
  }

  group.add(gridMesh(paint, 84, 40, (u, v) => {
    const z = hullZ(v)
    const [width, height] = hullProfile(z)
    const x = width * (2 * u - 1)
    const crown = Math.sin(Math.PI * u)
    const crease = Math.sin(Math.PI * v) * Math.exp(-((Math.abs(x) - .85) ** 2) / .008)
    const y = height + .052 * crown + .03 * crease
    return [x, y, z + THREE.MathUtils.smoothstep(z, 1.7, rearCornerZ) * (rearSurfaceZ(x, y) - rearCornerZ)]
  }, true))
  group.add(box(grille, 1.44, .156, 4.12, 0, .22, 0))
  for (const rear of [true, false]) {
    const [width, height] = rear ? [rearWidth, rearShoulder] : stations[0].slice(1)
    group.add(gridMesh(paint, 12, 64, (u, v) => {
      const x = (width - .037 * (1 - v) ** 2) * (2 * u - 1)
      const y = THREE.MathUtils.lerp(.14, height + .052 * Math.sin(Math.PI * u), v)
      return [x, y, rear ? rearSurfaceZ(x, y) : frontZ]
    }, !rear))
  }

  for (const side of [-1, 1]) {
    for (const [a, b, material] of [[-1.23, -.92, paint], [-.92, .32, glass], [.32, .382, carbon],
      [.382, 1.09, glass], [1.09, 1.65, paint]] as const) {
      group.add(gridMesh(material, 3, 28, (u, v) => cabinPoint(THREE.MathUtils.lerp(a, b, u), v, side), side > 0))
    }
  }
  for (const [a, b, material] of [[-1.23, -.285, glass], [-.285, .553, carbon], [.553, 1.65, glass]] as const) {
    for (const [left, right, surface] of [[-1, -.915, paint], [-.915, .915, material], [.915, 1, paint]] as const) {
      group.add(gridMesh(surface, 36, 16, (u, v) => {
        const [width, y, z] = cabinPoint(THREE.MathUtils.lerp(a, b, v), 1, 1)
        const t = THREE.MathUtils.lerp(left, right, u)
        return [width * t, y + .048 * (1 - t * t), z]
      }, true))
    }
  }

  for (const side of [-1, 1]) {
    const x = side * .556
    group.add(rod(carbon, [x, .89, 1.78], [x, 1.191, 1.982], .036, 6))
    group.add(rod(chrome, [x, .897, 2.032], [x, 1.16, 1.937], .015))
    const plate = new THREE.Mesh(new THREE.ExtrudeGeometry(new THREE.Shape([
      [-.23, -.045], [-.15, .076], [.15, .125], [.199, .067], [.148, -.082], [-.1, -.103],
    ].map(([z, y]) => new THREE.Vector2(-z, y))), {
      depth: .018, bevelSize: .004, bevelThickness: .004, bevelSegments: 2,
    }), paint)
    plate.rotation.y = Math.PI / 2
    plate.position.set(side * 1.006 - .009, 1.197, 1.93)
    group.add(plate)
  }
  group.add(wingElement(carbon, 2.023, 1.979, 1.176, .31))
  group.add(wingElement(paint, 2.023, 2.115, 1.208, .045))

  group.add(rearDetail(grille, [[-.914,.851],[.914,.851],[.859,.643],[.376,.6],[-.376,.6],[-.859,.643]], .006))
  for (const side of [-1, 1]) {
    const mirrored = (points: number[][]) => points.map(([x, y]) => [side * x, y])
    const tail = (material: THREE.Material, offset: number, points: number[][]) => group.add(rearDetail(material, mirrored(points), offset))
    tail(lens, .014, [[.165,.789],[.9,.826],[.846,.666],[.394,.626]])
    tail(brakes, .022, [[.196,.774],[.882,.808],[.833,.68],[.393,.646],[.34,.687],[.79,.723],[.81,.762],[.248,.739]])
    tail(core, .025, [[.228,.767],[.862,.798],[.855,.786],[.252,.755]])
    tail(core, .025, [[.38,.675],[.82,.709],[.813,.697],[.4,.663]])
    for (let x = .444; x < .77; x += .061) {
      tail(brakes, .024, [[x,.707],[x+.026,.707],[x+.044,.739],[x+.018,.739]])
    }
    tail(lens, .008, [[.54,.414],[.887,.493],[.857,.427],[.562,.391]])
    tail(brakes, .013, [[.576,.414],[.862,.476],[.848,.453],[.597,.401]])
    const front = (material: THREE.Material, offset: number, points: number[][]) => group.add(flatFace(material, mirrored(points), frontZ - offset, -1))
    front(grille, .006, [[.299,.59],[.805,.616],[.744,.476],[.427,.492]])
    front(leds, .012, [[.337,.577],[.782,.602],[.72,.504],[.693,.504],[.737,.57],[.399,.551]])
    for (const x of [.485, .61]) group.add(box(leds, .086, .034, .019, x * side, .532, -2.226))
    front(grille, .006, [[.533,.435],[.786,.45],[.767,.186],[.471,.19]])
    for (let y = .226; y < .43; y += .064) group.add(box(carbon, .218, .014, .042, side * .648, y, -2.226))
  }
  group.add(flatFace(grille, [[-.52,.46],[.52,.46],[.402,.178],[-.402,.178]], -2.221, -1))
  group.add(gridMesh(meshVents, 1, 1, (u, v) => [(2 * u - 1) * (.38 + v * .106), .195 + v * .242, -2.227], true))
  group.add(box(carbon, 1.77, .05, .215, 0, .122, -2.18))

  for (const x of [-.068, -.016, .036]) {
    group.add(rearDetail(chrome, [[x,.681],[x+.026,.681],[x+.057,.743],[x+.031,.743]], .014))
  }

  const plateMap = paintTexture(512, 122, (c, w, h) => {
    const wash = c.createLinearGradient(0, 0, 0, h)
    wash.addColorStop(0, '#ffffff')
    wash.addColorStop(1, '#a7b5ca')
    c.fillStyle = wash
    c.fillRect(0, 0, w, h)
    c.fillStyle = '#164897'
    c.fillRect(0, 0, 57, h)
    c.textAlign = 'center'
    c.fillStyle = '#fff'
    c.font = 'bold 24px sans-serif'
    c.fillText('FIN', 29, 103)
    c.fillStyle = '#fbe977'
    for (let i = 0; i < 12; i++) c.fillRect(26 + 18 * Math.sin(i * Math.PI / 6), 36 + 18 * Math.cos(i * Math.PI / 6), 5, 5)
    c.fillStyle = '#091021'
    c.font = 'bold 98px sans-serif'
    c.fillText('YÖN-247', 282, 96, 420)
  })
  group.add(box(grille, .512, .146, .045, 0, .49, 2.227))
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(.486, .118), new THREE.MeshBasicMaterial({ map: plateMap, toneMapped: false }))
  plate.position.set(0, .49, 2.251)
  group.add(plate, box(leds, .182, .009, .02, 0, .562, 2.246))
  group.add(box(brakes, .35, .019, .025, 0, .919, 2.227))
  group.add(rearDetail(carbon, [[-.91,.382],[-.44,.339],[0,.389],[.44,.339],[.91,.382],
    [.86,.139],[.52,.102],[-.52,.102],[-.86,.139]], .025))
  for (const x of [-.47, -.29, -.108, .108, .29, .47]) {
    const fin = box(carbon, .021, .137, .28, x, .164, rearSurfaceZ(x,.19) - .024)
    fin.rotation.x = -.21
    group.add(fin)
  }
  for (const x of [-.793, -.623, .623, .793]) {
    const z = rearSurfaceZ(x, .247) + .089
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(.078, .066, .18, 32, 1, true), chrome)
    shaft.rotation.x = Math.PI / 2
    shaft.position.set(x, .247, z - .09)
    const outlet = new THREE.Mesh(new THREE.TorusGeometry(.071, .008, 8, 32), chrome)
    outlet.position.set(x, .247, z)
    const opening = new THREE.Mesh(new THREE.CircleGeometry(.071, 32), grille)
    opening.position.set(x, .247, z - .003)
    group.add(shaft, outlet, opening)
  }

  batchMeshes(group)
  const wheels = []
  const wheelMaterials = {
    tread: new THREE.MeshStandardMaterial({ map: tirePaint(), roughness: .92 }),
    rubber: finish('#1b1b20', .86), rim: chrome, hub: grille, rotor: finish('#626576', .41, .5),
  }
  for (const axle of axlePositions) {
    for (const side of [-1, 1]) {
      const wheel = makeWheel(side, axle, wheelMaterials)
      group.add(wheel)
      wheels.push(wheel)
    }
  }
  return { group, wheels, brakes, setPaint }
}

// The front hubs steer independently of wheel spin. The rear freewheel allows coasting.
export function createTrike(){
  const group=new THREE.Group()
  const finish=(color:THREE.ColorRepresentation)=>new THREE.MeshStandardMaterial({color,roughness:.52})
  const frame=finish(0x894aff),rubber=finish(0x151721),silver=finish(0xb9c7d4)
  const shorts=finish(0x22263b),jersey=finish(0xef4825),skin=finish(0xb87554)
  const white=new THREE.MeshBasicMaterial({color:0xe9ffff})
  const red=new THREE.MeshBasicMaterial({color:0xff1235})
  const V=THREE.Vector3
  function oval(m:THREE.Material,x:number,y:number,z:number,a:number,b:number,c:number){
    const part=new THREE.Mesh(new THREE.SphereGeometry(1,20,14),m)
    part.position.set(x,y,z);part.scale.set(a,b,c)
    group.add(part)
    return part
  }
  function align(part:THREE.Object3D,a:THREE.Vector3,b:THREE.Vector3){
    const delta=b.clone().sub(a)
    part.position.lerpVectors(a,b,.5)
    part.scale.y=delta.length()
    part.quaternion.setFromUnitVectors(new V(0,1,0),delta.normalize())
  }
  function tube(m:THREE.Material,r:number,a?:number[],b?:number[],parent=group){
    const part=new THREE.Mesh(new THREE.CylinderGeometry(r,r,1,10),m)
    parent.add(part)
    if(a)align(part,new V(...a),new V(...b!))
    return part
  }
  function ring(parent:THREE.Object3D,m:THREE.Material,x:number,y:number,z:number,r:number,width:number){
    const part=new THREE.Mesh(new THREE.TorusGeometry(r,width,10,64),m)
    part.rotation.y=Math.PI/2
    part.position.set(x,y,z)
    parent.add(part)
    return part
  }
  const wheels=[-.54,.54,0].map(x=>{
    const wheel=new THREE.Group()
    wheel.position.set(x,.34,x?-.63:.63)
    wheel.rotation.order='YXZ'
    ring(wheel,rubber,0,0,0,.313,.027)
    ring(wheel,silver,0,0,0,.285,.012)
    tube(silver,.032,[-.065,0,0],[.065,0,0],wheel)
    for(let i=0;i<32;i++){
      const a=i*Math.PI/16
      tube(silver,.002,[i%2?.032:-.032,0,0],[0,.285*Math.cos(a),.285*Math.sin(a)],wheel)
    }
    tube(white,.008,[0,.2,0],[0,.25,0],wheel)
    batchMeshes(wheel)
    return wheel
  })
  const crank=[0,.315,.08],seat=[0,.91,.21],stem=[0,.86,-.4]
  tube(frame,.033,crank,seat)
  tube(frame,.036,crank,stem)
  tube(frame,.026,[0,.76,.18],stem)
  tube(frame,.036,stem,[0,.34,-.63])
  tube(frame,.033,[-.54,.34,-.63],[.54,.34,-.63])
  tube(silver,.018,stem,[0,1.05,-.35])
  tube(silver,.016,[-.34,1.05,-.35],[.34,1.05,-.35])
  oval(rubber,0,.91,.2,.125,.043,.16)
  oval(red,0,.84,.869,.052,.025,.022)
  oval(white,0,1.05,-.404,.045,.04,.034)
  ring(group,silver,.085,.315,.08,.105,.012)
  ring(group,silver,.085,.34,.63,.043,.009)
  oval(shorts,0,1,.19,.16,.12,.14)
  oval(jersey,0,1.27,.065,.201,.342,.143).rotation.x=-.42
  oval(white,0,1.34,.043,.204,.031,.148).rotation.x=-.42
  tube(skin,.067,[0,1.46,-.04],[0,1.59,-.085])
  oval(skin,0,1.66,-.114,.112,.138,.119)
  oval(rubber,0,1.68,-.14,.119,.039,.115)
  oval(white,0,1.746,-.11,.135,.091,.165)
  for(const x of [-.065,0,.065])oval(rubber,x,1.82-x*x*3,-.11,.014,.021,.093)
  for(const s of [-1,1]){
    tube(rubber,.005,[.085,.315+s*.105,.08],[.085,.34+s*.043,.63])
    tube(frame,.016,[s*.066,.34,.63],[s*.036,.315,.08])
    tube(frame,.014,[s*.066,.34,.63],[s*.035,.78,.18])
    tube(frame,.02,[s*.45,.34,-.63],[0,.54,-.54])
    tube(rubber,.023,[s*.22,1.05,-.35],[s*.35,1.05,-.35])
    tube(jersey,.063,[s*.148,1.451,-.01],[s*.246,1.235,-.113])
    tube(skin,.044,[s*.246,1.235,-.113],[s*.285,1.06,-.35])
    oval(rubber,s*.285,1.06,-.35,.052,.052,.06)
  }
  tube(silver,.012,[-.17,1.05,-.35],[-.17,1.123,-.35])
  const bell=new THREE.Mesh(new THREE.CylinderGeometry(.062,.014,.125,28,1,true),silver)
  bell.rotation.x=-Math.PI/2
  bell.position.set(-.17,1.123,-.423)
  group.add(bell)
  ring(group,silver,-.17,1.123,-.486,.062,.005).rotation.y=0
  oval(rubber,-.17,1.123,-.473,.055,.055,.005)
  // Woven pannier on a rack that clears the rear tyre.
  const wicker=finish(0xae622d),cane=finish(0xe4aa60)
  const fur=finish(0xf58329),cream=finish(0xffeed4),stripe=finish(0x9b3b13)
  for(const s of [-1,1]){
    tube(silver,.012,[s*.077,.34,.63],[s*.158,.739,.85])
    tube(silver,.012,[s*.158,.739,.85],[s*.158,.739,.428])
    tube(silver,.012,[s*.158,.739,.428],[0,.79,.2])
  }
  const basket=new THREE.Mesh(new THREE.CylinderGeometry(.243,.192,.244,40),wicker)
  basket.position.set(0,.866,.664);basket.scale.z=.87;group.add(basket)
  for(let i=0;i<13;i++){
    const hoop=ring(group,i%2?cane:wicker,0,.748+i*.02,.664,.195+i*.0042,i===12?.016:.009)
    hoop.rotation.set(Math.PI/2,0,0);hoop.scale.y=.87
  }
  for(let i=0;i<32;i++){
    const a=i*Math.PI/16,x=Math.cos(a),z=Math.sin(a)*.87
    tube(cane,.006,[.197*x,.75,.664+.197*z],[.248*x,.99,.664+.248*z])
  }
  oval(shorts,0,.99,.664,.234,.026,.202)
  oval(fur,0,.994,.674,.143,.157,.129)
  oval(cream,0,1.02,.779,.09,.116,.048)
  for(const s of [-1,1])oval(cream,s*.101,1,.862,.047,.034,.054)
  const tail=new THREE.CatmullRomCurve3([[.13,1,.68],[.24,1.034,.713],[.295,.945,.738],[.288,.811,.768],[.342,.799,.8]].map(p=>new V(...p)))
  group.add(new THREE.Mesh(new THREE.TubeGeometry(tail,24,.029,10,false),fur))
  oval(cream,.342,.799,.8,.034,.033,.031)
  batchMeshes(group)
  const cat=new THREE.Group(),pink=finish(0xf47f83)
  const faceStart=group.children.length
  oval(fur,0,0,0,.142,.118,.119)
  for(const s of [-1,1]){
    for(const inner of [false,true]){
      const ear=new THREE.Mesh(new THREE.ConeGeometry(inner?.044:.064,inner?.093:.143,4),inner?pink:fur)
      ear.position.set(s*.093,.097,inner?.042:.004)
      ear.rotation.z=-s*.32;ear.rotation.y=.78;group.add(ear)
    }
    oval(rubber,s*.055,.008,.109,.021,.027,.014)
    oval(white,s*.05,.017,.122,.006,.007,.004)
    oval(cream,s*.029,-.039,.111,.048,.036,.023)
    oval(stripe,s*.046,.075,.08,.011,.036,.017).rotation.z=-s*.26
    for(let i=0;i<3;i++)tube(cream,.002,[s*.058,-.04,.127],[s*.165,-.026-i*.021,.108])
  }
  oval(stripe,0,.081,.083,.012,.037,.019)
  oval(pink,0,-.023,.135,.017,.012,.009)
  cat.add(...group.children.slice(faceStart))
  batchMeshes(cat)
  cat.position.set(0,1.147,.744)
  group.add(cat)
  const bulb=oval(jersey,-.17,1.123,-.306,.048,.049,.067)
  const lamp=new THREE.SpotLight(0xe4f6ff,55,26,.55,.72,1.45)
  lamp.position.set(0,1.05,-.46)
  lamp.target.position.set(0,0,-9)
  group.add(...wheels,lamp,lamp.target)
  const legs=[-1,1].map(s=>({
    s,hip:new V(s*.122,1,.19),thigh:tube(shorts,.077),shin:tube(skin,.046),
    knee:oval(skin,0,0,0,.061,.061,.061),arm:tube(silver,.014),
    shoe:oval(white,0,0,0,.056,.046,.128),pedal:oval(rubber,0,0,0,.075,.016,.06)
  }))
  let phase=0
  function pedal(distance:number){
    phase+=distance/1.02
    for(const {s,hip,thigh,shin,knee,shoe,arm,pedal} of legs){
      const foot=pedal.position.set(s*.139,.315+s*.17*Math.cos(phase),.08-s*.17*Math.sin(phase))
      align(arm,new V(s*.098,.315,.08),foot)
      shoe.position.copy(foot);shoe.position.y+=.05
      const ankle=shoe.position.clone();ankle.z+=.053;ankle.y+=.035
      // Solve two equal leg segments with the knee bent toward the handlebars.
      const d=ankle.clone().sub(hip)
      const bend=new V(0,-d.z,d.y).normalize().multiplyScalar(Math.sqrt(Math.max(0,.41**2-d.lengthSq()/4)))
      knee.position.lerpVectors(hip,ankle,.5).add(bend)
      align(thigh,hip,knee.position);align(shin,knee.position,ankle)
    }
  }
  pedal(0)
  return {group,wheels,bulb,cat,pedal,setPaint:(color:THREE.ColorRepresentation)=>frame.color.set(color)}
}
