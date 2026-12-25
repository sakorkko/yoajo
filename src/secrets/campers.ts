import * as T from 'three/webgpu'
import type {Egg,Models} from './eggs.js'
import {camps,FIRE,inCampAt} from './laavut.js'
import {CAMPERS,campersFound,find} from './secrets.js'
import {snowTop} from '../snow/snowpack.js'
import {groundHeight} from '../map/surfaces.js'
import {carOffset} from '../people/walking.js'

// Who keeps the fires of the lean-tos going: a gnome at each, busy with something of its own and half out of sight. Whoever comes up to one finds it, and it
// hops for joy. They stay where they live. Nobody can hurt them: they hop aside for a vehicle and go back once it has left.
type Pose={
  model:'tonttu-onki'|'tonttu-halko'|'tonttu-punttis'|'tonttu-makkara'|'tonttu-uni'|'tonttu-takamus'
  /** Where it is in its camp and which way it turns from the lean-to's front, to the left. */
  a:number,b:number,turn:number
  /** Its height over the lean-to's ground, if it is not on its own. */
  up?:number
  /** What it does at `t` seconds: how far it nods, how far it sways and how high it is lifted. */
  busy:(t:number)=>readonly [nod:number,sway:number,lift:number]
}
const {sin,max,abs}=Math
// In the order of `camps`.
export const campers:Pose[]=[
  {model:'tonttu-onki',a:3.5,b:20.2,turn:0,busy:t=>[.05*sin(t*1.1)+.12*max(0,sin(t*.7))**8*sin(t*22),.03*sin(t*.6),0]},
  {model:'tonttu-halko',a:3.7,b:1.9,turn:2.4,busy:t=>{const pull=max(0,sin(t*1.6));return [-.16*pull**2,.04*pull*sin(t*19),0]}},
  {model:'tonttu-punttis',a:-3.4,b:-2.2,turn:2.6,busy:t=>[.05*sin(t*1.8),.06*sin(t*7)*max(0,sin(t*.9)),-.035*max(0,sin(t*1.8))]},
  {model:'tonttu-makkara',a:-1.35,b:FIRE-1.15,turn:-.75,busy:t=>[.05*sin(t*.8),.05*sin(t*1.3),0]},
  {model:'tonttu-uni',a:-1.35,b:-.55,turn:0,up:.41,busy:t=>[.02*sin(t*1.5),0,0]},
  {model:'tonttu-takamus',a:.95,b:FIRE+1.15,turn:-.68,busy:t=>[-.07-.05*sin(t*1.2),.09*sin(t*2.4),.012*abs(sin(t*2.4))]},
]
/** Where each is on the map. */
export const camperAt=campers.map(({a,b},i)=>inCampAt(camps[i],a,b))
const REACH=2.6,HOP=.9,ROOM=.75

export function addCampers(scene:T.Scene,models:Models):Egg{
  const all=campers.map(({model,turn,up},i)=>{
    const group=new T.Group(),[x,z]=camperAt[i]
    for(const {geometry,material} of models[model]){
      const mesh=new T.Mesh(geometry,material)
      mesh.castShadow=mesh.receiveShadow=true
      group.add(mesh)
    }
    group.rotation.order='YXZ';group.scale.setScalar(1.15);group.visible=false
    scene.add(group)
    return {group,x,z,yaw:camps[i].yaw+turn,floor:up===undefined?undefined:groundHeight(camps[i].x,camps[i].z)+up,off:new T.Vector2(),air:1,spin:0,met:false}
  })
  let now=0
  return ({dt,p,v,walker,camera})=>{
    now+=dt
    all.forEach((gnome,i)=>{
      const {group,x,z,yaw,floor,off}=gnome
      group.visible=Math.hypot(camera.position.x-x,camera.position.z-z)<220
      if(!group.visible)return
      const y=floor??snowTop(x,z),[nod,sway,lift]=campers[i].busy(now+i*7)
      const foot=walker.active?Math.hypot(p.x-x,p.z-z):Infinity,car=carOffset(x+off.x,z+off.y,v),low=abs(v.pos.y-y)<2.5
      // A vehicle pushes it off, as far as it takes, and it comes home at a walk.
      let steps=false
      if(low&&car.d<ROOM){
        const l=car.d||1,far=ROOM-car.d
        off.x+=(car.d?car.x/l:1)*far;off.y+=car.z/l*far;steps=true
      }else if(off.lengthSq()&&carOffset(x,z,v).d>ROOM+1){steps=true;off.setLength(Math.max(0,off.length()-1.1*dt))}
      const close=foot<REACH&&abs(p.y-y)<2.5||!walker.active&&low&&car.d<REACH
      if(close&&!gnome.met){
        gnome.air=0;gnome.spin=2*Math.PI
        find(`camper${i}`)
        if(campersFound()===CAMPERS)find('campers')
      }
      if(close||foot>REACH+3&&car.d>REACH+3)gnome.met=close
      if(steps&&gnome.air===1){gnome.air=0;gnome.spin=0}
      // A leap for joy is high and turns once round, and the steps aside are little ones.
      const t=gnome.air=Math.min(1,gnome.air+dt/(gnome.spin?HOP:.25))
      group.position.set(x+off.x,y+lift+(gnome.spin?2.6:.3)*t*(1-t),z+off.y)
      group.rotation.set(t<1?0:nod,yaw+gnome.spin*T.MathUtils.smoothstep(t,0,1),t<1?0:sway)
    })
  }
}
