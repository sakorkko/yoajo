import * as T from 'three/webgpu'
import {floor,fract,renderGroup,sin,smoothstep,texture,time,uniform,vec3} from 'three/tsl'

// The weather as shaders and scripts read it. atmosphere.ts sets these every frame from its presets; everything else only
// reads them. All run from 0 to 1 and change smoothly, so an effect is always in the scene and only scales with them.

/** How hard it rains. */
export const rain=uniform(0).setGroup(renderGroup)
/** How thickly it snows. */
export const snowing=uniform(0).setGroup(renderGroup)
/** How wet the ground is. It soaks in the rain and dries slowly afterwards. */
export const wet=uniform(0).setGroup(renderGroup)
/** Mist lying low over water and fields. */
export const mist=uniform(0).setGroup(renderGroup)
/** How thickly clouds lie on the lowland round the fell, below its tops. */
export const sea={value:0}
/** How brightly lightning lights the land right now. */
export const flash=uniform(0).setGroup(renderGroup)
/** Towards the lightning that lights the clouds. */
export const flashWay=uniform(new T.Vector3(0,1,0)).setGroup(renderGroup)
/** How dark the clouds hang: about .5 in rain and 1 in a thunderstorm. */
export const gloom=uniform(0).setGroup(renderGroup)
/** The colour that the light around gives to something white in the air, such as a snowflake. */
export const air=uniform(new T.Color()).setGroup(renderGroup)
/** 1 while the camera is in a cabin, where nothing flies nearer than the glass and the drops are seen from behind. */
export const indoors=uniform(0).setGroup(renderGroup)
/** Called with the distance in metres when lightning strikes, for the thunder. */
export const strikes=new Set<(metres:number)=>void>()
/** How hard it blows, 0 to 1, a storm. It blows towards +x, as the smoke and the snow go. */
export const wind=uniform(.2).setGroup(renderGroup)
/** Metres the gusts have travelled. It adds up the wind, so that nothing jumps when the wind changes. */
export const blown=uniform(0).setGroup(renderGroup)
/** How hard a gust blows at `p` just now, 0 to 1. Gusts cross the land with the wind, in fronts some 60 to 140 m apart with ragged edges. */
export const gust=(p:T.Node<'vec3'>)=>{
  const front=sin(p.x.sub(blown).mul(.045).add(sin(p.z.mul(.021)).mul(1.5))).mul(sin(p.x.mul(.013).sub(blown.mul(.02)).add(p.z.mul(.037))))
  return smoothstep(-.55,.85,front.add(sin(p.x.sub(blown).mul(.19).add(sin(p.z.mul(.11)).mul(1.7))).mul(.22)))
}
/** How far the wind moves a part, `up` metres above the ground, of what stands at `root`. A storm holds it over by `reach` metres
 * and swings it about there, `quick` radians a second. Parts of one thing that share a root move as one, so nothing tears. */
export function lean(root:T.Node<'vec3'>,up:T.Node<'float'>,reach:T.Node<'float'>,quick:number){
  const g=gust(root),hard=wind.mul(wind).mul(reach),phase=root.x.mul(-.35).add(root.z.mul(.2))
  const swing=sin(time.mul(quick).add(phase)),across=sin(time.mul(quick*.71).add(phase.mul(1.7)))
  const push=hard.mul(g.mul(.8).add(.12).add(swing.mul(g.mul(.26).add(.1))))
  return vec3(push,push.mul(push).mul(-.6).div(up.max(.1)),across.mul(hard).mul(g.mul(.14).add(.05)))
}
/** `gust` at (x, z), for scripts. */
export function gustAt(x:number,z:number){
  const {sin}=Math,at=x-blown.value,front=sin(at*.045+sin(z*.021)*1.5)*sin(x*.013-blown.value*.02+z*.037)
  return T.MathUtils.smoothstep(front+sin(at*.19+sin(z*.11)*1.7)*.22,-.55,.85)
}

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
