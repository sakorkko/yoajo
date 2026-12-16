import * as T from 'three/webgpu'
import { diffuseColor, dot, exp, float, max, positionLocal, step, vec3 } from 'three/tsl'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { altitude } from './elevation.js'

const palette = {
  salmon: 0xb86453, salmonLine: 0xa65748, oldRed: 0x7d3f2d, oldLine: 0x6d3728,
  cream: 0xe9e5d7, window: 0x655244, darkWindow: 0x262a2b, cathedralDoor: 0xa6b7b1, oldDoor: 0x42534a,
  tin: 0x6a665b, tinSeam: 0x565447, shingle: 0x504b4b, shingleSeam: 0x5d5653,
  granite: 0x777b76, stoneCap: 0xa6a499, gold: 0xb48b45, iron: 0x47483d,
  marble: 0xb7b6ac, marbleJoint: 0x8e8d83, flatRoof: 0x5a605b, frame: 0x594e40,
  slate: 0x464747, bronze: 0x84725a,
  lamp: 0xffd0a0
}
type Material = keyof typeof palette

interface Parts {
  box(x: number, y: number, z: number, w: number, h: number, d: number, material: Material, roll?: number): void
  outline(points: number[][], z: number, material: Material): void
  face(x: number, y: number, z: number, bearing: number, draw: () => void): void
  surface(geometry: T.BufferGeometry, material: Material): void
  uplight(u: number, v: number, y?: number): void
  lantern(u: number, v: number): void
  ground(u: number, v: number): number
}

// Batch by material so trim, siding and window details add little render overhead.
function building(scene: T.Scene, x: number, z: number, angle: number, decorate: (parts: Parts) => void) {
  const batches = new Map<Material | 'wall', T.BufferGeometry[]>()
  const spots: T.Vector3[] = []
  const base = altitude(x, z)
  function ground(u: number, v: number) {
    return altitude(x + Math.cos(angle)*u + Math.sin(angle)*v, z - Math.sin(angle)*u + Math.cos(angle)*v) - base
  }

  function uplight(u: number, v: number, y = ground(u, v)) {
    box(u, y + .09, v, .36, .22, .36, 'iron')
    box(u, y + .21, v, .28, .04, .28, 'lamp')
    spots.push(new T.Vector3(u, y, v))
  }

  function lantern(u: number, v: number) {
    const y = ground(u, v)
    box(u, y + .3, v, .46, 1.1, .46, 'granite')
    box(u, y + .87, v, .55, .1, .55, 'stoneCap')
    box(u, y + 1.12, v, .29, .41, .29, 'lamp')
    box(u, y + 1.37, v, .45, .09, .45, 'iron')
    for (const a of [-.15, .15]) for (const b of [-.15, .15]) {
      box(u + a, y + 1.12, v + b, .035, .42, .035, 'iron')
    }
  }
  let transform = new T.Matrix4()

  function place(geometry: T.BufferGeometry, material: Material) {
    geometry.applyMatrix4(transform)
    const key = ['window', 'lamp', 'gold'].includes(material) ? material : 'wall'
    if (key === 'wall') {
      const color = new T.Color(palette[material])
      const colors = new Float32Array(geometry.attributes.position.count * 3)
      for (let i = 0; i < colors.length; i += 3) color.toArray(colors, i)
      geometry.setAttribute('color', new T.BufferAttribute(colors, 3))
    }
    if (!batches.has(key)) batches.set(key, [])
    batches.get(key)!.push(geometry)
  }

  function box(x: number, y: number, z: number, w: number, h: number, d: number, material: Material, roll = 0) {
    const geometry = new T.BoxGeometry(w, h, d)
    if (roll) geometry.rotateZ(roll)
    place(geometry.translate(x, y, z), material)
  }

  function outline(points: number[][], z: number, material: Material) {
    const shape = new T.Shape(points.map(([x, y]) => new T.Vector2(x, y)))
    place(new T.ShapeGeometry(shape).translate(0, 0, z), material)
  }

  function face(x: number, y: number, z: number, bearing: number, draw: () => void) {
    const parent = transform
    transform = parent.clone().multiply(new T.Matrix4().makeRotationY(bearing).setPosition(x, y, z))
    draw()
    transform = parent
  }

  decorate({ box, outline, face, surface: place, uplight, lantern, ground })
  const group = new T.Group()
  group.position.set(x, base - .78, z)
  group.rotation.y = angle
  for (const [material, geometries] of batches) {
    const glass = material === 'window'
    const wall = material === 'wall'
    const finish = new T.MeshStandardNodeMaterial({
      color: wall ? 0xffffff : palette[material], vertexColors: wall,
      roughness: glass ? .34 : .88, metalness: material === 'gold' ? .32 : 0,
      emissive: wall ? 0 : material === 'gold' ? 0xa47634 : 0xffb66e,
      emissiveIntensity: glass ? .96 : 1.65
    })
    // Evaluate the fixtures only on this building, without adding scene-wide lights.
    if (wall) {
      const wash = spots.reduce<T.Node<'float'>>((sum, spot) => {
        const delta = positionLocal.sub(vec3(spot))
        const h = max(0, delta.y), width = h.mul(.27).add(1.25)
        const beam = exp(dot(delta.xz, delta.xz).div(width.mul(width)).negate()).div(h.mul(h).mul(.044).add(1))
        return sum.add(step(0, delta.y).mul(beam))
      }, float(0))
      finish.emissiveNode = diffuseColor.rgb.mul(vec3(1.05, .61, .32)).mul(wash)
    }
    const mesh = new T.Mesh(mergeGeometries(geometries), finish)
    mesh.castShadow = true
    mesh.receiveShadow = true
    group.add(mesh)
    geometries.forEach(geometry => geometry.dispose())
  }
  scene.add(group)
}

