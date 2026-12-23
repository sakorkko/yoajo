import {altitude} from './elevation.js'
import {drop} from './levels.js'
import {later} from './nearby.js'
import {bounds, centreSpan, cutout, kerbOffset, outer, paint, point} from './stage.js'
import {boxAlong} from './collide.js'
import {hedges, inTreeData, type Tree, type TreeKind} from './trees.js'
import * as THREE from 'three/webgpu'
import {abs,attribute,faceDirection,float,materialColor,mix,mx_noise_float,normalWorldGeometry,positionLocal,positionWorld,sin,smoothstep,time,texture,uv,varying,vec3,vec4,vertexColor} from 'three/tsl'
import {frost,snow,white} from './season.js'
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

// Match hedge base height to Keskustie's raised kerbed verge (altitude - .53) instead of burying it in the bank.
function makeHedgeGround() {
  const stations: { s: number; x: number; z: number; rx: number; rz: number }[] = []
  for (let s = centreSpan[0]; s <= centreSpan[1]; s += 2) {
    const c = point(s, 0), r = point(s, 1)
    stations.push({ s, x: c.x, z: c.z, rx: r.x - c.x, rz: r.z - c.z })
  }
  return (x: number, z: number) => {
    let best: (typeof stations)[number] | undefined, bestD = 12
    for (const st of stations) {
      const d = Math.hypot(x - st.x, z - st.z)
      if (d < bestD) { bestD = d; best = st }
    }
    if (best) {
      const o = (x - best.x) * best.rx + (z - best.z) * best.rz, r = Math.abs(o), side = Math.sign(o) || 1
      if (r >= kerbOffset(best.s, side) - .25 && r <= outer(best.s, side) + .25) return point(best.s, o).y
    }
    return altitude(x, z) - drop.land
  }
}

// Build an opaque Norway spruce needle texture from pine.webp for clipped kuusiaita cores.
function spruceWallTexture(fir: THREE.Texture) {
  const img = fir.image as HTMLImageElement | HTMLCanvasElement | ImageBitmap
  const sw = img.width || 256, sh = img.height || 256
  // Canvas filters cost milliseconds per draw, so tint six shades of the sprig once and stamp those.
  const sprigs = [0, 1, 2, 3, 4, 5].map(i => {
    const tile = document.createElement('canvas'), t = tile.getContext('2d')!
    tile.width = tile.height = 112
    t.filter = `brightness(${(.47 + i * .093).toFixed(2)}) contrast(1.18) saturate(0.88)`
    t.drawImage(img, sw * .16, sh * .10, sw * .68, sh * .72, 0, 0, 112, 112)
    return tile
  })
  return paint(512, 512, (c, w, h) => {
    c.fillStyle = '#091509'
    c.fillRect(0, 0, w, h)
    const rand = randomSource(3197)
    for (let i = 0; i < 650; i++) {
      const x = rand() * w, y = rand() * h
      const sz = 54 + rand() * 58, rot = rand() * tau
      const sprig = sprigs[Math.floor(rand() * 6)]
      for (const ox of [-w, 0, w]) for (const oy of [-h, 0, h]) {
        if (x + ox < -sz || x + ox > w + sz || y + oy < -sz || y + oy > h + sz) continue
        c.save()
        c.translate(x + ox, y + oy)
        c.rotate(rot)
        c.globalAlpha = .82 + rand() * .18
        c.drawImage(sprig, -sz * .5, -sz * .5, sz, sz)
        c.restore()
      }
    }
    c.globalAlpha = 1
  })
}

