import * as T from 'three/webgpu'
import {diffuseColor,faceDirection,mix,normalWorldGeometry,renderGroup,smoothstep,uniform,vec3} from 'three/tsl'

// The map's season: summer unless the player picked winter in the pause menu. Shaders read `snow`
// (1 in winter), so switching only changes a uniform and visibility and never recompiles; collision reads `winter`.
export let winter=localStorage.getItem('yoajo.season')==='winter'
export const snow=uniform(+winter).setGroup(renderGroup)
const seasonal:[T.Object3D,boolean][]=[]
export function setWinter(on:boolean){
  winter=on;snow.value=+on
  for(const [object,cold] of seasonal)object.visible=on===cold
  localStorage.setItem('yoajo.season',on?'winter':'summer')
}
// Shows an object only in winter, or only in summer.
export function only(object:T.Object3D,cold:boolean){
  seasonal.push([object,cold]);object.visible=winter===cold
}

export const white=vec3(.8,.84,.9)
/** Faces turned up, where snow settles. */
export const upturned=smoothstep(.45,.8,normalWorldGeometry.y.mul(faceDirection))
// Covers a material in snow by `cover` (by default on faces turned up), after its vertex and instance colours so
// tinted parts take clean snow. The node sits in an own property, where it keys the shader cache.
export function frost(material:T.Material,cover:T.Node<'float'>=upturned,to:T.Node<'vec3'>=white){
  Object.assign(material,{
    frostNode:mix(diffuseColor.rgb,to,cover.mul(snow)),
    setupDiffuseColor(this:T.NodeMaterial&{frostNode:T.Node<'vec3'>},builder:T.NodeBuilder){
      T.NodeMaterial.prototype.setupDiffuseColor.call(this,builder)
      diffuseColor.rgb.assign(this.frostNode)
    },
  })
}
