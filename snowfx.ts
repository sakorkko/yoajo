import * as T from 'three/webgpu'
import { cos, dot, exp, length, mix, sin, smoothstep, uniform, uv, vec3 } from 'three/tsl'
import { puffs } from './puffs.js'
import { cover, groundHeight, ploughed } from './surfaces.js'
import { only, winter } from './season.js'
import { moonlight } from './daytime.js'
import { airlight } from './lights.js'
import type { Vehicle } from './driving.js'
import type { Contact } from './trails.js'

// Snow spray for winter driving.
export function createSnowFx(scene: T.Scene) {
  const uTailPos = uniform(new T.Vector3())
  const uTailCol = uniform(new T.Vector3(1, .16, .2))
  const uTailStr = uniform(0)

  const { mesh, emit, tick, flush, rand } = puffs(scene, 768, ({ spawn, velocity, meta, age, t }) => {
    // Soft horizontal air-drag (k = 1.6 /s) and buoyant rising powder arc so plumes stay above the bumper.
    const hDrag = exp(age.mul(-1.6)).oneMinus().div(1.6)
    const rise = velocity.y.mul(age).mul(exp(age.mul(-.7))).sub(age.mul(age).mul(.45))
    const pos = spawn.add(vec3(velocity.x.mul(hDrag), rise, velocity.z.mul(hDrag)))
    const q = uv().sub(.5)
    const puff = smoothstep(.5, .02, length(q)).pow(1.65)
    const wisp = sin(q.x.mul(13).add(meta.y.mul(6.283))).mul(cos(q.y.mul(11).sub(meta.y.mul(4.1)))).mul(.18).add(.9)
    const fade = smoothstep(0, .06, t).mul(smoothstep(.22, 1, t).oneMinus())
    const delta = pos.sub(uTailPos)
    const tailGlow = exp(dot(delta, delta).mul(-.09)).mul(uTailStr).mul(meta.w).clamp(0, .62)
    return {
      position: pos,
      scale: meta.x.mul(t.mul(1.75).add(.7)),
      color: mix(vec3(.84, .89, .97).mul(airlight(pos).max(moonlight)), uTailCol, tailGlow),
      opacity: puff.mul(wisp).mul(fade).mul(meta.z),
    }
  })
  only(mesh, true)

  // Ground snow factor at a wheel contact: highest on snowbanks and off-road snow, subtle on ploughed road/ice.
  const snowAt = (x: number, z: number, y: number, ox = 0, oz = 0) => {
    const ground = cover(x, z, y)
    if (ground === 'solid') return 0
    if (ploughed(x, z) || ploughed(x + ox, z + oz) === 'main') return 1.45
    if (ground === 'snow') return 1.25
    if (ground === 'ice') return .55
    return .38
  }

  const acc: number[] = []

  return {
    burst(x: number, y: number, z: number, vx: number, vy: number, vz: number, count = 8, size = .44) {
      if (!winter) return
      for (let i = 0; i < count; i++) {
        const s = .7 + rand() * .7
        emit(
          x + (rand() - .5) * .32,
          y + .1 + rand() * .18,
          z + (rand() - .5) * .32,
          vx * s + (rand() - .5) * 2.2,
          vy * s + .9 + rand() * 1.9,
          vz * s + (rand() - .5) * 2.2,
          .45 + rand() * .38,
          size * (.85 + rand() * .5),
          .46 + rand() * .2,
          1,
        )
      }
    },
    update(v: Vehicle, contacts: Contact[], dt: number, braking: boolean, throttle: boolean, riding: boolean) {
      if (!winter) {
        acc.length = 0
        return
      }
      tick(dt)
      const p = v.pos, speed = Math.abs(v.speed)
      const c = Math.cos(v.angle), s = Math.sin(v.angle)
      const dir = v.angle - v.slip
      const tx = Math.sin(dir), tz = -Math.cos(dir)
      const backX = -tx * Math.sign(v.speed || 1), backZ = -tz * Math.sign(v.speed || 1)
      const rightX = Math.cos(dir), rightZ = Math.sin(dir)

      // Update tail-lamp glow origin once per frame (free shader tint on nearby puffs).
      const { spray } = v.ride
      if (spray) {
        const [y, z] = spray.tail
        uTailPos.value.set(p.x - s * z, p.y + y, p.z + c * z)
      }
      uTailStr.value = !spray ? 0 : braking ? .95 : .52
      uTailCol.value.set(1, braking ? .24 : .14, braking ? .18 : .18)

      if (spray && riding && !v.airborne && speed > .8) {
        const slipBoost = Math.min(2.6, Math.abs(v.slip) * 4.4)
        const speedNorm = Math.min(1.8, speed / 16)
        const power = throttle ? spray.gas : 1
        // The rear wheels or track throw snow; the front ones burst separately when clipping a bank.
        contacts.slice(2).forEach(([lx, z], i) => {
          const lz = z + spray.back
          const wx = p.x + lx * c - lz * s
          const wz = p.z + lx * s + lz * c
          const sideSign = lx < 0 ? -1 : lx > 0 ? 1 : 0
          const surf = snowAt(wx, wz, p.y, sideSign * .22 * c, sideSign * .22 * s)
          if (surf <= 0) { acc[i] = 0; return }
          const rate = spray.rate * surf * (speedNorm * .95 + slipBoost * 1.05) * power
          acc[i] = Math.min(16, (acc[i] ?? 0) + rate * dt)
          const n = Math.floor(acc[i])
          acc[i] -= n
          const wy = groundHeight(wx, wz, p.y)
          for (let k = 0; k < n; k++) {
            const kick = spray.kick * speed + slipBoost * 1.3 + rand() * 1.2
            const out = (sideSign * (.75 + surf * .85) + (rand() - .5) * spray.fan) * (.72 + speedNorm * .6)
            const lift = (1.35 + speedNorm * 1.1 + surf * .8 + slipBoost * .45) * spray.lift * (.8 + rand() * .42)
            emit(
              wx + sideSign * .14 * c + backX * (.55 + rand() * .4) + rightX * (rand() - .5) * spray.wide,
              wy + .16 + rand() * .14,
              wz + sideSign * .14 * s + backZ * (.55 + rand() * .4) + rightZ * (rand() - .5) * spray.wide,
              backX * kick + rightX * out,
              lift,
              backZ * kick + rightZ * out,
              (.38 + rand() * .3) * spray.life,
              spray.size * (.82 + surf * .3 + slipBoost * .12) * (.84 + rand() * .36),
              Math.min(.58, (.2 + surf * .2 + slipBoost * .09) * spray.alpha),
              1,
            )
          }
        })

        // Bank-clip bursts from the front wheels when driving into a snowbank at speed.
        const clips: [number, number][] = [[0, v.clip.left], [1, v.clip.right]]
        for (const [wi, strength] of clips) {
          if (strength <= .08) continue
          const [lx, lz] = contacts[wi]
          const wx = p.x + lx * c - lz * s, wz = p.z + lx * s + lz * c
          const wy = groundHeight(wx, wz, p.y)
          const sideSign = lx < 0 ? -1 : 1
          const out = sideSign * (1.2 + strength * 2.2)
          const kick = .18 * speed + 1.2
          this.burst(wx, wy, wz, backX * kick + rightX * out, 1.4 + strength * 1.8, backZ * kick + rightZ * out, Math.max(2, Math.round(strength * 6)), .34 + strength * .16)
        }
      } else {
        acc.length = 0
      }
      flush()
    },
  }
}
