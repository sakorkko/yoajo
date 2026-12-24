import * as T from 'three/webgpu'
import {diffuseColor,faceDirection,mix,normalWorldGeometry,positionWorld,renderGroup,smoothstep,uniform,vec3} from 'three/tsl'
import {filming,onward} from './timelapse.js'
import {noiseAt} from './weather.js'

// The map's season: summer unless the player picked winter in the pause menu. Handling and collision read `winter`, which
// changes at once, and all that is seen follows `snow`, 1 in winter, which a time-lapse film takes there in a few seconds.
// Neither ever recompiles a shader.
export let winter=localStorage.getItem('yoajo.season')==='winter'
export const snow=uniform(+winter).setGroup(renderGroup)
/** How many times the usual snow lies in the town in winter: once, or 3 times for who wants more. */
export let thick=localStorage.getItem('yoajo.snow')==='more'?3:1
let most=thick
export function setThick(on:boolean){
  most=on?3:1
  localStorage.setItem('yoajo.snow',on?'more':'usual')
  if(!filming())thick=most
}
const seasonal:[object:T.Object3D,cold:boolean,home:number,sinks?:number][]=[]
function settle([object,cold,home,sinks]:typeof seasonal[number]){
  const here=cold?snow.value:1-snow.value
  object.visible=here>(sinks===undefined?.5:0)
  if(sinks){object.position.y=home+(here-1)*sinks;object.updateMatrix()}
}
export function setWinter(on:boolean){
  winter=on
  localStorage.setItem('yoajo.season',on?'winter':'summer')
  if(!filming())passSeason()
}
/** Moves what is seen of the season along with the film. */
export function passSeason(){
  thick=onward(thick,most)
  if(snow.value===+winter)return
  snow.value=onward(snow.value,+winter)
  seasonal.forEach(settle)
}
/** Shows an object only in winter, or only in summer. As the season turns it changes halfway, or it comes up out of the ground and
 * goes down into it, `sinks` metres from where it stands now; with 0 its shader has to fade it by `snow`. */
export function only(object:T.Object3D,cold:boolean,sinks?:number){
  const entry:typeof seasonal[number]=[object,cold,object.position.y,sinks]
  seasonal.push(entry);settle(entry)
}

/** `snow` at a place: while the season turns, the snow, or the ice, goes and comes in patches some `size` metres wide, with edges as soft as `soft`. */
export const patchy=(p:T.Node<'vec2'>,size=7,soft=.3)=>snow.fract().greaterThan(0).select(
  snow.mul(1+soft).sub(smoothstep(.15,.85,noiseAt(p.div(size)).mul(.6).add(noiseAt(p.div(size*.23)).mul(.4)))).div(soft).clamp(),snow)
/** How much of the winter's snow lies here. */
export const lying=patchy(positionWorld.xz)
/** 1 halfway between the seasons, when leaves are yellow and grass is straw, and 0 in either. */
export const turning=snow.mul(snow.oneMinus()).mul(4)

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
