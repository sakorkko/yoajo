// The driver of the player's cars, sculpted as distance fields: x to the right, y up and z ahead, in metres. build-models.mjs
// turns the parts into driver.glb, facing -z, and driver.ts seats them. Arms and sleeves hang from the shoulder, right ones
// only, as do the legs that personModel.ts walks on from the hip; the head is about the point between its ears, and the body,
// leaning back in its seat, about the hips.
import { MeshoptSimplifier } from 'meshoptimizer'

await MeshoptSimplifier.ready

// The bones' lengths, as in driver.ts.
const UPPER = .25, LOWER = .225
const WRIST = -UPPER - LOWER

const { sqrt, abs, min, max, sin, cos, exp } = Math
// Math.hypot is ten times as slow.
const hypot = (a, b, c = 0) => sqrt(a * a + b * b + c * c)
export const clamp = t => max(0, min(1, t)), step = (a, b, t) => { const s = clamp((t - a) / (b - a)); return s * s * (3 - 2 * s) }
export const lerp = (a, b, t) => a + (b - a) * t

// Shapes are functions of a place that say how far off their surface is, below 0 inside.
export const oval = ([a, b, c], [r, s, t], tilt = 0, turn = 0) => {
  const u = cos(tilt), v = sin(tilt), m = cos(turn), n = sin(turn)
  return (x, y, z) => {
    x -= a; y -= b; z -= c
    if (turn) [x, z] = [x * m + z * n, z * m - x * n]
    if (tilt) [y, z] = [y * u + z * v, z * u - y * v]
    const k = hypot(x / r, y / s, z / t)
    return k < 1e-5 ? -min(r, s, t) : k * (k - 1) / hypot(x / r / r, y / s / s, z / t / t)
  }
}
export const rod = ([a, b, c], [d, e, f], r, s = r) => {
  const u = d - a, v = e - b, w = f - c, l = u * u + v * v + w * w
  return (x, y, z) => {
    x -= a; y -= b; z -= c
    const t = clamp((x * u + y * v + z * w) / l)
    return sqrt((x - u * t) ** 2 + (y - v * t) ** 2 + (z - w * t) ** 2) - r - (s - r) * t
  }
}
export const chain = (points, radii) => join(.004, ...points.slice(1).map((p, i) => rod(points[i], p, radii[i], radii[i + 1])))
const slab = ([a, b, c], [r, s, t], round) => (x, y, z) => {
  x = abs(x - a) - r + round; y = abs(y - b) - s + round; z = abs(z - c) - t + round
  return hypot(max(x, 0), max(y, 0), max(z, 0)) + min(max(x, y, z), 0) - round
}
const smin = (a, b, k) => { const h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * k / 4 }
export const join = (k, ...all) => (x, y, z) => { let d = all[0](x, y, z); for (let i = 1; i < all.length; i++) d = smin(d, all[i](x, y, z), k); return d }
const cut = (k, f, g) => (x, y, z) => -smin(-f(x, y, z), g(x, y, z), k)
export const both = f => (x, y, z) => f(abs(x), y, z)
const grown = (f, by) => (x, y, z) => f(x, y, z) - by(x, y, z)

export const rgb = hex => [hex >> 16, hex >> 8 & 255, hex & 255].map(v => (v / 255) ** 2.2)
export const blend = (a, b, t) => a.map((v, i) => lerp(v, b[i], t))

