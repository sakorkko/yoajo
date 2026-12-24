import * as T from 'three/webgpu'
import {createBeacons} from './beacon.js'
import {playableBus} from './bus.js'
import {createCar,createTrike} from './car.js'
import {fadeAll} from './daytime.js'
import {vehicle,type Vehicle} from './driving.js'
import {follow} from './follow.js'
import {sight} from './graphics.js'
import {createHeli} from './heli.js'
import {lampsAt} from './lights.js'
import {loadCar,models,type CarName as ModelName} from './models.js'
import {createParkedCar} from './parkedCar.js'
import {createPotkuri} from './potkuri.js'
import type {Player as Joined,Pose} from './server/protocol.js'
import type {RideModel} from './rideModel.js'
import {rides,type CarName,type Ride,type RideName} from './rides.js'
import {createSled} from './skidoo.js'
import {createTractor} from './tractor.js'
import type {Guest} from './traffic.js'

// The other players online, each in the model of their ride, with their name over it. They are only seen: nothing collides with them and
// no light of theirs is in the scene, so their lamps glow and light the road as those of the traffic do.

type Lamps=Pick<Guest,'half'|'head'|'tail'>
const car=(name:keyof typeof lampsAt):Lamps=>{const {head,tail}=lampsAt[name];return {half:tail[2],head,tail}}
const lamps:Record<RideName,Lamps>={
  coupe:car('r32'),w124:car('w124'),felicia:car('felicia'),'parked-car':car('parked-car'),'car-estate':car('car-estate'),'car-saloon':car('car-saloon'),'car-suv':car('car-suv'),'car-van':car('car-van'),'car-pickup':car('car-pickup'),
  bus:{half:6,head:[.88,.94],tail:[.88,.94]},tractor:{half:1.6,head:[.55,2.4],tail:[.6,1.3]},trike:{half:.7,head:[.01,1.05],tail:[.01,.84]},heli:{half:2,head:[.2,.8],tail:[.05,1.4]},
  skidoo:{half:1.5,head:[.08,.8],tail:[.05,.7]},lynx:{half:1.5,head:[.08,.8],tail:[.05,.7]},'parked-snowmobile':{half:1.5,head:[.08,.8],tail:[.05,.7]},worksled:{half:1.5,head:[.08,.8],tail:[.05,.7]},potkuri:{half:.5,head:[.01,1.3],tail:[.01,.5]},
}

// One for each seat.
const TINTS=['#ffd166','#7bdff2','#ff9bb3','#a5e887','#c9a7ff','#ffa36b','#f1ead2','#6fe0b6']
/** The colour of a player on the maps, in the chat and over their ride. */
export const tint=(id:number)=>TINTS[(id-1)%TINTS.length]

/** What main.ts lends for it. `car` is what carries the player's own ride. */
export type Stage={car:T.Group,scene:T.Scene,camera:T.Camera,coaches:T.Group[],guests:Guest[],addBeam(to:T.Object3D,half:number):T.Object3D,
  /** Makes the pipelines of what is in the scene but hidden, while the game goes on. */
  warmUp(group:T.Object3D):Promise<void>}

