import {expect,test} from 'vitest'
import {Vector3} from 'three/webgpu'
import {nearest} from '../rides/driving.js'
import {createRecorder,decodeGhost,encodeGhost,formatSplit,keysAt,motionAt,sampleGhost} from './ghost.js'
import '../town/placement.js'
import {coast} from '../rides/rides.js'
import {roads} from '../map/roads.js'
import {polar} from '../render/stage.js'
import {cover,groundHeight} from '../map/surfaces.js'
import town from '../map/town.js'
import {courses} from './courses.js'
import {advance,checkpoints} from './trials.js'

const [route]=courses,[x0,z0]=route.start

const rd=(i:number,rev=false)=>rev?[...town.roads[i][2]].reverse():[...town.roads[i][2]]
const concat=(...polys:[number,number][][])=>{
  const out:[number,number][]=[]
  for(const p of polys)for(const pt of p)if(!out.length||Math.hypot(pt[0]-out.at(-1)![0],pt[1]-out.at(-1)![1])>.5)out.push(pt)
  return out
}
function slicePoly(poly:[number,number][],a:[number,number],b:[number,number]){
  const near=([x,z]:[number,number])=>{
    let bi=0,bd=Infinity
    for(let i=0;i<poly.length;i++){
      const d=Math.hypot(poly[i][0]-x,poly[i][1]-z)
      if(d<bd){bd=d;bi=i}
    }
    return bi
  }
  const i0=near(a),i1=near(b)
  return i0<=i1?poly.slice(i0,i1+1):poly.slice(i1,i0+1).reverse()
}
function lapPath(){
  const itaFull=concat(
    rd(town.roads.findIndex(r=>r[1]==='Itäpuolentie'&&r[2][0][1]>400)),
    rd(town.roads.findIndex(r=>r[1]==='Itäpuolentie'&&r[2][0][0]===1137.6)),
    rd(town.roads.findIndex(r=>r[1]==='Itäpuolentie'&&r[2][0][0]===1283.8)),
    rd(town.roads.findIndex(r=>r[1]==='Itäpuolentie'&&r[2][0][0]===1289.2)),
  )
  const routePoly=town.route as [number,number][]
  const siltatieEast=concat(rd(168,true),rd(152,false))
  const ringArc:[number,number][]=[]
  for(let b=113;b>=15;b-=3)ringArc.push(polar(b,15.6))
  const raw=concat(
    slicePoly(routePoly,[1170.7,-629.1],[1179.3,-695.4]),
    slicePoly(routePoly,[1179.3,-695.4],[1206.2,-768.1]),
    slicePoly(rd(14),[1206.2,-768.1],[1196.3,-829.4]),
    rd(103),
    slicePoly(routePoly,[1249.2,-777.5],[1476,-725]),
    rd(20),slicePoly(rd(133),[1424,-577],[1428,-566]),rd(2),
    slicePoly(itaFull,[1459,-554],[1240.8,83.7]),
    rd(12),rd(13,true),slicePoly(rd(174),[1350.8,221.7],[1313.3,215.2]),rd(45,true),
    slicePoly(itaFull,[1156,332],[1137.6,385]),
    [...siltatieEast].reverse().slice(0,-1),
    ringArc,
    slicePoly(routePoly,[934.5,295.7],[982,87.8]),
    rd(219),slicePoly(rd(220),[938.7,75.2],[892,50.1]),rd(50),slicePoly(rd(49),[975.4,-30.2],[1008.3,-7.9]),
    slicePoly(routePoly,[1008.3,-7.9],[1149.2,-305]),
    rd(65),rd(81),rd(130),
    slicePoly(routePoly,[1149.6,-394.3],[1149,-435.7]),
    slicePoly(rd(7),[1149,-435.7],[1216.2,-427.6]),
    rd(6,true),rd(194,true),rd(193,true),rd(162,true),
    slicePoly(routePoly,[1161.1,-555.8],[1170.7,-629.1]),
    [[1172.5,-645.2]],
  )
  const pts:[number,number][]=[]
  for(let i=1;i<raw.length;i++){
    const [a,b]=raw[i-1],[x,z]=raw[i],n=Math.max(1,Math.ceil(Math.hypot(x-a,z-b)/3))
    for(let k=i===1?0:1;k<=n;k++)pts.push([a+(x-a)*k/n,b+(z-b)*k/n])
  }
  return pts
}

test('the lap closes on the same gate and every gate sits on a paved road',()=>{
  const gates=checkpoints(route.gates)
  expect(gates.length).toBe(26)
  expect(gates[0]).toEqual(gates.at(-1))
  expect(nearest(x0,z0).distance).toBeLessThan(1)
  for(const g of gates){
    expect(cover(g.x,g.z)).toBe('road')
    const hit=roads.some(rd=>rd.profile.surface==='asphalt'&&rd.coords.some(([x,z])=>Math.hypot(x-g.x,z-g.z)<120))
    expect(hit).toBe(true)
  }
})

