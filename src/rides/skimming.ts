import {MathUtils} from 'three/webgpu'
import type {Vehicle} from './driving.js'
import {advance} from './moving.js'
import type {Input} from './rides.js'
import {settle} from './sledBody.js'
import {lift,sledTune} from './sledding.js'
import {waterAt} from '../map/surfaces.js'

// Watercross: a snowmobile on open water. Its skis plane and its track paddles as long as it is fast. Below `sledTune.sinks` it goes down,
// the sooner the slower it is, and what is under water holds it back, so it seldom comes up again.
// Speeds are in m/s and forces in m/s², as they act on the whole sled.
const {clamp,damp}=MathUtils
/** So many metres down it has sunk, and `drive` in driving.ts puts it ashore. */
export const SUNK=1.3
/** How deep it lies while it planes. */
export const PLANES=.1
// How hard the track paddles at the most, what the water holds back at any speed and with its square, and what each metre under water adds.
const PADDLES=6,ROLL=1.5,AIR=.0046,DEPTH=9

/** Whether a vehicle runs on open water, or sinks in it. */
export const afloat=({ride,airborne,pos:{x,y,z}}:Pick<Vehicle,'ride'|'airborne'|'pos'>)=>!!ride.sled&&!airborne&&waterAt(x,z,y)!==undefined

/** Advances a sled that is on open water, and any other by `ride`. */
export function skim(v:Vehicle,dt:number,input:Input,ride:()=>number){
  if(!afloat(v)){v.under=0;return ride()}
  // One that has fallen over goes straight down.
  if(v.down){v.under=SUNK;return 0}
  const {gas,brake,hand,steer,open=1,press=1}=input,{power,torque,turn}=v.ride.sled!,angle=v.angle
  let x=v.speed*Math.cos(v.slip),y=-v.speed*Math.sin(v.slip)
  const speed=Math.abs(v.speed),least=sledTune.sinks*100/3.6,held=hand||brake,push=gas&&!held?Math.min(PADDLES*torque,(v.body?v.body.power/(v.body.mass+90):230*power*(v.loose?.power??1))*sledTune.power/Math.max(4,speed))*open:0
  v.under=clamp(v.under+(speed<least?1.2*(1-speed/least):-.5*speed/least)*dt,PLANES,SUNK)
  v.steer=damp(v.steer,steer,9*turn,dt)
  v.lean=damp(v.lean,steer*.8,5*turn,dt)
  const yaw=v.steer*Math.sign(x)*Math.min(speed*.13,turn)*sledTune.bite
  v.angle+=yaw*dt
  // It keeps its course until the skis and the tunnel's side bring that round, and a turn costs speed.
  const c=Math.cos(yaw*dt),s=Math.sin(yaw*dt);[x,y]=[x*c+y*s,(y*c-x*s)*Math.exp(-9*dt)]
  const drag=ROLL+AIR*speed*speed+DEPTH*(v.under-PLANES)+.03*Math.abs(yaw)*speed+(held?5*(hand?1:press):0)
  x+=push*dt;x-=Math.sign(x)*Math.min(Math.abs(x),drag*dt)
  v.speed=(x<0?-1:1)*Math.hypot(x,y)
  v.slip=v.speed?Math.atan2(-Math.sign(v.speed)*y,Math.abs(x)):0
  v.rpm=damp(v.rpm,push?.93:.15+.4*Math.min(1,speed/30),push?12:5,dt)
  v.spin=push?8:0
  // It rides nose up, and more so as its tail goes under.
  v.pitch=damp(v.pitch,.07+.25*(v.under-PLANES)+.008*Math.sin(v.km*900),6,dt)
  v.roll=damp(v.roll,-.2*v.lean,6,dt)
  v.lift=v.heft=v.nose=v.tip=0;v.soft=false
  lift();settle()
  return advance(v,dt,angle,{left:0,sink:0,rise:0,firm:0})
}
