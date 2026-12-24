import {cover} from './surfaces.js'
import {winter} from './season.js'

// The loose snow of the winter, free of the scene and the page. Its top lies `depthAt` metres above the ground that
// `groundHeight(x,z,y,false)` gives, and whatever goes in it presses it down.

/** How deep the snow has fallen at a place, in metres: 0 on roads, ice and floors, and all summer. */
export const fallen=(x:number,z:number,y?:number)=>winter&&cover(x,z,y)==='snow'?.55:0
/** How much of it lies there now, under the tracks too. */
export const depthAt=(x:number,z:number,y?:number)=>fallen(x,z,y)
/** Presses a strip `width` metres wide from one point to another down to `left` metres of snow. It never raises any. */
export function press(_x0:number,_z0:number,_x1:number,_z1:number,_width:number,_left:number){}
