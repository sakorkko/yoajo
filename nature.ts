import {altitude} from './elevation.js'
import {later} from './nearby.js'
import {bounds, cutout} from './stage.js'
import {addHedges} from './hedges.js'
import {inTreeData, type Tree, type TreeKind} from './trees.js'
import * as THREE from 'three/webgpu'
import {abs,attribute,float,materialColor,mix,mx_noise_float,normalWorldGeometry,positionLocal,positionWorld,sin,smoothstep,time,uv,varying,vec3,vec4} from 'three/tsl'
import {frost,snow,turning,white} from './season.js'
import {gust,lean,wet,wind} from './weather.js'

const tau = Math.PI * 2

type Spec = {
  h: number
  r: number
  near: number
  dist: number
  foliage: 0 | 1
  bark: -1 | 0 | 1
  trunkH: number
  trunkR: number
  tint: readonly [number, number, number]
  /** How far a storm holds its top over, as a part of its height. */
  sway: number
}

const specs: Record<TreeKind, Spec> = {
  spruce: { h: 13.0, r: 2.9, near: 78, dist: 24, foliage: 0, bark: 0, trunkH: .94, trunkR: .015, tint: [.72, .96, 1.08], sway: .03 },
  pine:   { h: 15.0, r: 3.4, near: 72, dist: 22, foliage: 0, bark: 0, trunkH: .94, trunkR: .015, tint: [.84, 1.00, .94], sway: .05 },
  birch:  { h: 12.0, r: 2.8, near: 76, dist: 24, foliage: 1, bark: 1, trunkH: .90, trunkR: .0095, tint: [1.12, 1.08, .72], sway: .12 },
  leafy:  { h: 10.0, r: 3.1, near: 80, dist: 24, foliage: 1, bark: 0, trunkH: .78, trunkR: .014, tint: [.96, 1.05, .76], sway: .085 },
  willow: { h: 5.5,  r: 2.5, near: 104, dist: 32, foliage: 1, bark: 0, trunkH: .50, trunkR: .016, tint: [.92, 1.06, .88], sway: .11 },
  bush:   { h: 2.0,  r: 1.2, near: 44, dist: 16, foliage: 1, bark: -1, trunkH: 0, trunkR: 0, tint: [.92, 1.04, .74], sway: .09 },
}

