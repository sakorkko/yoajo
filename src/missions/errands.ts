import {rides,type GarageName,type RideName} from '../rides/rides.js'

// The errands, the game's story: what each asks and the rules they are won and lost by, without the page.
// errandPlaces.ts says where they are, and errandHud.ts runs them in the game.
export type ErrandId=`errand${1|2|3|4|5|6|7|8|9|10|11|12}`
/** A point on the way. One without `halt` before the last only guides the arrow. */
export type Stop=[x:number,z:number,halt?:true]
export type Errand={
  id:ErrandId
  /** Where the ring lies, beside the road, and which way one starts from it: clockwise from north. */
  start:[x:number,z:number,angle:number]
  /** The one ride it is driven in, lent to whoever comes with another. */
  ride?:RideName
  /** Lent to whoever comes with a ride that `suits` turns down. */
  lends:GarageName
  season?:'winter'
  /** Whether it is driven in the dark. */
  night?:true
  /** The weather it is driven in, whatever the player has picked. */
  weather?:'snow'|'blizzard'
  stops:Stop[]
  /** The clock in summer; winter gives a quarter more, but for an errand that is always in winter. */
  seconds?:number
  /** What it is about, besides getting there in time. `photo` is the speed in km/h to be pictured at, `points` what to drift. */
  eggs?:true,tail?:true,photo?:{easy:number,pro:number},points?:number
  /** What must ride softly: schoolchildren, who mind hard braking but forgive it, or coffee, which does not go back into the pot. */
  soft?:keyof typeof softs
  /** When the bus leaves each halt, in seconds from the start. */
  leaves?:number[]
  /** What the tractor has to have behind it at the goal: its trailer of hay, or a car on a rope. */
  pulls?:'hay'|'car'
  /** How many police cars come after one, who has to bring them along to the goal. */
  chase?:number
  gives:GarageName|'Lager'|'Canary'|'Tractor'|'Roast'|'beacon'|'balloons'
}
// What more than `most` m/s² does to the bar: it loses `costs` a second for each m/s² over, and gets `heals` back otherwise.
const softs={
  bus:{most:4,costs:.05,heals:.004,bends:false,lost:'rough'},
  coffee:{most:5,costs:.03,heals:0,bends:true,lost:'spilt'},
} as const

/** Whether one may drive an errand in the ride one comes with. */
export function suits(errand:Errand,name:RideName){
  if(errand.ride)return name===errand.ride
  const ride=rides[name],car=!!ride.smokes&&name!=='bus'&&name!=='tractor'
  if(errand.photo)return !!ride.nos
  return car||!(errand.tail||errand.points||errand.chase||errand.soft)&&(!!ride.sled||!!ride.flies)
}

/** What is seen in a frame. `flash` is the km/h a speed camera caught, `eggs` how many are still in the basket, and `gap` the metres to the tailed car or the nearest police. */
export type Seen={
  x:number,z:number,height:number,speed:number,flash:number,eggs:number
  /** Drift points banked in this frame, and what the open pot is worth. */
  banked:number,pot:number
  gap:number,touched:boolean
  /** Which way one goes, clockwise from north. */
  course:number
  /** Whether what the tractor has to pull hangs on it. */
  hooked:boolean
  /** How the police's chase ended in this frame. */
  police?:'away'|'caught'
}
export type Lost='late'|'broken'|'away'|'close'|'touched'|'short'|'rough'|'spilt'|'caught'
export const EGGS=12,LEAST_EGGS=6
// The time to drift or to tail, and how long the tail's bar lasts outside its bounds.
const SPELL=90,BAR=6,NEAR=8,FAR=40
// The car passes at speed, so falling behind counts only once one has had time to catch up, also on snow in Pro.
const CATCH=25
// How near a stop counts as reached, and how near one that only guides.
const REACH=10,GUIDE=12
// How long one has to stand at a halt, and for schoolchildren to get in, and how late the bus may be.
const HALT=1,BOARD=4,GRACE=15
// Over how many seconds a jolt is felt.
const FELT=.35

