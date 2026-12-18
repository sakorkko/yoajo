import {expect,test} from 'vitest'
import {Vector3} from 'three/webgpu'
import {nearest} from './driving.js'
import {advance,checkpoints,routes} from './trials.js'

test('every gate and start sits on a street',()=>{
  for(const [x,z] of routes.flatMap(r=>[r.start,...r.gates]))expect(nearest(x,z).distance).toBeLessThan(5)
})

test('gates count only in order and at road level',()=>{
  const gates=checkpoints(routes[1].gates),at=(i:number,up=0)=>new Vector3(gates[i].x,gates[i].y+up,gates[i].z)
  expect(advance(gates,0,at(1))).toBe(0)
  expect(advance(gates,0,at(0,20))).toBe(0)
  expect(advance(gates,0,at(0))).toBe(1)
  expect(advance(gates,1,at(0))).toBe(1)
  expect(advance(gates,gates.length-1,at(gates.length-1))).toBe(gates.length)
})