/** Skins a field with about `tris` triangles, coloured by `paint`, and darker in its hollows if `worn`. A fourth number of a colour is its roughness, or 0 for what shines by itself. */
export function skin(field, lo, hi, cell, tris, paint, keep = () => true, worn = false) {
  const [nx, ny, nz] = lo.map((v, i) => Math.ceil((hi[i] - v) / cell) + 2), at = (i, j, k) => i + nx * (j + ny * k)
  const values = new Float32Array(nx * ny * nz), B = 4
  for (let k = 0; k < nz; k += B) for (let j = 0; j < ny; j += B) for (let i = 0; i < nx; i += B) {
    const d = field(lo[0] + (i + B / 2) * cell, lo[1] + (j + B / 2) * cell, lo[2] + (k + B / 2) * cell), far = abs(d) > B * cell * 1.3
    for (let c = k; c < min(nz, k + B); c++) for (let b = j; b < min(ny, j + B); b++) for (let a = i; a < min(nx, i + B); a++)
      values[at(a, b, c)] = far ? d : field(lo[0] + a * cell, lo[1] + b * cell, lo[2] + c * cell)
  }
  const slope = (x, y, z, e) => {
    const g = [field(x + e, y, z) - field(x - e, y, z), field(x, y + e, z) - field(x, y - e, z), field(x, y, z + e) - field(x, y, z - e)], l = hypot(...g) || 1
    return g.map(v => v / l)
  }
  const ids = new Int32Array(values.length).fill(-1), position = [], look = [], index = []
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let n = 0, p = [0, 0, 0], sign = 0
    for (let c = 0; c < 8; c++) sign += values[at(i + (c & 1), j + (c >> 1 & 1), k + (c >> 2))] < 0
    if (!sign || sign === 8) continue
    for (let c = 0; c < 8; c++) for (const axis of [1, 2, 4]) {
      if (c & axis) continue
      const corner = q => [q & 1, q >> 1 & 1, q >> 2], a = corner(c), b = corner(c | axis)
      const u = values[at(i + a[0], j + a[1], k + a[2])], w = values[at(i + b[0], j + b[1], k + b[2])]
      if (u < 0 === w < 0) continue
      const t = u / (u - w); n++
      for (const q of [0, 1, 2]) p[q] += lerp(a[q], b[q], t)
    }
    p = p.map((v, q) => lo[q] + ([i, j, k][q] + v / n) * cell)
    { const d = max(-cell, min(cell, field(...p))), g = slope(...p, cell * .5); p = p.map((v, r) => v - g[r] * d * .8) }
    const g = slope(...p, cell * .6)
    let shade = 0
    if (worn) for (let q = 1; q < 6; q++) shade += max(0, q * .006 - field(...p.map((v, r) => v + g[r] * q * .006))) / q
    const [r, s, t, rough = .8] = paint(...p, g)
    const dark = rough ? exp(-shade * 34) : 1
    ids[at(i, j, k)] = position.length / 3
    position.push(...p); look.push(r * dark, s * dark, t * dark, rough, ...g)
  }
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const here = values[at(i, j, k)] < 0
    for (const [axis, u, w] of [[[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[0, 1, 0], [0, 0, 1], [1, 0, 0]], [[0, 0, 1], [1, 0, 0], [0, 1, 0]]]) {
      if (here === values[at(i + axis[0], j + axis[1], k + axis[2])] < 0) continue
      const id = (a, b) => ids[at(i - a * u[0] - b * w[0], j - a * u[1] - b * w[1], k - a * u[2] - b * w[2])], q = [id(0, 0), id(1, 0), id(1, 1), id(0, 1)]
      if (q.includes(-1)) continue
      const [a, b, c, d] = here ? q : [q[0], q[3], q[2], q[1]]
      index.push(a, b, c, a, c, d)
    }
  }
  const kept = index.filter((_, i) => { const v = index[i - i % 3] * 3; return keep(position[v], position[v + 1], position[v + 2]) })
  const [slim] = MeshoptSimplifier.simplifyWithAttributes(new Uint32Array(kept), new Float32Array(position), 3, new Float32Array(look), 7, [.6, .6, .6, .3, .12, .12, .12], null, tris * 3, 1)
  return pack(slim, position, look)
}
// Facing -z, so the triangles turn round too.
function pack(index, position, look) {
  const to = new Map(), out = { index: [], position: [], normal: [], color: [] }
  for (const v of index) {
    if (!to.has(v)) {
      to.set(v, to.size)
      const [x, y, z] = position.slice(v * 3, v * 3 + 3), [r, g, b, a, l, m, n] = look.slice(v * 7, v * 7 + 7)
      out.position.push(x, y, -z); out.normal.push(l, m, -n); out.color.push(...[r, g, b, a].map(clamp))
    }
    out.index.push(to.get(v))
  }
  for (let i = 0; i < out.index.length; i += 3) [out.index[i + 1], out.index[i + 2]] = [out.index[i + 2], out.index[i + 1]]
  return out
}
export const merged = (...parts) => parts.reduce((all, p) => ({
  index: [...all.index, ...p.index.map(i => i + all.position.length / 3)], position: [...all.position, ...p.position], normal: [...all.normal, ...p.normal], color: [...all.color, ...p.color],
}))
const tan = rgb(0xdcab8b), rosy = rgb(0xc98270), brown = rgb(0x4a3322), black = rgb(0x17130f), lip = rgb(0xc07a68)
const plain = (color, rough = .7) => () => [...color, rough]

