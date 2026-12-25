import * as T from 'three/webgpu'
import {float,materialOpacity,sin,smoothstep,texture,time} from 'three/tsl'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {beaconMaterial} from '../traffic/traffic.js'
import {paint} from '../render/stage.js'
import type {Vehicle} from './driving.js'
import {gustAt} from '../weather/weather.js'

// What the errands give for the roof of one's car: the beacon of errand 10 and the balloons of errand 12.
export const tops=['bare','beacon','balloons'] as const
export type Top=typeof tops[number]

const glow=paint(64,64,(c,w)=>{
  const g=c.createRadialGradient(w/2,w/2,0,w/2,w/2,w/2)
  g.addColorStop(0,'#fff');g.addColorStop(.25,'#fff6');g.addColorStop(1,'#fff0')
  c.fillStyle=g;c.fillRect(0,0,w,w)
})
/** A lamp's glow that goes on and off by `on`, 0 to 1, without lighting anything. */
export function blinker(color:number,on:T.Node<'float'>){
  const material=new T.SpriteNodeMaterial({color,transparent:true,blending:T.AdditiveBlending,depthWrite:false})
  material.opacityNode=materialOpacity.mul(texture(glow).a).mul(on)
  return material
}

function tinted(g:T.BufferGeometry,color:number){
  const c=new T.Color(color),n=g.attributes.position.count
  g.setAttribute('color',new T.Float32BufferAttribute(Array.from({length:n},()=>c.toArray()).flat(),3))
  return g
}
function beacon(){
  const group=new T.Group(),lamp=new T.Mesh(new T.CylinderGeometry(.055,.065,.11,20).translate(0,.095,0),beaconMaterial())
  const halo=new T.Sprite(blinker(0xff9a1a,smoothstep(float(.2),float(.55),sin(time.mul(6.2)))))
  halo.position.y=.1;halo.scale.setScalar(1.5)
  group.add(lamp,halo,new T.Mesh(new T.CylinderGeometry(.075,.08,.04,20).translate(0,.02,0),new T.MeshStandardMaterial({color:0x16181a,roughness:.7})))
  return group
}
function balloons(){
  const parts=[[0xd8262c,-.3,1.15,.1],[0xf2c200,.28,1.3,-.05],[0x1f6fd0,.02,1.62,.12],[0x2f9d4a,-.22,1.75,-.22],[0xe9e6da,.34,1.8,.26]].flatMap(([color,x,y,z])=>{
    const top=new T.Vector3(x,y-.2,z),long=top.length()
    const string=new T.CylinderGeometry(.003,.003,long,4).translate(0,long/2,0).applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),top.normalize()))
    return [tinted(new T.SphereGeometry(.17,20,14).scale(1,1.18,1).translate(x,y,z),color),tinted(new T.ConeGeometry(.03,.05,8).translate(x,y-.21,z),color),tinted(string,0x8d9296)]
  })
  const mesh=new T.Mesh(mergeGeometries(parts),new T.MeshStandardMaterial({vertexColors:true,roughness:.32}))
  mesh.castShadow=true
  return mesh
}

/** Both, hidden, in the scene from the start, so that nothing compiles on the road. */
export function createRoof(scene:T.Object3D){
  const all={beacon:beacon(),balloons:balloons()},ray=new T.Raycaster(),at=new T.Vector3(),down=new T.Vector3()
  for(const thing of Object.values(all)){thing.visible=false;scene.add(thing)}
  let lean=0,sway=0
  return {
    /** Puts one of them on a car's roof, or takes both away. */
    put(top:Top,car:T.Object3D){
      for(const thing of Object.values(all)){thing.visible=false;scene.add(thing)}
      if(top==='bare')return
      car.updateWorldMatrix(true,true)
      // The middle of the roof is a little behind the middle of the car.
      car.localToWorld(at.set(0,3,.35));down.set(0,-1,0).transformDirection(car.matrixWorld)
      ray.set(at,down)
      const body:T.Mesh[]=[]
      car.traverse(o=>{if(o instanceof T.Mesh&&o.visible)body.push(o)})
      const [hit]=ray.intersectObjects(body,false)
      const thing=all[top]
      thing.position.set(0,hit?car.worldToLocal(at.copy(hit.point)).y:1.4,.35)
      thing.visible=true;car.add(thing)
    },
    /** The balloons trail behind and swing in the wind. */
    update(dt:number,v:Vehicle){
      if(!all.balloons.visible)return
      const blows=gustAt(v.pos.x,v.pos.z),now=performance.now()/1000
      lean=T.MathUtils.damp(lean,Math.atan(v.speed/9)+.05*Math.sin(now*2.3),3,dt)
      sway=T.MathUtils.damp(sway,-.5*blows*Math.cos(v.angle)+v.steer*Math.min(.4,Math.abs(v.speed)*.03)+.06*Math.sin(now*1.7),2.5,dt)
      all.balloons.rotation.set(lean,0,sway)
    },
  }
}
