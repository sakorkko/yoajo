import {MathUtils,Vector3} from 'three/webgpu'
import type {Look} from './driftHud.js'

const at=new Vector3(),beside=new Vector3()
/** The score beside the car, on the outside of the slide, over a line that runs out before the points are banked. */
export const tag:Look=score=>{
  let side=-1,seen=0
  document.getElementById('hud')!.append(score)
  score.dataset.look='tag'
  return ({v,camera,dt})=>{
    const lean=Number(score.style.getPropertyValue('--angle')),want=lean?-Math.sign(lean):side
    // It fades on one side and comes up on the other, so that it never crosses the car.
    seen=MathUtils.clamp(seen+(want===side?dt:-dt)*8,0,1)
    if(!seen)side=want
    const reach=v.ride.box.w+v.ride.box.tail*.62+.25
    at.copy(v.pos);at.y+=.9
    beside.setFromMatrixColumn(camera.matrixWorld,0).multiplyScalar(side*reach).add(at).project(camera)
    const w=score.offsetWidth,edge=(beside.x+1)/2*innerWidth-(side<0?w:0),x=MathUtils.clamp(edge,12,innerWidth-w-12)
    // A narrow screen has no room beside the car, so there it goes over the roof.
    if(x!==edge){at.y=v.pos.y+v.ride.height+.35;beside.copy(at).project(camera)}
    const y=(1-beside.y)/2*innerHeight
    score.style.opacity=String(seen)
    score.style.transform=`translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translateY(-50%)`
    score.style.textAlign=side<0?'right':'left'
  }
}
