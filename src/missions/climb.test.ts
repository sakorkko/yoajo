import {beforeAll,beforeEach,expect,test} from 'vitest'
import {drive,place,vehicle as v} from '../rides/driving.js'
import {fellHeight,fellSnow,loadFell,onFell} from '../fell/fell.js'
import {coast,rides} from '../rides/rides.js'
import {setWinter} from '../weather/season.js'
import {lands,smoothOver,snowTop} from '../snow/snowpack.js'
import {inside} from '../map/surfaces.js'
import {climbed,readResult,toTop} from '../../server/boards.js'
import {START,hills} from '../../server/hills.js'
import {attempt,footSpot,tread} from './climb.js'
import {results,score,scoring} from './results.js'

beforeAll(async()=>{setWinter(true);await loadFell();lands.push((x,z)=>onFell(x,z)?fellSnow(x,z):undefined)})
beforeEach(()=>localStorage.clear())

test('each hill is as high as its line says, may be climbed on all its width, and all stand level at its foot',()=>{
  for(const hill of hills){
    const {foot,top,low,rise}=hill,[[x,z],[u,w]]=[foot,top].map(([x,z])=>[x,z] as [number,number]),is={low:+fellHeight(x,z).toFixed(1),rise:Math.round(fellHeight(u,w)-fellHeight(x,z))}
    expect(is.low,hill.slug+JSON.stringify(is)).toBeCloseTo(low,1);expect(Math.abs(is.rise-rise),hill.slug+JSON.stringify(is)).toBeLessThan(3)
    for(let i=0;i<8;i++){
      const [a,b]=footSpot(hill,i)
      expect(Math.hypot(a-x,b-z)).toBeLessThan(START-1);expect(inside(a,b,hill.wide),hill.slug).toBe(true);expect(Math.abs(fellHeight(a,b)-low),hill.slug+i).toBeLessThan(5)
    }
  }
})
test('a try counts from a standstill at the foot, inside the hill’s width, and ends at the top or back at the foot',()=>{
  const hill=hills[0],{foot:[x,z],low,rise}=hill,one=attempt(hill),far=Math.hypot(hill.top[0]-x,hill.top[1]-z),[s,c]=[(hill.top[0]-x)/far,(hill.top[1]-z)/far]
  let on=0,aside=0
  const go=(to:number,height:(on:number)=>number,side=0)=>{while(on!==to||aside!==side){on+=Math.max(-2,Math.min(2,to-on));aside+=Math.max(-2,Math.min(2,side-aside));one.step(.1,{x:x+on*s-aside*c,z:z+on*c+aside*s},20,low+height(on))}}
  const up=(on:number)=>on*.5
  one.step(.1,{x,z},20,low);expect(one.state).toBe('lost')
  one.step(.1,{x,z},0,low);go(100,up)
  expect([one.state,one.high]).toEqual(['up',50])
  // Round the side and back in higher up counts for nothing, but to go on from where one was does.
  go(100,up,hill.wide+10);go(160,up,hill.wide+10);go(160,up)
  expect([one.high,one.off]).toEqual([50,true])
  go(90,up);go(120,up);expect(one.off).toBe(false);expect(one.high).toBeCloseTo(60)
  go(0,up);expect(one.state).toBe('lost');expect(one.high).toBeCloseTo(60)
  one.step(.1,{x,z},0,low);expect([one.state,one.high]).toEqual(['ready',0])
  go(2*rise+10,up);expect([one.state,one.high]).toEqual(['top',rise]);expect(toTop(one.value)).toBeCloseTo(one.time)
  // Someone puts the sled down higher up.
  const other=attempt(hill)
  other.step(.1,{x,z},0,low);other.step(.1,{x:x+7*s,z:z+7*c},5,low+2);other.step(.1,{x:x+14.5*s,z:z+14.5*c},5,low+4);other.step(.1,{x:x+40*s,z:z+40*c},5,low+6)
  expect([other.state,other.high]).toEqual(['lost',4])
})
test('from each place at the foot a sled gets away on gas alone, easy or pro, and nobody is at the top for that',()=>{
  for(const hill of hills)  for(const ride of [rides.skidoo,rides.lynx])for(const loose of [undefined,ride.loose])for(let i=0;i<8;i++){
    const [x,z,angle]=footSpot(hill,i),one=attempt(hill)
    smoothOver();tread(hill)
    v.ride=ride;v.loose=loose;place(x,z);v.pos.set(x,snowTop(x,z),z);v.angle=angle;v.speed=0
    for(let t=0;t<9*60;t++){drive(1/60,{...coast,gas:t>5});one.step(1/60,v.pos,v.speed,fellHeight(v.pos.x,v.pos.z))}
    expect(Math.hypot(v.pos.x-x,v.pos.z-z),`${hill.slug} ${ride.voice} ${!!loose} ${i}`).toBeGreaterThan(40);expect(one.state).not.toBe('top')
  }
})
test('the top beats any metres, and the quicker climb beats the slower one',()=>{
  scoring.riding=()=>({ride:'skidoo',pro:true})
  const {slug,rise}=hills[0],board=slug+'.winter',best=()=>results()[board]!.value
  for(const [value,then] of [[80,80],[60,80],[climbed(rise,90),climbed(rise,90)],[rise,climbed(rise,90)],[climbed(rise,120),climbed(rise,90)],[climbed(rise,40),climbed(rise,40)]]){score(slug,value);expect(best()).toBe(then)}
  const read=(value:number)=>readResult({board,value,ride:'skidoo',pro:true,at:Date.now()})?.value
  expect([read(80.1234),read(climbed(rise,40.5))]).toEqual([80.123,climbed(rise,40.5)])
  for(const value of [0,-5,rise+1,climbed(rise,1),climbed(rise,4000),1e4,2e4])expect(read(value)).toBeUndefined()
})
