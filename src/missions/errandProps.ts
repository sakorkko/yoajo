import * as T from 'three/webgpu'
import {cross,mix,normalize,positionGeometry,step,time,uniform,vec3} from 'three/tsl'
import type {Vehicle} from '../rides/driving.js'
import {ditch,guests,pupils} from './errandPlaces.js'
import type {Run} from './errands.js'
import {lampsAt} from '../render/lights.js'
import type {models as loaded} from '../render/models.js'
import {Kit,troupe,type Look} from '../people/peopleModel.js'
import {blinker} from '../rides/roof.js'
import {ballOf,ditched,eye,wreck} from './rope.js'
import {wading} from '../snow/snowpack.js'
import {carOffset} from '../people/walking.js'

// What the errands put into the world besides the pack of beer: the schoolchildren who wait for the bus, the car in the ditch
// with its owner and the rope, and the guests of the party. All of it is there from the start, hidden.

const vest=2**Kit.vest,bag=2**Kit.backpack
const children:Look[]=[[0xb8433a,0x2d3f5c,0x24488a,.72],[0x34699a,0x232a36,0xc98f2b,.8],[0x6c9a57,0x4a4238,0xb3262e,.68],[0xd88a94,0x2d3f5c,0x6e3d68,.77],[0xe0b84a,0x1b1b1e,0x4d7a5a,.84]].map(([coat,trousers,hat,size])=>({coat,trousers,hat,size,wears:vest+bag}))
const neighbour:Look={coat:0x3f5a48,trousers:0x232a36,hat:0xc98f2b,beard:true}
const party:Look[]=[{coat:0x7d2430,trousers:0x1b1b1e,hat:0xe3dcc8},{coat:0x23636b,trousers:0x3a3d42,hat:0xb3262e,beard:true},{coat:0x8a6a2c,trousers:0x232a36,hat:0x24488a}]
// How long the children take to get in, and how far they keep from anything that moves.
const BOARDS=3.5,CLEAR=.9

