import * as T from 'three/webgpu'
import { diffuseColor, dot, exp, float, max, positionLocal, step, vec3 } from 'three/tsl'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { altitude } from './elevation.js'
import { frost } from './season.js'
import type { Solid } from './collide.js'

// What a car hits outside the churches' footprints in town.json.
export const churchSolids: Solid[] = [
  [738.7, 110.2, 4.3, 1.9, -.012], // the big church's north porch
  [714.0, 91.9, 2.7, 1.6, -.077], // the old church's south entrance hood and steps
  // The churchyard's gate pillars and low stone walls (the 7.2 m opening stays open for driving).
  ...[[759.3, 13.4], [766.3, 1.1], [774.7, 1.1], [780.7, 11.4]].map(([px, w]): Solid => [px, 68.8 + (px - 770.5) * -.08, w, .9, -.08]),
]

const palette = {
  salmon: 0xb4503f, salmonLine: 0x9a4334, oldRed: 0x762f23, oldLine: 0x5f2419,
  cream: 0xe9e5d7, trim: 0xf0f0ec, window: 0x7d5d3f, darkWindow: 0x262d36, door: 0xcfd6d7, oldDoor: 0x627372,
  tin: 0x9a7f64, tinSeam: 0x7e664f, shingle: 0x685f56, shingleSeam: 0x564e46, shingleCourse: 0x4b443d,
  granite: 0x777b76, plinth: 0xcfcec6, stone: 0x6d6a62, fieldstone: 0x66645e, timber: 0x84503c, spike: 0x4a443e, stoneCap: 0xa6a499, gold: 0xb8924e, iron: 0x3b3d38,
  marble: 0xb7b6ac, marbleJoint: 0x8e8d83, flatRoof: 0x5a605b, frame: 0x594e40,
  slate: 0x464747, bronze: 0x84725a,
  lamp: 0xffd098
}
type Material = keyof typeof palette