// Three plain faces to pick from: the nose's size, how thick the eyebrows are, and what else there is to see.
const faces = {
  dots: { nose: [.011, .0115, .013], brow: .0024 },
  bearded: { nose: [.0125, .014, .016], brow: .0034, mouth: true, beard: true },
  rugged: { nose: [.0165, .0225, .024], brow: .0048, mouth: true, stubble: true, whites: true },
}
const look = faces.bearded

const skull = join(.05, oval([0, .03, -.01], [.078, .084, .09]), oval([0, -.042, .014], [.06, .066, .066]))
const bare = ({ nose: [r, s, t] }) => join(.012, skull, rod([0, -.06, -.018], [0, -.108, 0], .046, .047), oval([0, -.02, .087], [r, s, t]), both(oval([.079, -.004, -.006], [.009, .021, .014])))
// Down from the cheeks and round the chin.
const jaw = by => cut(.008, grown(skull, () => by), (x, y, z) => min(lerp(.012, -.037, step(0, .06, z)) - y, z + .008))
/** The face, `caught` with its eyebrows up and its mouth a small round hole. */
function face({ nose, brow, mouth, beard, stubble, whites }, caught, tris = 1300) {
  const over = beard ? join(.001, skull, jaw(.009)) : stubble ? join(.001, skull, jaw(.0025)) : skull
  // Where the face's surface is, seen from the front.
  const on = (x, y, out = 0) => { let z = .2; for (let i = 0; i < 40; i++) z -= over(x, y, z) * .9; return [x, y, z + out] }
  const small = (field, cell, tris, color, rough) => skin(field, [-.06, -.09, .02], [.06, .07, .13], cell, tris, plain(color, rough))
  const parts = [skin(bare({ nose }), [-.1, -.225, -.12], [.1, .13, .13], .0036, tris, plain(tan))]
  const lift = caught ? .011 : 0, eye = [.0295, .002]
  if (beard) parts.push(skin(jaw(.009), [-.1, -.14, -.03], [.1, .04, .12], .0036, 420, plain(brown, .8)))
  if (stubble) {
    const shade = skin(jaw(.0025), [-.1, -.14, -.03], [.1, .04, .12], .003, 420, plain(blend(tan, brown, .4), .8)), e = .002
    // Lit as the skin under it, so that no edge shows.
    for (let i = 0; i < shade.position.length; i += 3) {
      const [x, y, z] = shade.position.slice(i, i + 3), n = [skull(x + e, y, -z) - skull(x - e, y, -z), skull(x, y + e, -z) - skull(x, y - e, -z), skull(x, y, -z - e) - skull(x, y, -z + e)], l = hypot(...n)
      n.forEach((v, k) => { shade.normal[i + k] = v / l })
    }
    parts.push(shade)
  }
  if (whites) parts.push(small(both(oval(on(...eye, -.001), [.0135, .0135, .005])), .0016, 200, rgb(0xf4f0e8), .4))
  parts.push(small(both(oval(on(...eye, whites ? .002 : 0), whites ? [.006, .0065, .0045] : [.0075, .0095, .0045])), .0013, 160, black, .35))
  parts.push(small(both(chain([on(.0175, .025 + lift), on(.03, .0265 + lift), on(.0425, .0235 + lift)], [brow, brow, brow * .8])), .0014, 200, brown))
  if (caught) {
    parts.push(small(oval(on(0, -.058), [.0095, .0125, .004]), .0014, 120, rgb(0x2a0e0c)))
    if (beard) parts.push(small(oval(on(0, -.058, -.001), [.0135, .0165, .0035]), .0016, 120, lip))
  }
  else if (mouth) parts.push(small(both(chain([on(0, -.0565), on(.011, -.0555), on(.02, -.053)], [.0019, .0019, .0016])), .001, 160, beard ? lip : rgb(0x7a3f35)))
  return merged(...parts)
}

