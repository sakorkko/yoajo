import * as T from 'three/webgpu'
import {batchTree,tinted} from './models.js'
import {bonnetOrChase,liftOf,turnWheels,tyres,wheelie,type RideModel} from './rideModel.js'
import {rides,type CarName} from './rides.js'
import {fitWipers,glassOf,screens} from './wipers.js'

const headlight=new T.MeshBasicMaterial({color:0xecfbff,toneMapped:false})

/** A car from the town's parking bays as a ride, in the paint it stood there in. Its lamps' beams come from lights.ts. */
export function createParkedCar(name:CarName,group:T.Group,paint:number,brakes:T.Material):RideModel{
  const wheels=['fl','fr','rl','rr'].map(corner=>group.getObjectByName(`wheel_${corner}`)!)
  group.getObjectByName('wipers')!.removeFromParent()
  batchTree(group,{paint:tinted(group,paint),headglow:headlight,tailglow:brakes},new Set(wheels))
  for(const wheel of wheels){
    batchTree(wheel,{})
    wheel.rotation.order='YXZ'
  }
  const wipe=fitWipers(group,screens[name],glassOf(group.children as T.Mesh[]))
  return {
    group,contacts:tyres(wheels,.21),
    animate(v,frame){
      turnWheels(wheels,v,frame,wheels[0].position.y)
      wheelie(group,wheels[2].position,liftOf(v)*.215)
      wipe(frame.dt,frame.mounted)
    },
    // The van's windscreen stands where the others have their bonnet.
    camera:bonnetOrChase(rides[name].height-1.9,name==='car-van'?2:1.35),
  }
}
