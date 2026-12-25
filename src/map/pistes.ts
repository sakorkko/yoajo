import * as T from 'three/webgpu'
import {contact} from './collide.js'
import data from './pistes.json'
import {merged} from '../render/merge.js'
import {later} from '../render/nearby.js'
import {roads} from './roads.js'
import {only,snow} from '../weather/season.js'
import {fallen,press,shovelled} from '../snow/snowpack.js'
import {cover,groundHeight,iceAt,inside,ploughed} from './surfaces.js'

// The winter's trails: snowmobile trails with their red crosses, and ski trails, which also follow the running tracks. Whoever
// grooms them leaves less snow there, and firm, so placement.ts tells snowpack.ts of them with `groom`. They have no ground of their own.
type Line=[number,number][]
export const pistes=[...(data.sled as Line[]).map(line=>({line,sled:true,half:1.7})),...(data.ski as Line[]).map(line=>({line,sled:false,half:1.5}))]
const tracks=[...pistes.filter(p=>!p.sled).map(p=>p.line),...roads.filter(r=>r.profile.surface==='chips').map(r=>r.coords)]
/** For the maps. */
export const sledPath=new Path2D(),skiPath=new Path2D()
for(const {line,sled} of pistes)line.forEach(([x,z],i)=>(sled?sledPath:skiPath)[i?'lineTo':'moveTo'](x,z))
for(const line of tracks.slice(data.ski.length))line.forEach(([x,z],i)=>skiPath[i?'lineTo':'moveTo'](x,z))

/** Every `step` metres along a line: the point, and the way (u, w) there. */
export function* along(line:Line,step:number,next=0){
  let done=0
  for(let i=1;i<line.length;i++){
    const [x,z]=line[i-1],dx=line[i][0]-x,dz=line[i][1]-z,l=Math.hypot(dx,dz)
    for(;next<done+l;next+=step){const t=(next-done)/l;yield {x:x+dx*t,z:z+dz*t,u:dx/l,w:dz/l}}
    done+=l
  }
}
// The squares of a metre that they take, with room for a sled's handlebars.
const cell=(x:number,z:number)=>Math.floor(x)*65536+Math.floor(z),taken=new Set<number>()
for(const {line,half} of pistes)for(const {x,z,u,w} of along(line,.7))for(let o=-half-1;o<=half+1;o+=.7)taken.add(cell(x-w*o,z+u*o))
/** Whether a trail runs over a place, where no tree or bush stands in any season. */
export const onPiste=(x:number,z:number)=>taken.has(cell(x,z))

export function groom(){
  for(const {line,half} of pistes)for(let i=1;i<line.length;i++)shovelled.push([...line[i-1],half,...line[i],.16,true])
}

/** The crosses, one every 55 m on the right of the trail, put up near the camera, and `update`, which cuts the grooves of the ski trails round the camera. */
export function addPistes(scene:T.Scene){
  const red=0xb01a10,grey=0x5c5245,at=(x:number,y:number,z:number,turn=0)=>new T.Matrix4().makeRotationZ(turn).setPosition(x,y,z),arm=new T.BoxGeometry(.62,.09,.022)
  const cross=merged([{geometry:new T.BoxGeometry(.07,3.2,.07),matrix:at(0,.9,0),color:grey},{geometry:arm,matrix:at(0,2.25,.045,Math.PI/4),color:red},{geometry:arm,matrix:at(0,2.25,-.045,-Math.PI/4),color:red}].map(({geometry,...rest})=>({geometry:geometry.clone().setAttribute('color',new T.BufferAttribute(new Float32Array(72).fill(1),3)),...rest})))
  const paint=new T.MeshStandardMaterial({vertexColors:true,roughness:.8}),stretches=pistes.filter(p=>p.sled).flatMap(({line,half})=>{
    const spots=[...along(line,55,20)].map(({x,z,u,w})=>({x:x-w*(half+.8),z:z+u*(half+.8),u,w})),some:typeof spots[]=[]
    for(let i=0;i<spots.length;i+=6)some.push(spots.slice(i,i+6))
    return some
  })
  later(stretches.map(spots=>{
    const {x,z}=spots[spots.length>>1]
    return {x,z,r:200,parent:scene,*build(){
      const free=spots.filter(({x,z})=>inside(x,z)&&ploughed(x,z)>1&&cover(x,z)!=='solid'&&!contact(x,z,.3))
      yield
      if(!free.length)return []
      const mesh=new T.Mesh(merged(free.map(({x,z,u,w})=>({geometry:cross,matrix:new T.Matrix4().makeRotationY(Math.atan2(u,w)).setPosition(x,iceAt(x,z)??groundHeight(x,z),z)}))),paint)
      mesh.castShadow=mesh.receiveShadow=true;only(mesh,true,2.6)
      return [mesh]
    }}
  }))

  const REACH=48,pieces=tracks.flatMap(line=>[...along(line,4)].map((a,i,all)=>({a,b:all[i+1],cut:false}))).filter(p=>p.b)
  let from={x:Infinity,z:0},snowy=false
  return {update({x,z}:{x:number,z:number}){
    if(snow.value<1){
      // What melts takes them along.
      if(!snow.value&&snowy){snowy=false;from={x:Infinity,z:0};for(const p of pieces)p.cut=false}
      return
    }
    snowy=true
    if(Math.hypot(x-from.x,z-from.z)<8)return
    from={x,z}
    for(const p of pieces)if(!p.cut&&Math.hypot(p.a.x-x,p.a.z-z)<REACH){
      p.cut=true
      for(const o of [.48,.9]){
        const [x0,z0,x1,z1]=[p.a.x-p.a.w*o,p.a.z+p.a.u*o,p.b.x-p.b.w*o,p.b.z+p.b.u*o],[before,left]=[fallen(x0,z0),fallen(x1,z1)].map(d=>Math.max(0,d-.06))
        if(before&&left)press(x0,z0,x1,z1,.17,left,undefined,0,before)
      }
    }
  }}
}
