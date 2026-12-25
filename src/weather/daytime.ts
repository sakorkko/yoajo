import * as T from 'three/webgpu'
import {diffuseColor,materialEmissive,materialOpacity,mix,positionWorld,renderGroup,smoothstep,uniform,vec3} from 'three/tsl'
import {filming,onward} from './timelapse.js'
import {noiseAt} from './weather.js'

// The time of day: night unless the player picked another in the menu. In the evening the sky is the sun's, as by day, while
// the lamps burn, as at night, so shaders ask for the one they mean: `daylight` or `night`. Switching changes uniforms and never recompiles, and a time-lapse film winds
// `clock` on to the next such time.
export const times=['night','evening','day'] as const
export type Time=typeof times[number]
const saved=localStorage.getItem('yoajo.time')
// The evening took the place of kaamos.
export let time:Time=saved==='kaamos'?'evening':times.find(t=>t===saved)??'night'
/** How much of each time of day there is now, of 1 in all. */
export const share={night:0,evening:0,day:0,[time]:1}
const HOURS={night:0,day:1,evening:2},NEXT={night:'day',day:'evening',evening:'night'} as const
/** What the time is, from 0 at night over 1 by day and 2 in the evening to 3, the next night. */
export let clock=HOURS[time]
/** 1 while the sky and its light are the sun's, by day and in the evening. */
export const daylight=uniform(1-share.night).setGroup(renderGroup)
/** 1 at night, less in the evening and 0 by day: how much of a lamp or a glow is left to see. */
export const night=uniform(1).setGroup(renderGroup)
/** The night is pitch black but for lamps, stars and northern lights: how much is left of a moonlit night's light. */
export const DIM=.015
/** That much at night and 0 by day: multiply by it what a shader gives off to look moonlit. */
export const moonlight=daylight.oneMinus().mul(DIM)
/** The daylight that reaches Lambert materials, the trees, from the whole sky; three.js gives them none from the environment. */
export const skylight=uniform(new T.Color(0)).setGroup(renderGroup)
export function setTime(to:Time){
  time=to
  localStorage.removeItem('yoajo.cycle');cycling=false
  localStorage.setItem('yoajo.time',to)
  if(!filming())passTime()
}
// How many seconds each time of day stays and how long it takes to pass when they follow each other by themselves, and how long it has been the present one.
const STAYS=180,PASSES=120
let since=0,from=time
/** Whether day and night follow each other by themselves. */
export let cycling=localStorage.getItem('yoajo.cycle')==='true'
/** Lets them, beginning with the next one in a moment. */
export function cycle(){
  if(cycling)return
  localStorage.setItem('yoajo.cycle','true')
  cycling=true;from=time;since=STAYS-5
}
/** How far the clock is on its own way. `time` turns halfway, and is kept for the next visit. */
function turn(dt:number){
  if(!filming())since+=dt
  const gone=T.MathUtils.smoothstep(since,STAYS,STAYS+PASSES),to=(HOURS[from]+gone)%3
  // A film that was on its way to this time still gets there.
  clock=onward(clock,to<clock?to+3:to)%3
  if(gone>=.5&&time===from)localStorage.setItem('yoajo.time',time=NEXT[from])
  if(gone===1){from=time;since=0}
}
// How many of the lamps burn, and how bright those are. `night` is the two together.
const awake=uniform(1).setGroup(renderGroup),bright=uniform(1).setGroup(renderGroup)
/** `night` for a lamp or window that stands still: at dusk and dawn they go on and off one after another, by `order`, 0 to 1, or else a street or so at a time. */
export const burning=(order:T.Node<'float'>=noiseAt(positionWorld.xz.div(23)))=>awake.fract().greaterThan(0).select(smoothstep(order.mul(.85),order.mul(.85).add(.15),awake),awake).mul(bright)

/** Makes what a material gives off by itself, its emission or its additive glow, fade out by day by `level`, and lights Lambert materials from the day sky. */
export function fade(material:T.Material,level:T.Node<'float'>=night){
  const m=material as T.MeshStandardNodeMaterial
  if(m.userData.fades)return
  // On the black of the night the faint rim of a glow would show as an edge, so it thins out sooner.
  if(m.blending===T.AdditiveBlending)m.opacityNode=level.mul(m.opacityNode as T.Node<'float'>|null??materialOpacity).mul(mix(diffuseColor.a,1,daylight))
  else if(m.type.startsWith('MeshLambert'))m.emissiveNode=diffuseColor.rgb.mul(skylight)
  else if(m.emissiveNode||m.emissive?.getHex())m.emissiveNode=vec3(m.emissiveNode as T.Node<'vec3'>|null??materialEmissive).mul(level)
  else return
  m.userData.fades=true
}
const steady:[light:T.PointLight,intensity:number][]=[]
/** Fades by day all that glows in `root` now: its materials, but for open fire, and its visible point lights, which must hold a steady brightness. */
export function fadeAll(root:T.Object3D,level?:T.Node<'float'>){
  root.traverse(o=>{
    if(o instanceof T.PointLight&&o.visible)steady.push([o,o.intensity])
    for(const m of [(o as T.Mesh).material??[]].flat())if(m.name!=='flames')fade(m,level)
  })
}
/** Moves the light on towards the chosen time of day, along with the film, or by `dt` seconds if the times follow each other. */
export function passTime(dt=0){
  const to=HOURS[time]
  if(cycling)turn(dt)
  else clock=onward(clock,to<clock?to+3:to)%3
  // Dawn is early on the way to the day, the evening comes late, and night falls once the sun is down.
  const [before,after,from,till]=clock<1?['night','day',.1,.8] as const:clock<2?['day','evening',1.3,2] as const:['evening','night',2,2.7] as const
  const turned=T.MathUtils.smoothstep(clock,from,till)
  share.night=share.day=share.evening=0
  share[before]=1-turned;share[after]=turned
  daylight.value=1-share.night
  night.value=share.night+.75*share.evening
  awake.value=1-share.day;bright.value=awake.value&&night.value/awake.value
  for(const [light,intensity] of steady)light.intensity=intensity*night.value
}
passTime()