interface Parts {
  box(x: number, y: number, z: number, w: number, h: number, d: number, material: Material, roll?: number): void
  outline(points: number[][], z: number, material: Material): void
  face(x: number, y: number, z: number, bearing: number, draw: () => void): void
  frustum(x: number, y: number, z: number, w: number, h: number, d: number, topW: number, topD: number, material: Material, lean?: number): void
  uplight(u: number, v: number, y?: number): void
  lantern(u: number, v: number): void
  sconce(u: number, y: number, v: number): void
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
  function sconce(u: number, y: number, v: number) {
    box(u, y, v, .18, .26, .18, 'lamp')
    box(u, y + .16, v, .26, .06, .26, 'iron')
    box(u, y - .15, v, .22, .05, .22, 'iron')
    box(u, y + .21, v, .12, .06, .12, 'iron')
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

  // A box standing on y whose top face is topW by topD, shifted along z by lean: spires and hipped roofs.
  function frustum(x: number, y: number, z: number, w: number, h: number, d: number, topW: number, topD: number, material: Material, lean = 0) {
    const geometry = new T.BoxGeometry(w, h, d), corner = geometry.attributes.position
    for (let i = 0; i < corner.count; i++) {
      if (corner.getY(i) > 0) corner.setX(i, corner.getX(i) * topW / w).setZ(i, corner.getZ(i) * topD / d + lean)
    }
    geometry.computeVertexNormals()
    place(geometry.translate(x, y + h / 2, z), material)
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

  decorate({ box, frustum, outline, face, uplight, lantern, sconce, ground })
  const group = new T.Group()
  group.position.set(x, base - .78, z)
  group.rotation.y = angle
  for (const [material, geometries] of batches) {
    const glass = material === 'window'
    const wall = material === 'wall'
    const finish = new T.MeshStandardNodeMaterial({
      color: wall ? 0xffffff : palette[material], vertexColors: wall,
      roughness: glass ? .32 : material === 'gold' ? .35 : .88, metalness: material === 'gold' ? .55 : 0,
      emissive: wall ? 0 : material === 'gold' ? 0x8e662b : glass ? 0xffb360 : 0xffbe76,
      emissiveIntensity: glass ? .84 : material === 'gold' ? .28 : 1.38
    })
    if (!glass) frost(finish)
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
    for (let a = -l / 2 + .28; a < l / 2; a += seams === 'tinSeam' ? .8 : .58) {
      box(x + side * run / 2, eave + rise / 2 + .10, z + a, panel, .042, .032, seams, rotation)
    }
    if (seams === 'shingleSeam') {
      // Layered horizontal shingle courses catch low moonlight and snow edges.
      for (let t = .14; t < .96; t += .135) {
        const rx = x + side * run * t, ry = eave + rise * (1 - t) + .105
        box(rx, ry, z, .09, .032, l - .04, 'shingleCourse', rotation)
      }
    }
    face(x, eave, z + side * l / 2, side < 0 ? Math.PI : 0, () => {
      outline([[-run, 0], [run, 0], [0, rise]], -.24, wall)
      for (const slope of [-1, 1]) {
        box(slope * run / 2, rise / 2, 0, panel, .23, .16, edge, -slope * pitch)
      }
    })
  }
  box(x, eave + rise + .07, z, .28, .12, l + .06, edge)
}

// Place a timber window face-on in the local frame.
function archedWindow(parts: Parts, x: number, y: number, z: number, angle: number, w: number, h: number) {
  const { face, box, outline } = parts
  face(x, y, z, angle, () => {
    const points = (a: number, b: number) => [
      [-a, 0], [a, 0],
      ...Array.from({ length: 9 }, (_, i) => {
        const theta = i * Math.PI / 8
        return [a * Math.cos(theta), b * (.67 + .33 * Math.sin(theta))]
      })
    ]
    outline(points(w / 2 + .10, h + .14), .025, 'cream')
    outline(points(w / 2 - .025, h - .04), .046, 'window')
    box(0, 0, .08, w + .28, .10, .18, 'cream')
    for (const u of [-w / 6, w / 6]) box(u, h * .45, .076, .047, h * .91, .062, 'cream')
    for (const v of [.25, .48, .71]) box(0, h * v, .076, w, .054, .068, 'cream')
  })
}

// The 1864 church. Its long axis runs along x, with the tower on the south (+z) end of the cross arm.
function bigChurch(scene: T.Scene) {
  building(scene, 738.7, 124.3, .012, parts => {
    const { box, face, outline, frustum } = parts
    for (const side of [-1, 1]) {
      parts.uplight(-20.86, side * 3.6)
      parts.uplight(side * 5, -14.4)
      for (const z of [-8.32, 8.32]) parts.uplight(side * 13.3, z)
      parts.uplight(side * 3.5, 20.1)
      parts.uplight(side * 3.92, 15.5, 9.88)
      parts.lantern(side * 3.7, 21.9)
      parts.lantern(side * 2.35 + 1.6, 26.1)
    }
    parts.uplight(20.86, 4.7)
    parts.uplight(0, 19.42, 9.88)

    function boards(x: number, from: number, to: number, w: number) {
      for (let y = from; y < to; y += .33) box(x, y, .01, w, .03, .04, 'salmonLine')
    }
    // Trim with its foot at y and its back buried in the wall.
    const board = (x: number, y: number, w: number, h: number, proud = .12, material: Material = 'trim') =>
      box(x, y + h / 2, proud / 2 - .05, w, h, proud + .1, material)
    function bars(x: number, y: number, w: number, h: number, columns: number, rows: number, z: number) {
      for (let i = 1; i < columns; i++) box(x + w * (i / columns - .5), y + h / 2, z, .06, h, .08, 'trim')
      for (let i = 1; i < rows; i++) box(x, y + h * i / rows, z, w, .05, .08, 'trim')
    }
    function casement(x: number, y: number, w: number, h: number) {
      board(x, y, w, h, .14)
      board(x, y + .14, w - .28, h - .28, .18, 'window')
      bars(x, y + .14, w - .28, h - .28, 2, 4, .19)
    }
    // Glass under a pointed head.
    function pointed(x: number, y: number, w: number, h: number, z: number, material: Material) {
      const a = w / 2, spring = y + h - w * .34
      outline([[x - a, y], [x + a, y], [x + a, spring], [x + a * .5, y + h - w * .1], [x, y + h], [x - a * .5, y + h - w * .1], [x - a, spring]], z, material)
    }
    function window(x: number, y: number, w: number, h: number, lit = true) {
      board(x, y, w, h, .14)
      board(x, y - .06, w + .16, .12, .22)
      for (const side of [-1, 1]) board(x + side * w / 2, y + h - .75, .2, 1, .22)
      for (let i = -3; i <= 3; i++) box(x + i * w * .11, y + h - .25, .14, .13, .13, .06, 'salmon', Math.PI / 4)
      pointed(x, y + .2, w - .4, h - .7, .19, lit ? 'window' : 'darkWindow')
      bars(x, y + .2, w - .4, h - .7 - w * .12, 3, Math.round(h / .75), .2)
    }
    function slots(y: number, w: number, h: number) {
      for (const x of [-.62, 0, .62]) {
        board(x, y, w, h, .14)
        board(x, y + .1, w - .18, h - .2, .19, 'darkWindow')
      }
    }
    // Steps down from a sill, out along z from the wall.
    function steps(x: number, w: number, top: number, ground: number, spread: number) {
      for (let i = 0; top - i * .19 > ground; i++) {
        const depth = .9 + i * .3
        box(x, top - i * .19 - .6, depth / 2, w + i * spread, 1.2, depth, 'stone')
      }
    }

    for (const [z, w, l] of [[0, 39.7, 14.6], [-.45, 13.9, 25.7]]) {
      box(0, -.35, z, w + .16, 1.9, l + .16, 'plinth')
      box(0, 4.3, z, w, 7.5, l, 'salmon')
    }
    face(0, 0, 0, Math.PI / 2, () => roof(parts, 0, 8, 0, 15.15, 40.18, 3.4, 'tin', 'salmon', 'trim', 'tinSeam'))
    roof(parts, 0, 8, -.45, 14.5, 26.18, 3.4, 'tin', 'salmon', 'trim', 'tinSeam')

    // An arm's gable: broad corner boards, two inner pilasters and a wide band under the rake.
    function gable(half: number) {
      boards(0, 1, 8, 2 * half)
      for (let y = 8.26; y < 10.2; y += .33) box(0, y, .01, 2 * half * (11.3 - y) / 3.3, .03, .04, 'salmonLine')
      outline([[-half, 6.95], [0, 10.15], [half, 6.95], [half, 8], [0, 11.3], [-half, 8]], .08, 'trim')
      board(0, .6, 2 * half, .35, .1)
      for (const side of [-1, 1]) {
        board(side * (half - .58), .6, 1.2, 7.5, .16)
        board(side * 3.4, .6, .75, 9.05, .16)
      }
    }
    // One window to a side wall of the cross arm, between its corner boards.
    function bay(w: number) {
      boards(0, 1, 7, w)
      board(0, 7.1, w, .9, .1)
      board(0, .6, w, .35, .1)
      board(w / 2 - .4, .6, .8, 7.4, .16)
      board(.4 - w / 2, .6, .8, 7.4, .16)
      window(0, 2.1, 2.05, 4.5)
    }
    for (const side of [-1, 1]) {
      face(0, 0, side * 7.3, side < 0 ? Math.PI : 0, () => {
        for (const end of [-13.4, 13.4]) {
          boards(end, 1, 7, 12.9)
          board(end, 7.1, 12.9, .9, .1)
          board(end, .6, 12.9, .35, .1)
        }
        for (const [x, w] of [[19.3, 1.1], [15.35, .5], [11.55, .5], [7.3, .7]]) {
          board(x, .6, w, 7.4, .16)
          board(-x, .6, w, 7.4, .16)
        }
        for (const x of [-17.2, -13.45, -9.5, 9.5, 13.45, 17.2]) window(x, 2.1, 2.05, 4.5, Math.abs(x) !== 13.45)
      })
      face(side * 6.95, 0, -10.3, side * Math.PI / 2, () => bay(6))
      face(side * 6.95, 0, 9.85, side * Math.PI / 2, () => bay(5.1))
    }
    face(0, 0, 12.4, 0, () => gable(6.95))

    // West gable: a plain door off a timber landing, whose steps run down to the north.
    face(-19.85, 0, 0, -Math.PI / 2, () => {
      gable(7.3)
      board(0, .85, 2.2, 3.5, .14)
      board(0, .85, .04, 3.35, .17, 'door')
      window(0, 5.3, 1.75, 2.35)
      box(0, .25, .85, 2.6, 1.1, 1.6, 'timber')
      for (let i = 1; i < 5; i++) box(-1.14 - i * .32, .3 - i * .16, .85, .32, 1, 1.6, 'timber')
      for (const x of [-1.25, 0, 1.25]) box(x, 1.3, 1.6, .08, 1, .08, 'timber')
      for (const y of [1.3, 1.75]) {
        box(0, y, 1.6, 2.6, .08, .08, 'timber')
        box(-2, y - .36, 1.6, 1.66, .08, .08, 'timber', .46)
      }
      box(-2.72, .5, 1.6, .08, 1.1, .08, 'timber')
    })

    // North gable: the parish entrance, in a porch with a hipped roof.
    face(0, 0, -13.3, Math.PI, () => {
      gable(6.95)
      window(0, 5.35, 1.95, 2.2)
      box(0, -.35, .8, 4.1, 1.9, 1.6, 'plinth')
      box(0, 2.35, .8, 3.9, 3.5, 1.6, 'salmon')
      box(0, 3.95, .8, 4.1, .5, 1.75, 'trim')
      frustum(0, 4.2, .95, 4.6, .85, 1.95, 1.2, 0, 'tin', -.95)
      for (const x of [-1.8, -1.3, 1.3, 1.8]) box(x, 2.2, 1.62, .26, 3.2, .2, 'trim')
      for (const x of [-2, 2]) box(x, 2.2, .25, .12, 3.2, .3, 'trim')
      face(0, 0, 1.6, 0, () => {
        doors(1.8, .65, 2.65)
        for (let i = -3; i <= 3; i++) box(i * .24, 3.52, .18, .1, .26, .06, 'salmon')
        for (const side of [-1, 1]) parts.sconce(side * 1.4, 2.55, .24)
        steps(0, 3, .6, -.1, .5)
      })
    })
    function doors(w: number, y: number, h: number) {
      board(0, y, w + .3, h + .5, .12)
      board(0, y, w, h, .16, 'door')
      board(0, y, .05, h, .2)
    }

    // East gable: a low vestry against it, with a small window either side of its roof.
    face(19.85, 0, 0, Math.PI / 2, () => {
      gable(7.3)
      casement(-4.95, 5.3, .95, 1.7)
      casement(4.95, 5.3, .95, 1.7)
      face(2.2, 0, 2.65, 0, () => {
        box(0, -.35, 0, 8.96, 1.9, 5.46, 'plinth')
        box(0, 2.35, 0, 8.8, 3.5, 5.3, 'salmon')
        frustum(0, 4.15, .18, 9.5, 1.1, 5.66, 4.4, 0, 'tin', -2.83)
        box(0, 4.08, .1, 9.3, .2, 5.5, 'trim')
        for (const [bearing, half, reach] of [[-Math.PI / 2, 2.65, 4.4], [0, 4.4, 2.65], [Math.PI / 2, 2.65, 4.4]]) {
          face(Math.sin(bearing) * reach, 0, Math.cos(bearing) * reach, bearing, () => {
            boards(0, .9, 4, 2 * half)
            board(0, .6, 2 * half, .25, .1)
            for (const side of [-1, 1]) board(side * (half - .2), .6, .4, 3.4, .12)
            if (bearing > 0) {
              doors(1.2, .65, 2.25)
              for (let i = -2; i <= 2; i++) box(i * .22, 3.12, .14, .1, .2, .06, 'salmon')
              parts.sconce(1.05, 2.35, .18)
              steps(0, 2.2, .6, -.45, .1)
            } else casement(0, 1.9, 1.3, 1.9)
          })
        }
      })
    })

    face(0, 0, 15.5, 0, () => {
      box(0, -.4, 0, 7.6, 2, 7.6, 'plinth')
      box(0, 4.8, 0, 7.4, 8.4, 7.4, 'salmon')
      box(0, 9.3, 0, 7.6, .8, 7.6, 'trim')
      box(0, 9.79, 0, 8.2, .18, 8.2, 'tin')
      box(0, 10.45, 0, 7.3, 1.2, 7.3, 'trim')
      box(0, 15.5, 0, 7, 8.9, 7, 'trim')
      box(0, 19.94, 0, 7.5, .1, 7.5, 'trim')
      box(0, 20.07, 0, 7.8, .16, 7.8, 'tin')
      box(0, 20.7, 0, 6.5, 1.1, 6.5, 'salmon')
      for (const bearing of [-Math.PI / 2, 0, Math.PI / 2]) {
        face(Math.sin(bearing) * 3.7, 0, Math.cos(bearing) * 3.7, bearing, () => {
          boards(0, 1, 8.9, 7.4)
          board(0, .6, 7.4, .3, .1)
          for (const side of [-1, 1]) board(side * 3.4, .6, .75, 8.4, .12)
          slots(7.9, .46, .95)
          const crest = bearing ? 1.2 : 1.85, top = bearing ? 7.05 : 7.4
          board(0, top, 2 * crest, .16, .3)
          for (let x = .14 - crest; x < crest; x += .24) box(x, top + .18, .12, .16, .16, .12, 'trim', Math.PI / 4)
          if (bearing) window(0, 4.3, 2, 2.6)
          else {
            board(0, .6, 3.5, 6.8, .1)
            for (const side of [-1, 1]) board(side * 1.45, 1.5, .16, 5.7, .13, 'salmon')
            board(0, 6.95, 2.5, .2, .13, 'salmon')
            doors(2.3, .65, 3.1)
            pointed(0, 4.35, 2.35, 2.4, .16, 'window')
            bars(0, 4.35, 2.35, 1.75, 7, 5, .17)
            for (const side of [-1, 1]) parts.sconce(side * 1.75, 2.9, .24)
            steps(0, 4, .6, -.6, .4)
          }
        })
      }
      for (const bearing of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
        face(0, 0, 0, bearing, () => face(0, 0, 3.5, 0, () => {
          // Red boarding shows between the stiles, over a row of framed squares.
          for (const [x, w, squares] of [[-2.07, 1.07, 2], [0, 2.3, 4], [2.07, 1.07, 2]]) {
            board(x, 12.3, w, 7, .06, 'salmon')
            board(x, 11.2, w, .85, .06, 'salmon')
            for (let y = 12.6; y < 18.7; y += .33) box(x, y, .06, w, .03, .05, 'salmonLine')
            for (let i = 0; i < squares; i++) {
              const u = x + (i + .5 - squares / 2) * .52
              board(u, 11.34, .42, .57, .11)
              board(u, 11.45, .2, .35, .15, 'salmon')
            }
            for (let u = x - w / 2 + .13; u < x + w / 2; u += .26) {
              box(u, 19.05, .08, .13, .5, .1, 'trim')
              box(u, 18.86, .08, .15, .15, .1, 'trim', Math.PI / 4)
            }
          }
          board(0, 12.2, 2.75, 3.75, .14)
          board(0, 12.35, 2.1, 3.35, .18, 'door')
          board(0, 12.35, .05, 3.35, .22)
          outline([[-1.6, 15.95], [1.6, 15.95], [1.6, 16.15], [0, 17.05], [-1.6, 16.15]], .24, 'trim')
          outline([[-1.05, 16.12], [1.05, 16.12], [0, 16.7]], .28, 'salmon')
          board(0, 15.85, 3.1, .16, .28)
          board(0, 18, .95, 1.35, .14)
          board(0, 17.94, 1.15, .14, .22)
          for (const x of [-.19, .19]) board(x, 18.12, .24, 1.2, .19, 'darkWindow')
          // Arched balustrade, set back with the spire.
          face(0, 0, -.25, 0, () => {
            board(0, 21, 6.5, .22, .12)
            for (let x = -2.7; x < 2.8; x += .36) board(x, 20.45, .14, .6, .12)
          })
        }))
      }
      for (const x of [-3.15, 3.15]) for (const z of [-3.15, 3.15]) {
        box(x, 21.4, z, .8, 2.5, .8, 'salmon')
        box(x, 21.45, z, .9, .1, .9, 'trim')
        frustum(x, 22.6, z, 1, .4, 1, .3, .3, 'trim')
        frustum(x, 22.9, z, .36, 1.8, .36, .14, .14, 'spike')
        box(x, 24.6, z, .3, .12, .3, 'spike')
        for (const bearing of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) face(x, 0, z, bearing, () => {
          outline([[-.2, 21.65], [.2, 21.65], [.2, 22.3], [0, 22.6], [-.2, 22.3]], .44, 'trim')
          outline([[-.09, 21.75], [.09, 21.75], [.09, 22.25], [0, 22.42], [-.09, 22.25]], .48, 'salmon')
          outline([[-.17, 20.9], [.17, 20.9], [.17, 21.25], [-.17, 21.25]], .44, 'trim')
        })
      }
      frustum(0, 21.2, 0, 6.6, 1.2, 6.6, 4, 4, 'tin')
      frustum(0, 22.35, 0, 4.3, 2.85, 4.3, 1.86, 1.86, 'tin')
      frustum(0, 25.15, 0, 2.05, 2.35, 2.05, .2, .2, 'tin')
      for (const [y, w] of [[22.36, 4.42], [25.16, 2.17]]) box(0, y, 0, w, .1, w, 'tinSeam')
      // Gilded cross on its scrolled foot, with trefoil ends and orbs.
      box(0, 29.2, 0, .24, 3.6, .24, 'gold')
      box(0, 27.55, 0, .62, .42, .62, 'gold')
      box(0, 27.95, 0, .72, .5, .3, 'gold')
      box(0, 28.35, 0, .46, .4, .3, 'gold')
      box(0, 30, 0, 1.56, .24, .24, 'gold')
      box(0, 30, 0, .42, .42, .42, 'gold', Math.PI / 4)
      for (const [x, y] of [[-.72, 30], [.72, 30], [0, 30.88]]) box(x, y, 0, .4, .4, .3, 'gold', Math.PI / 4)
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
    // Memorial stones follow the slope between the old and new churches, and east/south of the tower.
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
    // Wrought-iron ridge cross finials at both gable peaks.
    for (const end of [-8.95, 8.95]) {
      box(end, 13.05, 0, .06, .95, .06, 'iron')
      box(end, 13.28, 0, .06, .06, .48, 'iron')
    }
    for (const side of [-1, 1]) {
      face(0, 0, side * 6.055, side < 0 ? Math.PI : 0, () => {
        for (let x = -8.65; x <= 8.65; x += .31) box(x, 2.5, .012, .04, 4.5, .041, 'oldLine')
        // Corner boards tie the vertical siding into the steep shingle eaves.
        for (const u of [-8.72, 8.72]) box(u, 2.54, .06, .24, 4.55, .12, 'oldRed')
        for (const x of side < 0 ? [1.1, 5.9] : [1.3, 5.9]) {
          archedWindow(parts, x, 1.25, .024, 0, 1.39, 2.52)
        }
        // Small gabled south entrance with semicircular radial fanlight, matching vanha-from-sw.png.
        if (side > 0) {
          face(-1.85, 0, .05, 0, () => {
            box(0, 1.65, .36, 2.25, 2.95, .74, 'oldRed')
            roof(parts, 0, 3.12, .45, 2.65, 1.05, 1.42, 'shingle', 'oldRed', 'cream', 'shingleSeam')
            box(0, 1.56, .74, 1.68, 2.52, .12, 'cream')
            box(0, 1.55, .82, 1.48, 2.38, .08, 'oldDoor')
            box(0, 1.55, .87, .05, 2.38, .05, 'cream')
            outline([[-.78, 2.86], [.78, 2.86], [.68, 3.26], [.4, 3.52], [0, 3.64], [-.4, 3.52], [-.68, 3.26]], .82, 'cream')
            outline([[-.66, 2.94], [.66, 2.94], [.52, 3.24], [.26, 3.44], [-.26, 3.44], [-.52, 3.24]], .85, 'oldRed')
            for (const u of [-.38, 0, .38]) box(u, 3.16, .89, .06, .5, .04, 'cream', -u)
            box(.52, 1.52, .88, .1, .06, .08, 'iron')
            parts.sconce(1.22, 2.48, .22)
            box(0, .24, 1.02, 2.05, .26, .62, 'granite')
            box(0, .08, 1.38, 2.25, .18, .54, 'granite')
          })
        }
      })
      face(side * 8.82, 0, 0, side * Math.PI / 2, () => {
        for (let x = -5.95; x < 6; x += .31) box(x, 2.5, .012, .04, 4.5, .041, 'oldLine')
        archedWindow(parts, 0, 1.13, .025, 0, 1.45, 2.65)
      })
    }
    face(4.44, 0, -6.60, Math.PI, () => {
      box(0, -.22, 1.01, 5.15, 1.1, 3.1, 'granite')
      box(0, 1.85, 1.01, 4.95, 3.45, 2.90, 'oldRed')
      for (let x = -2.35; x <= 2.35; x += .31) box(x, 1.85, 2.47, .04, 3.42, .04, 'oldLine')
      for (const side of [-1, 1]) {
        for (let z = -.35; z <= 2.35; z += .31) box(side * 2.48, 1.85, z, .04, 3.42, .04, 'oldLine')
        box(side * 2.46, 1.85, 2.46, .18, 3.48, .18, 'cream')
      }
      box(0, 3.55, 2.47, 5.12, .16, .12, 'cream')
      roof(parts, 0, 3.62, 1.12, 5.52, 3.47, 2.66, 'shingle', 'oldRed', 'cream', 'shingleSeam')
      for (let x = -2.2; x <= 2.2; x += .31) {
        const h = Math.max(0, 2.55 * (1 - Math.abs(x) / 2.65))
        if (h > .2) box(x, 3.62 + h / 2, 2.47, .04, h, .04, 'oldLine')
      }
      box(0, 1.65, 2.50, 1.83, 2.7, .14, 'cream')
      box(0, 1.63, 2.60, 1.64, 2.55, .10, 'oldDoor')
      box(0, 1.63, 2.66, .045, 2.55, .04, 'cream')
      outline([[-.89, 3.04], [.89, 3.04], [.76, 3.49], [.45, 3.77], [0, 3.88], [-.45, 3.77], [-.76, 3.49]], 2.59, 'cream')
      outline([[-.77, 3.14], [.77, 3.14], [.60, 3.48], [.30, 3.70], [-.30, 3.70], [-.60, 3.48]], 2.62, 'oldRed')
      for (const x of [-.43, 0, .43]) box(x, 3.38, 2.67, .065, .57, .045, 'cream', -x)
      box(.59, 1.62, 2.68, .10, .069, .08, 'iron')
      parts.sconce(-1.32, 2.45, 2.64)
      box(0, .25, 2.80, 2.18, .25, .58, 'granite')
      box(0, .11, 3.10, 2.35, .18, .48, 'granite')
    })
  })
}

// Granite gate pillars, open wrought-iron leaves and low fieldstone churchyard wall wings flanking road[52] (x ≈ 770.5).
// Additional un-inscribed granite memorial stones occupy the south-east lawn near the tower (matching south-front.png).
function churchyard(scene: T.Scene) {
  building(scene, 770.5, 68.8, .08, parts => {
    const { box, ground } = parts
    // Gate pillars leaving a clear 7.2 m driveway opening centred on road[52].
    for (const side of [-1, 1]) {
      const px = side * 4.2, y = ground(px, 0)
      box(px, y + .25, 0, .92, 1.85, .92, 'granite')
      box(px, y + 1.24, 0, 1.08, .16, 1.08, 'stoneCap')
      box(px, y + 1.54, 0, .36, .42, .36, 'lamp')
      box(px, y + 1.82, 0, .54, .1, .54, 'iron')
      for (const a of [-.18, .18]) for (const b of [-.18, .18]) box(px + a, y + 1.54, b, .04, .44, .04, 'iron')
      // Open wrought-iron gate leaf swung inward along the churchyard side.
      const gx = side * 3.85, gy = ground(gx, 1.2)
      box(gx, gy + .65, 1.25, .06, 1.15, 2.1, 'iron')
      for (const ry of [.18, .66, 1.12]) box(gx, gy + ry, 1.25, .1, .06, 2.2, 'iron')
      // Low stacked fieldstone wall wing extending outward from the pillar.
      const len = side < 0 ? 13 : 11
      for (let i = 0; i < len; i++) {
        const wx = side * (5.1 + i), wy = ground(wx, 0)
        box(wx, wy + .05, 0, 1.04, 1.15, .64, 'fieldstone')
        box(wx, wy + .68, 0, 1.08, .14, .74, 'stoneCap')
        // Occasional boulder variation along the wall face.
        if (i % 3 === 0) box(wx + .12, wy + .28, .08, .48, .36, .66, 'granite')
      }
      const endX = side * (4.6 + len + .4), endY = ground(endX, 0)
      box(endX, endY + .15, 0, .82, 1.38, .82, 'granite')
      box(endX, endY + .9, 0, .96, .14, .96, 'stoneCap')
    }
    // Un-inscribed granite memorial stones on the south-east lawn by the tower.
    for (let row = 0; row < 3; row++) {
      for (let i = 0; i < 6; i++) {
        const u = -22 + i * 3.8 + (row % 2) * 1.1, v = 88 + row * 5.2
        const y = ground(u, v)
        box(u, y, v, .92, .32, .42, 'granite')
        box(u, y + .48, v, .72, .74, .2, i % 2 ? 'slate' : 'fieldstone')
        box(u, y + .56, v + .11, .03, .3, .02, 'bronze')
        box(u, y + .62, v + .11, .19, .03, .02, 'bronze')
      }
    }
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
  churchyard(scene)
}
