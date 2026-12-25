import * as T from 'three/webgpu'
import {Fn,If,cos,dot,float,floor,fract,mix,positionView,positionWorld,sin,smoothstep,texture,vec2,vec3} from 'three/tsl'
import {autumn} from '../weather/season.js'
import {blotch,relief} from '../weather/wetness.js'

// The fallen leaves of autumn: `strewn` lays them on a material of the ground, and whirl.ts has a car whirl some up.
// The leaves on the trees are treeLook.ts's, those in the wind windborne.ts's, and those on the grass near by turf.ts's.

/** A fallen leaf's colour by its luck, 0 to 1: mostly a birch's yellow, some orange and brown, and a few of a rowan's red. */
export const leafColor=(luck:T.Node<'float'>)=>mix(mix(vec3(.6,.43,.04),vec3(.5,.24,.03),smoothstep(.35,.6,luck)),mix(vec3(.17,.085,.035),vec3(.4,.05,.025),smoothstep(.85,.9,luck)),smoothstep(.62,.7,luck))
// The wind gathers them in some places and sweeps others bare.
const WIDE=31
const lies=(p:T.Node<'vec2'>)=>smoothstep(.3,.95,texture(relief,p.div(WIDE)).r)
/** How thickly they lie at a place, for scripts. */
export const liesAt=(x:number,z:number)=>T.MathUtils.smoothstep(blotch(x/WIDE,z/WIDE),.3,.95)

const CELL=.07
/** `ground` with leaves on it, as thickly as `many` says, 0 to 1. Far off only their colour is left. */
export const strewn=(ground:T.Node<'vec3'>,many:T.Node<'float'>)=>Fn(()=>{
  const out=ground.toVar()
  If(autumn.greaterThan(0),()=>{
    const p=positionWorld.xz,share=lies(p).mul(many).mul(autumn).clamp().toVar(),at=p.div(CELL),id=floor(at).mod(289)
    const dice=(k:number)=>fract(sin(dot(id,vec2(12.99+k,78.23-k))).mul(4375.85))
    const turn=dice(0).mul(6.283),off=fract(at).sub(.5).sub(vec2(dice(1),dice(2)).sub(.5).mul(.3)),c=cos(turn),s=sin(turn)
    const u=off.x.mul(c).add(off.y.mul(s)),v=off.y.mul(c).sub(off.x.mul(s)),size=dice(3).mul(.2).add(.24)
    const leaf=smoothstep(0,.05,size.mul(dice(7).mul(.3).add(.45)).mul(u.div(size).pow(2).oneMinus()).sub(v.abs())).mul(dice(4).lessThan(share).select(float(1),float(0)))
    const near=smoothstep(22,8,positionView.length())
    out.assign(mix(mix(out,vec3(.4,.23,.035),share.mul(.17).mul(near.oneMinus())),leafColor(dice(5)).mul(dice(6).mul(.5).add(.6)),leaf.mul(near)))
  })
  return out
})()
