import {expect,test} from 'vitest'
import {Vector3} from 'three/webgpu'
import {nearest} from './driving.js'
import {GHOST_STEP,createRecorder,decodeGhost,encodeGhost,formatSplit,sampleGhost} from './ghost.js'
import {roads} from './roads.js'
import {point,polar,ringEnd,routeStart} from './stage.js'
import {cover,groundHeight} from './surfaces.js'
import {advance,checkpoints,route} from './trials.js'

const paved=new Set(['Keskustie','Kurjentie','Itäpuolentie','Siltatie'])

test('the lap closes on the same gate and every gate snaps to a paved street',()=>{
  const gates=checkpoints(route.gates)
  expect(gates[0]).toEqual(gates.at(-1))
  for(const [x,z] of [route.start,...route.gates]){
    const r=nearest(x,z)
    expect(r.distance).toBeLessThan(1)
    expect(paved.has(r.street.name)).toBe(true)
    expect(cover(r.x,r.z)).toBe('road')
    expect(roads.some(rd=>rd.name===r.street.name&&rd.profile.surface==='asphalt'||r.street.name==='Kurjentie')).toBe(true)
  }
})

test('a path along the roads passes every gate in order',()=>{
  const gates=checkpoints(route.gates),pts:[number,number][]=[]
  for(let s=506;s>=routeStart;s-=3){const p=point(s);pts.push([p.x,p.z])}
  const line=(a:[number,number],b:[number,number])=>{
    const n=Math.max(1,Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/3))
    for(let k=1;k<=n;k++)pts.push([a[0]+(b[0]-a[0])*k/n,a[1]+(b[1]-a[1])*k/n])
  }
  line(pts.at(-1)!,[1512.2,-711.6])
  line([1512.2,-711.6],[1137.6,385])
  line([1137.6,385],polar(113,33))
  for(let b=113;b>=15;b-=4)pts.push(polar(b,15.6))
  for(let s=ringEnd;s>=485;s-=3){const p=point(s);pts.push([p.x,p.z])}
  let next=0
  for(const [x,z] of pts){
    expect(cover(x,z)).toBe('road')
    next=advance(gates,next,new Vector3(x,groundHeight(x,z),z))
  }
  expect(next).toBe(gates.length)
})

test('gates count only in order and at road level',()=>{
  const gates=checkpoints(route.gates),at=(i:number,up=0)=>new Vector3(gates[i].x,gates[i].y+up,gates[i].z)
  expect(advance(gates,0,at(1))).toBe(0)
  expect(advance(gates,0,at(0,20))).toBe(0)
  expect(advance(gates,0,at(0))).toBe(1)
  expect(advance(gates,1,at(0))).toBe(1)
  expect(advance(gates,gates.length-1,at(gates.length-1))).toBe(gates.length)
})

test('ghost recording encodes compactly and interpolates across angle wrap',()=>{
  const rec=createRecorder(),splits=Array.from({length:15},(_,i)=>(i+1)*6)
  // Simulate a 90 s lap turning past ±π.
  for(let k=0;k<=90*30;k++){
    const t=k/30
    rec.push(t,1150+t*3,12+Math.sin(t*.1),-(470+t*2),Math.PI-.3+t*.02)
  }
  const raw=encodeGhost(90,splits,rec.samples())
  expect(raw.length).toBeLessThan(50000)
  const decoded=decodeGhost(raw,15,90)
  expect(decoded.splits).toEqual(splits)
  expect(decoded.samples!.length/4).toBe(901)
  const pose={x:0,y:0,z:0,angle:0}
  expect(sampleGhost(decoded.samples!,0,pose)).toBe(true)
  expect(pose.x).toBeCloseTo(1150,2)
  expect(sampleGhost(decoded.samples!,15.05,pose)).toBe(true)
  expect(pose.x).toBeCloseTo(1150+15.05*3,1)
  expect(Math.abs(Math.atan2(Math.sin(pose.angle-(Math.PI-.3+15.05*.02)),Math.cos(pose.angle-(Math.PI-.3+15.05*.02))))).toBeLessThan(.01)
  expect(sampleGhost(decoded.samples!,999,pose)).toBe(true)
  expect(pose.x).toBeCloseTo(1150+90*3,1)
})

test('corrupt or mismatched ghost data is ignored',()=>{
  expect(decodeGhost(null,15,90)).toEqual({})
  expect(decodeGhost('not json',15,90)).toEqual({})
  expect(decodeGhost('[]',15,90)).toEqual({})
  expect(decodeGhost(JSON.stringify({t:80,s:Array.from({length:15},(_,i)=>i),d:[0,0,0,0,1,0,0,0]}),15,90)).toEqual({})
  expect(decodeGhost(JSON.stringify({t:90,s:[1,2],d:[0,0,0]}),15,90)).toEqual({})
  expect(decodeGhost(JSON.stringify({t:90,s:[5,4,...Array.from({length:13},(_,i)=>i+6)],d:[0,0,0,0,'x',0,0,0]}),15,90)).toEqual({})
  expect(decodeGhost(JSON.stringify({t:90,s:Array.from({length:15},(_,i)=>i+1),d:[0,0,0,0]}),15,90)).toEqual({splits:Array.from({length:15},(_,i)=>i+1),samples:undefined})
})

test('splits format ahead green with unicode minus and behind red with plus',()=>{
  expect(formatSplit(-.42)).toEqual({text:'−0.42',ahead:true})
  expect(formatSplit(1.104)).toEqual({text:'+1.10',ahead:false})
  expect(formatSplit(0)).toEqual({text:'+0.00',ahead:false})
  expect(formatSplit(-.004)).toEqual({text:'+0.00',ahead:false})
})
