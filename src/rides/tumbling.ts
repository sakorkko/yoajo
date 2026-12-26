import {Euler,Vector3,type Object3D} from 'three/webgpu'
import type {Vehicle} from './driving.js'
import {press} from '../snow/snowpack.js'
import {groundHeight} from '../map/surfaces.js'

// What a snowmobile that has gone over has in common with its rider, whom thrown.ts shows, and with whoever sees it from afar. sledBody.ts moves it.
/** How high up in it its middle is. It turns about that. */
export const MIDDLE=.44
/** How long the rider holds on to it as it goes over, in seconds. */
export const HANGS=.45
/** Seconds after it has come to rest: when the rider sits up, shakes off the snow, wades to the sled, heaves at it, and has it back on its feet. */
export const SITS=.55,SHAKES=1.05,WADES=1.6,HEAVES=2.3,STANDS=3

const CORNERS=([[.48,.06,-1.3],[.33,.5,-1.5],[.36,1.06,-.2],[.42,.36,.2],[.2,.04,1.25],[.2,.55,1.55]] as const).flatMap(([x,y,z])=>[new Vector3(x,y,z),new Vector3(-x,y,z)])
const euler=new Euler(0,0,0,'YXZ'),arm=new Vector3()
type Turned=Pick<Vehicle,'pitch'|'angle'|'roll'>
/** Moves what carries a sled from where its `v.pos` is, straight below its middle, to its own underside, or with -1 as `way` back. */
export function about({position}:Pick<Object3D,'position'>,{pitch,angle,roll}:Turned,way=1){
  arm.set(0,-MIDDLE*way,0).applyEuler(euler.set(pitch,-angle,roll));position.add(arm);position.y+=MIDDLE*way
}
/** Presses the shape of a fallen sled into the snow under it. */
export function print({pos:{x,y,z},pitch,angle,roll}:Turned&Pick<Vehicle,'pos'>){
  euler.set(pitch,-angle,roll)
  const low=CORNERS.reduce((low,p)=>Math.min(low,arm.copy(p).setY(p.y-MIDDLE).applyEuler(euler).y),0),long=1.1*Math.cos(pitch),s=long*Math.sin(angle),c=long*Math.cos(angle)
  press(x-s,z+c,x+s,z-c,1,Math.max(.08,y+MIDDLE+low+.1-groundHeight(x,z,y)))
}
