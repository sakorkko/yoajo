import * as T from 'three/webgpu'
import { cameraPosition, cameraWorldMatrix, cos, cross, distance, dot, exp, length, mix, sin, smoothstep, texture, uniform, uv, vec2, vec3, vec4 } from 'three/tsl'
import { puffs } from '../render/puffs.js'
import { wheelspin } from '../rides/pro.js'
import { cover, groundHeight } from '../map/surfaces.js'
import { only, winter } from '../weather/season.js'
import { dugIn } from '../rides/sledding.js'
import { depthAt, fallen } from './snowpack.js'
import { night } from '../weather/daytime.js'
import { airlight } from '../render/lights.js'
import { gust, wind } from '../weather/weather.js'
import { relief } from '../weather/wetness.js'
import type { Vehicle } from '../rides/driving.js'
import type { Contact } from './trails.js'

const ramp = T.MathUtils.smoothstep

// The snow that the player's vehicle throws: a light spray off packed snow and ice, and heavy powder out of deep snow.
export function createSnowFx(scene: T.Scene) {
  const uTailPos = uniform(new T.Vector3())
  const uTailCol = uniform(new T.Vector3(1, .16, .2))
  const uTailStr = uniform(0)
  // How steeply the snow rises towards the east and the south where the vehicle is.
  const lies = uniform(new T.Vector2())

  // The last number of a puff is how heavy it is: at 0 fine dust that hangs and goes with the wind, at 1 clods that fall back.
  const { mesh, emit, tick, flush, rand } = puffs(scene, 2048, ({ spawn, velocity, meta, age, t }) => {
    const heavy = meta.w, drag = mix(1.9, .7, heavy)
    const along = exp(age.mul(drag).negate()).oneMinus().div(drag)
    const rise = velocity.y.mul(along).sub(age.mul(age).mul(mix(.16, 3.9, heavy)))
    const blow = wind.mul(gust(spawn).mul(5).add(1.5)).mul(age.sub(along)).mul(heavy.mul(.8).oneMinus())
    const pos = spawn.add(vec3(velocity.x.mul(along).add(blow), rise, velocity.z.mul(along)))
    const q = uv().sub(.5), turn = meta.y.mul(6.283), size = meta.x.mul(mix(t.sqrt().mul(2.1).add(.5), t.mul(1.2).add(.7), heavy))
    const soft = smoothstep(.5, mix(.02, .14, heavy), length(q)).pow(mix(1.5, 1, heavy))
    const wisp = sin(q.x.mul(13).add(turn)).mul(cos(q.y.mul(11).sub(turn.mul(.65)))).mul(.18).add(.9)
    // Heavy snow is torn into lumps and grains.
    const torn = texture(relief, q.mul(1.3).add(vec2(turn, turn.mul(1.7)))).r.mul(.5).add(texture(relief, q.mul(4.3).add(vec2(turn.mul(2.3), turn))).r.mul(.5))
    const body = mix(wisp, smoothstep(.34, .66, torn.add(soft.mul(.3)).sub(t.mul(.12))), heavy)
    const fade = smoothstep(0, .05, t).mul(smoothstep(.3, 1, t).oneMinus())
    // It thins out into the snow it falls on, sooner on a slope, which would cut it off in straight lines, right before the camera, and where it would hide the vehicle from the camera.
    const far = distance(cameraPosition, pos), sight = uTailPos.sub(cameraPosition), aside = length(cross(pos.sub(cameraPosition), sight.normalize())).div(far.max(.1))
    const veil = smoothstep(.04, .26, aside).max(smoothstep(-.3, 1.5, far.sub(length(sight)))).mul(.68).add(.32)
    const corner = pos.sub(spawn).add(cameraWorldMatrix.mul(vec4(q.mul(size), 0, 0)).xyz)
    const above = smoothstep(-.25, .25, corner.y.sub(dot(corner.xz, lies)).add(.2).sub(length(lies).mul(.6))).mul(smoothstep(.7, 3.2, far).mul(veil).toVarying())
    const delta = pos.sub(uTailPos)
    const tailGlow = exp(dot(delta, delta).mul(-.55)).mul(uTailStr).mul(night).mul(.55)
    // Lit from above, and shaded below where it is thick.
    const shade = mix(mix(.92, .7, heavy), 1.04, smoothstep(-.35, .3, q.y.add(torn.sub(.5).mul(heavy).mul(.5))))
    return {
      position: pos,
      scale: size,
      color: mix(mix(vec3(.98, 1, 1.03), vec3(.76, .88, 1.1), night).mul(airlight(pos)).mul(shade), uTailCol.mul(.8), tailGlow),
      opacity: soft.mul(body).mul(fade).mul(above).mul(meta.z),
    }
  })
  only(mesh, true)

  // Ground snow factor at a wheel contact: highest in off-road snow, subtle on ploughed road/ice.
  const snowAt = (x: number, z: number, y: number, ox = 0, oz = 0) => {
    const ground = cover(x, z, y)
    if (ground === 'solid') return 0
    if (ground === 'snow' || cover(x + ox, z + oz, y) === 'snow') return 1.35
    if (ground === 'ice') return .55
    return .38
  }

  const acc: number[] = []
  let deep = 0, falling = 0, inside = true

  // Deep snow, thrown in the vehicle's own directions: `ahead` along its travel and `right` across it, from `z` behind its middle.
  function powder(v: Vehicle, contacts: Contact[], dt: number, throttle: boolean) {
    const { pos: p, ride } = v, speed = Math.abs(v.speed), way = Math.sign(v.speed || 1)
    const c = Math.cos(v.angle), s = Math.sin(v.angle), dir = v.angle - v.slip, dx = Math.sin(dir) * way, dz = -Math.cos(dir) * way
    const nose = ride.box.nose, sled = !!ride.skis, base = p.y + v.sink - groundHeight(p.x, p.z, p.y)
    // How deep it lies before the vehicle, which has not pressed that down yet.
    const [ax, az] = [p.x + dx * (nose + .5), p.z + dz * (nose + .5)]
    lies.value.set(groundHeight(p.x + 2, p.z, p.y) - groundHeight(p.x - 2, p.z, p.y), groundHeight(p.x, p.z + 2, p.y) - groundHeight(p.x, p.z - 2, p.y)).divideScalar(4)
    const was = inside
    inside = fallen(p.x, p.z, p.y) > .2
    if (inside && !was) deep = ramp(v.sink, .08, .5)
    deep = T.MathUtils.damp(deep, inside ? ramp(depthAt(ax, az, p.y), .08, .5) : 0, 7, dt)
    // Hard ground throws it back up at once. Whoever drives into the snow from a road bursts it too.
    const landed = falling < -1.5 && (!v.airborne || v.vy > 0) ? -falling : inside && !was && !v.airborne && speed > 5 ? speed * .5 : 0
    falling = v.airborne ? v.vy : 0
    if (v.airborne && !landed) return
    const some = (rate: number) => Math.min(24, Math.floor(rate * dt + rand()))
    const fling = (x: number, y: number, z: number, ahead: number, up: number, right: number, life: number, size: number, alpha: number, heavy: number) => {
      const wx = p.x + x * c - z * s, wz = p.z + x * s + z * c
      emit(wx, base + groundHeight(wx, wz, p.y) + y, wz, dx * ahead + c * right, up, dz * ahead + s * right, life, size * (.75 + rand() * .5), alpha * (.75 + rand() * .5), heavy)
    }
    for (let n = landed ? Math.round(Math.min(9, landed) * (3 + 9 * deep)) : 0; n--;) {
      const a = rand() * 6.283, out = (1.2 + landed * .45) * (.5 + rand() * .7), dust = rand() < .25
      fling(Math.cos(a) * ride.box.w * .8, .1, Math.sin(a) * nose * .8, speed * .4 - Math.sin(a) * out, (dust ? .8 : 1.4) + landed * .22 * rand(), Math.cos(a) * out,
        dust ? 1.8 + rand() : .7 + rand() * .4, dust ? .9 : .55, dust ? .22 : .6, dust ? .05 : .8)
    }
    // What a stuck sled carries on its boards slides off as it is rocked.
    if (v.shake) for (let n = 26; n--;)
      fling(v.shake * ride.box.w * (.5 + rand() * .7), .1 + rand() * .25, (rand() - .4) * 2.4, 0, .4 + rand() * 1.3, v.shake * (.5 + rand() * 1.6), .6 + rand() * .5, .42, .75, .6 + rand() * .4)
    // Where a fallen sled or its rider comes down it bursts up all round.
    for (const [x, y, z, hard] of v.bursts) for (let n = Math.round(hard * 14); n--;) {
      const a = rand() * 6.283, out = hard * (.25 + rand() * .55), dust = rand() < .3
      emit(x + Math.cos(a) * .7 * rand(), y + rand() * .2, z + Math.sin(a) * .7 * rand(), Math.cos(a) * out, (dust ? .6 : 1.1) + hard * .75 * rand(), Math.sin(a) * out,
        dust ? 1.6 + rand() : .7 + rand() * .5, dust ? 1.1 : .35 + rand() * .3, dust ? .2 : .65, dust ? .05 : .75)
    }
    if (deep < .03 || v.airborne || v.down) return
    const quick = ramp(speed, 2, 18), spin = Math.max(v.spin, wheelspin(v)), churn = Math.min(1, spin / 13 + speed / 30 * (throttle ? 1 : .4))
    // Out of its own hole a stuck sled throws it low, as clods, so that one sees how it lies.
    const low = v.loose || v.body ? 1 - ramp(speed, .5, 4) : 0
    const front = contacts.slice(0, 2), driven = contacts.slice(2), share = (sled ? 1 : .7) / driven.length
    for (const [x, z, width] of driven) {
      // The rooster tail, and the dust that is left hanging behind it.
      for (let n = some(260 * deep * churn * share * (1 - .75 * low)); n--;) {
        const high = rand()
        fling(x + (rand() - .5) * width, .05, z + .3 + rand() * .3, speed * .2 - (spin * .55 + 1) * (.5 + rand() * .7), (1.2 + churn * (1.5 + 4.2 * high)) * (1 - .45 * low), (rand() - .5) * (1.2 + churn * 1.6),
          .75 + high * .6, (.45 + .5 * churn) * (1 - .5 * low), .6 + .3 * churn, .65 + rand() * .35)
      }
      for (let n = some(42 * deep * churn * share * (1 - .9 * low)); n--;)
        fling(x + (rand() - .5) * .5, .3, z + .6 + rand(), speed * .22, .8 + churn * 1.6 * rand(), (rand() - .5) * 1.4, 1.8 + rand() * 1.9, 1.15, .16 + .12 * churn, 0)
    }
    // The bow wave that rolls off each ski or front wheel.
    for (const [x, z] of front) for (let n = some(130 * deep * quick); n--;)
      fling(x * (.9 + rand() * .3), .05, z - (sled ? .55 * rand() : .4), speed * (.45 + rand() * .3), .7 + quick * 2.3 * rand(), Math.sign(x) * (.8 + quick * 2.6 * rand()), .45 + rand() * .45, .4 + .4 * quick, .75, .7 + rand() * .3)
    // At speed some goes up over the bonnet, which drives through it.
    for (let n = some(85 * deep * ramp(speed, 7, 20)); n--;)
      fling((rand() - .5) * ride.box.w * 1.5, .25 + rand() * .3, -nose, speed * (.62 + rand() * .25), 1.5 + rand() * 2.2, (rand() - .5) * 1.6, .4 + rand() * .4, .65, .34, .45)
    // In a metre of it the top is as high as a sled's bonnet, over which it rolls in a low wave.
    if (sled) for (let n = some(110 * ramp(depthAt(ax, az, p.y), .45, 1) * ramp(speed, 1.5, 7)); n--;)
      fling((rand() - .5) * ride.box.w * 1.3, .3 + rand() * .25, -nose * (.75 + rand() * .3), speed * (.72 + rand() * .2), .5 + rand() * 1.1, (rand() - .5) * 1.8, .35 + rand() * .35, .5, .5, .65 + rand() * .3)
    // The wall of snow on the outside of a carve or a slide.
    // One that benches into a slope or rides on an edge throws it off that side, over itself and down the hill.
    const dug = sled ? dugIn(v) : 0, lean = v.lean + dug * 1.2 || v.slip * way * 1.5, carve = Math.min(1, Math.abs(lean)) * Math.max(quick, Math.min(.4, Math.abs(dug)) * ramp(speed, 1, 5)), out = -Math.sign(lean)
    for (let n = some(270 * deep * carve); n--;) {
      const up = rand()
      fling(out * ride.box.w * .75, .05, -.9 + rand() * 2.1, speed * (.3 + rand() * .3), 1 + carve * 4.4 * up, out * (1.4 + carve * 4.2 * (.4 + rand() * .6)), .7 + up * .6, .8, .78, .6 + rand() * .4)
    }
    // There it also rolls in over the bonnet, low, and falls off the uphill ski.
    for (let n = some(150 * deep * Math.min(1, Math.abs(dug) * 1.6) * ramp(speed, 1, 6)); n--;)
      fling(-out * ride.box.w * (.2 + rand()), .15 + rand() * .3, -nose * (.4 + rand() * .55), speed * (.55 + rand() * .25), .6 + rand() * 1.5, out * (.5 + rand() * 2), .45 + rand() * .35, .5, .7, .75 + rand() * .25)
  }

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
          .3,
        )
      }
    },
    update(v: Vehicle, contacts: Contact[], dt: number, braking: boolean, throttle: boolean, riding: boolean) {
      if (!winter) {
        acc.length = v.bursts.length = 0
        return
      }
      tick(dt)
      if (riding) powder(v, contacts, dt, throttle)
      v.shake = v.bursts.length = 0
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

      if (spray && riding && !v.airborne && !v.down && speed > .8) {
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
          const wy = groundHeight(wx, wz, p.y) + depthAt(wx, wz, p.y)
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
              Math.min(.58, (.2 + surf * .2 + slipBoost * .09) * spray.alpha) * (1 - .7 * deep),
              0,
            )
          }
        })

        // Bank-clip bursts from the front wheels when driving into the snow beside a road at speed.
        const clips: [number, number][] = [[0, v.clip.left], [1, v.clip.right]]
        for (const [wi, strength] of clips) {
          if (strength <= .08) continue
          const [lx, lz] = contacts[wi]
          const wx = p.x + lx * c - lz * s, wz = p.z + lx * s + lz * c
          const wy = groundHeight(wx, wz, p.y) + depthAt(wx, wz, p.y)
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