// A gable with boards or standing seams in the sloping roof.
function roof(parts: Parts, x: number, eave: number, z: number, w: number, l: number, rise: number, surface: Material, wall: Material, edge: Material, seams: Material) {
  const { box, outline, face } = parts
  const run = w / 2
  const panel = Math.hypot(run, rise)
  const pitch = Math.atan2(rise, run)
  for (const side of [-1, 1]) {
    const rotation = -side * pitch
    box(x + side * run / 2, eave + rise / 2, z, panel, .16, l, surface, rotation)
    box(x + side * run, eave, z, .17, .27, l + .07, edge)
    for (let a = -l / 2 + .28; a < l / 2; a += seams === 'tinSeam' ? .8 : .51) {
      box(x + side * run / 2, eave + rise / 2 + .10, z + a, panel, .042, .032, seams, rotation)
    }
    face(x, eave, z + side * l / 2, side < 0 ? Math.PI : 0, () => {
      outline([[-run, 0], [run, 0], [0, rise]], -.24, wall)
      for (const slope of [-1, 1]) {
        box(slope * run / 2, rise / 2, 0, panel, .23, .16, edge, -slope * pitch)
      }
    })
  }
}

// Place a timber window face-on in the local frame.
function archedWindow(parts: Parts, x: number, y: number, z: number, angle: number, w: number, h: number, round = false, illuminated = true) {
  const { face, box, outline } = parts
  face(x, y, z, angle, () => {
    const top = round ? .67 : .82
    const points = (a: number, b: number) => [
      [-a, 0], [a, 0],
      ...(round ? Array.from({ length: 9 }, (_, i) => {
        const theta = i * Math.PI / 8
        return [a * Math.cos(theta), b * (top + (1 - top) * Math.sin(theta))]
      }) : [[a, top * b], [.74 * a, .93 * b], [0, b], [-.74 * a, .93 * b], [-a, top * b]])
    ]
    outline(points(w / 2 + .10, h + .14), .025, 'cream')
    outline(points(w / 2 - .025, h - .04), .046, illuminated ? 'window' : 'darkWindow')
    box(0, 0, .08, w + .28, .10, .18, 'cream')
    const studs = (w > 1.65 ? [-w / 4, 0, w / 4] : [-w / 6, w / 6])
    for (const u of studs) box(u, h * .45, .076, .047, h * .91, .062, 'cream')
    for (const v of [.25, .48, .71]) box(0, h * v, .076, w, .054, .068, 'cream')
  })
}