// Dense leafless woody twig texture for deciduous hedges in winter (no canvas filters, drawn once).
function twigHedgeTexture() {
  const tex = paint(256, 256, (c, w, h) => {
    c.clearRect(0, 0, w, h)
    const rand = randomSource(5291)
    c.lineCap = 'round'
    // Multi-segment crooked woody stems with forks so the texture reads as bare branches, not straight straw.
    const drawBranch = (x0: number, y0: number, ang: number, len: number, width: number, color: string, depth: number) => {
      const segs = depth > 0 ? 3 : 2
      const step = len / segs
      let x = x0, y = y0, a = ang
      c.strokeStyle = color
      c.lineWidth = width
      c.beginPath()
      c.moveTo(x, y)
      for (let s = 0; s < segs; s++) {
        a += (rand() - .5) * .48
        const nx = x + Math.sin(a) * step, ny = y - Math.cos(a) * step
        c.lineTo(nx, ny)
        if (depth > 0 && rand() < (s ? .78 : .45)) {
          const fa = a + (rand() < .5 ? -1 : 1) * (.42 + rand() * .58)
          drawBranch(nx, ny, fa, len * (.34 + rand() * .26), Math.max(.85, width * .62), color, depth - 1)
          c.strokeStyle = color
          c.lineWidth = width
          c.beginPath()
          c.moveTo(nx, ny)
        }
        x = nx; y = ny
      }
      c.stroke()
    }
    const core = ['#201c1a', '#292420', '#332c27']
    const mid = ['#403731', '#4d433b', '#5a4f46']
    const fine = ['#6c6158', '#7c7269', '#94969b']
    // Feathered oval density so cards merge into a continuous shrub mass without hard rectangular cuts.
    const pickBase = (yMin: number, yMax: number, xPad: number) => {
      const u = xPad + rand() * (1 - xPad * 2)
      const dome = Math.sin(u * Math.PI)
      const y = h * (yMax - rand() * (yMax - yMin) * (.48 + .52 * dome))
      return [u * w, y, (u - .5) * .7] as const
    }
    for (let i = 0; i < 110; i++) {
      const [x, y, lean] = pickBase(.28, 1.0, .06)
      drawBranch(x, y, lean + (rand() - .5) * 1.1, h * (.22 + rand() * .26), 2.8 + rand() * 3.0, core[Math.floor(rand() * core.length)], 1)
    }
    for (let i = 0; i < 105; i++) {
      const [x, y, lean] = pickBase(.18, .96, .04)
      drawBranch(x, y, lean + (rand() - .5) * 1.3, h * (.16 + rand() * .22), 1.6 + rand() * 1.8, mid[Math.floor(rand() * mid.length)], 2)
    }
    for (let i = 0; i < 140; i++) {
      const [x, y, lean] = pickBase(.08, .90, .03)
      const col = y < h * .38 && rand() < .34 ? fine[2] : fine[Math.floor(rand() * 2)]
      drawBranch(x, y, lean + (rand() - .5) * 1.5, h * (.09 + rand() * .14), .85 + rand() * .95, col, 1)
    }
  })
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping
  return tex
}

// Clipped spruce hedges block, segment by segment; leafy ones stay drivable.
export const hedgeSolids = hedges.flatMap(([kind, height, width, coords]) => {
  if (kind) return []
  const pts = Array.from({ length: coords.length / 2 }, (_, k) => ({ x: coords[2 * k], z: coords[2 * k + 1] }))
  return pts.slice(1).map((b, k) => boxAlong(pts[k], b, width, Math.hypot(b.x - pts[k].x, b.z - pts[k].z), height))
})