test('a path along the roads passes every gate in order',()=>{
  const gates=checkpoints(route.gates),pts=lapPath()
  let next=0
  for(const [x,z] of pts){
    expect(cover(x,z)).toBe('road')
    next=advance(gates,next,new Vector3(x,groundHeight(x,z),z))
  }
  expect(next).toBe(gates.length)
})

test('no route segment is used twice and no leg turn exceeds 120 degrees',()=>{
  const gates=checkpoints(route.gates),n=gates.length-1
  for(let i=0;i<n;i++){
    const p=gates[(i+n-1)%n],c=gates[i],q=gates[i+1]
    const u1x=c.x-p.x,u1z=c.z-p.z,u2x=q.x-c.x,u2z=q.z-c.z
    const deg=Math.acos(Math.max(-1,Math.min(1,(u1x*u2x+u1z*u2z)/(Math.hypot(u1x,u1z)*Math.hypot(u2x,u2z)))))*180/Math.PI
    expect(deg).toBeLessThan(120)
  }
  // Check the closed loop (from start gate back to finish gate, excluding the 16 m launch stub before G0)
  // never revisits the same stretch in either direction.
  const full=lapPath()
  const g0=full.findIndex(([x,z])=>Math.hypot(x-gates[0].x,z-gates[0].z)<2)
  const pts=full.slice(g0,-1),nPts=pts.length
  const skip=6
  for(let i=0;i<nPts;i++){
    const a=pts[i],b=pts[(i+1)%nPts],mx=(a[0]+b[0])/2,mz=(a[1]+b[1])/2
    for(let j=i+skip;j<nPts;j++){
      if(i<skip&&j>=nPts-skip+i)continue
      const c=pts[j],d=pts[(j+1)%nPts],dx=d[0]-c[0],dz=d[1]-c[1],l2=dx*dx+dz*dz
      const t=l2?Math.max(0,Math.min(1,((mx-c[0])*dx+(mz-c[1])*dz)/l2)):0
      expect(Math.hypot(mx-(c[0]+dx*t),mz-(c[1]+dz*t))).toBeGreaterThan(2.5)
    }
  }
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
    rec.push(t,1150+t*3,12+Math.sin(t*.1),-(470+t*2),Math.PI-.3+t*.02,coast)
  }
  const raw=encodeGhost(90,splits,rec.samples(),rec.keys())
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

test('a replay gets back the speed, the slide and the held keys of the run',()=>{
  const rec=createRecorder(),turn={...coast,gas:true,shift:true,steer:-1}
  // A 50 m circle to the left at 20 m/s with the nose .3 rad inside it, after five seconds of reversing straight north.
  for(let k=0;k<=5*60;k++)rec.push(k/60,0,12,-300+k/60*4,0,{...coast,brake:true})
  for(let k=1;k<=10*60;k++){
    const a=k/60*.4
    rec.push(5+k/60,-50+50*Math.cos(a),12,-280-50*Math.sin(a),-a-.3,turn)
  }
  const splits=Array.from({length:15},(_,i)=>i+1),saved=decodeGhost(encodeGhost(15,splits,rec.samples(),rec.keys()),15,15)
  const run={samples:saved.samples!,keys:saved.keys}
  const back=motionAt(run.samples,2.53),slide=motionAt(run.samples,10.07)
  expect(back.speed).toBeCloseTo(-4,1);expect(back.slip).toBeCloseTo(0,2)
  expect(slide.speed).toBeCloseTo(20,0);expect(slide.slip).toBeCloseTo(-.3,1);expect(slide.yaw).toBeCloseTo(-.4,1)
  expect(motionAt(run.samples,15).speed).toBeCloseTo(20,0)
  expect(keysAt(run,2.5)).toEqual({...coast,brake:true})
  expect(keysAt(run,10)).toEqual(turn)
  // Runs saved before the keys were kept: read from the motion.
  expect(keysAt({samples:run.samples},10)).toMatchObject({gas:true,brake:false,shift:false})
  expect(keysAt({samples:run.samples},10).steer).toBeLessThan(0)
})

test('a long course keeps a sample less often, and reads back the same',()=>{
  const rec=createRecorder();rec.reset(.3)
  for(let k=0;k<=60*30;k++)rec.push(k/30,1000+k/30*20,12,-300,Math.PI/2,{...coast,gas:k<900})
  const saved=decodeGhost(encodeGhost(60,[30,60],rec.samples(),rec.keys(),.3),2,60),pose={x:0,y:0,z:0,angle:0}
  expect([saved.step,saved.samples!.length/4]).toEqual([.3,201])
  sampleGhost(saved.samples!,30.1,pose,saved.step)
  expect(pose.x).toBeCloseTo(1602,0);expect(motionAt(saved.samples!,30.1,saved.step).speed).toBeCloseTo(20,1)
  expect([20,40].map(t=>keysAt({samples:saved.samples!,keys:saved.keys,step:saved.step},t).gas)).toEqual([true,false])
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