function bigChurch(scene: T.Scene) {
  building(scene, 738.7, 124.3, .012, parts => {
    const { box, face, outline } = parts
    for (const side of [-1, 1]) {
      for (const z of [-3.6, 3.6]) parts.uplight(side * 20.86, z)
      for (const z of [-8.32, 8.32]) parts.uplight(side * 13.3, z)
      parts.uplight(side * 2.92, 20.05)
      parts.uplight(side * 4.12, 14.95, 11.32)
      parts.lantern(side * 3.15, 21.42)
      parts.lantern(side * 2.35 + 1.6, 26.1)
    }
    box(0, -.32, 0, 39.9, 1.7, 14.8, 'granite')
    box(0, -.32, -1.75, 13.95, 1.7, 22.9, 'granite')
    box(0, 4.3, 0, 39.7, 7.7, 14.6, 'salmon')
    box(0, 4.3, -1.75, 13.85, 7.7, 22.9, 'salmon')
    face(0, 0, 0, Math.PI / 2, () => roof(parts, 0, 8.15, 0, 15.15, 40.4, 3.18, 'tin', 'salmon', 'cream', 'tinSeam'))
    roof(parts, 0, 8.15, -1.75, 14.4, 23.55, 3.18, 'tin', 'salmon', 'cream', 'tinSeam')
    for (const side of [-1, 1]) {
      face(0, 0, side * 7.32, side < 0 ? Math.PI : 0, () => {
        for (const x of [-19.6, -15.4, -11.2, -7, 7, 11.2, 15.4, 19.6]) {
          box(x, 4.32, .03, .27, 7.62, .15, 'cream')
        }
        for (const x of [-17.5, -13.3, -9.1, 9.1, 13.3, 17.5]) {
          archedWindow(parts, x, 1.73, .02, 0, 2.12, 4.48, false, Math.abs(x) !== 13.3)
          box(x, 6.36, .12, 2.3, .13, .15, 'cream')
          for (let i = -4; i <= 4; i++) box(x + i * .225, 6.15, .12, .085, .27, .11, 'cream', .30)
        }
        for (let y = .85; y < 8; y += .33) {
          for (const x of [-13.42, 13.42]) box(x, y, .006, 12.62, .025, .02, 'salmonLine')
        }
      })
      face(side * 19.86, 0, 0, side * Math.PI / 2, () => {
        for (const x of [-3.6, 3.6]) archedWindow(parts, x, 1.73, .02, 0, 2.17, 4.56)
        for (const x of [-7.17, 0, 7.17]) box(x, 4.34, .025, .24, 7.65, .12, 'cream')
      })
      for (const z of [-11.9, 9.3]) {
        box(side * 6.91, 4.34, z, .20, 7.65, .27, 'cream')
      }
    }
    archedWindow(parts, 0, 1.72, -13.22, Math.PI, 3.2, 4.6)

    box(0, 3.95, 10.25, 7.92, 8.4, 1.28, 'salmon')
    box(0, 8.21, 10.25, 8.08, .16, 1.32, 'tin')
    // Square front tower and its four miniature corner pinnacles.
    face(0, 0, 14.95, 0, () => {
      box(0, -.18, .4, 8.5, 1.8, 8.7, 'granite')
      box(0, 5.57, 0, 8.24, 10.1, 8.3, 'salmon')
      box(0, 16.03, 0, 7.32, 10.9, 7.38, 'salmon')
      box(0, 21.96, 0, 7.42, .65, 7.42, 'salmon')
      for (const [y, width] of [[10.26, 8.48], [10.55, 8.78], [10.86, 8.9], [11.16, 8.37], [21.35, 7.64], [21.68, 8.02]]) {
        box(0, y, 0, width, .32, width, y === 21.68 ? 'tin' : 'cream')
      }
      for (const angle of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
        face(0, 0, 0, angle, () => {
          for (const side of [-1, 1]) {
            box(side * 3.985, 5.55, 4.16, .37, 10.12, .16, 'cream')
            box(side * 3.51, 16.25, 3.70, .29, 10.2, .15, 'cream')
            box(side * 1.95, 16.24, 3.70, .14, 8.48, .13, 'cream')
          }
          box(0, 15.12, 3.75, 2.7, 4.52, .12, 'cream')
          box(0, 15.13, 3.83, 2.45, 4.16, .12, 'cathedralDoor')
          box(0, 15.13, 3.91, .055, 4.14, .04, 'cream')
          outline([[-1.60, 17.38], [1.60, 17.38], [0, 18.03]], 3.90, 'cream')
          outline([[-1.22, 17.43], [1.22, 17.43], [0, 17.83]], 3.92, 'salmon')
          for (let x = -3; x <= 3; x += .6) {
            box(x, 12.38, 3.77, .39, .48, .12, 'cream')
            box(x, 12.38, 3.85, .26, .34, .06, 'salmon')
            box(x, 20.25, 3.77, .12, .32, .12, 'cream', .6)
            box(x, 20.25, 3.77, .12, .32, .12, 'cream', -.6)
            box(x, 22.01, 3.69, .14, .44, .12, 'cream')
          }
          for (const x of [-.38, 0, .38]) {
            box(x, 19.56, 3.76, .23, 1.03, .16, 'cream')
            box(x, 19.56, 3.86, .125, .86, .055, 'darkWindow')
          }
          face(0, 0, 4.2, 0, () => {
            box(0, 2.42, .04, 3.36, 3.74, .16, 'cream')
            box(0, 2.41, .15, 3.04, 3.53, .10, 'cathedralDoor')
            archedWindow(parts, 0, 4.03, 0, 0, 3.00, 3.16)
            for (const x of [-.35, 0, .35]) box(x, 8.68, .06, .23, .95, .18, 'cream')
          })
        })
      }
      box(0, -.24, 5.09, 4.72, .6, 1.8, 'granite')
      for (const [y, w, depth] of [[.14, 4.72, 1.8], [.31, 4.41, 1.28], [.48, 4.05, .72]]) {
        box(0, y, 4.19 + depth / 2, w, .17, depth, 'stoneCap')
      }
      for (const side of [-1, 1]) {
        for (const corner of [-1, 1]) {
          const x = side * 3.53, z = corner * 3.53
          box(x, 23.26, z, .57, 2.10, .57, 'salmon')
          box(x, 24.44, z, .27, .88, .27, 'cream')
          box(x, 25.06, z, .075, .58, .075, 'iron')
        }
      }
      for (const angle of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
        face(0, 0, 0, angle, () => {
          const segment = (bottom: number, bottomZ: number, spread: number, top: number, topZ: number, tip: number) => {
            const shape = new T.Shape([[-spread, bottom], [spread, bottom], [tip, top], [-tip, top]].map(([x, y]) => new T.Vector2(x, y)))
            const surface = new T.ShapeGeometry(shape)
            const position = surface.attributes.position
            for (let i = 0; i < position.count; i++) position.setZ(i, T.MathUtils.lerp(bottomZ, topZ, (position.getY(i) - bottom) / (top - bottom)))
            surface.computeVertexNormals()
            // The component is local to this face, so add it through the same batch transform.
            parts.surface(surface, 'tin')
          }
          segment(22.15, 3.58, 3.58, 23.25, 2.36, 2.36)
          segment(23.25, 2.36, 2.36, 25.35, 1.14, 1.14)
          segment(25.35, 1.14, 1.14, 27.42, .07, .07)
        })
      }
      box(0, 28.43, 0, .21, 2.30, .21, 'gold')
      box(0, 28.79, 0, 1.45, .21, .22, 'gold')
      box(0, 28.79, 0, .22, .21, 1.45, 'gold')
    })
  })
}

