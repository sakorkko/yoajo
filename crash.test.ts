import * as T from 'three/webgpu'
import {expect,test,vi} from 'vitest'
import type {Vehicle} from './driving.js'

vi.mock('./models.js',()=>({batchTree(){},rideMaterial:new T.MeshStandardNodeMaterial()}))
const {createWreck,pieces}=await import('./crash.js')
const {damaged}=await import('./damage.js')
const {loadLoose}=await import('./loose.js')
const {groundHeight}=await import('./surfaces.js')
const {rides}=await import('./rides.js')

test('a crash breaks the car and a repair makes everything whole, also what lies on the road',async()=>{
  // Boxes stand in for the parts. The engine is fetched once here so that the car has it soon.
  await loadLoose()
  const scene=new T.Scene(),car=new T.Group(),paint=new T.MeshPhysicalNodeMaterial(),table=damaged.w124
  for(const [name,{at}] of Object.entries(table)){
    const group=new T.Group();group.name=name
    group.add(new T.Mesh(new T.BoxGeometry(.4,.2,.3,3,3,3).translate(...at),paint));car.add(group)
  }
  car.position.set(1190,groundHeight(1190,-355),-355);scene.add(car)
  const parts=pieces(car,table,{}),wreck=createWreck(car,parts,[],[],paint,-.37)
  const state=()=>[...parts.values()].map(({name,group})=>[name,group.parent?.name,group.visible,group.position.toArray(),[...(group.children[0] as T.Mesh).geometry.attributes.position.array]])
  const whole=state(),v={ride:rides.w124,pos:car.position,angle:0,speed:5} as Vehicle
  wreck.update(v,1/60)
  await vi.waitFor(()=>{
    wreck.repair();v.crash={x:1190,z:-355-v.ride.box.nose,dx:0,dz:1,lost:30,tall:6,pole:true};wreck.hit(v)
    expect(parts.get('bonnet')!.group.parent).toBe(scene)
  },{timeout:10000,interval:100})
  expect([wreck.update(v,1/60),wreck.broken()]).toEqual([true,true])
  for(let i=0;i<30;i++)wreck.update(v,1/60)
  expect(parts.get('wheel_fl')!.group.parent).toBe(scene)
  expect(parts.get('lamp_fl')!.group.visible).toBe(false)
  expect(state()).not.toEqual(whole)
  wreck.repair()
  expect(state()).toEqual(whole)
  expect([wreck.update(v,1/60),wreck.broken()]).toEqual([false,false])
  // Without its right wheel it leans on that corner, and a repair sets it level again.
  v.crash={x:1190.8,z:-355-v.ride.box.nose+.6,dx:-.7,dz:.7,lost:22,tall:6,pole:true};wreck.hit(v);wreck.hit(v)
  for(let i=0;i<30;i++)wreck.update(v,1/60)
  expect([parts.get('wheel_fl')!,parts.get('wheel_fr')!].map(({group})=>group.parent===scene)).toEqual([false,true])
  expect(car.rotation.z).toBeLessThan(-.02)
  wreck.repair();wreck.update(v,1/60)
  expect(car.rotation.z).toBe(0)
  // The blows alone do the same to another player's copy, where nothing flies about if they are old.
  expect(wreck.blows()).toEqual([])
  v.crash={x:1190,z:-355-v.ride.box.nose,dx:0,dz:1,lost:30,tall:6,pole:true};wreck.hit(v)
  const [blow]=wreck.blows()
  wreck.repair();wreck.take(blow,v,true)
  expect([wreck.lit('f'),wreck.lit('r'),wreck.broken(),parts.get('bonnet')!.group.parent]).toEqual([false,false,true,null])
  wreck.repair()
  expect(state()).toEqual(whole)
})
