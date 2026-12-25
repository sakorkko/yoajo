import * as T from 'three/webgpu'
import {fitCabin,type Panel} from './cabin.js'
import {createDriver} from './driver.js'
import {batchTree,clear,tinted} from '../render/models.js'
import {bonnetOrChase,liftOf,turnWheels,tyres,wheelie,type RideModel} from './rideModel.js'
import {rides,type CarName} from './rides.js'
import {fitWipers,glassOf,screens} from './wipers.js'

const headlight=new T.MeshBasicMaterial({color:0xecfbff,toneMapped:false})

// Where the driver's hips are, up and back, which is over the seat in the model, and how far ahead the camera stands that looks over the bonnet, or before
// the van's windscreen. The steering wheel is as far from the hips in every car.
const seats:Record<CarName,readonly [y:number,z:number,camera:number]>={'parked-car':[.545,.19,.75],'car-estate':[.54,.2,.95],'car-saloon':[.51,.12,.9],'car-suv':[.71,.16,.9],'car-van':[.87,-.83,2],'car-pickup':[.83,-.04,1.25],'car-model3':[.53,.13,1.1],'car-jimny':[.76,.19,.8],'car-bora':[.54,.13,.95]}
// Their instruments, by how fast each goes and what its engine is.
const dials=(z:number,y:number,to:number,revs:number,ink:string,glow:string):Panel=>({at:[-.36,y+.374,z-.575],tilt:.22,size:[.3,.108],mirror:[-.09,y+.68,z-.497,.22,.048],ink,glow,needle:'#ff4b26',
  speed:{at:[.066,0],r:.048,to,step:to>200?40:20,text:'km/h'},revs:{at:[-.066,0],r:.048,to:revs,step:revs>9?4:1,full:.86,red:revs-1,text:'x1000'},small:[[0,.024,.018,'CH',.5],[0,-.032,.018,'EF',.6]]})
const looks:Record<CarName,readonly [to:number,revs:number,ink:string,glow:string]>={'parked-car':[200,7,'#eef2f4','#ffb066'],'car-estate':[240,7,'#f2f2ee','#ff6a4a'],'car-saloon':[240,7,'#f0f0ea','#8fd0ff'],'car-suv':[200,6,'#eef2f4','#d8f0ff'],'car-van':[180,5,'#e8ece8','#8dffb0'],'car-pickup':[180,5,'#f2efe4','#ffc27a'],'car-model3':[240,16,'#f4f6f8','#e8f4ff'],'car-jimny':[160,7,'#f2f2ee','#ffb066'],'car-bora':[240,7,'#f2f2ee','#7f9dff']}

/** A car from the town's parking bays as a ride, in the paint it stood there in, with a copy of the `inside` that models/cabin.sculta has for them all. Its lamps' beams come from lights.ts. */
export function createParkedCar(name:CarName,group:T.Group,paint:number,brakes:T.Material,inside:T.Group):RideModel{
  const [y,z,camera]=seats[name]
  const wheels=['fl','fr','rl','rr'].map(corner=>group.getObjectByName(`wheel_${corner}`)!)
  for(const part of ['wipers','driver','steering'])group.getObjectByName(part)!.removeFromParent()
  const wheel=[-.36,y+.3,z-.45] as const,steering=inside.getObjectByName('steering')!
  for(const part of [steering,inside]){part.position.set(...wheel);group.add(part)}
  const {group:seated,phone,passenger,headless,update}=createDriver(group,{hips:[-.36,y,z],wheel}),glass=clear.clone()
  batchTree(inside,{})
  batchTree(group,{paint:tinted(group,paint),headglow:headlight,tailglow:brakes,glass},new Set([...wheels,seated,inside]))
  for(const wheel of wheels){
    batchTree(wheel,{})
    wheel.rotation.order='YXZ'
  }
  const wipe=fitWipers(group,screens[name],glassOf(group.children as T.Mesh[],clear.name))
  const film=bonnetOrChase(rides[name].height-1.9,camera),cabin=fitCabin(group,[-.36,y+.64,z-.02],dials(z,y,...looks[name]),{headless},[glass],[inside])
  return {
    group,cabin:true,phone,passenger,contacts:tyres(wheels,.21),
    animate(v,frame){
      turnWheels(wheels,v,frame,wheels[0].position.y)
      update(v.steer,frame.mounted)
      cabin.update(v,frame)
      wheelie(group,wheels[2].position,liftOf(v)*.215)
      wipe(frame.dt,frame.mounted)
    },
    camera:(camera,v,view)=>(view.mode===3&&!view.tuning?cabin.camera:film)(camera,v,view),
  }
}