function oldChurch(scene: T.Scene) {
  building(scene, 715.3, 85.0, .077, parts => {
    const { box, face, outline } = parts
    for (const side of [-1, 1]) {
      parts.uplight(side * 9.84, 0)
      parts.uplight(side * 5.4, 7.05)
      parts.lantern(4.44 + side * 1.79, -10.6)
    }
    // Memorial stones follow the slope between the old and new churches.
    for (let row = 0; row < 2; row++) {
      for (let i = 0; i < 7; i++) {
        const u = -6.9 + i * 2.3, v = 11 + row * 3.6
        const y = parts.ground(u, v)
        box(u, y, v, 1.05, .32, .47, 'granite')
        box(u, y + .5, v, .87, .78, .23, 'slate')
        box(u, y + .59, v + .12, .035, .34, .025, 'bronze')
        box(u, y + .65, v + .12, .22, .035, .025, 'bronze')
        if ((i + row) % 3 === 0) box(u + .31, y + .23, v + .19, .09, .14, .09, 'lamp')
      }
    }
    box(0, -.22, 0, 17.9, 1.1, 12.35, 'granite')
    box(0, 2.54, 0, 17.65, 4.55, 12.1, 'oldRed')
    face(0, 0, 0, Math.PI / 2, () => roof(parts, 0, 4.87, 0, 12.72, 18.48, 7.78, 'shingle', 'oldRed', 'shingle', 'shingleSeam'))
    for (const side of [-1, 1]) {
      face(0, 0, side * 6.055, side < 0 ? Math.PI : 0, () => {
        for (let x = -8.65; x <= 8.65; x += .31) box(x, 2.5, .012, .04, 4.5, .041, 'oldLine')
        for (const x of side < 0 ? [1.1, 5.9] : [-5.5, -.8, 4.0]) {
          archedWindow(parts, x, 1.25, .024, 0, 1.39, 2.52, true)
        }
      })
      face(side * 8.82, 0, 0, side * Math.PI / 2, () => {
        for (let x = -5.95; x < 6; x += .31) box(x, 2.5, .012, .04, 4.5, .041, 'oldLine')
        archedWindow(parts, 0, 1.13, .025, 0, 1.45, 2.65, true)
      })
    }
    face(4.44, 0, -6.60, Math.PI, () => {
      box(0, 1.85, 1.01, 4.95, 3.45, 2.90, 'oldRed')
      roof(parts, 0, 3.62, 1.12, 5.52, 3.47, 2.66, 'shingle', 'oldRed', 'cream', 'shingleSeam')
      box(0, 1.65, 2.50, 1.83, 2.7, .14, 'cream')
      box(0, 1.63, 2.60, 1.64, 2.55, .10, 'oldDoor')
      outline([[-.89, 3.04], [.89, 3.04], [.76, 3.49], [.45, 3.77], [0, 3.88], [-.45, 3.77], [-.76, 3.49]], 2.59, 'cream')
      outline([[-.77, 3.14], [.77, 3.14], [.60, 3.48], [.30, 3.70], [-.30, 3.70], [-.60, 3.48]], 2.62, 'oldRed')
      for (const x of [-.43, 0, .43]) box(x, 3.38, 2.67, .065, .57, .045, 'cream', -x)
      box(.59, 1.62, 2.68, .10, .069, .08, 'iron')
      box(0, .25, 2.80, 2.18, .25, .58, 'granite')
      box(0, .11, 3.10, 2.35, .18, .48, 'granite')
    })
  })
}

