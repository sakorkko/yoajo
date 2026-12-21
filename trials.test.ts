import {expect,test} from 'vitest'
import {Vector3} from 'three/webgpu'
import {nearest} from './driving.js'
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