export type Run=ReturnType<typeof begin>
export const begin=(errand:Errand,cold:boolean,pro:boolean)=>({
  errand,time:0,
  limit:errand.tail||errand.points?errand.seconds??SPELL:errand.seconds&&errand.seconds*(cold&&!errand.season?1.25:1),
  kmh:errand.photo?.[pro?'pro':'easy']??0,
  /** The stop it is on the way to, and how long it has stood there. */
  next:0,stood:0,
  points:0,
  /** What is left of the bar of the tail or of what rides softly, 1 to 0. */
  bar:1,
  /** The jolts felt, along and across, and how one went in the last frame. */
  felt:[0,0],last:undefined as {speed:number,course:number}|undefined,
})
const counts=(stops:Stop[],i:number)=>!!stops[i][2]||i===stops.length-1
/** The next stop that has to be reached, past those that only guide. */
export const due=({errand:{stops},next}:Run)=>stops.findIndex((_,i)=>i>=next&&counts(stops,i))
/** When the bus leaves the next halt. */
export const leaving=(run:Run)=>run.errand.leaves?.[run.errand.stops.slice(0,due(run)).filter(stop=>stop[2]).length]
function jolt(run:Run,dt:number,{speed,course}:Seen,{most,costs,heals,bends}:typeof softs[keyof typeof softs]){
  const {last}=run,k=1-Math.exp(-dt/FELT)
  run.last={speed,course}
  if(!last||!dt)return
  const along=(last.speed-speed)/dt,across=speed*Math.sin(course-last.course)/dt
  run.felt=[bends?along:Math.max(0,along),bends?across:0].map((now,i)=>run.felt[i]+(now-run.felt[i])*k)
  const over=Math.hypot(...run.felt)-most
  run.bar=Math.min(1,run.bar+(over>0?-over*costs:heals)*dt)
}
/** Goes on by `dt` and says when the run was won, or why it was lost. */
export function step(run:Run,dt:number,seen:Seen):'won'|Lost|undefined{
  const {errand,limit=Infinity}=run,{stops}=errand
  const out=(run.time+=dt)>=limit
  if(errand.photo)return seen.flash>=run.kmh?'won':undefined
  if(errand.points){
    run.points+=seen.banked
    // The arrow only leads to where it counts.
    if(seen.pot||stops[0]&&Math.hypot(seen.x-stops[0][0],seen.z-stops[0][1])<FAR)run.next=stops.length
    return run.points+seen.pot>=errand.points?'won':out?'short':undefined
  }
  if(errand.tail){
    if(seen.touched)return 'touched'
    run.bar=Math.min(1,run.bar+(seen.gap<NEAR||seen.gap>FAR&&run.time>CATCH?-dt:dt)/BAR)
    return run.bar<=0?seen.gap<NEAR?'close':'away':out?'won':undefined
  }
  if(errand.eggs&&seen.eggs<LEAST_EGGS)return 'broken'
  if(errand.soft){
    const soft=softs[errand.soft]
    jolt(run,dt,seen,soft)
    if(run.bar<=0)return soft.lost
  }
  if(errand.chase&&seen.police)return seen.police
  const goal=due(run),at=leaving(run),away=(i:number)=>Math.hypot(seen.x-stops[i][0],seen.z-stops[i][1])
  if((!errand.pulls||seen.hooked)&&(!errand.chase||seen.gap<FAR)&&away(goal)<REACH&&seen.height<7){
    run.stood=Math.abs(seen.speed)<.6?run.stood+dt:0
    if(!stops[goal][2]||run.stood>=(at?BOARD:HALT)&&run.time>=(at??0)){run.next=goal+1;run.stood=0}
  }else{
    run.stood=0
    for(let i=goal-1;i>=run.next;i--)if(away(i)<GUIDE){run.next=i+1;break}
  }
  return run.next===stops.length?'won':out||at&&!run.stood&&run.time>at+GRACE?'late':undefined
}
