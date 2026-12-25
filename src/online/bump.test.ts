import * as T from 'three/webgpu'
import {expect,test,vi} from 'vitest'
vi.mock('../render/models.js',()=>({models:{}}))
import {bumper} from './bump.js'
import {vehicle,type Vehicle} from '../rides/driving.js'
import {follow} from './follow.js'
import {velocity} from '../traffic/police.js'
import {rides} from '../rides/rides.js'
import type {Pose} from '../../server/protocol.js'

// Two on Keskustie, each on a page of its own, which knows the other only by the poses that come ten times a second and `late` milliseconds after they were made.
const still:Pose={t:0,ride:'coupe',paint:0,x:0,y:0,z:0,angle:0,pitch:0,roll:0,speed:0,steer:0,lean:0,rpm:0,lift:0,sink:0,mounted:true,brake:false,gas:false,hand:false,shift:false,horn:false,aloft:false,broken:false}
function meet(a:{x:number,speed:number,angle?:number},b:{x:number,speed:number,angle?:number},late=60){
  const page=({x,speed,angle=Math.PI/2}:typeof a)=>({me:{...vehicle,ride:rides.coupe,pos:new T.Vector3(x,0,-300),angle,speed,clip:{left:0,right:0}} as Vehicle,sees:follow(),bump:bumper(),post:[] as {pose:Pose,at:number}[]})
  const pages=[page(a),page(b)],dt=1/60
  let crash=0
  for(let i=0;i<180;i++){
    const now=i*dt*1e3
    pages.forEach((p,k)=>{
      const other=pages[1-k]
      if(i%6===0)other.post.push({pose:{...still,t:Math.round(now),x:p.me.pos.x,z:p.me.pos.z,angle:p.me.angle,speed:p.me.speed},at:now+late})
      while(p.post[0]?.at<=now)p.sees.push(p.post.shift()!.pose,now)
      const pose=p.sees.at(now,200)
      if(pose){const [vx,vz]=p.sees.pace;p.bump(p.me,{v:{ride:rides.coupe,angle:pose.angle,pos:new T.Vector3(pose.x,0,pose.z)},vx,vz},dt)}
      crash=Math.max(crash,p.me.crash?.lost??0)
      const [vx,vz]=velocity(p.me)
      p.me.pos.x+=vx*dt;p.me.pos.z+=vz*dt
    })
  }
  return {a:pages[0].me,b:pages[1].me,crash}
}
const START=1165

test('one who drives into another pushes them on and loses that speed, and they do not pass through each other',()=>{
  const {a,b,crash}=meet({x:START,speed:14},{x:START+15,speed:0})
  expect(b.pos.x-a.pos.x).toBeGreaterThan(4)
  expect(velocity(b)[0]).toBeGreaterThan(5)
  expect(velocity(a)[0]).toBeLessThan(8)
  expect(crash).toBeGreaterThan(5)
})
test('two who meet head on both stop or bounce back',()=>{
  const {a,b}=meet({x:START,speed:12},{x:START+30,speed:12,angle:-Math.PI/2})
  expect(b.pos.x-a.pos.x).toBeGreaterThan(4)
  expect(velocity(a)[0]).toBeLessThan(1);expect(velocity(b)[0]).toBeGreaterThan(-1)
})
test('one who drives alongside is left alone',()=>{
  const {a,crash}=meet({x:START,speed:12},{x:START-12,speed:12})
  expect(a.speed).toBe(12);expect(crash).toBe(0)
})
