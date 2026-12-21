import {uniform} from 'three/tsl'

// The time of day: night unless the player picked day in the menu. Shaders read `daylight` (1 by day), so switching
// changes a uniform and never recompiles.
export let day=localStorage.getItem('yoajo.time')==='day'
export const daylight=uniform(+day)
const listeners:((on:boolean)=>void)[]=[]
export function setDay(on:boolean){
  day=on;daylight.value=+on
  localStorage.setItem('yoajo.time',on?'day':'night')
  for(const listen of listeners)listen(on)
}
/** Calls back now and at every switch, for what a uniform can't reach. */
export function onDay(listen:(on:boolean)=>void){listeners.push(listen);listen(day)}
