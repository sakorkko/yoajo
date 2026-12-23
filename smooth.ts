// A road's level along its length. Whittaker smoother: the profile closest to the weighted samples for a penalty `stiffness` on its
// second differences, by a banded LDLᵀ solve. Samples weighted 0 (over the culvert) are bridged
// and heavy ones (the main route's core) are held to, so ways meet it level.
export function smooth(ys: number[], weights: number[], stiffness: number) {
  const n = ys.length, d = new Float64Array(n), l1 = new Float64Array(n), l2 = new Float64Array(n), h = new Float64Array(n)
  const a0 = Float64Array.from(weights), a1 = new Float64Array(n), a2 = new Float64Array(n)
  for (let i = 0; i + 2 < n; i++) {
    a0[i] += stiffness; a0[i + 1] += 4 * stiffness; a0[i + 2] += stiffness
    a1[i] -= 2 * stiffness; a1[i + 1] -= 2 * stiffness; a2[i] += stiffness
  }
  for (let i = 0; i < n; i++) {
    d[i] = a0[i] - (i > 0 ? l1[i - 1] ** 2 * d[i - 1] : 0) - (i > 1 ? l2[i - 2] ** 2 * d[i - 2] : 0)
    l1[i] = (a1[i] - (i > 0 ? l2[i - 1] * l1[i - 1] * d[i - 1] : 0)) / d[i]
    l2[i] = a2[i] / d[i]
    h[i] = weights[i] * ys[i] - (i > 0 ? l1[i - 1] * h[i - 1] : 0) - (i > 1 ? l2[i - 2] * h[i - 2] : 0)
  }
  for (let i = n - 1; i >= 0; i--) h[i] = h[i] / d[i] - (i + 1 < n ? l1[i] * h[i + 1] : 0) - (i + 2 < n ? l2[i] * h[i + 2] : 0)
  return h
}
