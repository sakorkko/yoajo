import type {Vehicle} from './driving.js'
import type {Input} from './rides.js'
import {settle} from './sledBody.js'
import {lift} from './sledding.js'
import {crust,depthAt,fallen,press,snowTop} from '../snow/snowpack.js'
import {blocked} from '../map/surfaces.js'

// Whether what the player rides is stuck in deep snow, and the way out that always works, behind the button `free` in main.ts.
const SLOW=.9,AFTER=2
let held=0
/** Called every frame. True once the player has given gas for two seconds and got nowhere, until they move or get off, and while a sled lies on its side or rolls down a slope. A wall stops only the sleds in earnest: a car can back away. */
export function stuck(v:Vehicle,dt:number,{gas,brake,hand}:Input,riding:boolean){
  const {ride,pos:{x,y,z}}=v
  if(!riding||ride.flies||v.airborne||Math.abs(v.speed)>SLOW||!ride.sled&&v.knocked||fallen(x,z,y)<.2)held=0
  else if((gas||brake)&&!hand)held+=dt
  return held>AFTER||riding&&v.down>0
}

// The top of the snow carries once this share of what is loose is pressed, and so far ahead it is trodden for whoever is freed.
const FIRM=.56,WAY=10
const trodden=(x:number,z:number,y:number)=>{const full=fallen(x,z,y);return full?Math.min(1,(full-depthAt(x,z,y))/(FIRM*Math.min(.9,full-crust(x,z,y)))):1}
/** Lifts it onto the snow beside its pit, facing where it goes on most easily: downhill, or along its own track. */
export function free(v:Vehicle){
  const {x,y,z}=v.pos
  let most=-Infinity,to={x,z,angle:v.angle}
  for(const r of [2.2,3.5,6,10,16]){
    for(let i=0;i<8;i++)for(let j=0;j<16;j++){
      const angle=v.angle+j*Math.PI/8,a=v.angle+i*Math.PI/4,u=x+r*Math.sin(a),w=z-r*Math.cos(a),top=snowTop(u,w,y)
      let worth=.5*Math.cos(angle-v.angle),d=0,last=top
      for(;d<=WAY;d+=2){
        const s=u+d*Math.sin(angle),t=w-d*Math.cos(angle)
        last=snowTop(s,t,last)
        if(blocked(s,t,angle,v,last))break
        worth+=2+trodden(s,t,last)
      }
      worth+=.8*Math.max(-4,Math.min(4,top-last))
      if(d>4&&worth>most){most=worth;to={x:u,z:w,angle}}
    }
    if(most>-Infinity)break
  }
  const dx=Math.sin(to.angle),dz=-Math.cos(to.angle),{w,nose,tail}=v.ride.box,full=fallen(to.x,to.z,y)
  press(to.x-dx*tail,to.z-dz*tail,to.x+dx*(nose+WAY),to.z+dz*(nose+WAY),2*w+.3,full-FIRM*Math.min(.9,full-crust(to.x,to.z,y)))
  v.speed=v.slip=v.vy=v.steer=v.lean=v.spin=v.sink=v.ramp=v.nose=v.tip=v.down=v.rest=v.pitch=v.roll=0
  v.airborne=false
  v.angle=to.angle;v.pos.set(to.x,snowTop(to.x,to.z,y),to.z)
  lift(1);settle();held=0
}
