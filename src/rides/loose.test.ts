import {BoxGeometry,Group,Mesh,Quaternion,Scene,Vector3} from 'three/webgpu'
import {expect,test} from 'vitest'
import {damaged} from './damage.js'
import {loadLoose} from './loose.js'
import {rides} from './rides.js'
import {groundHeight} from '../map/surfaces.js'

const loose=(await loadLoose())()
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
  loose.hang(car,door,24,new Vector3(-.838,.6,-.735),{axis:'y',from:-1.15,to:0},still)
  let widest=0,speed=0
  const drive=()=>{speed=Math.min(speed+.1,8);car.position.z-=speed/60;widest=Math.max(widest,door.quaternion.angleTo(new Quaternion()))}
  expect(run(4,drive)).toEqual([])
  expect(widest).toBeGreaterThan(.3);expect(widest).toBeLessThan(1.35)
  // The hinge itself has stayed where it is on the car.
  const pivot=new Vector3(-.838,.6,-.735)
  expect(pivot.clone().applyQuaternion(door.quaternion).add(door.position).distanceTo(pivot)).toBeLessThan(.05)
  loose.clear()
})
// Each one's hinge, and the edge across from it, as in the model.
const edges={
  w124:{door_fl:[[-.838,.6,-.735],[-.838,.6,.29]],door_fr:[[.838,.6,-.735],[.838,.6,.29]],door_rl:[[-.84,.6,.292],[-.84,.6,1.17]],door_rr:[[.84,.6,.292],[.84,.6,1.17]],bonnet:[[0,.925,-.79],[0,.86,-1.9]],boot:[[0,.95,1.8],[0,.9,2.4]]},
  r32:{door_fl:[[-.8,.6,-.7],[-.8,.6,.59]],door_fr:[[.8,.6,-.7],[.8,.6,.59]],bonnet:[[0,.88,-.815],[0,.7,-2.1]],boot:[[0,.975,1.675],[0,.85,2.15]]},
  felicia:{door_fl:[[-.79,.6,-.808],[-.79,.6,.12]],door_fr:[[.79,.6,-.808],[.79,.6,.12]],door_rl:[[-.795,.6,.134],[-.795,.6,1.2]],door_rr:[[.795,.6,.134],[.795,.6,1.2]],bonnet:[[0,.875,-.805],[0,.75,-1.9]],tailgate:[[0,1.366,1.088],[0,.6,1.82]]},
  skidoo:{panel_l:[[-.262,.6,-.88],[-.374,.6,-.3]],panel_r:[[.262,.6,-.88],[.374,.6,-.3]],bonnet:[[0,.61,-1.24],[0,.95,-.75]]},
}
test.each(['w124','r32','felicia','skidoo'] as const)('what opens on the %s opens away from the car and never swings into it',model=>{
  const parts=damaged[model]
  for(const [name,[pivot,edge]] of Object.entries(edges[model])){
    const {car}=set(),part=new Group(),{hinge,mass,at:[side]}=parts[name],away=(p:Vector3)=>side?(p.x-edge[0])*Math.sign(side):p.y-edge[1]
    part.add(new Mesh(new BoxGeometry(.1,.1,.1).translate(...edge as [number,number,number])));car.add(part)
    loose.hang(car,part,mass!,new Vector3(...pivot),hinge!,new Vector3())
    let least=9,most=0,speed=0
    run(5,()=>{
      // Off and to a stop, so that it is thrown both ways.
      speed=speed<9&&most<.9?speed+.15:Math.max(0,speed-.3);car.position.z-=speed/60
      const out=away(new Vector3(...edge as [number,number,number]).applyQuaternion(part.quaternion).add(part.position))
      if(part.parent===car&&out){least=Math.min(least,out);most=Math.max(most,out)}
    })
    expect(least,model+name).toBeGreaterThan(-.03);expect(most,model+name).toBeGreaterThan(.15)
    loose.clear()
  }
})
test('nothing stays in the air behind a short car',()=>{
  const {scene,car}=set(),plate=new Group()
  plate.add(new Mesh(new BoxGeometry(.5,.11,.02).translate(0,.95,1.8)));car.add(plate)
  loose.fit(rides.felicia.box);loose.free(car,plate,.4,new Vector3(),new Vector3())
  run(3)
  const at=plate.localToWorld(new Vector3(0,.95,1.8))
  expect(plate.parent).toBe(scene);expect(at.y-groundHeight(at.x,at.z)).toBeLessThan(.2)
  loose.fit(rides.w124.box);loose.clear()
})