function parishChurch(scene: T.Scene) {
  building(scene, 876.5, 12.7, -.215, parts => {
    const { box, face } = parts
    for (const side of [-1, 1]) {
      parts.uplight(-2.3 + side * 4.4, 18)
      parts.uplight(-2.3 + side * 8.55, 6)
      parts.lantern(-2.3 + side * 2.82, 19.72)
    }
    const volumes = [[4.7, -11.3, 27, 11.5, 4.5], [-2.3, 5.1, 15.2, 23.8, 6.67]]
    for (const [x, z, w, l, h] of volumes) {
      box(x, -.23, z, w + .15, 1.0, l + .15, 'granite')
      box(x, h / 2, z, w, h, l, 'marble')
      box(x, h, z, w + .49, .38, l + .47, 'flatRoof')
      for (const side of [-1, 1]) {
        face(x, 0, z + side * l / 2, side < 0 ? Math.PI : 0, () => {
          for (let u = -w / 2 + .65; u < w / 2; u += .98) box(u, h * .5, .018, .026, h - .46, .04, 'marbleJoint')
          for (let y = .7; y < h - .12; y += .62) box(0, y, .018, w, .024, .044, 'marbleJoint')
        })
        face(x + side * w / 2, 0, z, side * Math.PI / 2, () => {
          for (let u = -l / 2 + .65; u < l / 2; u += .98) box(u, h * .5, .018, .026, h - .46, .04, 'marbleJoint')
          for (let y = .7; y < h - .12; y += .62) box(0, y, .018, l, .024, .044, 'marbleJoint')
          for (let u = -l / 2 + 2.3; u < l / 2 - 1.0; u += 2.9) {
            const height = h > 5 ? 2.6 : 1.52
            box(u, h - 2.05, .06, 1.30, height, .14, 'frame')
            box(u, h - 2.05, .153, 1.12, height - .16, .063, 'window')
            box(u, h - 2.05, .198, .07, height - .14, .04, 'frame')
          }
        })
      }
    }
    face(-2.3, 0, 17.06, 0, () => {
      box(0, 1.60, .064, 3.36, 3.05, .14, 'frame')
      box(0, 1.60, .156, 3.12, 2.79, .065, 'window')
      box(0, 1.60, .20, .09, 2.82, .045, 'frame')
      box(0, 3.35, .77, 4.31, .23, 1.56, 'flatRoof')
      box(0, 4.82, .11, .13, 1.66, .16, 'frame')
      box(0, 5.09, .11, 1.04, .13, .16, 'frame')
    })
  })
}

// OSM ways 328567257, 328567253 and 429880792. The built-in bell tower is part of the 1864 church.
// https://commons.wikimedia.org/wiki/File:Tervola_Church_20140917_02.jpg
// https://www.finna.fi/Record/museovirasto.3D4D0C686514371AE533B9B0E49F2472
// https://tervola.fi/en/travel-and-experiences/nahtavaa-ja-koettavaa/
export function addChurches(scene: T.Scene) {
  bigChurch(scene)
  oldChurch(scene)
  parishChurch(scene)
}