// The hairline runs over the forehead, down in front of the ears, round them and low into the neck.
const thatch = cut(.008, join(.02, grown(skull, (x, y) => .01 + .005 * step(.03, .1, y)), oval([0, .098, .03], [.055, .022, .045], .3)),
  (x, y, z) => (y - lerp(lerp(lerp(-.062, .032, step(-.06, -.024, z)), .016, step(.014, .024, z)), .07, step(.028, .062, z))) * .8)
// The cuff's lower edge: over the eyebrows, halfway down the ears and low in the neck.
const brim = (y, z) => y - lerp(.048, -.022, step(.075, -.08, z))
const dome = join(.03, skull, oval([0, .085, -.02], [.066, .046, .074]))
const cap = by => (x, y, z) => dome(x, y, z) - by
const cuff = cut(.007, cap(.018), (x, y, z) => max(-brim(y, z), brim(y, z) - .043) * -1)
const red = rgb(0xb3262e)

const HOLD = Math.PI / 3
// The hand hangs with its fingers down and the thumb ahead; `y` here runs from the wrist towards the fingertips.
const hand = (bent, thumb) => {
  const p = ([x, y, z]) => [x, WRIST - y, z], knuckles = [[0, .088, .027], [.002, .091, .009], [.0015, .086, -.009], [-.001, .077, -.0255]], thick = [.0088, .0091, .0086, .0075]
  const fingers = knuckles.map((k, i) => chain([k, ...bent(i, k)].map(p), [thick[i] * 1.06, thick[i], thick[i] * .9, thick[i] * .78]))
  const palm = join(.014, ...knuckles.map(([x, y, z], i) => rod(p([0, .008, z * .55]), p([x - .001, y - .004, z]), .0125, thick[i] * 1.12)), oval(p([-.011, .036, .021]), [.0115, .026, .0145]), oval(p([-.009, .04, -.02]), [.0105, .03, .0125]))
  return join(.005, join(.009, palm, chain(thumb.map(p), [.0125, .0112, .0098, .0078])), ...fingers)
}
const phoneAt = (x, y, z) => {
  // Its length, its width towards the fingertips and its thickness away from the palm.
  const f = -(y - WRIST) - .096, t = z - .012
  return [f * cos(HOLD) + t * sin(HOLD) - .03, f * sin(HOLD) - t * cos(HOLD), -.0225 - x]
}
const hands = {
  rest: hand((i, [x, y, z]) => { const l = [.95, 1, .95, .8][i]; return [[x - .012 * l, y + .038 * l, z * .92], [x - .026 * l, y + .06 * l, z * .88], [x - .043 * l, y + .075 * l, z * .86]] }, [[-.006, .02, .021], [-.014, .046, .036], [-.022, .073, .042], [-.032, .094, .04]]),
  grip: hand((i, [x, y, z]) => { const l = [.95, 1, .95, .8][i], u = z * .9; return [[-.012 * l, y + .034 * l, u], [-.040 * l, y + .029 * l, u * .95], [-.0545, y + .004, u * .92]] }, [[-.006, .02, .021], [-.017, .046, .038], [-.034, .07, .046], [-.052, .092, .043]]),
  hold: hand((i, [, , z]) => { const e = .096 + .036 * sin(HOLD) + (z - .012 + .036 * cos(HOLD)) / Math.tan(HOLD); return [[[.001, .005, .009, .007][i], e - .01, z * 1.02], [-.010, e + .0095, z * 1.04], [-.031, e + .0085, z * 1.02]] }, [[-.005, .02, .022], [-.012, .044, .037], [-.02, .062, .053], [-.023, .079, .077]]),
}
const limb = join(.02, rod([0, 0, 0], [0, -.1, 0], .044, .047), rod([0, -.1, 0], [0, -UPPER, 0], .047, .037), rod([0, -UPPER, 0], [0, -UPPER - .06, .002], .037, .041), rod([0, -UPPER - .06, .002], [0, WRIST + .05, 0], .041, .0265))
const wrist = (x, y, z) => { const t = step(WRIST + .12, WRIST + .01, y); return rod([0, WRIST + .1, 0], [0, WRIST - .012, 0], .029, .0245)(x * (1 + .28 * t), y, z * (1 - .06 * t)) }
const skinned = (x, y, z, g) => {
  const down = WRIST - y, knuckle = max(0, g[0]) * exp(-(((down - .089) / .009) ** 2))
  return [...blend(tan, rosy, .35 * knuckle + .3 * step(.1, .13, down)), .62]
}
const arm = name => skin(join(.02, limb, join(.016, wrist, hands[name])), [-.075, WRIST - .175, -.07], [.06, -.06, .1], .0022, 2000, skinned, (x, y) => y < -.12, true)