export function errandProps(scene:T.Scene,models:typeof loaded){
  const people=troupe(Math.max(...pupils.map(([,,many])=>many),party.length)),car=new T.Group()
  const amber=blinker(0xff9a1a,step(.5,time.mul(1.4).fract()))
  for(const {geometry,material} of models[ditched]){
    // Nobody is in it, and only its hazard lights are on.
    if(/^(headglow|driver|wiper)$/.test(material.name))continue
    const mesh=new T.Mesh(geometry,material.name==='paint'?Object.assign(material.clone(),{color:new T.Color(0x9b3a34)}):material)
    mesh.castShadow=mesh.receiveShadow=true;car.add(mesh)
  }
  for(const [x,y,z] of Object.values(lampsAt[ditched]))for(const side of [-1,1]){
    const lamp=new T.Sprite(amber)
    lamp.position.set(side*(x+.12),y,z+.1*Math.sign(z));lamp.scale.setScalar(.75);car.add(lamp)
  }
  car.rotation.order='YXZ'
  const from=uniform(new T.Vector3()),to=uniform(new T.Vector3()),slack=uniform(0)
  const cord=new T.MeshStandardNodeMaterial({color:0xd9a441,roughness:.9}),along=positionGeometry.y,across=normalize(cross(to.sub(from),vec3(0,1,0)))
  cord.positionNode=mix(from,to,along).add(across.mul(positionGeometry.x)).add(vec3(0,positionGeometry.z.sub(slack.mul(along).mul(along.oneMinus()).mul(4)),0))
  const rope=new T.Mesh(new T.CylinderGeometry(.02,.02,1,6,14,true).translate(0,.5,0),cord)
  rope.frustumCulled=false
  car.visible=rope.visible=people.group.visible=false
  scene.add(car,rope,people.group)

  let now=0,last:Run|undefined,group=0
  /** How far each child is on the way to the door, 0 to 1, in the group that is near: `group` in `pupils`. */
  const gone=children.map(()=>0)
  /** Stands someone there, or as near as the player's vehicle lets them. */
  function stand(look:Look,x:number,z:number,v:Vehicle,yaw:number,clear:number,pose:Parameters<typeof people.add>[4]={}){
    const {x:dx,z:dz,d}=carOffset(x,z,v)
    if(d<clear){const k=d?(clear-d)/d:0;x+=dx*k;z+=dz*k}
    people.add(look,x,wading(x,z),z,{yaw,...pose})
  }
  function wait(dt:number,v:Vehicle,run:Run){
    const halts=run.errand.stops.flatMap(([,,halt],i)=>halt?[i]:[])
    for(const [n,[x,z,many]] of pupils.entries()){
      if(halts[n]<run.next&&!gone.some(k=>k>0&&k<1)||Math.hypot(x-v.pos.x,z-v.pos.z)>150)continue
      if(group!==n){group=n;gone.fill(0)}
      const s=Math.sin(v.angle),c=Math.cos(v.angle),{w,nose}=v.ride.box,door={x:v.pos.x+(nose-1)*s+(w+.2)*c,z:v.pos.z-(nose-1)*c+(w+.2)*s}
      const boards=run.stood>.4||halts[n]<run.next
      for(let i=0;i<many;i++){
        const a=i*2.4,home={x:x+.55*Math.sqrt(i)*Math.cos(a)*1.3,z:z+.55*Math.sqrt(i)*Math.sin(a)*1.3}
        // They go in one after another, and step back if the bus moves off.
        const turn=i/many*.55
        gone[i]=T.MathUtils.clamp(gone[i]+(boards?run.stood/BOARDS>turn||halts[n]<run.next?1:0:-1)*dt/(BOARDS*.45),0,halts[n]<run.next||boards?1:.95)
        if(gone[i]>=1)continue
        const k=gone[i],u=T.MathUtils.lerp(home.x,door.x,k),t=T.MathUtils.lerp(home.z,door.z,k),walks=k>0?.42*Math.sin(now*9+i*2):0
        stand(children[i],u,t,v,Math.atan2(v.pos.x-u,t-v.pos.z),k?.15:CLEAR,{legL:walks,legR:-walks,armL:-walks,armR:walks,head:k?0:.4*Math.sin(now*.8+i*3)})
      }
    }
  }
  return (dt:number,v:Vehicle,run?:Run)=>{
    if(run!==last){last=run;gone.fill(0)}
    const id=run?.errand.id,away=(x:number,z:number)=>Math.hypot(x-v.pos.x,z-v.pos.z)
    car.visible=wreck.there&&away(wreck.pos.x,wreck.pos.z)<400;rope.visible=car.visible&&!!wreck.rope
    people.group.visible=id==='errand8'||id==='errand12'||car.visible
    if(!people.group.visible)return
    now+=dt
    people.begin()
    if(id==='errand8')wait(dt,v,run!)
    if(id==='errand12')for(const [i,[x,z]] of guests.entries())if(away(x,z)<150)
      stand(party[i],x,z,v,Math.atan2(v.pos.x-x,z-v.pos.z),CLEAR,{armR:2.6+.3*Math.sin(now*7+i*2),elbowR:.3,armL:i===1?2.5-.3*Math.sin(now*7):0})
    if(car.visible){
      car.position.copy(wreck.pos);car.rotation.set(0,-wreck.angle,0)
      const [x,z,angle]=ditch,u=x+3.2*Math.cos(angle)-2*Math.sin(angle),t=z+3.2*Math.sin(angle)+2*Math.cos(angle),calls=wreck.rope?.35:2.5
      stand(neighbour,u,t,v,Math.atan2(v.pos.x-u,t-v.pos.z),CLEAR,{armR:calls+(wreck.rope?.05:.35)*Math.sin(now*(wreck.rope?2:6)),elbowR:wreck.rope?1.4:.3})
      if(rope.visible){
        const a=ballOf(v),b=eye()
        from.value.set(a.x,v.pos.y+.62,a.z);to.value.set(b.x,wreck.pos.y+.42,b.z)
        slack.value=Math.sqrt(Math.max(0,wreck.rope-from.value.distanceTo(to.value)))*.3
      }
    }
    people.end()
  }
}
