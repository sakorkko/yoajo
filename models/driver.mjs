// The driver of the player's cars, sculpted as distance fields: x to the right, y up and z ahead, in metres. build-models.mjs
// turns the parts into driver.glb, facing -z, and driver.ts seats them. Arms and sleeves hang from the shoulder, right ones
// only, as do the legs that personModel.ts walks on from the hip; the head is about the point between its ears, and the body,
// leaning back in its seat, about the hips.
import { MeshoptSimplifier } from 'meshoptimizer'

await MeshoptSimplifier.ready

// The bones' lengths, as in driver.ts.
const UPPER = .25, LOWER = .225
const WRIST = -UPPER - LOWER

const { sqrt, abs, min, max, sin, cos, atan2, exp } = Math
// Math.hypot is ten times as slow.
const hypot = (a, b, c = 0) => sqrt(a * a + b * b + c * c)
const clamp = t => max(0, min(1, t)), step = (a, b, t) => { const s = clamp((t - a) / (b - a)); return s * s * (3 - 2 * s) }
const lerp = (a, b, t) => a + (b - a) * t

// Shapes are functions of a place that say how far off their surface is, below 0 inside.
const oval = ([a, b, c], [r, s, t], tilt = 0, turn = 0) => {
  const u = cos(tilt), v = sin(tilt), m = cos(turn), n = sin(turn)
  return (x, y, z) => {
    x -= a; y -= b; z -= c
    if (turn) [x, z] = [x * m + z * n, z * m - x * n]
    if (tilt) [y, z] = [y * u + z * v, z * u - y * v]
    const k = hypot(x / r, y / s, z / t)
    return k < 1e-5 ? -min(r, s, t) : k * (k - 1) / hypot(x / r / r, y / s / s, z / t / t)
  }
}
const rod = ([a, b, c], [d, e, f], r, s = r) => {
  const u = d - a, v = e - b, w = f - c, l = u * u + v * v + w * w
  return (x, y, z) => {
    x -= a; y -= b; z -= c
    const t = clamp((x * u + y * v + z * w) / l)
    return sqrt((x - u * t) ** 2 + (y - v * t) ** 2 + (z - w * t) ** 2) - r - (s - r) * t
  }
}
const chain = (points, radii) => join(.004, ...points.slice(1).map((p, i) => rod(points[i], p, radii[i], radii[i + 1])))
const slab = ([a, b, c], [r, s, t], round) => (x, y, z) => {
  x = abs(x - a) - r + round; y = abs(y - b) - s + round; z = abs(z - c) - t + round
  return hypot(max(x, 0), max(y, 0), max(z, 0)) + min(max(x, y, z), 0) - round
}
const smin = (a, b, k) => { const h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * k / 4 }
const join = (k, ...all) => (x, y, z) => { let d = all[0](x, y, z); for (let i = 1; i < all.length; i++) d = smin(d, all[i](x, y, z), k); return d }
const cut = (k, f, g) => (x, y, z) => -smin(-f(x, y, z), g(x, y, z), k)
const both = f => (x, y, z) => f(abs(x), y, z)
const grown = (f, by) => (x, y, z) => f(x, y, z) - by(x, y, z)

const rgb = hex => [hex >> 16, hex >> 8 & 255, hex & 255].map(v => (v / 255) ** 2.2)
const blend = (a, b, t) => a.map((v, i) => lerp(v, b[i], t))

