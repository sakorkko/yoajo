import type {VehicleKind} from './audio.js'

// How tyres sound on what they roll over, without the page. samples.ts plays it from public/sounds. Each
// side of a vehicle is on its own ground and has one loop at a time, of the name given here.
const {PI,cos,min,max,sin}=Math
const clamp=(v:number,lo=0,hi=1)=>min(hi,max(lo,v))

export type Ground='asphalt'|'gravel'|'grass'|'packed'|'snow'|'ice'
/** What one side rolls on, and whether the grass there is long. */
export type Wheels={on:Ground,tall:boolean}
export type Rolling=Wheels&{speed:number,worn:boolean,wet:number,skid:number}
export const rolls=['asphalt','gravel-slow','gravel','grass','turf','packed','snow','ice'] as const

// What each vehicle's tyres make of it: how loud, how fast the recording runs and how much treble gets through. The others have none.
type Voice={level:number,rate:number,treble:number}
const car:Voice={level:.56,rate:1,treble:1},big:Voice={level:.62,rate:.9,treble:.85}
export const voices:Partial<Record<VehicleKind,Voice>>={
  coupe:car,w124:car,felicia:car,electric:car,suv:big,van:big,
  bus:{level:.67,rate:.78,treble:.65},tractor:{level:.7,rate:.7,treble:.65},trike:{level:.2,rate:1.3,treble:1.4},
}

/** How loud each loop is on one side, how fast it runs and where the treble ends, in Hz. */
export function rollMix({on,tall,speed,worn,wet,skid}:Rolling){
  const v=Math.abs(speed),level:Record<typeof rolls[number],number>={asphalt:0,'gravel-slow':0,gravel:0,grass:0,turf:0,packed:0,snow:0,ice:0}
  // A slide has a sound of its own, which the rolling makes room for.
  const free=1-.6*skid
  if(on==='asphalt'){
    // On a wet road weatherSound.ts plays the tyres instead.
    level.asphalt=.62*clamp((v-.5)/38)**.75*(worn?1.25:1)*cos(clamp(wet)*PI/2)*free
    return {level,rate:.82+.4*clamp(v/39),treble:(420+1100*clamp(v/39))*(worn?1.7:1)}
  }
  if(on==='gravel'){
    const loud=.62*clamp((v-.3)/24)**.5*free,fast=clamp((v-3)/9)*PI/2
    level['gravel-slow']=loud*cos(fast);level.gravel=loud*sin(fast)
    return {level,rate:.8+.35*clamp(v/33),treble:(2600+2600*clamp(v/33))*(1-.35*wet)}
  }
  if(on==='packed'||on==='snow'||on==='ice'){
    level[on]={packed:.5,snow:.6,ice:.42}[on]*clamp((v-.3)/26)**.6*free
    return {level,rate:.8+.35*clamp(v/33),treble:{packed:1700,snow:1400,ice:1900}[on]*(1+clamp(v/33))}
  }
  level[tall?'grass':'turf']=(tall?.6:.42)*clamp((v-.4)/22)**.7*free
  return {level,rate:.8+.35*clamp(v/28),treble:1800+1800*clamp(v/28)}
}

/** How often a second single stones hit the underside, studs the ice, or the ground's unevenness the wheels, for one side. */
export function hitsOf({on,speed,skid}:Rolling,gas:boolean){
  const v=Math.abs(speed)
  return on==='gravel'?{sound:'stones',often:clamp((v-2)/20)*(1+1.2*Number(gas)+3*skid),level:.2+.3*clamp(v/25)} as const
    :on==='ice'?{sound:'stones',often:9*clamp((v-1)/20),level:.03+.05*clamp(v/25)} as const
    :on==='grass'?{sound:'bumps',often:.3*clamp((v-1)/3)+.7*clamp(v/22),level:.08+.27*clamp(v/22)} as const:undefined
}
