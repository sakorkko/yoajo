import * as T from 'three/webgpu'
import type {Blow} from './damage.js'
import type {Vehicle} from './driving.js'
import type {Input} from './rides.js'
import {depthAt} from '../snow/snowpack.js'
import {groundHeight} from '../map/surfaces.js'
import {TYRE,type Contact} from '../snow/trails.js'
import {wrapAngle} from '../missions/ghost.js'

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
  zoom?:number,
  // How far up they have turned the camera, in radians.
  raise?:number,
  // How the land rises to the east and to the south, if not as `pitch` says.
  land?:readonly [number,number]}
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

// What the camera behind a ride remembers: which way it films, the lie of the land, how high it keeps, how far the ride has run ahead of it and how much the land lifts it, most with the speed they change at. And where the ride was.
const still=()=>({at:0,speed:0}),rig={way:still(),east:still(),south:still(),y:still(),ahead:still(),pace:0,lift:0,last:new T.Vector3(NaN)}
/** Brings `s` to `to` without a jerk and without passing it, in some `2/quick` seconds. */
function glide(s:ReturnType<typeof still>,to:number,quick:number,dt:number){
  const off=s.at-to,by=(s.speed+quick*off)*dt,left=Math.exp(-quick*dt)
  s.speed=(s.speed-quick*by)*left;s.at=to+(off+by)*left
}
/** Which way to film a ride from behind: the way it goes and not where its nose points, so that a slide shows from the side. `quick` is how soon the camera comes round. */
export function followWheels(v:Vehicle,{orbit,mode,tuning,dt}:View,quick=8.5){
  const {way}=rig
  if(mode===2||tuning){way.at=v.angle;way.speed=0;return v.angle+orbit}
  // Turned right round, it films from behind the nose again, so nothing jumps as a spin goes past half a turn.
  const to=v.angle-.85*Math.sin(v.slip)*Math.sign(v.speed)*T.MathUtils.smoothstep(Math.abs(v.speed),1,6)
  way.at=to+wrapAngle(way.at-to)
  glide(way,to,quick,dt)
  return way.at+orbit
}
/** What a camera `back` metres behind goes by of the player's zoom, never nearer than just behind the ride. */
export const zoomed=({zoom=1,tuning}:View,{ride:{box}}:Vehicle,back:number)=>tuning?1:Math.max(zoom,Math.min(1,(box.tail+1.4)/back))
/** Films a ground ride from `back` metres behind along `follow`, aiming `look` metres ahead. From behind it glides over what shakes the ride, and tilts with the land and not with each bump. */
export function chase(camera:T.PerspectiveCamera,v:Vehicle,view:View,follow:number,back:number,height:number,look:number,aim:number){
  const {pos:p}=v,{tuning,pitch,land,dt,back:more=0,raise=0}=view,{clamp,damp,lerp}=T.MathUtils,s=Math.sin(follow),c=Math.cos(follow)
  const {east,south,y,ahead,last}=rig,[gx,gz]=land??[pitch*Math.sin(v.angle),-pitch*Math.cos(v.angle)],behind=back>1&&!tuning
  if(!behind||!(last.distanceTo(p)<6)){
    for(const [to,at] of [[east,gx],[south,gz],[y,p.y],[ahead,0]] as const){to.at=at;to.speed=0}
    rig.pace=v.speed;rig.lift=0;last.copy(p)
  }
  if(!behind){
    const before=camera.position.y,high=p.y+height-pitch*back*.5
    camera.position.set(p.x-s*back,high,p.z+c*back)
    camera.lookAt(p.x+s*look,p.y+aim+pitch*look*.5,p.z-c*look)
    if(tuning)return
    camera.position.y=Math.max(damp(clamp(before,high-.5,high+.5),high,18,dt),groundHeight(camera.position.x,camera.position.z,p.y)+depthAt(camera.position.x,camera.position.z,p.y)+.25)
    return
  }
  glide(east,gx,5,dt);glide(south,gz,5,dt)
  // It climbs and falls with the ride, but only half of what is over in less than half a second.
  for(let left=dt;left>0;left-=1/120){
    const step=Math.min(left,1/120),off=lerp(p.y,last.y,(left-step)/dt)-y.at
    y.speed+=16*off*step;y.at+=(y.speed+6.4*off)*step
  }
  last.copy(p)
  // The ride runs a little ahead on the gas and comes back on the brakes.
  rig.pace=damp(rig.pace,v.speed,2.5,dt);glide(ahead,clamp((v.speed-rig.pace)*.1,-.5,.9),6,dt)
  back+=more;height+=more*.42
  const by=zoomed(view,v,back),far=back*by+ahead.at,high=(height-aim)*by,reach=Math.hypot(far,high),up=clamp(Math.atan2(high,far)+raise,-.05,1.4)
  const lean=east.at*s-south.at*c,out=reach*Math.cos(up),base=p.y+.7*Math.tanh((y.at-p.y)/.7)+aim
  look*=1-Math.min(1,Math.abs(raise)*1.2)
  const x=p.x-s*out,z=p.z+c*out,at=base+reach*Math.sin(up)-lean*out*.5
  // Never in the hillside, nor behind a crest close by.
  const over=(share:number)=>{
    const u=x+(p.x-x)*share,w=z+(p.z-z)*share
    return groundHeight(u,w,p.y)+depthAt(u,w,p.y)+.75*(1-share)-at
  }
  const need=Math.max(0,over(0),over(.5))
  rig.lift=damp(rig.lift,need,need>rig.lift?12:2,dt)
  camera.position.set(x,at+Math.max(rig.lift,over(0)-.45),z)
  camera.lookAt(p.x+s*look,base+lean*look*.5,p.z-c*look)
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
