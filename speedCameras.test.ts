import {expect,test} from 'vitest'
import './placement.js'
import {nearest} from './driving.js'
import {caught,speedCameras} from './speedCameras.js'
import {cover} from './surfaces.js'

test('each speed camera stands clear of Nelostie and flashes over 80 km/h, in the lane it faces',()=>{
  for(const camera of speedCameras){
    const a=camera.heading*Math.PI/180,on=(s:number,right=1.8)=>({x:camera.x+Math.sin(a)*s+Math.cos(a)*(right-camera.road),z:camera.z-Math.cos(a)*s+Math.sin(a)*(right-camera.road)})
    const before=on(-12.5),after=on(-11.5)
    expect(nearest(before.x,before.z)).toMatchObject({street:{name:'Nelostie'}})
    expect(nearest(before.x,before.z).distance).toBeCloseTo(1.8,0)
    expect(cover(before.x,before.z)).toBe('road')
    expect(nearest(camera.x,camera.z).distance).toBeGreaterThan(5.5)
    expect(caught(before,after,80/3.6)).toBeUndefined()
    expect(caught(before,after,81/3.6)).toBe(camera)
    // In the other lane, beside the road or past the loops there is nothing to run over.
    expect(caught(on(-12.5,-1.8),on(-11.5,-1.8),30)).toBeUndefined()
    expect(caught({x:before.x+30,z:before.z},{x:after.x+30,z:after.z},30)).toBeUndefined()
    expect(caught(after,on(-10),30)).toBeUndefined()
  }
})
