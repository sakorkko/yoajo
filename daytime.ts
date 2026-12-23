import * as T from 'three/webgpu'
import {diffuseColor,materialEmissive,materialOpacity,renderGroup,uniform,vec3} from 'three/tsl'

// The time of day: night unless the player picked another in the menu. In the evening the sky is the sun's, as by day, while
// the lamps burn, as at night, so shaders ask for the one they mean: `daylight` or `night`. Switching changes uniforms and never recompiles.
export const times=['night','evening','day'] as const
export type Time=typeof times[number]
const saved=localStorage.getItem('yoajo.time')
// The evening took the place of kaamos.
export let time:Time=saved==='kaamos'?'evening':times.find(t=>t===saved)??'night'
/** How much of each time of day there is now, of 1 in all. */
export const share={night:0,evening:0,day:0,[time]:1}
/** 1 while the sky and its light are the sun's, by day and in the evening. */
export const daylight=uniform(1-share.night).setGroup(renderGroup)
/** 1 at night, less in the evening and 0 by day: how much of a lamp or a glow is left to see. */
export const night=uniform(1).setGroup(renderGroup)
/** The other half of `daylight`: multiply by it what a shader gives off to look moonlit. */
export const moonlight=daylight.oneMinus()
/** The daylight that reaches Lambert materials, the trees, from the whole sky; three.js gives them none from the environment. */
export const skylight=uniform(new T.Color(0)).setGroup(renderGroup)
let from={...share},gone=1
export function setTime(to:Time){
  time=to;from={...share};gone=0
  localStorage.setItem('yoajo.time',to)
}

/** Makes what a material gives off by itself, its emission or its additive glow, fade out by day, and lights Lambert materials from the day sky. */
export function fade(material:T.Material){
  const m=material as T.MeshStandardNodeMaterial
  if(m.userData.fades)return
  if(m.blending===T.AdditiveBlending)m.opacityNode=night.mul(m.opacityNode as T.Node<'float'>|null??materialOpacity)
  else if(m.type.startsWith('MeshLambert'))m.emissiveNode=diffuseColor.rgb.mul(skylight)
  else if(m.emissiveNode||m.emissive?.getHex())m.emissiveNode=vec3(m.emissiveNode as T.Node<'vec3'>|null??materialEmissive).mul(night)
  else return
  m.userData.fades=true
}
const steady:[light:T.PointLight,intensity:number][]=[]
/** Fades by day all that glows in `root` now: its materials, but for open fire, and its visible point lights, which must hold a steady brightness. */
export function fadeAll(root:T.Object3D){
  root.traverse(o=>{
    if(o instanceof T.PointLight&&o.visible)steady.push([o,o.intensity])
    for(const m of [(o as T.Mesh).material??[]].flat())if(m.name!=='flames')fade(m)
  })
}
/** Moves the light towards the chosen time of day, which takes it 1.2 seconds. */
export function passTime(dt:number){
  gone=Math.min(1,gone+dt/1.2)
  for(const t of times)share[t]=T.MathUtils.lerp(from[t],+(t===time),T.MathUtils.smoothstep(gone,0,1))
  daylight.value=1-share.night
  night.value=share.night+.75*share.evening
  for(const [light,intensity] of steady)light.intensity=intensity*night.value
}
passTime(0)
