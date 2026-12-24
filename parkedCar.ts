import * as T from 'three/webgpu'
import {createDriver,type Seat} from './driver.js'
import {batchTree,clear,tinted} from './models.js'
import {bonnetOrChase,liftOf,turnWheels,tyres,wheelie,type RideModel} from './rideModel.js'
import {rides,type CarName} from './rides.js'
import {fitWipers,glassOf,screens} from './wipers.js'

const headlight=new T.MeshBasicMaterial({color:0xecfbff,toneMapped:false})

// Where the driver's hips are, up and back, which is over the seat in the model, and how far ahead the camera stands that looks over the bonnet, or before
// the van's windscreen. The steering wheel is as far from the hips in every car.
const seats:Record<CarName,readonly [y:number,z:number,camera:number]>={'parked-car':[.545,.19,.75],'car-estate':[.54,.2,.95],'car-saloon':[.51,.12,.9],'car-suv':[.71,.16,.9],'car-van':[.87,-.83,2],'car-pickup':[.83,-.04,1.25]}
const seat=(y:number,z:number):Seat=>({hips:[-.36,y,z],wheel:[-.36,y+.3,z-.45]})

/** A car from the town's parking bays as a ride, in the paint it stood there in. Its lamps' beams come from lights.ts. */
export function createParkedCar(name:CarName,group:T.Group,paint:number,brakes:T.Material):RideModel{
  const [y,z,camera]=seats[name]
  const wheels=['fl','fr','rl','rr'].map(corner=>group.getObjectByName(`wheel_${corner}`)!)
  for(const part of ['wipers','driver'])group.getObjectByName(part)!.removeFromParent()
  const {group:seated,phone,passenger,update}=createDriver(group,seat(y,z))
  batchTree(group,{paint:tinted(group,paint),headglow:headlight,tailglow:brakes,glass:clear},new Set([...wheels,seated]))
  for(const wheel of wheels){
    batchTree(wheel,{})
    wheel.rotation.order='YXZ'
  }
  const wipe=fitWipers(group,screens[name],glassOf(group.children as T.Mesh[],clear.name))
  return {
    group,phone,passenger,contacts:tyres(wheels,.21),
    animate(v,frame){
      turnWheels(wheels,v,frame,wheels[0].position.y)
      update(v.steer,frame.mounted)
      wheelie(group,wheels[2].position,liftOf(v)*.215)
      wipe(frame.dt,frame.mounted)
    },
    camera:bonnetOrChase(rides[name].height-1.9,camera),
  }
}
