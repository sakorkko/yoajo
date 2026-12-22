import * as T from 'three/webgpu'
import {attribute,max,mix,positionLocal,sin,smoothstep,time,uniform,vec2,vec3,vec4} from 'three/tsl'
import type {Egg,Models} from './eggs.js'
import {WATER_Y} from './pier.js'
import {course} from './river.js'
import {snow,winter} from './season.js'
import {find,say} from './secrets.js'

// Something large swims rounds under the big bridge. It shows only to whoever flies or takes photos: its head and humps
// on the open water in summer, and a dark shape with glowing eyes under the ice in winter. river.ts has its course.
const SIZE=1.5

export function addMonster(scene:T.Scene,models:Models):Egg{
  const shown=uniform(0),turn=uniform(0)
  // The spine winds from side to side, more towards the tail, and follows the turn. Ahead is -z.
  const sway=(z:T.Node<'float'>)=>sin(z.mul(.42).sub(time.mul(1.7))).mul(z.add(12).mul(.045).clamp(.12,1.1)).add(z.mul(z).mul(turn).mul(.5))
  const p=positionLocal,hide=new T.MeshStandardNodeMaterial({vertexColors:true})
  hide.roughnessNode=attribute<'vec2'>('pbr','vec2').x
  hide.emissiveNode=attribute<'vec3'>('glow','vec3')
  hide.positionNode=vec3(p.x.add(sway(p.z)),p.y.add(sin(p.z.mul(.5).sub(time.mul(1.4))).mul(.3)),p.z)
  const group=new T.Group(),body=new T.Group()
  for(const {geometry} of models['kemijoen-hirvio']){
    const mesh=new T.Mesh(geometry,hide)
    mesh.castShadow=true;mesh.frustumCulled=false
    body.add(mesh)
  }

  const dim=new T.MeshBasicNodeMaterial({transparent:true,depthWrite:false})
  const x=p.x.sub(sway(p.z)).abs(),z=p.z
  // 1 up to `lo`, easing to 0 at `hi`: Metal leaves smoothstep with swapped edges undefined.
  const fall=(lo:number,hi:number,v:T.Node<'float'>)=>smoothstep(lo,hi,v).oneMinus()
  // Half the width along the body: trunk and tail, then the neck, and the head.
  const half=fall(3,12.5,z).mul(smoothstep(-6.5,-1.5,z)).mul(1.5).add(fall(8,12.8,z).mul(smoothstep(-9.6,-8.8,z)).mul(.42)).add(fall(0,1.5,z.add(8.7).abs()).mul(.4))
  const flipper=(at:number,reach:number)=>fall(.7,1.15,vec2(x.sub(1.2).div(reach),z.sub(at).sub(x.mul(.55)).div(.8)).length())
  const shape=max(fall(-.25,.35,x.sub(half)).mul(smoothstep(0,.35,half)),max(flipper(-2.6,2.3),flipper(4.2,1.8)))
  const eyes=fall(.06,.34,vec2(x.sub(.42),z.add(9)).length()).mul(snow)
  dim.colorNode=vec4(mix(vec3(.004,.012,.018),vec3(1.3,.85,.2),eyes),max(shape.mul(mix(.5,.9,snow)),eyes).mul(shown))
  const shade=new T.Mesh(new T.PlaneGeometry(14,30,1,1).rotateX(-Math.PI/2),dim)
  shade.frustumCulled=false
  group.add(body,shade);group.scale.setScalar(SIZE)
  scene.add(group)

  const view=new T.Vector3()
  let d=0,watched=0
  group.visible=false
  return ({dt,v,walker,camera,photo})=>{
    d+=dt*4.2
    const out=photo||!walker.active&&!!v.ride.flies&&v.height>8
    shown.value=T.MathUtils.clamp(shown.value+(out?dt:-dt)/1.6,0,1)
    group.visible=shown.value>0
    if(!group.visible){watched=0;return}
    const at=course(d)
    group.position.set(at.x,WATER_Y,at.z);group.rotation.y=-at.yaw
    turn.value=T.MathUtils.damp(turn.value,at.turn*SIZE,.8,dt)
    // It surfaces rather than fades.
    body.visible=!winter;body.position.y=-5*(1-T.MathUtils.smoothstep(shown.value,0,1))
    shade.position.y=.06
    view.copy(group.position).project(camera)
    const seen=shown.value===1&&Math.abs(view.x)<.9&&Math.abs(view.y)<.9&&view.z<1&&camera.position.distanceTo(group.position)<140
    watched=seen?watched+dt:0
    if(watched<1.5)return
    watched=-Infinity
    find('monster');say('monsterSeen')
  }
}
