import {uniform} from 'three/tsl'

// The map's season: winter unless the player picked summer in the pause menu. Shaders read `snow`
// (1 in winter), so switching only changes a uniform and never recompiles; collision reads `winter`.
export let winter=localStorage.getItem('yoajo.season')!=='summer'
export const snow=uniform(+winter)
export function setWinter(on:boolean){
  winter=on;snow.value=+on
  localStorage.setItem('yoajo.season',on?'winter':'summer')
}
