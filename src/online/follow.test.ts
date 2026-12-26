import {expect,test} from 'vitest'
import {follow} from './follow.js'
import type {Pose} from '../../server/protocol.js'

const still:Pose={t:0,ride:'coupe',paint:0,x:0,y:0,z:0,angle:0,pitch:0,roll:0,speed:0,steer:0,lean:0,rpm:0,lift:0,sink:0,mounted:true,brake:false,gas:false,hand:false,shift:false,horn:false,aloft:false,broken:false}
// 20 m/s round a circle of 50 m, whose heading passes half a turn on the way, by a clock 5 s off.
const at=(t:number):Pose=>{const a=t/1e3*20/50+2;return {...still,t:t+5e3,x:-50*Math.cos(a),z:-50*Math.sin(a),angle:Math.atan2(Math.sin(a),Math.cos(a)),speed:20}}

test('it follows the true way smoothly though the poses come unevenly',()=>{
  const track=follow(),jitter=[0,35,10,60,5,45,20]
  const coming=Array.from({length:40},(_,i)=>({pose:at(i*100),now:i*100+30+jitter[i%7]}))
  let worst=0,before:Pose|undefined
  for(let now=0;now<3900;now+=16){
    while(coming[0]?.now<=now){const {pose,now}=coming.shift()!;track.push(pose,now)}
    const pose=track.at(now)
    if(now>1e3&&pose&&before){
      const step=Math.hypot(pose.x-before.x,pose.z-before.z)
      worst=Math.max(worst,Math.abs(step-.32),Math.abs(Math.hypot(pose.x,pose.z)-50))
      expect(Math.cos(pose.angle-before.angle)).toBeGreaterThan(.9999)
    }
    before=pose
  }
  expect(worst).toBeLessThan(.06)
})
test('after the last pose it goes on a little, then stands, and later falls silent',()=>{
  const track=follow()
  for(let t=0;t<=1e3;t+=100)track.push(at(t),t)
  const far=(now:number)=>{const p=track.at(now)!,q=at(1e3);return Math.hypot(p.x-q.x,p.z-q.z)}
  expect(far(1400)).toBeGreaterThan(3)
  expect(far(3e3)).toBeCloseTo(5,0)
  expect(track.silent(3e3)).toBe(false)
  expect(track.silent(4100)).toBe(true)
})
test('one who was moved elsewhere is not seen flying there, and old poses are ignored',()=>{
  const track=follow()
  track.push(still,0);track.push({...still,t:100,x:900},100);track.push({...still,t:50,x:-900},110)
  expect(track.at(299)!.x).toBe(0)
  expect(track.at(301)!.x).toBe(900)
})
test('a sled that goes over is not seen spinning where its poses say the turn in another way',()=>{
  const track=follow()
  track.push({...still,angle:.3,pitch:1.5,roll:.1},0);track.push({...still,t:100,angle:.3+Math.PI,pitch:Math.PI-1.7,roll:.1+Math.PI},100)
  const {angle,pitch,roll}=track.at(250)!
  expect(angle).toBeCloseTo(.3);expect(pitch).toBeCloseTo(1.6);expect(roll).toBeCloseTo(.1)
})
