import {obstacle, region} from './surfaces.js'
import {altitude} from './elevation.js'
import {hedges, inTreeData, loadTrees, type TreeKind} from './trees.js'
import * as THREE from 'three/webgpu'
import {abs,float,mix,mx_noise_float,normalWorldGeometry,positionWorld,smoothstep,vec3} from 'three/tsl'
import {frost,snow,white} from './season.js'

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
}

const specs: Record<TreeKind, Spec> = {
  spruce: { h: 13.0, r: 2.9, near: 78, dist: 24, foliage: 0, bark: 0, trunkH: .94, trunkR: .015, tint: [.72, .96, 1.08] },
  pine:   { h: 15.0, r: 3.4, near: 72, dist: 22, foliage: 0, bark: 0, trunkH: .94, trunkR: .015, tint: [.84, 1.00, .94] },
  birch:  { h: 12.0, r: 2.8, near: 76, dist: 24, foliage: 1, bark: 1, trunkH: .90, trunkR: .0095, tint: [1.12, 1.08, .72] },
  leafy:  { h: 10.0, r: 3.1, near: 80, dist: 24, foliage: 1, bark: 0, trunkH: .78, trunkR: .014, tint: [.96, 1.05, .76] },
  willow: { h: 5.5,  r: 2.5, near: 104, dist: 32, foliage: 1, bark: 0, trunkH: .50, trunkR: .016, tint: [.92, 1.06, .88] },
  bush:   { h: 2.0,  r: 1.2, near: 44, dist: 16, foliage: 1, bark: -1, trunkH: 0, trunkR: 0, tint: [.92, 1.04, .74] },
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

// Build shingled foliage cards along surveyed hedge centrelines, reusing the tree foliage materials.
function addHedges(woodland: THREE.Group, foliage: THREE.MeshLambertNodeMaterial[], random: () => number) {
  if (!hedges.length) return
  const buckets = [0, 1].map(() => ({ pos: [] as number[], uv: [] as number[], col: [] as number[], idx: [] as number[] }))
  const pushCard = (
    b: { pos: number[], uv: number[], col: number[], idx: number[] },
    cx: number, cy: number, cz: number,
    ux: number, uy: number, uz: number,
    vx: number, vy: number, vz: number,
    c0: readonly [number, number, number], c1: readonly [number, number, number],
  ) => {
    const i = b.pos.length / 3
    for (const tv of [0, 1]) for (const tu of [-1, 1]) {
      b.pos.push(cx + ux * tu + vx * tv, cy + uy * tu + vy * tv, cz + uz * tu + vz * tv)
      b.uv.push((tu + 1) / 2, tv)
      const [r, g, bl] = tv ? c1 : c0
      b.col.push(r, g, bl)
    }
    b.idx.push(i, i + 1, i + 2, i + 1, i + 3, i + 2)
  }

  for (const [kind, height, width, coords] of hedges) {
    const b = buckets[kind]
    const [tr, tg, tb] = kind === 0 ? [.68, .94, 1.04] : [.92, 1.04, .74]
    const hw = width * .5
    const layers = Math.max(2, Math.round(height / .55))
    for (let k = 2; k < coords.length; k += 2) {
      const x0 = coords[k - 2], z0 = coords[k - 1], x1 = coords[k], z1 = coords[k + 1]
      const dx = x1 - x0, dz = z1 - z0, len = Math.hypot(dx, dz)
      if (len < .2) continue
      const tx = dx / len, tz = dz / len, nx = -tz, nz = tx
      const steps = Math.max(1, Math.ceil(len / .55))
      const stepLen = len / steps
      // Inner dark spine so headlights cannot see empty air straight through the hedge.
      const yA = altitude(x0, z0) - .84, yB = altitude(x1, z1) - .84
      const midY = (yA + yB) * .5
      const dark: [number, number, number] = [.34 * tr, .34 * tg, .34 * tb]
      const spineTop: [number, number, number] = [.62 * tr, .62 * tg, .62 * tb]
      pushCard(b, (x0 + x1) * .5, midY, (z0 + z1) * .5, tx * len * .5, (yB - yA) * .5, tz * len * .5, 0, height * .92, 0, dark, spineTop)
      for (let s = 0; s <= steps; s++) {
        const f = s / steps
        const sx = x0 + dx * f, sz = z0 + dz * f
        const gy = altitude(sx, sz) - .84
        for (const side of [-1, 1]) {
          for (let ly = 0; ly < layers; ly++) {
            const frac = (ly + .3 + random() * .4) / layers
            const py = gy + height * Math.min(.92, frac)
            const jit = (random() - .5) * .16
            const cw = stepLen * (.68 + random() * .28)
            const ch = (height / layers) * (.92 + random() * .35)
            const out = hw * (.78 + random() * .32) * side
            const l = (.52 + .52 * frac) * (.82 + .34 * random())
            const c0: [number, number, number] = [l * .72 * tr, l * .72 * tg, l * .72 * tb]
            const c1: [number, number, number] = [l * 1.25 * tr, l * 1.25 * tg, l * 1.25 * tb]
            pushCard(
              b,
              sx + nx * out + tx * jit, py - ch * .35, sz + nz * out + tz * jit,
              tx * cw + nx * side * .12, (random() - .5) * .14, tz * cw + nz * side * .12,
              nx * side * .18, ch, nz * side * .18,
              c0, c1,
            )
          }
        }
        // Top foliage cards bridging the hedge crown.
        const l = (.88 + .32 * random())
        const c0: [number, number, number] = [l * .85 * tr, l * .85 * tg, l * .85 * tb]
        const c1: [number, number, number] = [l * 1.30 * tr, l * 1.30 * tg, l * 1.30 * tb]
        const tilt = (random() - .5) * .25
        pushCard(
          b,
          sx - nx * hw * .7, gy + height * (.88 + random() * .1), sz - nz * hw * .7,
          tx * stepLen * .75, tilt, tz * stepLen * .75,
          nx * width * .75, .14 + random() * .14, nz * width * .75,
          c0, c1,
        )
      }
      // End clusters at start and end of polyline.
      for (const end of [0, 1]) {
        if ((end === 0 && k > 2) || (end === 1 && k + 2 < coords.length)) continue
        const ex = end ? x1 : x0, ez = end ? z1 : z0, dir = end ? 1 : -1
        const gy = altitude(ex, ez) - .84
        for (let ly = 0; ly < layers; ly++) {
          const frac = (ly + .35) / layers
          const ch = (height / layers) * 1.05
          const l = (.58 + .46 * frac) * (.85 + .25 * random())
          pushCard(
            b, ex - tx * dir * .08, gy + height * Math.min(.88, frac) - ch * .35, ez - tz * dir * .08,
            nx * hw * .85, (random() - .5) * .12, nz * hw * .85,
            tx * dir * .22, ch, tz * dir * .22,
            [l * .72 * tr, l * .72 * tg, l * .72 * tb], [l * 1.20 * tr, l * 1.20 * tg, l * 1.20 * tb],
          )
        }
      }
    }
  }

  for (const kind of [0, 1] as const) {
    const b = buckets[kind]
    if (!b.pos.length) continue
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3))
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2))
    geo.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3))
    geo.setIndex(b.idx)
    geo.computeVertexNormals()
    const mesh = new THREE.Mesh(geo, foliage[kind])
    mesh.castShadow = true
    mesh.receiveShadow = true
    mesh.matrixAutoUpdate = false
    woodland.add(mesh)
  }
}