export function others({car:own,scene,camera,coaches,guests,addBeam,warmUp}:Stage){
  const copy=async(name:ModelName)=>(await loadCar(name)).clone() as T.Group
  const workSled=async(brakes:T.Material)=>createSled(await copy('parked-snowmobile'),brakes,.5,0xffffff)
  const parked=(name:CarName)=>async(brakes:T.Material)=>createParkedCar(name,await copy(name),0xffffff,brakes)
  const build:Record<RideName,(brakes:T.Material)=>Promise<RideModel>>={
    coupe:async brakes=>createCar('r32',await copy('r32'),brakes),w124:async brakes=>createCar('w124',await copy('w124'),brakes),felicia:async brakes=>createCar('felicia',await copy('felicia'),brakes),
    trike:async()=>createTrike(),heli:async()=>createHeli(),potkuri:async()=>createPotkuri(models),
    bus:async brakes=>{const bus=playableBus(coaches,brakes);return {...bus,setPaint:color=>bus.livery(color===1)}},
    skidoo:async brakes=>createSled(await copy('skidoo'),brakes,.42),lynx:async brakes=>createSled(await copy('lynx'),brakes,.381),'parked-snowmobile':workSled,worksled:workSled,
    tractor:async brakes=>createTractor(await copy('tractor'),brakes),
    'parked-car':parked('parked-car'),'car-estate':parked('car-estate'),'car-saloon':parked('car-saloon'),'car-suv':parked('car-suv'),'car-van':parked('car-van'),'car-pickup':parked('car-pickup'),
  }

  // A body is a ride's model ready to be shown. One that nobody has any more waits here for the next who comes with that ride.
  async function makeBody(ride:RideName){
    const brakes=new T.MeshBasicMaterial({color:'#ff0625',toneMapped:false}),model=await build[ride](brakes),{group}=model,holder=new T.Group(),drop:T.Object3D[]=[]
    group.traverse(o=>{
      if(o instanceof T.SpotLight)drop.push(o,o.target)
      else if(o instanceof T.Light||o instanceof T.Mesh&&o.material instanceof T.Material&&o.material.name==='wet glass')drop.push(o)
    })
    for(const o of drop)o.removeFromParent()
    let paint:T.MeshStandardMaterial|undefined
    group.traverse(o=>{if(o instanceof T.Mesh&&o.material instanceof T.MeshStandardMaterial&&o.material.name==='paint')paint=o.material})
    holder.rotation.order='YXZ';holder.add(group)
    const beam=addBeam(holder,lamps[ride].half)
    fadeAll(holder)
    const v:Vehicle={...vehicle,ride:rides[ride],pos:new T.Vector3(),clip:{left:0,right:0},crash:undefined,broken:false,pro:undefined,loose:undefined,road:undefined}
    beam.visible=group.visible=false
    scene.add(holder)
    return {ride,model,holder,beam,brakes,v,painted:-1,
      dye(color:number){
        if(this.painted===color)return
        this.painted=color
        if(ride==='bus')model.setPaint?.(color);else if(model.setPaint)model.setPaint('#'+color.toString(16).padStart(6,'0'));else paint?.color.set(color)
      }}
  }
  type Body=Awaited<ReturnType<typeof makeBody>>
  const spare:Body[]=[],warm=new Set<RideName>()
  // One at a time, so that many come in without the game stopping.
  let queue=Promise.resolve()
  async function getBody(ride:RideName){
    const found=spare.findIndex(b=>b.ride===ride)
    if(found>=0)return spare.splice(found,1)[0]
    const body=await makeBody(ride)
    if(!warm.has(ride)){await warmUp(body.model.group);warm.add(ride)}
    return body
  }

  function label(){
    const canvas=document.createElement('canvas');canvas.width=512;canvas.height=80
    const texture=new T.CanvasTexture(canvas);texture.colorSpace=T.SRGBColorSpace
    const sprite=new T.Sprite(new T.SpriteMaterial({map:texture,transparent:true,depthWrite:false,fog:false,toneMapped:false,opacity:0}))
    sprite.visible=false
    return {sprite,write(name:string,color:string){
      const c=canvas.getContext('2d')!
      c.clearRect(0,0,512,80)
      c.font='800 50px Nunito';c.textAlign='center';c.textBaseline='middle';c.lineJoin='round'
      c.lineWidth=9;c.strokeStyle='#080d1fc0';c.strokeText(name,256,42,490);c.fillStyle=color;c.fillText(name,256,42,490)
      texture.needsUpdate=true
    }}
  }
  const beacons=createBeacons(),mine=beacons.make()
  mine.group.visible=false;own.add(mine.group)
  type Beacon=typeof mine
  const lamp=beacons.make().group
  lamp.visible=false;scene.add(lamp)
  const newcomer=(name:string,plate:string,color:string)=>({name,plate,color,placed:false,track:follow(),label:label(),body:undefined as Body|undefined,coming:false,seen:0,gone:false,chases:false,ride:undefined as Ride|undefined,beacon:undefined as Beacon|undefined,guest:undefined as Guest|undefined,pos:new T.Vector3(),angle:0})
  type Player=ReturnType<typeof newcomer>
  const players=new Map<number,Player>(),leaving=new Set<Player>()

  function undress(p:Player){
    if(p.guest)guests.splice(guests.indexOf(p.guest),1)
    p.beacon?.group.removeFromParent()
    p.guest=undefined;p.label.sprite.visible=false
    if(p.body){p.body.beam.visible=p.body.model.group.visible=false;spare.push(p.body);p.body=undefined}
  }
  function dress(p:Player,ride:RideName){
    p.coming=true
    queue=queue.then(async()=>{
      const body=await getBody(ride)
      undress(p)
      if(p.gone){spare.push(body);return}
      p.body=body;body.model.setPlate?.(p.plate)
      p.guest={mesh:body.holder,angle:0,brake:0,...lamps[ride]}
    }).catch(console.error).finally(()=>{p.coming=false})
  }
  function show(p:Player,dt:number,now:number){
    const pose=p.track.at(now),there=!!pose&&!p.gone&&!p.track.silent(now)
    // The name and the lamps fade, and halfway the vehicle goes too.
    p.seen=T.MathUtils.clamp(p.seen+(there&&p.body?dt:-dt)/.8,0,1)
    if(p.gone&&!p.seen){undress(p);leaving.delete(p);scene.remove(p.label.sprite);p.label.sprite.material.map!.dispose();p.label.sprite.material.dispose();return}
    if(!pose)return
    p.pos.set(pose.x,pose.y,pose.z);p.angle=pose.angle;p.ride=rides[pose.ride];p.placed=true
    if(p.body?.ride!==pose.ride&&!p.coming)dress(p,pose.ride)
    const {body,guest,label:{sprite}}=p
    if(!body||!guest)return
    const far=p.pos.distanceTo(camera.position),near=far<sight()+20,{holder,model,beam,v}=body,shown=near&&p.seen>.5&&body.ride===pose.ride
    holder.position.copy(p.pos);holder.rotation.set(pose.pitch,-pose.angle,pose.roll)
    model.group.visible=shown
    beam.visible=shown&&pose.mounted&&!pose.aloft
    guest.angle=pose.angle;guest.brake=+pose.brake
    const lit=guests.indexOf(guest),light=shown&&pose.mounted
    if(light&&lit<0)guests.push(guest);else if(!light&&lit>=0)guests.splice(lit,1)
    sprite.visible=near&&p.seen>0
    const size=T.MathUtils.clamp(far*.034,.42,9)
    sprite.scale.set(size*6.4,size,1);sprite.material.opacity=p.seen
    sprite.position.copy(p.pos);sprite.position.y+=v.ride.box.tall+.5+size*.5
    if(!shown)return
    body.dye(pose.paint);body.brakes.color.set(pose.brake?'#ff6655':'#ff0625')
    if(p.chases){
      p.beacon??=beacons.make()
      holder.add(p.beacon.group);p.beacon.fit(v.ride)
    }else p.beacon?.group.removeFromParent()
    // Farther off nobody sees what moves on it.
    if(far>200)return
    v.pos.copy(p.pos);v.pos.y-=.028
    Object.assign(v,{angle:pose.angle,pitch:pose.pitch,roll:pose.roll,speed:pose.speed,steer:pose.steer,lean:pose.lean,rpm:pose.rpm,lift:pose.lift,sink:pose.sink,airborne:pose.aloft,height:pose.aloft?2:0,broken:pose.broken})
    const {gas,brake,hand,shift,mounted}=pose,travelled=pose.speed*dt
    holder.updateMatrixWorld()
    model.animate(v,{dt,travelled,driven:travelled,input:{gas,brake,hand,shift,clutch:false,steer:pose.steer},braking:brake,honking:pose.horn,mounted,rider:mounted})
  }
  return {
    players,
    /** A blue light that nobody has, to make its shaders with. */
    lamp,
    join({id,name,plate}:Joined){
      const p=newcomer(name,plate,tint(id))
      p.label.write(name,p.color);scene.add(p.label.sprite);players.set(id,p)
    },
    leave(id:number){
      const p=players.get(id)
      if(p){p.gone=true;players.delete(id);leaving.add(p)}
    },
    push(id:number,pose:Pose,now:number){players.get(id)?.track.push(pose,now)},
    /** Gives a blue light to these players, and to the player's own ride if they chase too, `riding` this. */
    mark(ids:Set<number>,riding?:Ride){
      for(const [id,p] of players)p.chases=ids.has(id)
      mine.group.visible=!!riding
      if(riding)mine.fit(riding)
    },
    update(dt:number,now:number){beacons.flash(now);for(const p of [...players.values(),...leaving])show(p,dt,now)},
  }
}
