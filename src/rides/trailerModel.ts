import * as T from 'three/webgpu'
import {brakes} from './car.js'
import type {Vehicle} from './driving.js'
import type {models as loaded} from '../render/models.js'
import {settle,towerOf,towing,trailers,type Trailer,type TrailerName} from './trailers.js'
import {groundHeight} from '../map/surfaces.js'

type Name=keyof typeof loaded
// What each is drawn of: models by name, how far ahead of the frame's own middle they stand and how high, then how far behind that middle the axle is.
type Build={parts:readonly (readonly [model:Name,ahead?:number,up?:number])[],axle:number,lamp:readonly [x:number,y:number]}
const builds:Record<TrailerName,Build>={
  plain:{parts:[['trailer']],axle:.33,lamp:[.55,.385]},
  wood:{parts:[['trailer'],['firewood-load']],axle:.33,lamp:[.55,.385]},
  boat:{parts:[['trailer-boat'],['rowing-boat',0,.47]],axle:.55,lamp:[.55,.385]},
  sled:{parts:[['trailer-flat'],['parked-snowmobile',-.42,.46]],axle:.6,lamp:[.55,.385]},
  farm:{parts:[['farm-trailer'],...[-1.45,-.1,1.25].map(z=>['bale',z,1] as const)],axle:.35,lamp:[.8,1.1]},
}
const SIGHT=380

/** Draws the trailers near the player. `red` is the glow of a car's tail lamps and `car` carries the player's vehicle. */
export function createTrailers(scene:T.Scene,models:typeof loaded,car:T.Object3D,red:T.SpriteNodeMaterial){
  const steel=new T.MeshStandardMaterial({color:0x8d9296,metalness:.8,roughness:.35}),coats=new Map<T.Material,T.Material>()
  // The ball on the car, which it has only while something hangs on it.
  const bar=new T.Group()
  bar.add(new T.Mesh(new T.SphereGeometry(.028,12,8).translate(0,.42,0),steel),new T.Mesh(new T.CylinderGeometry(.016,.022,.08,8).translate(0,.375,0),steel),new T.Mesh(new T.BoxGeometry(.05,.035,.5).translate(0,.335,-.24),steel))
  bar.visible=false;car.add(bar)
  function draw(name:Name,to:T.Object3D,y=0,z=0,lit?:T.Object3D[]){
    for(const {geometry,material} of models[name] as {geometry:T.BufferGeometry,material:T.Material}[]){
      const glows=material.name==='tailglow'
      // The snowmobile's white paint.
      if(material.name==='paint'&&!coats.has(material))coats.set(material,Object.assign(material.clone(),{color:new T.Color(0x274734)}))
      const mesh=new T.Mesh(geometry,glows?brakes:coats.get(material)??material)
      mesh.position.set(0,y,z);mesh.castShadow=mesh.receiveShadow=!glows
      if(glows)lit?.push(mesh)
      to.add(mesh)
    }
  }
  function build(t:Trailer){
    const {parts,axle,lamp:[lx,ly]}=builds[t.name],group=new T.Group(),lit:T.Object3D[]=[],leg=new T.Group()
    for(const [name,ahead=0,up=0] of parts)draw(name,group,up,-ahead-axle,lit)
    const wheels=[-1,1].map(side=>{
      const wheel=new T.Group(),turn=new T.Group()
      draw(t.name==='farm'?'farm-wheel':'trailer-wheel',turn)
      turn.rotation.y=side<0?Math.PI:0
      wheel.position.set(side*t.track,t.tyre,0);wheel.add(turn);group.add(wheel)
      return wheel
    })
    draw('trailer-leg',leg);leg.position.set(.11,0,.45-t.pole);group.add(leg)
    for(const side of [-1,1]){
      const glow=new T.Sprite(red)
      glow.position.set(side*lx,ly,t.ride.box.tail);glow.scale.set(1.5,.9,1)
      lit.push(glow);group.add(glow)
    }
    group.rotation.order='YXZ';scene.add(group)
    return {group,wheels,leg,lit}
  }
  const built=new Map<Trailer,ReturnType<typeof build>>(),ball=new T.Vector3()
  // One of each kind is there from the start, so that all their shaders are made while loading.
  for(const name of Object.keys(builds) as TrailerName[]){const t=trailers.find(t=>t.name===name);if(t)built.set(t,build(t))}
  /** Call it once a frame after the car has been placed. */
  return (v:Vehicle,focus:T.Vector3,dt:number)=>{
    const pulled=towing(),tower=towerOf(v)
    bar.visible=!!pulled&&tower?.name!=='tractor';bar.position.z=tower?.back??0
    for(const t of trailers){
      const away=Math.hypot(t.pos.x-focus.x,t.pos.z-focus.z)
      let shown=built.get(t)
      if(away>SIGHT){if(shown)shown.group.visible=false;continue}
      if(!shown)built.set(t,shown=build(t))
      const {group,wheels,leg,lit}=shown,on=t===pulled
      // Its snow is worked out near the player only.
      if(!on&&away<60)settle(t)
      const {x,y,z}=t.pos,ahead=t.angle
      if(on)car.localToWorld(ball.set(0,t.high,tower!.back))
      else{const u=x+t.pole*Math.sin(ahead),w=z-t.pole*Math.cos(ahead);ball.y=groundHeight(u,w,y)+t.high}
      group.visible=true;group.position.set(x,y+.02,z)
      group.rotation.set(Math.atan2(ball.y-y-.02-t.high,t.pole),-ahead,on?T.MathUtils.damp(group.rotation.z,t.roll,14,dt):t.roll)
      leg.visible=!on
      leg.scale.y=t.high/.41
      for(const o of lit)o.visible=on
      for(const wheel of wheels)wheel.rotation.x=-t.rolled/t.tyre
    }
  }
}