type Placement = { x: number; y: number; z: number; sx: number; sy: number; h: number; yaw: number; shade: number; kind: TreeKind; near: boolean }

// Build real trees from Forest Centre CHM + surveys, with a random woodland rim beyond data bounds.
export async function addNature(scene: THREE.Scene, wooded: (p: { x: number; z: number }) => boolean) {
  const [fir, leaf, pineBark, birchBark] = await Promise.all(['pine', 'aspen', 'pine-bark', 'birch-bark'].map(async name => {
    const map = await new THREE.TextureLoader().loadAsync('./' + name + '.webp')
    map.colorSpace = THREE.SRGBColorSpace
    map.wrapT = THREE.RepeatWrapping
    return map
  }))
  const foliage = [fir, leaf].map(map => new THREE.MeshLambertNodeMaterial({
    map, side: THREE.DoubleSide, vertexColors: true, alphaTest: .44, alphaToCoverage: true,
  }))
  // In winter snow lies in clumps on the needles, most on cards that face up; the leaves are gone, leaving a thin
  // frosted tangle of twigs.
  const flat = smoothstep(.15, .75, abs(normalWorldGeometry.y)), clumps = mx_noise_float(positionWorld.mul(1.7))
  frost(foliage[0], flat.mul(.6).add(clumps.mul(.35)).add(.1).clamp(), white.mul(.9))
  foliage[1].opacityNode = mix(float(1), smoothstep(-.05, .2, mx_noise_float(positionWorld.mul(2.3))), snow)
  frost(foliage[1], float(.92), mix(vec3(.17, .15, .14), white, flat.mul(.5).add(.25)))
  pineBark.repeat.y = 5
  birchBark.repeat.y = 5
  const bark = [
    new THREE.MeshLambertMaterial({ map: pineBark }),
    new THREE.MeshLambertMaterial({ map: birchBark, color: 0xf4f6f8 }),
  ]
  const nearTrunk = new THREE.CylinderGeometry(.026, .21, 1, 7, 1, true).translate(0, .5, 0)
  const distTrunk = new THREE.CylinderGeometry(.026, .21, 1, 5, 1, true).translate(0, .5, 0)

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

  const inRegion = (x: number, z: number) =>
    x >= region.x && x < region.x + region.w && z >= region.z && z < region.z + region.h

  // 1. Place all real trees from compiled Forest Centre + survey data.
  for (const { x, z, h, r, kind, near } of loadTrees()) {
    const spec = specs[kind]
    const sy = h / spec.h
    const sx = THREE.MathUtils.clamp(r / spec.r, sy * .65, sy * 1.65)
    const u = hash01(x, z)
    const y = altitude(x, z) - (kind === 'bush' ? .82 : .86)
    // Bushes and hedges stay drivable; only tree trunks block.
    if (kind !== 'bush' && inRegion(x, z)) obstacle(x, z, .46, .46)
    addToSection({ x, y, z, sx, sy, h, yaw: u * tau, shade: .78 + ((u * 7) % 1) * .28, kind, near })
  }

  // 2. Random woodland rim outside the CHM coverage so no bare horizon edge shows.
  for (let gx = -520; gx < 2450; gx += rimStep) for (let gz = -1650; gz < 550; gz += rimStep) {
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
      addToSection({ x, y: altitude(x, z) - .86, z, sx, sy, h, yaw: random() * tau, shade: .74 + random() * .30, kind, near: false })
    }
  }

  // 3. Emit per-section InstancedMeshes for camera frustum culling, merging trunks by bark type.
  const transform = new THREE.Object3D()
  const tint = new THREE.Color()
  for (const list of sections.values()) {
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
      const mesh = new THREE.InstancedMesh(models[key], foliage[specs[kind].foliage], placements.length)
      mesh.castShadow = near && kind !== 'bush'
      mesh.receiveShadow = near
      for (let i = 0; i < placements.length; i++) {
        const p = placements[i]
        transform.position.set(p.x, p.y, p.z)
        transform.rotation.set(0, p.yaw, 0)
        transform.scale.set(p.sx, p.sy, p.sx)
        transform.updateMatrix()
        mesh.setMatrixAt(i, transform.matrix)
        mesh.setColorAt(i, tint.setRGB(p.shade * 1.02, p.shade, p.shade * .92))
      }
      mesh.computeBoundingSphere()
      mesh.matrixAutoUpdate = false
      woodland.add(mesh)
    }

    for (let s = 0; s < 4; s++) {
      const placements = stems[s]
      if (!placements.length) continue
      const near = s < 2
      const barkIdx = s & 1
      const mesh = new THREE.InstancedMesh(near ? nearTrunk : distTrunk, bark[barkIdx], placements.length)
      mesh.castShadow = near
      mesh.receiveShadow = near
      for (let i = 0; i < placements.length; i++) {
        const p = placements[i]
        const spec = specs[p.kind]
        const r = THREE.MathUtils.clamp(p.h * spec.trunkR, barkIdx ? .05 : .07, barkIdx ? .16 : .28) / .21
        transform.position.set(p.x, p.y, p.z)
        transform.rotation.set(0, p.yaw, 0)
        transform.scale.set(r, p.h * spec.trunkH, r)
        transform.updateMatrix()
        mesh.setMatrixAt(i, transform.matrix)
      }
      mesh.computeBoundingSphere()
      mesh.matrixAutoUpdate = false
      woodland.add(mesh)
    }
  }

  // 4. Add surveyed spruce and leafy hedges.
  addHedges(woodland, foliage, random)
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
