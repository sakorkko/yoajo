import type {VehicleKind} from './audio.js'

// How tyres sound on what they roll over in summer, without the page. samples.ts plays it from public/sounds; the winter's
// tyres are in audio.ts. Each side of a vehicle is on its own ground and has one loop at a time, of the name given here.
const {PI,cos,min,max,sin}=Math
const clamp=(v:number,lo=0,hi=1)=>min(hi,max(lo,v))

export type Ground='asphalt'|'gravel'|'grass'
/** What one side rolls on, and whether the grass there is long. */
export type Wheels={on:Ground,tall:boolean}
export type Rolling=Wheels&{speed:number,worn:boolean,wet:number,skid:number}
export const rolls=['asphalt','gravel-slow','gravel','grass','turf'] as const

// What each vehicle's tyres make of it: how loud, how fast the recording runs and how much treble gets through. The others have none.
type Voice={level:number,rate:number,treble:number}
const car:Voice={level:1,rate:1,treble:1},big:Voice={level:1.1,rate:.9,treble:.85}
export const voices:Partial<Record<VehicleKind,Voice>>={
  coupe:car,w124:car,felicia:car,suv:big,van:big,
  bus:{level:1.2,rate:.78,treble:.65},tractor:{level:1.25,rate:.7,treble:.65},trike:{level:.35,rate:1.3,treble:1.4},
}

/** How loud each loop is on one side, how fast it runs and where the treble ends, in Hz. */
export function rollMix({on,tall,speed,worn,wet,skid}:Rolling){
  const v=Math.abs(speed),level:Record<typeof rolls[number],number>={asphalt:0,'gravel-slow':0,gravel:0,grass:0,turf:0}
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
  level[tall?'grass':'turf']=(tall?.6:.42)*clamp((v-.4)/22)**.7*free
  return {level,rate:.8+.35*clamp(v/28),treble:1800+1800*clamp(v/28)}
}

/** How often a second single stones hit the underside, or the ground's unevenness the wheels, for one side. */
export function hitsOf({on,speed,skid}:Rolling,gas:boolean){
  const v=Math.abs(speed)
  return on==='gravel'?{sound:'stones',often:clamp((v-2)/20)*(1+1.2*Number(gas)+3*skid),level:.2+.3*clamp(v/25)} as const
    :on==='grass'?{sound:'bumps',often:.3*clamp((v-1)/3)+.7*clamp(v/22),level:.08+.27*clamp(v/22)} as const:undefined
}
