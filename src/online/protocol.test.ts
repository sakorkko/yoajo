import {expect,test} from 'vitest'
import {BLOWS} from '../rides/damage.js'
import {HURTS,LONGEST,SIZE,TALK,TUNES,cleanName,isCode,randomCode,readAsk,readNews,readPose,writePose,type Pose,type World} from '../../server/protocol.js'

const pose:Pose={t:123456,ride:'lynx',paint:0xcc0a0c,x:7480.25,y:612.5,z:21900.75,angle:-3.1,pitch:.25,roll:-.12,speed:-4.5,steer:-.5,lean:1,rpm:.75,lift:0,sink:.4,mounted:true,brake:false,gas:true,hand:false,shift:false,horn:true,aloft:false,broken:false}
const world:World={season:'autumn',deep:false,time:'evening',weather:'blizzard',tune:Array(TUNES).fill(100)}

test('a pose comes through as it was sent',()=>{
  const bytes=writePose(pose)
  expect(bytes.length).toBe(SIZE)
  expect(readPose(bytes)).toEqual(pose)
})
test('a pose is refused if any of it is out of bounds, and one that is not finite is never written',()=>{
  const bytes=writePose(pose),spoilt=(at:number,...values:number[])=>{const b=bytes.slice();b.set(values,at);return readPose(b)}
  expect(readPose(bytes.slice(1))).toBeUndefined()
  expect(readPose(new Uint8Array(SIZE+1))).toBeUndefined()
  // An unknown ride, a place far off the map and an angle past half a turn.
  expect(spoilt(0,99)).toBeUndefined()
  expect(spoilt(9,0x7f)).toBeUndefined()
  expect(spoilt(21,0x7f,0xff)).toBeUndefined()
  expect(readPose(writePose({...pose,x:NaN,speed:Infinity}))).toMatchObject({x:0,speed:120})
})
test('messages are read only in their own form',()=>{
  const key=randomCode(),hello={is:'hello',name:'  Yö\u202e\n ajaja ',plate:'HÖK-123',key,world}
  expect(isCode(key)).toBe(true)
  expect(readAsk(JSON.stringify({...hello,extra:1}))).toEqual({is:'hello',name:'Yö ajaja',plate:'HÖK-123',key,world})
  for(const bad of ['','null','[]','{"is":"hello"}',JSON.stringify({...hello,key:'x'}),JSON.stringify({...hello,name:5}),JSON.stringify({...hello,name:' \u202e'}),...['','hök-123','HÖK-1234','<b>-1',7].map(plate=>JSON.stringify({...hello,plate})),JSON.stringify({...hello,world:{...world,weather:'lava'}}),JSON.stringify({...hello,name:'x'.repeat(LONGEST)})])expect(readAsk(bad)).toBeUndefined()
  expect(readNews(JSON.stringify({is:'welcome',id:2,world,players:[{id:1,name:'A',plate:'AÖK-100'},{id:99,name:'B',plate:'AÖK-100'},{id:3,name:'C'},null]}))).toEqual({is:'welcome',id:2,world,players:[{id:1,name:'A',plate:'AÖK-100',with:0}]})
  expect(readNews(JSON.stringify({is:'join',id:9,name:'A',plate:'AÖK-100'}))).toBeUndefined()
})
test('a change of the world names only what changes, and no number of the handling is out of bounds',()=>{
  const read=(world:unknown)=>readAsk(JSON.stringify({is:'world',world})),tune=[...world.tune.slice(1),120]
  expect(read({tune})).toEqual({is:'world',world:{tune}})
  expect(read({deep:true,weather:'lava'})).toEqual({is:'world',world:{deep:true}})
  for(const bad of [[],tune.slice(1),[...tune.slice(1),301],[...tune.slice(1),1.5],[...tune.slice(1),null]])expect(read({tune:bad})).toBeUndefined()
})
test('a passenger names a seat, or 0 for none',()=>{
  expect([1,0].map(driver=>readAsk(JSON.stringify({is:'ride',with:driver})))).toEqual([{is:'ride',with:1},{is:'ride',with:0}])
  expect(readNews(JSON.stringify({is:'ride',id:2,with:1}))).toEqual({is:'ride',id:2,with:1})
  for(const driver of [-1,99,1.5,'1',null])expect(readAsk(JSON.stringify({is:'ride',with:driver}))).toBeUndefined()
})
test('the blows to a car fit in one message, and none is out of bounds',()=>{
  const blow=[-97,35,-222,-100,-100,2700,-630,1],read=(blows:unknown)=>readAsk(JSON.stringify({is:'hurt',blows}))
  expect(HURTS).toBe(BLOWS)
  expect(read(Array(HURTS).fill(blow))).toEqual({is:'hurt',blows:Array(HURTS).fill(blow)})
  expect(readNews(JSON.stringify({is:'hurt',id:3,blows:[]}))).toEqual({is:'hurt',id:3,blows:[]})
  for(const bad of [null,Array(HURTS+1).fill(blow),[blow.slice(1)],[[...blow.slice(1),2]],[[900,...blow.slice(1)]],[[.5,...blow.slice(1)]]])expect(read(bad)).toBeUndefined()
})
test('what is said is one line that is not too long, and nothing empty is said',()=>{
  expect(readAsk(JSON.stringify({is:'chat',text:' Moi\n\u202e kaikki '}))).toEqual({is:'chat',text:'Moi kaikki'})
  expect(readAsk(JSON.stringify({is:'chat',text:'a'.repeat(500)}))).toEqual({is:'chat',text:'a'.repeat(TALK)})
  for(const text of ['',' \n',5])expect(readAsk(JSON.stringify({is:'chat',text}))).toBeUndefined()
  expect(readNews(JSON.stringify({is:'chat',id:99,text:'Moi'}))).toBeUndefined()
})
test('a nickname is one short line of plain characters',()=>{
  expect(cleanName('a'.repeat(40))).toHaveLength(16)
  expect(cleanName('Z\u0336\u0321a\u0000')).toBe('Za')
})