const phone = (() => {
  const L = .0735, W = .0355, T = .0043, face = (l, w, r) => { const u = max(abs(l) - L + .011, 0), v = max(abs(w) - W + .011, 0); return hypot(u, v) - .011 + r }
  const lenses = [[.058, -.02], [.038, -.02]]
  const field = (x, y, z) => {
    const [l, w, t] = phoneAt(x, y, z), body = max(face(l, w, 0), abs(t) - T), bump = max(hypot(max(abs(l - .048) - .012, 0), w + .02) - .0105, abs(t + T) - .0022)
    return min(body, bump, ...lenses.map(([a, b]) => max(hypot(l - a, w - b) - .0068, abs(t + T + .002) - .0014)))
  }
  return skin(field, [-.05, WRIST - .19, -.08], [.0, WRIST - .0, .11], .0015, 900, (x, y, z, g) => {
    const [l, w, t] = phoneAt(x, y, z), glass = [.012, .013, .016, .12]
    if (t > T - .0008 && face(l, w, .003) < 0) return [.1, .15, .22, 0]
    if (t < -T - .001) return lenses.some(([a, b]) => hypot(l - a, w - b) < .0068) ? glass : [.8, .81, .83, .35]
    return abs(t) < T - .001 || t > 0 ? [.7, .72, .75, .3] : [.93, .94, .95, .35]
  })
})

const shirt = rgb(0x6f8a96), coat = rgb(0x35506e), jeans = rgb(0x2d3f5c), dark = rgb(0x232a36)
// The shoulders slope from the neck to where the sleeves begin, as wide as those are.
const SHOULDER = [.183, .45, 0]
const squashed = f => (x, y, z) => f(x * .64, y, z)
const trunk = by => cut(.012, join(.07, squashed(rod([0, -.08, 0], [0, .36, .005], .106 + by, .104 + by)), both(rod([.015, .5, .008], SHOULDER, .046 + by, .049 + by))), (x, y) => y + .06)
const ring = (y, r, thick) => (x, u, z) => { const q = hypot(x, (z - .016) * .95) - r, h = u - y + z * .3; return hypot(q, h) - thick }
// A sleeve is turned in rings from [height, radius] pairs downwards, so that it bends evenly.
const sleeve = (rings, color, N = 12) => {
  const index = [], position = [], look = []
  rings.forEach(([y, r], i) => {
    const [p, q] = [rings[max(0, i - 1)], rings[min(rings.length - 1, i + 1)]], l = hypot(p[0] - q[0], q[1] - p[1])
    for (let k = 0; k < N; k++) {
      const a = k / N * 2 * Math.PI, v = i * N + k, w = i * N + (k + 1) % N, u = (p[0] - q[0]) / l
      position.push(r * cos(a), y, r * sin(a)); look.push(...color, .85, u * cos(a), (q[1] - p[1]) / l, u * sin(a))
      if (i) index.push(v - N, w, v, v - N, w - N, w)
    }
  })
  return pack(index, position, look)
}
const shoulder = r => [90, 60, 30].map(a => a * Math.PI / 180).map(a => [r * sin(a), r * cos(a)])
const legs = both(join(.02, oval([.05, -.01, .0], [.115, .085, .11]), rod([.085, -.005, .03], [.115, -.05, .37], .079, .058), rod([.115, -.05, .37], [.12, -.3, .67], .057, .044)))
const leather = [.02, .02, .022, .6]
const seated = color => merged(skin(legs, [-.21, -.4, -.14], [.21, .12, .87], .0085, 420, plain(color, .9)), skin(both(oval([.12, -.325, .72], [.045, .04, .125], -.5)), [-.21, -.45, .55], [.21, -.2, .87], .0085, 160, () => leather))
const standing = color => merged(
  skin(cut(.006, join(.03, rod([0, .02, 0], [0, -.4, .008], .073, .062), rod([0, -.4, .008], [0, -.8, 0], .062, .054)), (x, y) => y + .765), [-.1, -.8, -.1], [.1, .12, .1], .007, 260, plain(color, .9)),
  skin(cut(.004, join(.03, oval([0, -.795, .045], [.048, .046, .125]), rod([0, -.79, -.02], [0, -.72, -.01], .042, .04)), (x, y) => y + .825), [-.08, -.84, -.12], [.08, -.67, .2], .006, 160, () => leather))
