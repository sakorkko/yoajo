import * as T from 'three/webgpu'
import {diffuseColor,mix,materialEmissive,materialOpacity,uniform,vec3} from 'three/tsl'

// The time of day: night unless the player picked another in the menu. Shaders read `daylight` (1 by day) and `moonlight`,
// so switching changes uniforms and never recompiles. Kaamos is a night without a moon: `day` is false in it, and all
// that is lit at night is lit.
export const times=['night','kaamos','day'] as const
export type Time=typeof times[number]
export let time:Time=times.find(t=>t===localStorage.getItem('yoajo.time'))??'night'
export let day=time==='day'
export const daylight=uniform(+day)
/** 1 at night, 0 by day: how much of a glow is left to see. */
export const night=daylight.oneMinus()
/** The daylight that reaches Lambert materials, the trees, from the whole sky; three.js gives them none from the environment. */
export const skylight=uniform(new T.Color(0))
/** The light of the moon and the night sky, 1 but in kaamos. Multiply by it what a shader gives off to look moonlit. */
export const moonlight=uniform(1)
const listeners:((on:boolean)=>void)[]=[]
export function setTime(to:Time){
  time=to;day=to==='day'
  localStorage.setItem('yoajo.time',to)
  for(const listen of listeners)listen(day)
}
/** Calls back now and at every switch, for what a uniform can't reach. */
export function onDay(listen:(on:boolean)=>void){listeners.push(listen);listen(day)}

/** Makes what a material gives off by itself, its emission or its additive glow, fade out by day, and lights Lambert materials from the day sky. */
export function fade(material:T.Material){
  const m=material as T.MeshStandardNodeMaterial
  if(m.userData.fades)return
  // On the black of kaamos the faint rim of a glow would show as an edge, so it thins out sooner.
  if(m.blending===T.AdditiveBlending)m.opacityNode=night.mul(m.opacityNode as T.Node<'float'>|null??materialOpacity).mul(mix(diffuseColor.a,1,moonlight))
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
let hour=+day,dusk=+(time==='kaamos')
/** Moves the light towards the chosen time of day, which takes it 1.2 seconds. */
export function passTime(dt:number){
  hour=T.MathUtils.clamp(hour+(day?dt:-dt)/1.2,0,1)
  daylight.value=T.MathUtils.smoothstep(hour,0,1)
  dusk=T.MathUtils.clamp(dusk+(time==='kaamos'?dt:-dt)/1.2,0,1)
  moonlight.value=T.MathUtils.lerp(1,.03,T.MathUtils.smoothstep(dusk,0,1))
  for(const [light,intensity] of steady)light.intensity=intensity*(1-daylight.value)
}
