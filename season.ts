import * as T from 'three/webgpu'
import {cameraPosition,diffuseColor,faceDirection,float,luminance,mix,normalWorldGeometry,positionWorld,renderGroup,smoothstep,uniform,vec3} from 'three/tsl'
import {filming,onward} from './timelapse.js'
import {noiseAt} from './weather.js'

// The map's season: summer unless the player picked another in the pause menu. Handling and collision read `winter`, which
// changes at once, and all that is seen follows `snow`, 1 in winter, and `autumn`, which a time-lapse film takes there in a few seconds.
// Autumn is a summer in other colours, and whatever asks only for `winter` takes it for one. None of them ever recompiles a shader.
export const SEASONS=['winter','summer','autumn'] as const
export type Season=typeof SEASONS[number]
const saved=localStorage.getItem('yoajo.season')
export let season:Season=SEASONS.find(s=>s===saved)??'summer'
export let winter=season==='winter'
export const snow=uniform(+winter).setGroup(renderGroup),autumn=uniform(+(season==='autumn')).setGroup(renderGroup)
/** How many times the usual snow lies in the town in winter: once, or 3 times for who wants more. */
export let thick=localStorage.getItem('yoajo.snow')==='more'?3:1
let most=thick
/** How much of the snow that only lies when there is `thick` of it is there, 0 to 1: the drifts on the river's ice. */
export const heaped=uniform((thick-1)/2).setGroup(renderGroup)
/** Whether any of that is to be seen, now or by the end of the film. Until then nobody works it out. */
export const heaping=()=>most>1||heaped.value>0
export function setThick(on:boolean){
  most=on?3:1
  localStorage.setItem('yoajo.snow',on?'more':'usual')
  if(!filming()){thick=most;heaped.value=(thick-1)/2}
}
const seasonal:[object:T.Object3D,cold:boolean,home:number,sinks?:number][]=[]
function settle([object,cold,home,sinks]:typeof seasonal[number]){
  const here=cold?snow.value:1-snow.value
  object.visible=here>(sinks===undefined?.5:0)
  if(sinks){object.position.y=home+(here-1)*sinks;object.updateMatrix()}
}
export function setSeason(to:Season){
  season=to;winter=to==='winter'
  localStorage.setItem('yoajo.season',to)
  if(!filming())passSeason()
}
export const setWinter=(on:boolean)=>setSeason(on?'winter':'summer')
/** Moves what is seen of the season along with the film. */
export function passSeason(){
  thick=onward(thick,most);heaped.value=(thick-1)/2
  autumn.value=onward(autumn.value,+(season==='autumn'))
  if(snow.value===+winter)return
  snow.value=onward(snow.value,+winter)
  seasonal.forEach(settle)
}
/** Shows an object only in winter, or only in summer. As the season turns it changes halfway, or it comes up out of the ground and
 * goes down into it, `sinks` metres from where it stands now; with 0 its shader has to fade it by `snow`. */
export function only(object:T.Object3D,cold:boolean,sinks?:number){
  const entry:typeof seasonal[number]=[object,cold,object.position.y,sinks]
  seasonal.push(entry);settle(entry)
  // The land that `nearby` lets go of.
  ;(object as Partial<T.Mesh>).geometry?.addEventListener('dispose',()=>{const i=seasonal.indexOf(entry);if(i>=0)seasonal.splice(i,1)})
}

/** `snow` at a place: while the season turns, the snow, or the ice, goes and comes in patches some `size` metres wide, with edges as soft as `soft`. */
export const patchy=(p:T.Node<'vec2'>,size=7,soft=.3)=>snow.fract().greaterThan(0).select(
  snow.mul(1+soft).sub(smoothstep(.15,.85,noiseAt(p.div(size)).mul(.6).add(noiseAt(p.div(size*.23)).mul(.4)))).div(soft).clamp(),snow)
/** How much of the winter's snow lies here. */
export const lying=patchy(positionWorld.xz)
/** How far leaves and grass have turned: 1 in autumn and halfway between summer and winter, and 0 in either. */
export const turning=autumn.max(snow.mul(snow.oneMinus()).mul(4))
/** A leaf's colour turned to `dye` by `share`. A dye says only the hue and how bright: light and dark stay the leaf's own. */
export const dyed=(leaf:T.Node<'vec3'>,dye:T.Node<'vec3'>,share:T.Node<'float'>)=>mix(leaf,dye.mul(luminance(leaf)),share)
/** How thickly a clear autumn night's frost lies on the grass. atmosphere.ts sets it. */
export const rime=uniform(0).setGroup(renderGroup)
/** Grass under it, by how much of it is open to the sky. From high up it would look like snow, so it fades. */
export const frosted=(grass:T.Node<'vec3'>,open:T.Node<'float'>=float(1))=>
  mix(grass,vec3(.42,.47,.54),rime.mul(open).mul(positionWorld.distance(cameraPosition).mul(-.004).exp()))

export const white=vec3(.8,.84,.9)
/** Faces turned up, where snow settles. */
export const upturned=smoothstep(.45,.8,normalWorldGeometry.y.mul(faceDirection))
// Covers a material in snow by `cover` (by default on faces turned up), after its vertex and instance colours so
// tinted parts take clean snow. The node sits in an own property, where it keys the shader cache.
export function frost(material:T.Material,cover:T.Node<'float'>=upturned,to:T.Node<'vec3'>=white){
  Object.assign(material,{
    frostNode:mix(diffuseColor.rgb,to,cover.mul(lying)),
    setupDiffuseColor(this:T.NodeMaterial&{frostNode:T.Node<'vec3'>},builder:T.NodeBuilder){
      T.NodeMaterial.prototype.setupDiffuseColor.call(this,builder)
      diffuseColor.rgb.assign(this.frostNode)
    },
  })
}
