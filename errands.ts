import {rides,type GarageName,type RideName} from './rides.js'

// The errands, the game's story: what each asks and the rules they are won and lost by, without the page.
// errandPlaces.ts says where they are, and errandHud.ts runs them in the game.
export type ErrandId='errand1'|'errand2'|'errand3'|'errand4'|'errand5'|'errand6'|'errand7'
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
  stops:Stop[]
  /** The clock in summer; winter gives a quarter more. */
  seconds?:number
  /** What it is about, besides getting there in time. `photo` is the speed in km/h to be pictured at, `points` what to drift. */
  eggs?:true,tail?:true,photo?:{easy:number,pro:number},points?:number
  gives:GarageName|'Lager'
}

/** Whether one may drive an errand in the ride one comes with. */
export function suits(errand:Errand,name:RideName){
  if(errand.ride)return name===errand.ride
  const ride=rides[name],car=!!ride.smokes&&name!=='bus'&&name!=='tractor'
  if(errand.photo)return !!ride.nos
  return car||!(errand.tail||errand.points)&&(!!ride.sled||!!ride.flies)
}

/** What is seen in a frame. `flash` is the km/h a speed camera caught, `eggs` how many are still in the basket, and `gap` the metres to the tailed car. */
export type Seen={
  x:number,z:number,height:number,speed:number,flash:number,eggs:number
  /** Drift points banked in this frame, and what the open pot is worth. */
  banked:number,pot:number
  gap:number,touched:boolean
}
export type Lost='late'|'broken'|'away'|'close'|'touched'|'short'
export const EGGS=12,LEAST_EGGS=6
// The time to drift or to tail, and how long the tail's bar lasts outside its bounds.
const SPELL=90,BAR=6,NEAR=8,FAR=40
// The car passes at speed, so falling behind counts only once one has had time to catch up, also on snow in Pro.
const CATCH=25
// How near a stop counts as reached, and how near one that only guides.
const REACH=10,GUIDE=25
// How long one has to stand at a halt.
const HALT=1

export type Run=ReturnType<typeof begin>
export const begin=(errand:Errand,cold:boolean,pro:boolean)=>({
  errand,time:0,
  limit:errand.tail||errand.points?errand.seconds??SPELL:errand.seconds&&errand.seconds*(cold?1.25:1),
  kmh:errand.photo?.[pro?'pro':'easy']??0,
  /** The stop it is on the way to, and how long it has stood there. */
  next:0,stood:0,
  points:0,
  /** What is left of the tail's bar, 1 to 0. */
  bar:1,
})
const counts=(stops:Stop[],i:number)=>!!stops[i][2]||i===stops.length-1
/** The next stop that has to be reached, past those that only guide. */
export const due=({errand:{stops},next}:Run)=>stops.findIndex((_,i)=>i>=next&&counts(stops,i))
/** Goes on by `dt` and says when the run was won, or why it was lost. */
export function step(run:Run,dt:number,seen:Seen):'won'|Lost|undefined{
  const {errand,limit=Infinity}=run,{stops}=errand
  const out=(run.time+=dt)>=limit
  if(errand.photo)return seen.flash>=run.kmh?'won':undefined
  if(errand.points){
    run.points+=seen.banked
    return run.points+seen.pot>=errand.points?'won':out?'short':undefined
  }
  if(errand.tail){
    if(seen.touched)return 'touched'
    run.bar=Math.min(1,run.bar+(seen.gap<NEAR||seen.gap>FAR&&run.time>CATCH?-dt:dt)/BAR)
    return run.bar<=0?seen.gap<NEAR?'close':'away':out?'won':undefined
  }
  if(errand.eggs&&seen.eggs<LEAST_EGGS)return 'broken'
  const goal=due(run),away=(i:number)=>Math.hypot(seen.x-stops[i][0],seen.z-stops[i][1])
  if(away(goal)<REACH&&seen.height<7){
    run.stood=Math.abs(seen.speed)<.6?run.stood+dt:0
    if(!stops[goal][2]||run.stood>=HALT){run.next=goal+1;run.stood=0}
  }else{
    run.stood=0
    for(let i=goal-1;i>=run.next;i--)if(away(i)<GUIDE){run.next=i+1;break}
  }
  return run.next===stops.length?'won':out?'late':undefined
}