function randomSource(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

function hash01(x: number, z: number) {
  return Math.abs(Math.sin(x * 12.9898 + z * 78.233) * 43758.5453) % 1
}

// Each whorl carries textured leaf or needle cards pitched independently around the trunk.
function crown(random: () => number, kind: TreeKind, distant: boolean) {
  const { h: height, r: radius, near, dist, tint: [cr, cg, cb] } = specs[kind]
  const count = distant ? dist : near
  const pos: number[] = [], uv: number[] = [], colors: number[] = [], indices: number[] = []
  const start = kind === 'pine' ? .54 : kind === 'birch' ? .36 : kind === 'leafy' ? .30 : kind === 'willow' ? .16 : kind === 'bush' ? .04 : .14
  for (let b = 0; b < count; b++) {
    const t = b / count
    const a = b * 2.39996 + random() * .6
    const y = height * (start + (.97 - start) * t)
    let profile: number
    if (kind === 'spruce') profile = 1 - t * .92
    else if (kind === 'pine') profile = Math.sqrt(1 - t * .92)
    else if (kind === 'birch') profile = (.38 + .68 * Math.sin(t * Math.PI * .88 + .20)) * Math.pow(1 - t * .86, .42)
    else if (kind === 'leafy') profile = .36 + .74 * Math.sin(t * Math.PI * .88 + .16)
    else if (kind === 'willow') profile = .28 + .82 * Math.sin(t * Math.PI * .92 + .12)
    else profile = .30 + .80 * Math.sin(t * Math.PI * .90 + .12)
    const r = radius * profile * (.72 + random() * .44)
    let up: number
    if (kind === 'birch') up = r * (.08 + random() * .34 - .22 * (1 - t) + t ** 4 * .45)
    else if (kind === 'leafy') up = r * (.14 + random() * .42 + t ** 3 * .4)
    else if (kind === 'willow') up = r * (-.18 + random() * .42 + (t - .45) * .44)
    else if (kind === 'bush') up = r * (.04 + random() * .40)
    else up = r * (-.38 + random() * .48 + t ** 4)
    const bank = random() * 2.9 - 1.45
    const dx = Math.cos(a), dz = Math.sin(a)
    const cardScale = kind === 'birch' ? (distant ? .78 : .52)
      : kind === 'willow' ? (distant ? .98 : .74)
      : kind === 'bush' ? (distant ? .98 : .74)
      : (distant ? .92 : .60)
    const size = r * cardScale
    const light = (.44 + .56 * t) * (.78 + .44 * random())
    const i = pos.length / 3
    for (const v of [0, 1]) for (const u of [-1, 1]) {
      const w = size * u * (v ? 1 : .58)
      pos.push(dx * r * v - dz * w * Math.cos(bank), y + up * v + w * Math.sin(bank), dz * r * v + dx * w * Math.cos(bank))
      uv.push((u + 1) / 2, v)
      const l = light * (v ? 1.42 : .62)
      colors.push(l * cr, l * cg, l * cb)
    }
    indices.push(i, i + 1, i + 2, i + 1, i + 3, i + 2)
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

type Placement = { x: number; z: number; sx: number; sy: number; h: number; yaw: number; shade: number; kind: TreeKind; near: boolean }

// Draw the real trees from Forest Centre CHM + surveys (placement.ts), with a random woodland rim beyond data bounds.
export async function addNature(scene: THREE.Scene, trees: Tree[], wooded: (p: { x: number; z: number }) => boolean, sunward: THREE.Vector3) {
  const [fir, leaf, pineBark, birchBark] = await Promise.all(['pine', 'aspen', 'pine-bark', 'birch-bark'].map(async name => {
    const map = await new THREE.TextureLoader().loadAsync('./' + name + '.avif')
    map.colorSpace = THREE.SRGBColorSpace
    map.wrapT = THREE.RepeatWrapping
    return map
  }))
  const foliage = [fir, leaf].map(map => new THREE.MeshLambertNodeMaterial({
    map, side: THREE.DoubleSide, vertexColors: true, alphaTest: .44, ...cutout,
  }))
  // In winter snow lies in clumps on the needles, most on cards that face up; the leaves are gone, leaving a thin
  // frosted tangle of twigs.
  const flat = smoothstep(.15, .75, abs(normalWorldGeometry.y)), clumps = mx_noise_float(positionWorld.mul(1.7))
  frost(foliage[0], flat.mul(.6).add(clumps.mul(.35)).add(.1).clamp(), white.mul(.9))
  frost(foliage[1], float(.92), mix(vec3(.17, .15, .14), white, flat.mul(.5).add(.25)))
  pineBark.repeat.y = 5
  birchBark.repeat.y = 5
  const bark = [
    new THREE.MeshLambertNodeMaterial({ map: pineBark }),
    new THREE.MeshLambertNodeMaterial({ map: birchBark, color: 0xf4f6f8 }),
  ]
  // Four lengths of trunk, so that it bends with its crown.
  const trunk = (sides: number) => new THREE.CylinderGeometry(.026, .21, 1, sides, 4, true).translate(0, .5, 0)
  const nearTrunk = trunk(7), distTrunk = trunk(5)
  // `root` is where a tree stands and how readily it bends. Trunk and crown have the same one, so they bend alike.
  const root = attribute<'vec4'>('root', 'vec4'), up = positionLocal.y.sub(root.y).max(0)
  const bend = lean(root.xyz, up, up.mul(up).mul(root.w), 1.25)
  for (const m of bark) m.positionNode = positionLocal.add(bend)
  // Every branch works by itself from the trunk outwards. Leaves stream downwind and flutter, needles hardly stir.
  const g = gust(root.xyz), blow = wind.mul(wind).mul(g.mul(.75).add(.25)), out = uv().y
  const own = positionLocal.x.mul(2.1).add(positionLocal.y.mul(1.3)).add(positionLocal.z.mul(1.7))
  const branch = sin(time.mul(2.9).add(own.mul(.6))), flutter = sin(time.mul(10.5).add(own.mul(3.1)))
  const ragged = (stream: number, heave: number, shiver: number) => positionLocal.add(bend).add(vec3(
    blow.mul(branch.mul(.35).add(.65)).mul(stream), blow.mul(branch).mul(heave).add(blow.sqrt().mul(flutter).mul(shiver)), blow.mul(flutter.add(branch)).mul(heave * .4)).mul(out))
  foliage[0].positionNode = ragged(.1, .07, .008)
  foliage[1].positionNode = ragged(.42, .17, .045)
  // Rain darkens the leaves, and those that lie flat shine with it. A gust turns up their pale undersides.
  const soaked = mix(float(1), flat.mul(flat).mul(.55).add(.7), wet)
  foliage[0].colorNode = materialColor.mul(vec4(vec3(soaked), 1))
  // The leaves come and go in tufts, each tree in its own time, and are yellow before they fall.
  const when = root.x.mul(.37).add(root.z.mul(.73)).fract(), bare = varying(snow.mul(1.5).sub(when.mul(.5)).clamp())
  foliage[1].opacityNode = smoothstep(-.05, .2, mx_noise_float(positionWorld.mul(2.3)).add(bare.oneMinus().mul(1.3)))
  const yellow = mix(vec3(1), vec3(2.1, 1.25, .5), varying(turning.mul(when.mul(.5).add(.5))))
  foliage[1].colorNode = materialColor.mul(vec4(mix(vec3(1), vec3(1.3, 1.32, 1.5), varying(blow.mul(flutter.mul(.5).add(.5)).mul(out))).mul(soaked).mul(yellow), 1))
  // Instances of a shared shape, each with its root.
  const rooted = (shape: THREE.BufferGeometry, placements: Placement[], ground: Map<Placement, number>) => {
    const geo = new THREE.BufferGeometry()
    geo.attributes = { ...shape.attributes, root: new THREE.InstancedBufferAttribute(new Float32Array(placements.flatMap(p => [p.x, ground.get(p)!, p.z, specs[p.kind].sway * (.8 + .4 * hash01(p.z, p.x)) / p.h])), 4) }
    geo.index = shape.index
    if (!shape.boundingSphere) shape.computeBoundingSphere()
    geo.boundingSphere = shape.boundingSphere
    return geo
  }

  const random = randomSource(81413)
  const models: Record<string, THREE.BufferGeometry> = {}
  for (const kind of Object.keys(specs) as TreeKind[]) {
    models[kind] = crown(random, kind, false)
    models['d_' + kind] = crown(random, kind, true)
  }

  const woodland = new THREE.Group()
  woodland.name = 'Tervola woodland and verges'
  woodland.matrixAutoUpdate = false
  scene.add(woodland)

  const sectionSize = 220, rimStep = 140
  const sections = new Map<number, Placement[]>()
  const addToSection = (p: Placement) => {
    const key = Math.floor((p.x + 600) / sectionSize) * 1024 + Math.floor((p.z + 1800) / sectionSize)
    let list = sections.get(key)
    if (!list) sections.set(key, list = [])
    list.push(p)
  }

  // 1. Place all real trees from compiled Forest Centre + survey data.
  for (const { x, z, h, r, kind, near } of trees) {
    const spec = specs[kind]
    const sy = h / spec.h
    const sx = THREE.MathUtils.clamp(r / spec.r, sy * .65, sy * 1.65)
    const u = hash01(x, z)
    addToSection({ x, z, sx, sy, h, yaw: u * tau, shade: .78 + ((u * 7) % 1) * .28, kind, near })
  }

  // 2. Random woodland, where the aerial shows any, outside the CHM coverage.
  for (let gx = bounds.x; gx < bounds.x + bounds.w; gx += rimStep) for (let gz = bounds.z; gz < bounds.z + bounds.h; gz += rimStep) {
    // Skip sections wholly inside the real-tree coverage box.
    if (inTreeData(gx, gz) && inTreeData(gx + rimStep, gz) && inTreeData(gx, gz + rimStep) && inTreeData(gx + rimStep, gz + rimStep)) continue
    for (let i = 0; i < 110; i++) {
      const x = gx + random() * rimStep, z = gz + random() * rimStep
      if (inTreeData(x, z) || !wooded({ x, z })) continue
      const u = random()
      const kind: TreeKind = u < .43 ? 'spruce' : u < .86 ? 'birch' : 'pine'
      const spec = specs[kind]
      const h = (9 + random() * 10) * (kind === 'pine' ? 1.08 : 1)
      const sy = h / spec.h
      const sx = sy * (.82 + random() * .38)
      addToSection({ x, z, sx, sy, h, yaw: random() * tau, shade: .74 + random() * .30, kind, near: false })
    }
  }

  // 3. Emit per-section InstancedMeshes for camera frustum culling, merging trunks by bark type, once the camera comes near.
  const transform = new THREE.Object3D()
  const tint = new THREE.Color()
  function* plant(list: Placement[]) {
    const meshes: THREE.Mesh[] = [], ground = new Map<Placement, number>()
    for (const [i, p] of list.entries()) {
      ground.set(p, altitude(p.x, p.z) - (p.kind === 'bush' ? .82 : .86))
      if (i % 100 === 99) yield
    }
    const crowns = new Map<string, Placement[]>()
    const stems: [Placement[], Placement[], Placement[], Placement[]] = [[], [], [], []] // near dark, near birch, dist dark, dist birch
    for (const p of list) {
      const key = (p.near ? '' : 'd_') + p.kind
      let arr = crowns.get(key)
      if (!arr) crowns.set(key, arr = [])
      arr.push(p)
      const barkIdx = specs[p.kind].bark
      if (barkIdx >= 0) stems[(p.near ? 0 : 2) + barkIdx].push(p)
    }

    for (const [key, placements] of crowns) {
      const near = !key.startsWith('d_')
      const kind = (near ? key : key.slice(2)) as TreeKind
      const mesh = new THREE.InstancedMesh(rooted(models[key], placements, ground), foliage[specs[kind].foliage], placements.length)
      mesh.castShadow = near && kind !== 'bush'
      mesh.receiveShadow = near
      for (let i = 0; i < placements.length; i++) {
        const p = placements[i]
        transform.position.set(p.x, ground.get(p)!, p.z)
        transform.rotation.set(0, p.yaw, 0)
        transform.scale.set(p.sx, p.sy, p.sx)
        transform.updateMatrix()
        mesh.setMatrixAt(i, transform.matrix)
        mesh.setColorAt(i, tint.setRGB(p.shade * 1.02, p.shade, p.shade * .92))
      }
      mesh.computeBoundingSphere()
      meshes.push(mesh)
      yield
    }

    for (let s = 0; s < 4; s++) {
      const placements = stems[s]
      if (!placements.length) continue
      const near = s < 2
      const barkIdx = s & 1
      const mesh = new THREE.InstancedMesh(rooted(near ? nearTrunk : distTrunk, placements, ground), bark[barkIdx], placements.length)
      mesh.castShadow = near
      mesh.receiveShadow = near
      for (let i = 0; i < placements.length; i++) {
        const p = placements[i]
        const spec = specs[p.kind]
        const r = THREE.MathUtils.clamp(p.h * spec.trunkR, barkIdx ? .05 : .07, barkIdx ? .16 : .28) / .21
        transform.position.set(p.x, ground.get(p)!, p.z)
        transform.rotation.set(0, p.yaw, 0)
        transform.scale.set(r, p.h * spec.trunkH, r)
        transform.updateMatrix()
        mesh.setMatrixAt(i, transform.matrix)
      }
      mesh.computeBoundingSphere()
      meshes.push(mesh)
      yield
    }
    return meshes
  }
  // The most varied section first, for `later`.
  const varied = [...sections.values()].map(list => ({ list, kinds: new Set(list.map(p => p.kind + p.near)).size })).sort((a, b) => b.kinds - a.kinds)
  const middle = (at: number, from: number) => (Math.floor((at - from) / sectionSize) + .5) * sectionSize + from
  later(varied.map(({ list }) => ({ x: middle(list[0].x, -600), z: middle(list[0].z, -1800), r: sectionSize * .75, parent: woodland, build: () => plant(list) })))

  addHedges(woodland, sunward)
}

/* Adapted foliage and bark textures from EZ Tree
MIT License

Copyright (c) 2024 Daniel Greenheck

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
