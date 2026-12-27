import * as T from 'three/webgpu'
import type {Blow} from './damage.js'
import type {Vehicle} from './driving.js'
import type {Input} from './rides.js'
import {depthAt} from '../snow/snowpack.js'
import {groundHeight} from '../map/surfaces.js'
import {TYRE,type Contact} from '../snow/trails.js'

// The visible half of a player ride. main.ts holds the current one and each frame calls `animate`, then `camera`
// unless the player walks, and reads `contacts`. To add a ride: describe it in rides.ts, return one of these from a
// builder in main.ts, and give it a garage button in index.html and a voice in audio.ts and samples.ts.
export type Frame={dt:number,travelled:number,
  // How far the rear wheels turned; further than `travelled` while they spin.
  driven:number,input:Input,braking:boolean,honking:boolean,
  // Whether the player is on board, and whether the rider is in view.
  mounted:boolean,rider:boolean,
  // Whether the player looks out of the rider's own eyes, who sees their arms and legs then.
  within?:boolean}
export type View={orbit:number,mode:number,tuning:boolean,pitch:number,dt:number,
  // Whether the player sits beside the driver.
  guest?:boolean,
  // How much farther back it stands, for what the vehicle tows.
  back?:number,
  // How far the player has zoomed the two views from behind: over 1 is farther off.
  zoom?:number}
export type RideModel={
  group:T.Group
  // Whether it has the fourth view, from the driver's eyes.
  cabin?:boolean
  animate(v:Vehicle,frame:Frame):void
  camera(camera:T.PerspectiveCamera,v:Vehicle,view:View):void
  // Where it touches the ground now: the front pair first, then whatever drives it and throws snow.
  contacts():Contact[]
  setPaint?(color:T.ColorRepresentation):void
  // Puts another player's number on its plates.
  setPlate?(text:string):void
  // Gives the driver a phone to hold to the ear for a speed camera's picture, and takes it away.
  phone?(held:boolean):void
  // Shows another player in the seat beside the driver, or an empty seat.
  passenger?(on:boolean):void
  // The eggs in the trike's basket, in the cat's place: `load` puts twelve there, at rest, `left` says how many still are, and `clear` brings the cat back.
  eggs?:{load():Promise<void>,left():number,clear():void}
  // Undoes what crashes did to it.
  repair?():void
  // Whether they left it something to mend.
  broken?():boolean
  // The blows it has had since it was whole, for the others online, whose copy of it takes them one by one, and whether a lamp still burns at its front or rear.
  blows?():readonly Blow[]
  take?(blow:Blow,v:Vehicle,old:boolean):void
  lit?(end:'f'|'r'):boolean
}

export const tyres=(wheels:T.Object3D[],width:number)=>()=>wheels.map(({position:{x,z}}):Contact=>[x,z,width,TYRE])
export const liftOf=(v:Vehicle)=>T.MathUtils.smoothstep(v.lift,0,1)

// Wheels come as the steered front pair followed by the rear.
export function turnWheels(wheels:T.Object3D[],v:Vehicle,{travelled,driven}:Pick<Frame,'travelled'|'driven'>,radius:number){
  wheels.forEach((wheel,i)=>wheel.rotation.x-=(i>1?driven:travelled)/radius)
  wheels[0].rotation.y=wheels[1].rotation.y=-v.steer*.38
}
// Pitch about the rear axle, preserving its position on the road.
export function wheelie(body:T.Object3D,axle:T.Vector3,angle:number){
  body.rotation.x=angle
  body.position.copy(axle).applyQuaternion(body.quaternion).negate().add(axle)
}