const box = [[-.28, -.1, -.15], [.28, .6, .16]]
const jacket = join(.02, trunk(.012), join(.012, ring(.55, .064, .017), ring(.575, .064, .015)))
const zip = () => skin((x, y, z) => max(jacket(x, y, z) - .005, abs(x) - .006, .03 - z, -.05 - y, y - .58), [-.02, -.07, .02], [.02, .6, .16], .003, 90, plain(dark, .5))

/** What makes each part: its index, position, normal and colour. */
export const parts = {
  calm: () => face(look, false), caught: () => face(look, true),
  hair: () => skin(thatch, [-.115, -.11, -.14], [.115, .16, .12], .0036, 700, plain(brown)),
  beanie: () => merged(skin(cut(.004, cap(.012), (x, y, z) => brim(y, z) - .03), [-.12, -.05, -.15], [.12, .18, .13], .0036, 500, plain(red, .95)), skin(cuff, [-.12, -.05, -.15], [.12, .18, .13], .0036, 500, plain(blend(red, [0, 0, 0], .25), .95))),
  grip: () => arm('grip'), hold: () => merged(arm('hold'), phone()), rest: () => arm('rest'),
  shirtSleeve: () => sleeve([...shoulder(.05), [0, .05], [-.08, .051], [-.165, .054], [-.17, .052], [-.168, .036]], shirt),
  coatSleeve: () => merged(sleeve([...shoulder(.06), ...[0, .08, .15, .19, .22, .25, .28, .31, .35, .39, .42].map(y => [-y, lerp(.06, .044, y / .42)])], coat), sleeve([[-.405, .04], [-.405, .047], [-.408, .049], [-.445, .046], [-.448, .044], [-.446, .03]], dark)),
  shirt: () => skin(join(.004, trunk(0), ring(.537, .055, .01)), ...box, .0075, 700, plain(shirt, .88)),
  coat: () => merged(skin(jacket, ...box, .0075, 800, plain(coat, .85)), zip()),
  jeans: () => seated(jeans), trousers: () => seated(dark), jeansLeg: () => standing(jeans), trousersLeg: () => standing(dark),
  // For the townspeople, whose colours peopleModel.ts gives.
  head: () => merged(skin(bare(faces.dots), [-.1, -.225, -.12], [.1, .13, .13], .0055, 380, plain(tan), (x, y, z) => y > -.14 && y < .08), skin(both(oval([.0295, .002, .0725], [.0075, .0095, .006])), [-.05, -.02, .05], [.05, .02, .09], .002, 56, plain(black, .35))),
  crop: () => skin(thatch, [-.115, -.11, -.14], [.115, .16, .12], .006, 170, plain(tan)), chin: () => skin(jaw(.01), [-.1, -.14, -.03], [.1, .04, .12], .006, 90, plain(tan)),
  tee: () => skin(trunk(0), ...box, .009, 220, plain(tan)), parka: () => skin(trunk(.022), ...box, .009, 240, plain(tan)),
  palm: () => skin(join(.016, wrist, hands.rest), [-.075, WRIST - .19, -.07], [.06, WRIST + .03, .1], .003, 190, skinned, (x, y) => y < WRIST + .015, true),
}
