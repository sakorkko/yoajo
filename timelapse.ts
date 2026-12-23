import {MathUtils} from 'three/webgpu'

// The time-lapse film that takes the world from one season, hour or weather to the next. season.ts, daytime.ts and
// atmosphere.ts hold what it changes and go `onward` with it, so changing something again goes on from where they are.
// Without a film they are there at once. It only runs while the game draws, so what is picked in the menu plays when that closes.
let length=0,gone=0,step=1
/** Whether a film plays, or waits for the menu to close. */
export const filming=()=>length>0
/** Lets the changes made now take `seconds`. */
export function roll(seconds:number){length=Math.max(seconds,length-gone);gone=0;step=0}
/** Ends the film: everything is where it was going. */
export function cut(){length=gone=0;step=1}
/** Winds the film on by a frame. */
export function wind(dt:number){
  if(!length)return
  const eased=()=>MathUtils.smoothstep(gone,0,length),before=eased()
  gone+=dt
  if(gone<length)step=(eased()-before)/(1-before)
  else cut()
}
/** Where something between `from` and its goal `to` is a frame on. */
export const onward=(from:number,to:number)=>step===1?to:from+(to-from)*step