let swing=0
export function followWheels(v:Vehicle,{orbit,mode,dt}:View){
  // In a pro spin the slip flips sign as the car passes sideways; its double-angle sine does not jump there.
  swing=v.pro?T.MathUtils.damp(swing,.45*Math.sin(2*v.slip),8,dt):v.slip*.85
  return v.angle+orbit-(mode===2?0:swing)
}
/** What a camera `back` metres behind goes by of the player's zoom, never nearer than just behind the ride. */
export const zoomed=({zoom=1,tuning}:View,{ride:{box}}:Vehicle,back:number)=>tuning?1:Math.max(zoom,Math.min(1,(box.tail+1.4)/back))
// Films a ground ride from `back` metres behind along `follow`, aiming `look` metres ahead, with bumps in the road eased out.
export function chase(camera:T.PerspectiveCamera,v:Vehicle,view:View,follow:number,back:number,height:number,look:number,aim:number){
  const {pos:p}=v,{tuning,pitch,dt,back:more=0}=view
  if(back>1&&!tuning){
    back+=more;height+=more*.42
    const by=zoomed(view,v,back)
    back*=by;height=aim+(height-aim)*by
  }
  const before=camera.position.y,y=p.y+height-pitch*back*.5
  camera.position.set(p.x-Math.sin(follow)*back,y,p.z+Math.cos(follow)*back)
  camera.lookAt(p.x+Math.sin(follow)*look,p.y+aim+pitch*look*.5,p.z-Math.cos(follow)*look)
  if(tuning)return
  camera.position.y=T.MathUtils.damp(T.MathUtils.clamp(before,y-.5,y+.5),y,18,dt)
  // Never in the hillside, nor behind a crest close by.
  const {x,z}=camera.position,over=(share:number)=>{
    const u=x+(p.x-x)*share,w=z+(p.z-z)*share
    return groundHeight(u,w,p.y)+depthAt(u,w,p.y)+.75*(1-share)
  }
  camera.position.y=Math.max(camera.position.y,...back>1?[over(0),over(.5)]:[over(0)-.5])
}
/** The camera of a car `tall` metres higher than the coupe, looking out over the bonnet from `ahead` of its middle in the third mode. */
export const bonnetOrChase=(tall=0,ahead=1.35):RideModel['camera']=>(camera,v,view)=>{
  const {tuning,mode}=view,hood=!tuning&&mode===2,lift=liftOf(v)
  const back=hood?-ahead:(tuning?6.7:mode?10:6.85)+Math.max(0,1-camera.aspect)*4.5
  const height=tall+(hood?1.39+lift*.54:tuning?1.62:mode?4.6:2.48)
  chase(camera,v,view,followWheels(v,view),back,height,tuning?0:5.5,tall*.7+(tuning?.78:hood?1.08+lift*1.35:1.28))
}

/** The four views: near and far behind, out over the bonnet or from a rider's eyes, and in a cabin. A ride without that keeps to the third. */
export const viewOf=(picked:number,{cabin}:RideModel)=>Math.min(picked,cabin?3:2)
const backwards=new T.Quaternion().setFromEuler(new T.Euler(-.05,Math.PI,0,'YXZ'))
/** Puts a camera at the ride's rear end, looking back. */
export function astern(camera:T.Camera,{group}:RideModel,{ride:{box}}:Vehicle){
  group.updateWorldMatrix(true,false)
  group.localToWorld(camera.position.set(0,Math.max(1.1,box.tall*.8),box.tail+.05))
  group.getWorldQuaternion(camera.quaternion).multiply(backwards)
}
/** How wide the camera sees, in degrees from top to bottom. Upright screens see more of a cabin, or they would show little but the wheel, and by a sled rider's eyes one sees the hands on the bars. */
export const lensOf=(mode:number,aspect:number,sled=false)=>sled&&mode===2?72:mode===3?Math.min(80,Math.max(56,T.MathUtils.radToDeg(2*Math.atan(.42/aspect)))):54

const calm=matchMedia('(prefers-reduced-motion:reduce)'),sway=new T.Vector3(),pull=new T.Vector3(),own=new T.Quaternion(),level=new T.Quaternion(),turn=new T.Euler(0,0,0,'YXZ'),before={speed:0,angle:0,vy:0}
/** Films from `eye`, a place in the car's own space, or from the seat beside it. The head gives a little in bends, on the brakes and over bumps, and keeps itself more level than the car. */
export function fromSeat(camera:T.PerspectiveCamera,car:T.Object3D,v:Vehicle,{orbit,guest,dt}:View,[x,y,z]:readonly number[]){
  const {clamp,damp,euclideanModulo:round}=T.MathUtils,still=calm.matches
  if(dt){
    const rate=(now:number,then:number,most:number)=>clamp((now-then)/dt,-most,most)
    // To the outside of the bend, forward on the brakes, and down as a bump throws the car up.
    pull.set(-rate(v.angle,before.angle,2)*v.speed*.0028,-rate(v.vy,before.vy,25)*.0012,-rate(v.speed,before.speed,14)*-.0028)
    for(const axis of ['x','y','z'] as const)sway[axis]=still?0:damp(sway[axis],clamp(pull[axis],-.035,.035),5,dt)
    before.speed=v.speed;before.angle=v.angle;before.vy=v.vy
  }
  car.updateWorldMatrix(true,false)
  car.localToWorld(camera.position.set(guest?-x:x,y,z).add(sway))
  car.getWorldQuaternion(own)
  turn.setFromQuaternion(own);turn.x*=.6;turn.z*=.6
  if(!still)own.slerp(level.setFromEuler(turn),1)
  // The head turns no farther than over the shoulder, and a little into the bend.
  const aside=clamp(round(orbit+Math.PI,2*Math.PI)-Math.PI,-2.4,2.4)
  camera.quaternion.copy(own).multiply(level.setFromEuler(turn.set(camera.aspect<1?-.02:-.1,-aside-(still?0:v.steer*.05),0)))
}