// Build clipped spruce hedges (opaque tapered core + fine needle relief cards) and leafy hedges.
function addHedges(
  woodland: THREE.Group,
  leafyHedge: THREE.MeshLambertNodeMaterial,
  spruceWall: THREE.MeshLambertNodeMaterial,
  spruceCard: THREE.MeshLambertNodeMaterial,
  random: () => number,
) {
  if (!hedges.length) return
  const hedgeY = makeHedgeGround()
  const buckets = [0, 1].map(() => ({ pos: [] as number[], uv: [] as number[], col: [] as number[], idx: [] as number[] }))
  const core = { pos: [] as number[], uv: [] as number[], col: [] as number[], idx: [] as number[] }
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

  // 6-point cross-section (outward factor of half-width, height fraction, brightness) for clipped kuusiaita.
  const profile: readonly [number, number, number][] = [
    [-1.00, -.12, .52],
    [-.86, .80, .86],
    [-.50, .98, 1.06],
    [.50, .98, 1.06],
    [.86, .80, .86],
    [1.00, -.12, .52],
  ]

  for (const [kind, height, width, coords] of hedges) {
    const b = buckets[kind]
    const hw = width * .5
    if (kind === 0) {
      // Deep Norway spruce tint for kuusiaita core and outer needle cards.
      const tr = .50, tg = .78, tb = .72
      const pts: [number, number][] = []
      for (let k = 0; k < coords.length; k += 2) pts.push([coords[k], coords[k + 1]])
      if (pts.length < 2) continue

      // Compute mitered right normals at each polyline vertex.
      const segN: [number, number][] = []
      for (let k = 1; k < pts.length; k++) {
        const dx = pts[k][0] - pts[k - 1][0], dz = pts[k][1] - pts[k - 1][1], l = Math.hypot(dx, dz) || 1
        segN.push([-dz / l, dx / l])
      }
      const vertN: [number, number][] = pts.map((_, k) => {
        if (k === 0) return segN[0]
        if (k === pts.length - 1) return segN[segN.length - 1]
        const [ax, az] = segN[k - 1], [bx, bz] = segN[k]
        const mx = ax + bx, mz = az + bz, ml = Math.hypot(mx, mz)
        if (ml < 1e-3) return segN[k]
        const ux = mx / ml, uz = mz / ml
        const scale = Math.min(1.6, 1 / Math.max(.5, ux * bx + uz * bz))
        return [ux * scale, uz * scale]
      })

      // Sample slices every ~1 m along each segment for smooth terrain following and subtle hand-clipped wobble.
      const slices: { x: number; z: number; nx: number; nz: number; gy: number; along: number }[] = []
      let along = 0
      for (let k = 1; k < pts.length; k++) {
        const [x0, z0] = pts[k - 1], [x1, z1] = pts[k]
        const len = Math.hypot(x1 - x0, z1 - z0)
        if (len < .2) continue
        const steps = Math.max(1, Math.ceil(len / 1.0))
        for (let s = k === 1 ? 0 : 1; s <= steps; s++) {
          const f = s / steps
          const sx = x0 + (x1 - x0) * f, sz = z0 + (z1 - z0) * f
          const nx = vertN[k - 1][0] * (1 - f) + vertN[k][0] * f
          const nz = vertN[k - 1][1] * (1 - f) + vertN[k][1] * f
          slices.push({ x: sx, z: sz, nx, nz, gy: hedgeY(sx, sz), along: along + len * f })
        }
        along += len
      }

      // Emit solid opaque tapered prism with outward-facing normals.
      const base = core.pos.length / 3
      const vDist = [0, height * .82, height * 1.12, height * 1.62, height * 1.92, height * 2.74]
      for (let i = 0; i < slices.length; i++) {
        const sl = slices[i]
        const wobH = (hash01(sl.x * 1.7, sl.z * 2.3) - .5) * .09
        for (let j = 0; j < profile.length; j++) {
          const [of, yf, br] = profile[j]
          const wobW = j === 0 || j === 5 ? 0 : (hash01(sl.x * 2.9 + j, sl.z * 3.1 - j) - .5) * .07
          const off = hw * of + wobW * Math.sign(of)
          const py = sl.gy + (yf < 0 ? yf : height * yf + wobH)
          core.pos.push(sl.x + sl.nx * off, py, sl.z + sl.nz * off)
          core.uv.push(sl.along / 1.6, vDist[j] / 1.6)
          core.col.push(br * tr, br * tg, br * tb)
        }
        if (i > 0) {
          const a = base + (i - 1) * 6, c = base + i * 6
          for (let j = 0; j < 5; j++) {
            core.idx.push(a + j, a + j + 1, c + j, a + j + 1, c + j + 1, c + j)
          }
        }
      }
      // Solid end caps with planar UVs so needles never smear at driveway gaps and ends.
      for (const [endIdx, rev] of [[0, true], [slices.length - 1, false]] as const) {
        const sl = slices[endIdx]
        const wobH = (hash01(sl.x * 1.7, sl.z * 2.3) - .5) * .09
        const capBase = core.pos.length / 3
        for (let j = 0; j < profile.length; j++) {
          const [of, yf, br] = profile[j]
          const wobW = j === 0 || j === 5 ? 0 : (hash01(sl.x * 2.9 + j, sl.z * 3.1 - j) - .5) * .07
          const off = hw * of + wobW * Math.sign(of)
          const py = yf < 0 ? yf : height * yf + wobH
          core.pos.push(sl.x + sl.nx * off, sl.gy + py, sl.z + sl.nz * off)
          core.uv.push(off / 1.6 + .5, py / 1.6)
          core.col.push(br * tr, br * tg, br * tb)
        }
        for (let j = 1; j < 5; j++) {
          if (rev) core.idx.push(capBase, capBase + j + 1, capBase + j)
          else core.idx.push(capBase, capBase + j, capBase + j + 1)
        }
      }

      // Staggered fine relief needle cards hugging the solid core so headlights catch spruce tips without gaps.
      const layers = Math.max(2, Math.round(height / .60))
      for (let k = 1; k < pts.length; k++) {
        const [x0, z0] = pts[k - 1], [x1, z1] = pts[k]
        const dx = x1 - x0, dz = z1 - z0, len = Math.hypot(dx, dz)
        if (len < .2) continue
        const tx = dx / len, tz = dz / len, nx = -tz, nz = tx
        const steps = Math.max(1, Math.ceil(len / .60))
        const stepLen = len / steps
        for (let s = 0; s <= steps; s++) {
          for (const side of [-1, 1]) {
            for (let ly = 0; ly < layers; ly++) {
              const frac = (ly + .28 + random() * .42) / layers
              if (frac > .90) continue
              const stagger = (ly % 2 ? .5 : 0) + (random() - .5) * .65
              const f = Math.max(0, Math.min(1, (s + stagger) / steps))
              const sx = x0 + dx * f, sz = z0 + dz * f
              const gy = hedgeY(sx, sz)
              const taper = 1 - Math.max(0, frac - .25) * .18
              const out = hw * taper * (.96 + random() * .10) * side
              const py = gy + height * frac
              const cw = stepLen * (.48 + random() * .24)
              const ch = (height / layers) * (.66 + random() * .26)
              const l = (.56 + .44 * frac) * (.76 + .32 * random())
              pushCard(
                b,
                sx + nx * out, py - ch * .46, sz + nz * out,
                tx * cw + nx * side * .04, (random() - .5) * .10, tz * cw + nz * side * .04,
                nx * side * .06, ch, nz * side * .06,
                [l * .60 * tr, l * .60 * tg, l * .60 * tb], [l * 1.05 * tr, l * 1.05 * tg, l * 1.05 * tb],
              )
            }
          }
          // Flush top needle feathering tucked into the rounded crown (never floating above it).
          const f = s / steps, sx = x0 + dx * f, sz = z0 + dz * f, gy = hedgeY(sx, sz)
          const l = (.84 + .22 * random())
          pushCard(
            b,
            sx - nx * hw * .50, gy + height * (.88 + random() * .05), sz - nz * hw * .50,
            tx * stepLen * .58, (random() - .5) * .06, tz * stepLen * .58,
            nx * width * .50, .04 + random() * .05, nz * width * .50,
            [l * .74 * tr, l * .74 * tg, l * .74 * tb], [l * 1.08 * tr, l * 1.08 * tg, l * 1.08 * tb],
          )
        }
        // End-cap needle cards.
        for (const end of [0, 1]) {
          if ((end === 0 && k > 1) || (end === 1 && k + 1 < pts.length)) continue
          const ex = end ? x1 : x0, ez = end ? z1 : z0, dir = end ? 1 : -1
          const gy = hedgeY(ex, ez)
          for (let ly = 0; ly < layers; ly++) {
            const frac = (ly + .32) / layers
            const ch = (height / layers) * .78
            const l = (.58 + .38 * frac) * (.84 + .24 * random())
            pushCard(
              b, ex + tx * dir * .03, gy + height * Math.min(.86, frac) - ch * .44, ez + tz * dir * .03,
              nx * hw * (.86 - frac * .12), (random() - .5) * .08, nz * hw * (.86 - frac * .12),
              tx * dir * .08, ch, tz * dir * .08,
              [l * .60 * tr, l * .60 * tg, l * .60 * tb], [l * 1.05 * tr, l * 1.05 * tg, l * 1.05 * tb],
            )
          }
        }
      }
      continue
    }

    // Deciduous hedge: shingled foliage cards with inner dark spine (loses leaves in winter via foliage[1]).
    const [tr, tg, tb] = [.92, 1.04, .74]
    const layers = Math.max(2, Math.round(height / .55))
    for (let k = 2; k < coords.length; k += 2) {
      const x0 = coords[k - 2], z0 = coords[k - 1], x1 = coords[k], z1 = coords[k + 1]
      const dx = x1 - x0, dz = z1 - z0, len = Math.hypot(dx, dz)
      if (len < .2) continue
      const tx = dx / len, tz = dz / len, nx = -tz, nz = tx
      const steps = Math.max(1, Math.ceil(len / .55))
      const stepLen = len / steps
      const dark: [number, number, number] = [.34 * tr, .34 * tg, .34 * tb]
      const spineTop: [number, number, number] = [.62 * tr, .62 * tg, .62 * tb]
      const spineSteps = Math.max(1, Math.ceil(len / 1.4))
      for (let s = 0; s < spineSteps; s++) {
        const f0 = s / spineSteps, f1 = (s + 1) / spineSteps
        const sx0 = x0 + dx * f0, sz0 = z0 + dz * f0, sx1 = x0 + dx * f1, sz1 = z0 + dz * f1
        const sy0 = hedgeY(sx0, sz0), sy1 = hedgeY(sx1, sz1)
        pushCard(b, (sx0 + sx1) * .5, (sy0 + sy1) * .5, (sz0 + sz1) * .5, (sx1 - sx0) * .5, (sy1 - sy0) * .5, (sz1 - sz0) * .5, 0, height * .92, 0, dark, spineTop)
      }
      for (let s = 0; s <= steps; s++) {
        const f = s / steps
        const sx = x0 + dx * f, sz = z0 + dz * f
        const gy = hedgeY(sx, sz)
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
              tx * cw + nx * side * .03, (random() - .5) * .10, tz * cw + nz * side * .03,
              nx * side * .08, ch, nz * side * .08,
              c0, c1,
            )
          }
        }
        const l = (.88 + .32 * random())
        const c0: [number, number, number] = [l * .85 * tr, l * .85 * tg, l * .85 * tb]
        const c1: [number, number, number] = [l * 1.30 * tr, l * 1.30 * tg, l * 1.30 * tb]
        const tilt = (random() - .5) * .04
        pushCard(
          b,
          sx - nx * hw * .7, gy + height * (.89 + random() * .03), sz - nz * hw * .7,
          tx * stepLen * .75, tilt, tz * stepLen * .75,
          nx * width * .75, .04 + random() * .04, nz * width * .75,
          c0, c1,
        )
      }
      for (const end of [0, 1]) {
        if ((end === 0 && k > 2) || (end === 1 && k + 2 < coords.length)) continue
        const ex = end ? x1 : x0, ez = end ? z1 : z0, dir = end ? 1 : -1
        const gy = hedgeY(ex, ez)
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

  if (core.pos.length) {
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(core.pos, 3))
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(core.uv, 2))
    geo.setAttribute('color', new THREE.Float32BufferAttribute(core.col, 3))
    geo.setIndex(core.idx)
    geo.computeVertexNormals()
    const mesh = new THREE.Mesh(geo, spruceWall)
    mesh.castShadow = true
    mesh.receiveShadow = true
    mesh.matrixAutoUpdate = false
    woodland.add(mesh)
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
    const mesh = new THREE.Mesh(geo, kind === 0 ? spruceCard : leafyHedge)
    mesh.castShadow = true
    mesh.receiveShadow = true
    mesh.matrixAutoUpdate = false
    woodland.add(mesh)
  }
}

