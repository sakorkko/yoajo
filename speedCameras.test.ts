import {expect,test} from 'vitest'
import './placement.js'
import {nearest} from './driving.js'
import {policeVan,vanSolid,vanSpots} from './policeVan.js'
import {caught,LIMIT,speedCameras} from './speedCameras.js'
import {cover,groundHeight,pointBlocked} from './surfaces.js'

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

test('the police van stands clear of the road wherever it is, and flashes over that road\'s own limit',()=>{
  for(const camera of vanSpots){
    const {heading,road,limit=LIMIT,street='Nelostie'}=camera,[x,z,width,length]=vanSolid(camera),a=heading*Math.PI/180,u=Math.sin(a),w=-Math.cos(a)
    const by=(s:number,right:number)=>({x:x+u*s-w*right,z:z+w*s+u*right}),on=(s:number,right:number)=>({x:camera.x+u*s-w*(right-road),z:camera.z+w*s+u*(right-road)})
    for(const s of [-length/2,0,length/2])for(const side of [-width/2,0,width/2]){
      const p=by(s,side)
      const {distance,street:{half}}=nearest(p.x,p.z)
      expect(distance,`${street} ${x} ${z}`).toBeGreaterThan(half)
      if(camera!==policeVan)expect(pointBlocked(p.x,p.z),`${street} ${x} ${z}`).toBe(false)
    }
    const [left,right]=[by(0,-1),by(0,1)]
    // Where the van stands, it is itself what the ground is measured on.
    if(camera!==policeVan)expect(Math.abs(groundHeight(left.x,left.z,undefined,false)-groundHeight(right.x,right.z,undefined,false))).toBeLessThan(.25)
    const before=on(-12.5,1.6),after=on(-11.5,1.6)
    expect(nearest(before.x,before.z)).toMatchObject({street:{name:street}})
    expect(nearest(before.x,before.z).distance,`${street} ${x} ${z}`).toBeCloseTo(1.6,0)
    expect(caught(before,after,limit/3.6,vanSpots)).toBeUndefined()
    expect(caught(before,after,(limit+1)/3.6,vanSpots)).toBe(camera)
    // The other lane counts too, in either direction, but not the land beyond it.
    expect(caught(on(-11.5,-1.6),on(-12.5,-1.6),40,vanSpots)).toBe(camera)
    expect(caught(on(-11.5,-6),on(-12.5,-6),40,vanSpots)).toBeUndefined()
  }
})
