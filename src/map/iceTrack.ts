import * as T from 'three/webgpu'
import {altitude} from './elevation.js'
import {drop} from './levels.js'
import {WATER_Y} from './pier.js'
import {only} from '../weather/season.js'

// The north straight runs west from the gap just north of the town hall.
const west=605,east=925,radius=72,centre=-328
export const track={west,east,radius,centre}
const jumps=[
  {x:888,z:centre-radius,dir:-1,run:10,h:.8},
  {x:765,z:centre-radius,dir:-1,run:15,h:3.6},
  {x:678,z:centre+radius,dir:1,run:11,h:1.45},
  {x:802,z:centre+radius,dir:1,run:13,h:2.35},
]
const ice=WATER_Y+.06

export function onIceTrack(x:number,z:number){
  const dx=x<west?west-x:x>east?x-east:0
  return Math.abs(Math.hypot(dx,z-centre)-radius)<=12
}

// Four planes per kicker, including the sloping shoulders and the run-out in reverse.
export function iceHeight(x:number,z:number){
  for(const jump of jumps){
    const side=Math.abs(z-jump.z)
    if(side>=11)continue
    const s=(x-jump.x)*jump.dir
    const rise=Math.min(jump.h*(1+s/jump.run),jump.h-.29*s,jump.h*(11-side)/4)
    if(rise>0)return ice+rise
  }
  return ice
}

export function addIceTrack(scene:T.Scene){
  const pos:number[]=[],colors:number[]=[]
  const snow=new T.Color(0xe4eeff),blue=new T.Color(0x196dc4)
  type Point=[number,number,number]
  function face(a:Point,b:Point,c:Point,d?:Point,color=snow){
    for(const v of d?[a,b,c,a,c,d]:[a,b,c]){
      pos.push(...v)
      colors.push(color.r,color.g,color.b)
    }
  }
  const markers:Point[]=[]
  for(const side of [-1,1]){
    const x=side<0?west:east
    const edge=(i:number,r:number):Point=>{
      const a=i/24*Math.PI
      return [x+side*r*Math.sin(a),ice,centre+r*Math.cos(a)]
    }
    for(const offset of [-12,12]){
      const r=radius+offset
      for(let i=0;i<24;i++){
        markers.push(edge(i+.5,r))
        face(edge(i,r-.32),edge(i,r+.32),edge(i+1,r+.32),edge(i+1,r-.32),blue)
      }
      const z=centre+side*r
      face([west,ice,z-.32],[west,ice,z+.32],[east,ice,z+.32],[east,ice,z-.32],blue)
      for(let u=west;u<=east;u+=10)markers.push([u,ice,z])
    }
    // Continue the entrance gates up the open bank to the town hall car park.
    for(let u=east+10;u<1100;u+=10){
      const z=centre-radius+side*7
      markers.push([u,Math.max(ice,altitude(u,z)-drop.land),z])
    }
  }
  for(const {x,z,dir,run,h} of jumps){
    const lip=(side:number):Point=>[x,ice+h,z+side*7]
    const base=(s:number,side:number):Point=>[x+dir*s,ice,z+side*11]
    for(const s of [-run,h/.29])face(base(s,-1),base(s,1),lip(1),lip(-1))
    for(const side of [-1,1]){
      face(base(-run,side),base(h/.29,side),lip(side))
      markers.push(lip(side))
      const stripe=(s:number,w:number):Point=>[x+dir*s,ice+h*(1+s/run)+.015,z+side*w]
      for(const s of [-3,-6])face(stripe(s,0),stripe(s-1.6,4),stripe(s-2.45,4),stripe(s-.85,0),blue)
    }
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  geo.computeVertexNormals()
  const course=new T.Mesh(geo,new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide}))
  course.receiveShadow=course.castShadow=true
  const poles=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshBasicMaterial(),markers.length*3)
  const matrix=new T.Matrix4(),color=new T.Color()
  let i=0
  for(const [x,y,z] of markers){
    for(const [base,height,tint] of [[0,1.08,0xff4821],[1.08,.24,0xfffbc9],[1.32,.19,0xff4821]]){
      matrix.makeScale(.105,height,.105).setPosition(x,y+base+height/2,z)
      poles.setMatrixAt(i,matrix);poles.setColorAt(i++,color.setHex(tint))
    }
  }
  course.add(poles)
  only(course,true,2)
  scene.add(course)
}