/** Skins a field with about `tris` triangles, coloured by `paint` and darker in its hollows. A fourth number of a colour is its roughness, or 0 for what shines by itself. */
function skin(field, lo, hi, cell, tris, paint, keep = () => true) {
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
    for (let q = 1; q < 6; q++) shade += max(0, q * .006 - field(...p.map((v, r) => v + g[r] * q * .006))) / q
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
const merged = (...parts) => parts.reduce((all, p) => ({
  index: [...all.index, ...p.index.map(i => i + all.position.length / 3)], position: [...all.position, ...p.position], normal: [...all.normal, ...p.normal], color: [...all.color, ...p.color],
}))

const tan = rgb(0xdcab8b), rosy = rgb(0xc98270), lip = rgb(0xb06a5e), brown = rgb(0x4a3322), stubble = rgb(0xa98a76)
const wave = (x, y, z) => sin(x * 61 + sin(y * 47) * 1.7) * sin(y * 53 + 1.3 + sin(z * 41) * 1.4) * sin(z * 57 + 2.1)

const EYE = [.0315, .001, .0705]
// `open` drops the jaw, `brow` lifts the eyebrows and `wide` the eyelids, in metres.
function face({ open, brow, wide }, tris = 3900, keep) {
  const j = -open * .75, m = -.0685 - open * .4
  const brows = both(chain([[.0125, .0225 + brow * 1.25, .0912], [.031, .0258 + brow * 1.05, .0855], [.0515, .0175 + brow * .55, .067]], [.0033, .0033, .0016]))
  const lips = both(join(.003, chain([[0, m + .0052 + open * .5, .0965], [.009, m + .006 + open * .45, .095], [.0245 - open * .3, m, .0845]], [.0039, .0041, .0026]), chain([[0, m - .0058 - open * .55, .0955 - open * .15], [.012, m - .005 - open * .45, .0925 - open * .15], [.0225 - open * .3, m - .001, .0845]], [.005, .0043, .0026])))
  const mouth = oval([0, m, .092], [.0205 - open * .25, .0008 + open * .62, .02])
  const flesh = both(join(.016,
    oval([0, .036, -.013], [.0755, .081, .095]), oval([0, .006, .03], [.0665, .082, .057]), oval([0, -.056 + j, .034], [.048, .046, .052]),
    rod([.045, -.054 + j * .5, .004], [.014, -.1 + j, .066], .0165, .0125), oval([0, -.1 + j, .074], [.0155, .013, .0125]), oval([.038, -.05 + j * .5, .038], [.02, .024, .026]),
    oval([.043, -.024, .055], [.022, .016, .023]), rod([.012, .0165, .083], [.048, .019, .064], .0105, .009), oval([0, -.064 + j * .5, .066], [.032, .029, .0285])))
  const nose = both(join(.009, rod([0, .013, .086], [0, -.029, .1035], .0068, .0092), oval([0, -.034, .105], [.0108, .0098, .0112]), oval([.0125, -.0375, .0935], [.0075, .0075, .0105])))
  const socket = oval([.0325, .001, .096], [.02, .0125, .0165]), lids = oval(EYE, [.0162, .0148, .0146]), gap = oval([EYE[0], .0008 + wide * .3, .087], [.0142, .0052 + wide, .02])
  const ear = cut(.004, join(.006, oval([.079, .001, -.006], [.0075, .031, .0185], .25, -.35), oval([.0765, -.025, .003], [.006, .011, .009])), oval([.0865, .003, -.001], [.0075, .0195, .0105], .25, -.35))
  const neck = both(join(.02, rod([0, -.05, -.024], [0, -.148, -.018], .049, .047), rod([.052, -.05, -.025], [.013, -.16, .014], .011, .012), oval([0, -.13, .017], [.011, .014, .012])))
  let field = join(.018, flesh, neck)
  field = join(.007, field, nose)
  field = cut(.012, field, both(socket))
  field = join(.0045, field, both(lids))
  field = cut(.0022, field, both(gap))
  field = join(.005, field, both(ear))
  field = join(.0035, field, lips)
  field = cut(.0025, field, mouth)
  field = cut(.003, field, both(oval([.0062, -.0455, .0985], [.0036, .0045, .0048])))
  field = join(.0015, field, brows)
  const paint = (x, y, z) => {
    const u = abs(x)
    let c = blend(tan, rosy, .5 * exp(-(((u - .043) / .02) ** 2 + ((y + .03) / .018) ** 2)) * +(z > 0) + .4 * exp(-(((y + .034) / .012) ** 2 + (u / .015) ** 2)) * +(z > .08) + .45 * step(.074, .084, u) * +(y > -.05))
    c = blend(c, stubble, .55 * step(-.03, -.052, y) * step(-.015, .012, z) * step(-.135, -.105, y) + .35 * step(.016, .006, u) * step(-.043, -.047, y) * step(-.064, -.058, y))
    c = blend(c, lip, step(.0016, -.0004, lips(x, y, z)) * .65)
    if (mouth(x, y, z) < .0008) c = blend(c, rgb(0x3a1512), z > .0885 - open ? .5 : 1)
    if (gap(u, y, z) < .0012 && z > .07) c = blend(c, brown, .55)
    return [...blend(c, brown, step(.0011, .0001, brows(x, y, z))), .62]
  }
  const made = skin(field, [-.1, -.215, -.13], [.1, .13, .13], .0025, tris, paint, keep)
  if (open < .004) return made
  // The upper teeth, just inside.
  return merged(made, skin(join(.001, oval([0, m + open * .46, .0745], [.0165, .0042, .0125])), [-.02, m - .01, .06], [.02, m + .02, .09], .0012, 90, () => [...rgb(0xe9e2d2), .3]))
}
// An eyeball in rings about where it looks, so that the iris and the pupil have clean edges.
function eyes(up, N = 14) {
  const rings = [[0, 0x0a0a0c], [.2, 0x0a0a0c], [.2, 0x4f7388], [.44, 0x35525f], [.44, 0xf6f3ee], [.8, 0xefe8e0], [1.25, 0xc9a99c]].filter(([a]) => N > 9 || a < .9)
  return merged(...[-1, 1].map(s => {
    const index = [], position = [], look = []
    rings.forEach(([a, hex], i) => {
      for (let q = 0; q < N; q++) {
        const t = q / N * 2 * Math.PI, u = sin(a) * sin(t), n = [sin(a) * cos(t) - s * .05, u * cos(up) + cos(a) * sin(up), cos(a) * cos(up) - u * sin(up)]
        position.push(...n.map((v, k) => (k ? EYE[k] : s * EYE[0]) + v * .0131)); look.push(...rgb(hex), i > 3 ? .28 : .2, ...n)
        const v = i * N + q, w = i * N + (q + 1) % N
        if (i) index.push(v - N, v, w, v - N, w, w - N)
      }
    })
    return pack(index, position, look)
  }))
}

const skull = join(.02, oval([0, .036, -.013], [.0755, .081, .095]), oval([0, .02, .02], [.066, .075, .062]))
const thatch = (() => {
  // Combed forward from the crown and over to one side.
  const strands = (x, y, z) => { const a = atan2(x + .01, z + .045), r = hypot(x + .01, z + .045); return .0021 * sin(a * 26 + r * 60 + 2 * sin(y * 70)) + .0016 * sin(a * 47 - r * 45) }
  const mass = join(.02, grown(skull, (x, y, z) => .0085 + .006 * step(.03, .1, y) + strands(x, y, z)), oval([.012, .1, .043], [.05, .021, .042], .35))
  const line = (x, y, z) => { const u = abs(x); return -(y - lerp(.072 - 6 * u * u + .1 * x + .0025 * sin(x * 190), -.075, step(.055, -.075, z)) + .0025 * sin(z * 260)) * .8 }
  const beard = both(rod([.075, .03, .014], [.0735, -.014, .012], .0065, .0045)), clear = both(oval([.088, 0, -.004], [.016, .036, .024], .2))
  return join(.004, (x, y, z) => max(cut(.004, grown(mass, (x, y, z) => .4 * strands(x, y, z)), clear)(x, y, z), line(x, y, z)), beard)
})()
const hairs = (x, y, z) => { const a = atan2(x + .01, z + .045); return [...blend(brown, rgb(0x6d4c31), .5 + .5 * sin(a * 26 + 2 * sin(y * 70) + 60 * hypot(x + .01, z + .045))), .7] }
// The cuff's lower edge: over the eyebrows, halfway down the ears and low in the neck.
const brim = (y, z) => y - lerp(.047, -.022, step(.075, -.08, z))
const beanie = (() => {
  const ribs = (x, z) => .0013 * sin(atan2(x, z + .012) * 44), dome = join(.03, skull, oval([0, .098, -.03], [.052, .045, .062]))
  return (x, y, z) => { const e = brim(y, z); return max(dome(x, y, z) - .0125 - .0055 * step(.05, .043, e) * step(-.004, .004, e) - ribs(x, z), -e * .95, dome(x, y, z) * -1 + .002 - .03 * step(.02, .1, e)) }
})()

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
// Of the townspeople peopleModel.ts wants the head as far as a hat or the hair leaves it bare, and one hand from the wrist.
const crowd = {
  head: () => merged(face(calm, 640, (x, y, z) => y > -.13 && y < .075 && (z > -.05 || y < -.03)), eyes(0, 6)),
  palm: () => skin(join(.016, wrist, hands.rest), [-.075, WRIST - .19, -.07], [.06, WRIST + .03, .1], .003, 190, skinned, (x, y) => y < WRIST + .015),
}
const arm = name => skin(join(.02, limb, join(.016, wrist, hands[name])), [-.075, WRIST - .175, -.07], [.06, -.06, .1], .0022, 2000, skinned, (x, y) => y < -.12)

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

// Creases across a sleeve, most of them inside the elbow, and a seam at its end.
const creases = (y, a, deep) => deep * (exp(-(((y + UPPER) / .075) ** 2)) * 1.3 + .35) * sin(y * 175 + 2.2 * sin(a + 1) + 1.4 * sin(y * 47))
const along = (y, z) => y * .97 - z * .24, hemmed = f => (x, y, z) => max(f(x, y, z), -.055 - along(y, z))
const shirt = rgb(0x6f8a96), coat = rgb(0x35506e), jeans = rgb(0x2d3f5c), dark = rgb(0x232a36)
const sleeves = {
  shirt: () => skin(cut(.002, grown(join(.02, oval([-.01, -.01, 0], [.052, .052, .057]), rod([0, -.02, 0], [.002, -.17, .002], .056, .061)), (x, y, z) => creases(y - .16, atan2(z, x), .0022) + .0018 * step(-.152, -.155, y)), rod([0, -.168, 0], [0, -.3, 0], .055, .08)),
    [-.09, -.19, -.09], [.09, .08, .09], .0042, 560, (x, y) => [...blend(shirt, [0, 0, 0], y > -.151 && y < -.147 ? .3 : 0), .88], (x, y, z) => y > -.171),
  coat: () => skin(join(.012, grown(join(.03, oval([-.004, 0, 0], [.066, .064, .07]), rod([0, -.02, 0], [0, -UPPER, 0], .064, .057), rod([0, -UPPER, 0], [0, WRIST + .035, 0], .057, .046)), (x, y, z) => creases(y, atan2(z, x), .004)), rod([0, WRIST + .036, 0], [0, WRIST + .012, 0], .0405, .0385)),
    [-.1, WRIST - .04, -.1], [.1, .1, .1], .0046, 1000, (x, y) => [...y < WRIST + .038 ? dark : coat, .85]),
}

const fold = (x, y, z) => .0032 * sin((y * .8 - abs(x) * .9) * 95 + 3 * sin(x * 23 + 1) + 2 * sin(y * 17)) * exp(-(((y - .27) / .15) ** 2)) + .0045 * sin(y * 120 + 2.4 * sin(x * 19 + .6)) * exp(-(((y - .09) / .06) ** 2)) + .0015 * wave(x, y, z)
const trunk = by => both(join(.05, oval([0, .02, -.002], [.156 + by, .17, .112 + by]), oval([0, .16, -.035], [.143 + by, .14, .098 + by]), oval([0, .325, -.075], [.158 + by, .15, .102 + by]), rod([.05, .468, -.113], [.17, .432, -.105], .046 + by * .6, .05 + by * .6), rod([.02, .53, -.125], [.13, .465, -.11], .042 + by * .4, .036 + by * .4), oval([0, .475, -.135], [.095 + by * .5, .062, .058 + by * .5])))
const legs = both(join(.02, oval([.05, -.01, .0], [.115, .085, .11]), rod([.085, -.005, .03], [.115, -.05, .37], .079, .058), rod([.115, -.05, .37], [.12, -.3, .67], .057, .044)))
const shoes = both(oval([.12, -.325, .72], [.045, .04, .125], -.5))
const lower = grown(legs, (x, y, z) => .004 * sin(z * 90 + 3 * sin(x * 30)) * step(.25, .02, z) + .003 * sin(z * 140 + y * 60) * exp(-(((z - .37) / .06) ** 2)))
const body = {
  shirt: () => {
    const cloth = cut(.004, grown(trunk(0), fold), oval([0, .575, -.105], [.064, .075, .072], .3))
    // A collar folded over, open at the throat.
    const collar = both(join(.012, chain([[0, .561, -.18], [.045, .556, -.162], [.066, .54, -.115], [.047, .508, -.05], [.024, .48, -.027]], [.009, .01, .011, .011, .009]), chain([[0, .54, -.19], [.054, .535, -.166], [.076, .518, -.112], [.06, .482, -.036], [.047, .455, -.014]], [.009, .01, .011, .011, .009]), rod([.058, .5, -.045], [.034, .468, -.02], .0115, .01), rod([.072, .53, -.115], [.052, .496, -.044], .0105, .0105)))
    const band = (x, y, z) => max(abs(x) - .0135, y - .465, .02 - y), front = (x, y, z) => cloth(x, y, z) - .0022 * +(band(x, y, z) < 0 && z > -.06)
    return skin(hemmed(join(.006, front, collar)), [-.27, -.1, -.24], [.27, .6, .15], .005, 2050, (x, y, z) => {
      const button = z > -.06 && abs(x) < .0062 && abs((y - .03) % .085 - .042) < .0062
      return [...button ? rgb(0xe8e6de) : blend(shirt, [0, 0, 0], abs(abs(x) - .0145) < .003 && z > -.06 && y < .46 ? .25 : 0), .88]
    })
  },
  coat: () => {
    // Quilted across, with a zip and a collar that stands round the neck.
    const quilt = (x, y, z) => { const a = along(y, z) / .058; return .0085 * (sqrt(abs(sin(a * Math.PI))) - .55) * step(.5, .46, along(y, z)) + .002 * wave(x * .8, y, z) }
    const puffed = grown(trunk(.014), quilt), around = (x, y, z) => { const q = hypot(x, (z + .108) * .95), h = y - .541 + (z + .108) * .55; return hypot(max(abs(q - .08) - .003, 0), max(abs(h) - .021, 0)) - .0125 - .0016 * sin(h * 190) }
    const throat = (x, y, z) => max(hypot(x, (z + .108) * .95) - .066, .5 - y), zip = (x, y, z) => max(abs(x) - .007, .02 - y)
    const cloth = cut(.004, join(.012, puffed, around), throat)
    return skin(hemmed((x, y, z) => cloth(x, y, z) + .003 * +(zip(x, y, z) < 0 && z > -.07)), [-.29, -.1, -.26], [.29, .63, .17], .0062, 2200, (x, y, z) => [...abs(x) < .0085 && z > -.07 && y > .02 ? rgb(0x15171a) : coat, abs(x) < .0085 ? .5 : .8])
  },
}
const leg = join(.02, rod([0, .02, 0], [0, -.4, .012], .083, .06), rod([0, -.4, .012], [0, -.745, -.006], .06, .053)), shoe = join(.02, oval([0, -.795, .05], [.047, .04, .125]), rod([0, -.79, -.02], [0, -.72, -.01], .042, .04))
const standing = color => skin(join(.003, grown(leg, (x, y, z) => .0045 * sin(y * 95 + 2 * sin(atan2(z, x) + 1)) * (exp(-(((y + .69) / .07) ** 2)) + .5 * exp(-(((y + .41) / .07) ** 2)))), cut(.002, shoe, (x, y) => y + .825)), [-.1, -.84, -.1], [.1, .12, .19], .0062, 620,
  (x, y, z) => y < -.812 ? [.5, .49, .46, .8] : shoe(x, y, z) < .003 ? [.02, .02, .022, .6] : [...color, .9])
const seated = color => skin(join(.004, lower, shoes), [-.21, -.4, -.14], [.21, .12, .87], .0085, 600, (x, y, z) => z > .64 && shoes(x, y, z) < .004 ? [.02, .02, .022, .6] : [...color, .9])

const calm = { open: 0, brow: 0, wide: 0 }, caught = { open: .0125, brow: .0085, wide: .0042 }
const tufts = (x, y, z) => max(thatch(x, y, z), brim(y, z) - .008)
/** What makes each part: its index, position, normal and colour. */
export const parts = {
  calm: () => merged(face(calm), eyes(0)), caught: () => merged(face(caught), eyes(.1)),
  hair: () => skin(thatch, [-.115, -.11, -.14], [.115, .16, .12], .0026, 1600, hairs), tufts: () => skin(tufts, [-.115, -.11, -.14], [.115, .1, .12], .0026, 350, hairs),
  beanie: () => skin(beanie, [-.12, -.05, -.15], [.12, .18, .13], .0026, 1300, (x, y, z) => [...blend(rgb(0xb3262e), rgb(0x6d1218), .35 - .35 * sin(atan2(x, z + .012) * 44)), .95]),
  grip: () => arm('grip'), hold: () => merged(arm('hold'), phone()),
  shirtSleeve: sleeves.shirt, coatSleeve: sleeves.coat, shirt: body.shirt, coat: body.coat, rest: () => arm('rest'),
  ...crowd, jeans: () => seated(jeans), trousers: () => seated(dark), jeansLeg: () => standing(jeans), trousersLeg: () => standing(dark),
}
