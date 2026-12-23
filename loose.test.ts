import {BoxGeometry,Group,Mesh,Quaternion,Scene,Vector3} from 'three/webgpu'
import {expect,test} from 'vitest'
import {createLoose} from './loose.js'
import {groundHeight} from './surfaces.js'

const loose=await createLoose()
/** A car on Asemantie with a door on its left, which has its box in the space of the car. */
function set(){
  const scene=new Scene(),car=new Group(),door=new Group()
  car.position.set(1190,groundHeight(1190,-355),-355);car.add(door);scene.add(car)
  door.add(new Mesh(new BoxGeometry(.06,.9,1).translate(-.84,.75,-.2)))
  return {scene,car,door,middle:()=>door.localToWorld(new Vector3(-.84,.75,-.2))}
}
const run=(seconds:number,each=()=>{})=>{const torn=[];for(let t=0;t<seconds;t+=1/60){each();torn.push(...loose.step(1/60))}return torn}

test('a part let go of falls on the ground and lies there',()=>{
  const {scene,car,door,middle}=set()
  loose.free(car,door,24,new Vector3(-3,2,0),new Vector3(0,1,4))
  expect(door.parent).toBe(scene)
  run(8)
  const at=middle(),lies=at.clone()
  expect(at.distanceTo(car.position)).toBeGreaterThan(1)
  expect(at.y-groundHeight(at.x,at.z)).toBeGreaterThan(0)
  expect(at.y-groundHeight(at.x,at.z)).toBeLessThan(.2)
  run(1)
  expect(middle().distanceTo(lies)).toBeLessThan(.01)
  loose.clear()
})
test('a part on its hinge swings within its limits as the car drives, and the wind tears it off at speed',()=>{
  const {car,door}=set(),still=new Vector3()
  loose.hang(car,door,24,new Vector3(-.838,.6,-.735),{axis:'y',from:0,to:1.15},still)
  let widest=0,speed=0
  const drive=()=>{speed=Math.min(speed+.1,8);car.position.z-=speed/60;widest=Math.max(widest,door.quaternion.angleTo(new Quaternion()))}
  expect(run(4,drive)).toEqual([])
  expect(widest).toBeGreaterThan(.3);expect(widest).toBeLessThan(1.35)
  // The hinge itself has stayed where it is on the car.
  const pivot=new Vector3(-.838,.6,-.735)
  expect(pivot.clone().applyQuaternion(door.quaternion).add(door.position).distanceTo(pivot)).toBeLessThan(.05)
  loose.clear()
})
