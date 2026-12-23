import * as T from 'three/webgpu'
import {floor,fract,sin,texture,time,uniform,vec3} from 'three/tsl'

// The weather as shaders and scripts read it. atmosphere.ts sets these every frame from its presets; everything else only
// reads them. All run from 0 to 1 and change smoothly, so an effect is always in the scene and only scales with them.

/** How hard it rains. */
export const rain=uniform(0)
/** How wet the ground is. It soaks in the rain and dries slowly afterwards. */
export const wet=uniform(0)
/** Mist lying low over water and fields. */
export const mist=uniform(0)
/** How brightly lightning lights the land right now. */
export const flash=uniform(0)
/** Towards the lightning that lights the clouds. */
export const flashWay=uniform(new T.Vector3(0,1,0))
/** How dark the clouds hang: about .5 in rain and 1 in a thunderstorm. */
export const gloom=uniform(0)
/** The colour that the light around gives to something white in the air, such as a snowflake. */
export const air=uniform(new T.Color())
/** Called with the distance in metres when lightning strikes, for the thunder. */
export const strikes=new Set<(metres:number)=>void>()
/** How hard it blows, 0 to 1, a storm. It blows towards +x, as the smoke and the snow go. */
export const wind=uniform(.2)
/** Metres the gusts have travelled. It adds up the wind, so that nothing jumps when the wind changes. */
export const blown=uniform(0)
// Gusts cross the land as waves some 60 to 140 m long, 0 to 1.
const gust=(p:T.Node<'vec3'>)=>sin(p.x.sub(blown).mul(.045).add(sin(p.z.mul(.021)).mul(1.5))).mul(sin(p.x.mul(.013).sub(blown.mul(.02)).add(p.z.mul(.037)))).mul(.5).add(.5)
/** How far the wind moves what stands at `p`, by `reach`, the metres a storm bends it at that height. `quick` is how fast it swings back. */
export function lean(p:T.Node<'vec3'>,reach:T.Node<'float'>,quick:number){
  const g=gust(p),swing=sin(time.mul(quick).add(p.x.mul(.35)).add(p.z.mul(.2)))
  const push=wind.mul(wind).mul(g.mul(.8).add(.2)).add(swing.mul(wind.mul(.32)).mul(g.mul(.7).add(.3))).mul(reach)
  return vec3(push,push.abs().mul(-.12),swing.mul(wind).mul(reach).mul(.12))
}
/** The strength of a gust at (x, z) right now, as `lean` has it, for scripts. */
export const gustAt=(x:number,z:number)=>Math.sin((x-blown.value)*.045+Math.sin(z*.021)*1.5)*Math.sin(x*.013-blown.value*.02+z*.037)*.5+.5

const noise=new T.DataTexture(Uint8Array.from({length:256**2},()=>Math.random()*256),256,256,T.RedFormat)
noise.wrapS=noise.wrapT=T.RepeatWrapping
noise.magFilter=T.LinearFilter
noise.minFilter=T.LinearMipmapLinearFilter
noise.generateMipmaps=true
noise.needsUpdate=true
/** Smooth noise from 0 to 1 with a lump to each unit, which repeats every 256 units. */
export const noiseAt=(p:T.Node<'vec2'>)=>{
  const i=floor(p),f=fract(p)
  return texture(noise,i.add(f.mul(f).mul(f.mul(-2).add(3))).add(.5).div(256)).r
}
