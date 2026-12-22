import * as T from 'three/webgpu'
import type {Egg,Models} from './eggs.js'
import {find,GNOMES,gnomesFound,has,say} from './secrets.js'
import {groundHeight} from './surfaces.js'
import {carOffset} from './walking.js'

/** Where the garden gnomes hide, and a point each one looks at. One is found by coming close, on foot or in a vehicle. */
export const gnomes:readonly (readonly [x:number,z:number,u:number,w:number])[]=[
  [1073.5,-204.6,1082,-210], // the end of the harbour's jetty
  [1211.4,-458.6,1220,-452], // behind K-Market's waste enclosure
  [1417,-215.4,1421,-205], // under the railing of the timber bridge
  [-598.8,-163.4,-615,-166], // beside the shed behind Kuksa
  [-614,270.8,-604,262], // by the shed at the railway station
  [-703.4,878.8,-712,890], // the back corner of Kaisajoki school
  [2013.9,-2024.4,2022,-2012], // the end of the farm's bale stack
  [1567,-1114.6,1580,-1108], // between the fire station and its hose tower
  [687.6,797,684,812], // between Tervolahovi's halls on the shore
  [1774.7,844.2,1785,841], // behind a tree in the bend of Karpalopolku
]
const REACH=2.6,LEAP=1.1

export function addGnomes(scene:T.Scene,models:Models):Egg{
  const left=gnomes.flatMap(([x,z,u,w],i)=>{
    if(has(`gnome${i}`))return []
    const group=new T.Group()
    for(const {geometry,material} of models.tonttu){
      const mesh=new T.Mesh(geometry,material)
      mesh.castShadow=mesh.receiveShadow=true
      group.add(mesh)
    }
    group.position.set(x,0,z);group.rotation.y=-Math.atan2(u-x,z-w);group.scale.setScalar(1.2)
    scene.add(group)
    return [{group,x,z,i,leap:0}]
  })
  return ({dt,p,v,walker})=>{
    for(const gnome of left){
      const {group,x,z,i}=gnome
      if(!group.visible||Math.hypot(p.x-x,p.z-z)>400)continue
      // The snowbanks come and go with the season.
      const y=group.position.y=groundHeight(x,z)
      if(gnome.leap){
        const t=(gnome.leap+=dt)/LEAP
        group.position.y+=4.4*t*(1-t);group.rotation.y+=dt*13
        group.scale.setScalar(1.2*(1-T.MathUtils.smoothstep(t,.55,1)))
        group.visible=t<1
      }else if(Math.abs(p.y-y)<2.5&&(walker.active?Math.hypot(p.x-x,p.z-z):carOffset(x,z,v).d)<REACH){
        gnome.leap=dt
        find(`gnome${i}`)
        if(gnomesFound()<GNOMES)say('gnome',gnomesFound(),GNOMES)
        else{find('gnomes');say('allGnomes')}
      }
    }
  }
}
