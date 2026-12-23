import * as T from 'three/webgpu'
import {clear,createDriver,line,type Seat} from './driver.js'
import {batchTree,tinted} from './models.js'
import {bonnetOrChase,liftOf,turnWheels,tyres,wheelie,type RideModel} from './rideModel.js'
import {rides,type CarName} from './rides.js'
import {fitWipers,glassOf,screens} from './wipers.js'

const headlight=new T.MeshBasicMaterial({color:0xecfbff,toneMapped:false})

// The top of the windows and the foot of the windscreen say where the driver sits.
const cabins:Record<CarName,readonly [top:number,screen:number]>={'parked-car':[1.36,-.93],'car-estate':[1.42,-.93],'car-saloon':[1.4,-1.05],'car-suv':[1.59,-1.01],'car-van':[1.85,-1.91],'car-pickup':[1.72,-1.24]}
const seat=([top,screen]:readonly [number,number]):Seat=>({hips:[-.36,top-.83,screen+1.05],wheel:[-.36,top-.53,screen+.6]})

/** A car from the town's parking bays as a ride, in the paint it stood there in. Its lamps' beams come from lights.ts. */
export function createParkedCar(name:CarName,group:T.Group,paint:number,brakes:T.Material):RideModel{
  const wheels=['fl','fr','rl','rr'].map(corner=>group.getObjectByName(`wheel_${corner}`)!)
  group.getObjectByName('wipers')!.removeFromParent()
  const {group:seated,phone,update}=createDriver(group,seat(cabins[name]))
  batchTree(group,{paint:tinted(group,paint),headglow:headlight,tailglow:brakes,glass:clear},new Set([...wheels,seated]))
  line(group)
  for(const wheel of wheels){
    batchTree(wheel,{})
    wheel.rotation.order='YXZ'
  }
  const wipe=fitWipers(group,screens[name],glassOf(group.children as T.Mesh[],clear.name))
  return {
    group,phone,contacts:tyres(wheels,.21),
    animate(v,frame){
      turnWheels(wheels,v,frame,wheels[0].position.y)
      update(v.steer,frame.mounted)
      wheelie(group,wheels[2].position,liftOf(v)*.215)
      wipe(frame.dt,frame.mounted)
    },
    // The van's windscreen stands where the others have their bonnet.
    camera:bonnetOrChase(rides[name].height-1.9,name==='car-van'?2:1.35),
  }
}