type Placement = { x: number; z: number; sx: number; sy: number; h: number; yaw: number; shade: number; kind: TreeKind; near: boolean }

// Draw the real trees from Forest Centre CHM + surveys (placement.ts), with a random woodland rim beyond data bounds.
export async function addNature(scene: THREE.Scene, trees: Tree[], wooded: (p: { x: number; z: number }) => boolean) {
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
  foliage[1].opacityNode = mix(float(1), smoothstep(-.05, .2, mx_noise_float(positionWorld.mul(2.3))), snow)
  frost(foliage[1], float(.92), mix(vec3(.17, .15, .14), white, flat.mul(.5).add(.25)))
  // Dedicated leafy-hedge material: identical aspen leaves in summer, dense bare-twig mass with snow cap in winter.
  const twigMap = twigHedgeTexture()
  const fine = mx_noise_float(positionWorld.mul(5.3))
  const topFace = smoothstep(.58, .84, normalWorldGeometry.y.mul(faceDirection))
  const sideEdge = smoothstep(.5, .24, uv().y.sub(.5).abs())
  // Continuous snow ridge across overlapping top cards (no per-card u border), broken up along the outer lips by noise.
  const snowCap = topFace.mul(smoothstep(.08, .38, sideEdge.mul(.68).add(clumps.mul(.38)).add(fine.mul(.14)))).clamp()
  const twigSample = texture(twigMap, uv())
  const summerSample = texture(leaf, uv()).mul(vec4(vertexColor().rgb, 1))
  const frostTint = smoothstep(.18, .72, clumps).mul(.20)
  const twigCol = mix(twigSample.rgb.mul(clumps.mul(.24).add(.96)), vec3(.42, .45, .50), frostTint)
  const capSnowCol = white.mul(clumps.mul(.10).add(.82).add(fine.mul(.05)))
  const winterSample = vec4(mix(twigCol, capSnowCol, snowCap), twigSample.a.max(snowCap.mul(sideEdge.mul(1.8).clamp())))
  const leafyHedge = new THREE.MeshLambertNodeMaterial({
    side: THREE.DoubleSide, alphaTest: .44, ...cutout,
    colorNode: mix(summerSample, winterSample, snow),
  })
  const spruceWall = new THREE.MeshLambertNodeMaterial({
    map: spruceWallTexture(fir), vertexColors: true,
  })
  const wallTop = smoothstep(.30, .70, normalWorldGeometry.y.add(clumps.mul(.18)))
  frost(spruceWall, wallTop.mul(.92).add(clumps.mul(.24).add(.06).clamp().mul(wallTop.oneMinus()).mul(.35)).clamp(), white.mul(.94))
  // Dedicated relief-card material so vertical kuusiaita faces stay dark green instead of polka-dotted snow.
  const spruceCard = new THREE.MeshLambertNodeMaterial({
    map: fir, side: THREE.DoubleSide, vertexColors: true, alphaTest: .44, ...cutout,
  })
  const cardTop = smoothstep(.45, .82, normalWorldGeometry.y)
  frost(spruceCard, cardTop.mul(.88).add(clumps.mul(.18).add(.02).clamp().mul(cardTop.oneMinus()).mul(.26)).clamp(), white.mul(.92))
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
  // A clipped hedge only stirs on its surface.
  const stir = (by: number) => {
    const s = sin(time.mul(5.3).sub(positionLocal.x.mul(1.9)).add(positionLocal.y.mul(3)).add(positionLocal.z.mul(1.3)))
    return positionLocal.add(vec3(s, s.mul(.6), s.mul(-.7)).mul(wind.mul(wind).mul(gust(positionLocal)).mul(uv().y).mul(by)))
  }
  leafyHedge.positionNode = stir(.06)
  spruceCard.positionNode = stir(.018)
  // Rain darkens the leaves, and those that lie flat shine with it. A gust turns up their pale undersides.
  const soaked = mix(float(1), flat.mul(flat).mul(.55).add(.7), wet)
  foliage[0].colorNode = materialColor.mul(vec4(vec3(soaked), 1))
  foliage[1].colorNode = materialColor.mul(vec4(mix(vec3(1), vec3(1.3, 1.32, 1.5), varying(blow.mul(flutter.mul(.5).add(.5)).mul(out))).mul(soaked), 1))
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

  // 4. Add surveyed spruce and leafy hedges.
  addHedges(woodland, leafyHedge, spruceWall, spruceCard, random)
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
