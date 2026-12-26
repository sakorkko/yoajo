import * as T from 'three/webgpu'
import {createBeacons} from './beacon.js'
import {playableBus} from '../rides/bus.js'
import {createCar,createTrike} from '../rides/car.js'
import {fadeAll} from '../weather/daytime.js'
import {bumper} from './bump.js'
import type {Blow} from '../rides/damage.js'
import {coast,vehicle,type Vehicle} from '../rides/driving.js'
import {LATE,follow} from './follow.js'
import {sight} from '../render/graphics.js'
import {createHeli} from '../rides/heli.js'
import {lampsAt} from '../render/lights.js'
import {loadCar,models,type CarName as ModelName} from '../render/models.js'
import {createParkedCar} from '../rides/parkedCar.js'
import {createPotkuri} from '../rides/potkuri.js'
import {OVER,type Player as Joined,type Pose} from '../../server/protocol.js'
import type {RideModel} from '../rides/rideModel.js'
import {rides,type CarName,type Ride,type RideName} from '../rides/rides.js'
import {winter} from '../weather/season.js'
import {shotgun} from './shotgun.js'
import {createSled,type SledName} from '../rides/skidoo.js'
import {about} from '../rides/tumbling.js'
import {createTractor} from '../rides/tractor.js'
import type {trails} from '../snow/trails.js'
import type {Guest} from '../traffic/traffic.js'

// The other players online, each in the model of their ride, with their name over it. The player runs into them (`bump.ts`), and they leave
// tracks. No light of theirs is in the scene, so their lamps glow and light the road as those of the traffic do.

type Lamps=Pick<Guest,'half'|'head'|'tail'>
const car=(name:keyof typeof lampsAt):Lamps=>{const {head,tail}=lampsAt[name];return {half:tail[2],head,tail}}
const lamps:Record<RideName,Lamps>={
  coupe:car('r32'),w124:car('w124'),felicia:car('felicia'),'parked-car':car('parked-car'),'car-estate':car('car-estate'),'car-saloon':car('car-saloon'),'car-suv':car('car-suv'),'car-van':car('car-van'),'car-pickup':car('car-pickup'),'car-model3':car('car-model3'),'car-jimny':car('car-jimny'),'car-bora':car('car-bora'),
  bus:{half:6,head:[.88,.94],tail:[.88,.94]},tractor:{half:1.6,head:[.55,2.4],tail:[.6,1.3]},trike:{half:.7,head:[.01,1.05],tail:[.01,.84]},heli:{half:2,head:[.2,.8],tail:[.05,1.4]},
  skidoo:{half:1.5,head:[.08,.8],tail:[.05,.7]},lynx:{half:1.5,head:[.08,.8],tail:[.05,.7]},'parked-snowmobile':{half:1.5,head:[.08,.8],tail:[.05,.7]},worksled:{half:1.5,head:[.08,.8],tail:[.05,.7]},potkuri:{half:.5,head:[.01,1.3],tail:[.01,.5]},
}

/** The rides that break. */
const fragile=new Set<RideName>(['coupe','w124','felicia','skidoo','lynx','parked-snowmobile','worksled'])
// One for each seat.
const TINTS=['#ffd166','#7bdff2','#ff9bb3','#a5e887','#c9a7ff','#ffa36b','#f1ead2','#6fe0b6']
/** The colour of a player on the maps, in the chat and over their ride. */
export const tint=(id:number)=>TINTS[(id-1)%TINTS.length]

/** What main.ts lends for it. `car` is what carries the player's own ride. */
export type Stage={car:T.Group,scene:T.Scene,camera:T.Camera,coaches:T.Group[],guests:Guest[],addBeam(to:T.Object3D,half:number):T.Object3D,
  /** Makes the pipelines of what is in the scene but hidden, while the game goes on. */
  warmUp(group:T.Object3D):Promise<void>
  ways:ReturnType<typeof trails>['ways']
  /** The player's ride, while others can run into it. */
  solid():Vehicle|undefined}

// How near the others' tracks are pressed as they drive. What they leave farther off waits, in pieces of so many points a metre apart, until the camera comes there.
const NEAR=200,PIECE=8,KEPT=4000
type Piece={contacts:ReturnType<RideModel['contacts']>,ride:Vehicle['ride'],way:{x:number,y:number,z:number,angle:number,airborne:boolean}[]}

export function others({car:own,scene,camera,coaches,guests,addBeam,warmUp,ways,solid}:Stage){
  const car=async(kind:'r32'|'w124'|'felicia',brakes:T.Material,breaks:boolean)=>createCar(kind,await copy(kind),brakes,breaks)
  const copy=async(name:ModelName)=>(await loadCar(name)).clone() as T.Group
  const sled=(name:SledName,paint?:number)=>async(brakes:T.Material,breaks:boolean)=>createSled(name,await copy(name),brakes,paint,breaks),workSled=sled('parked-snowmobile',0xffffff)
  const parked=(name:CarName)=>async(brakes:T.Material)=>createParkedCar(name,await copy(name),0xffffff,brakes,await copy('cabin'))
  // With `breaks` a car or a sled is in parts, which cost more to draw, so it is only once it has been hit.
  const build:Record<RideName,(brakes:T.Material,breaks:boolean)=>Promise<RideModel>>={
    coupe:(...own)=>car('r32',...own),w124:(...own)=>car('w124',...own),felicia:(...own)=>car('felicia',...own),
    trike:async()=>createTrike(),heli:async()=>createHeli(),potkuri:async()=>createPotkuri(models),
    bus:async brakes=>{const bus=playableBus(coaches,brakes,await copy('bus-cab'));return {...bus,setPaint:color=>bus.livery(color===1)}},
    skidoo:sled('skidoo'),lynx:sled('lynx'),'parked-snowmobile':workSled,worksled:workSled,
    tractor:async brakes=>createTractor(await copy('tractor'),brakes),
    'parked-car':parked('parked-car'),'car-estate':parked('car-estate'),'car-saloon':parked('car-saloon'),'car-suv':parked('car-suv'),'car-van':parked('car-van'),'car-pickup':parked('car-pickup'),'car-model3':parked('car-model3'),'car-jimny':parked('car-jimny'),'car-bora':parked('car-bora'),
  }

  // A body is a ride's model ready to be shown. One that nobody has any more waits here for the next who comes with that ride.
  async function makeBody(ride:RideName,breaks:boolean){
    const brakes=new T.MeshBasicMaterial({color:'#ff0625',toneMapped:false}),model=await build[ride](brakes,breaks),{group}=model,holder=new T.Group(),drop:T.Object3D[]=[]
    group.traverse(o=>{
      if(o instanceof T.SpotLight)drop.push(o,o.target)
      else if(o instanceof T.Light||o instanceof T.Mesh&&o.material instanceof T.Material&&o.material.name==='wet glass')drop.push(o)
    })
    for(const o of drop)o.removeFromParent()
    let paint:T.MeshStandardMaterial|T.MeshStandardNodeMaterial|undefined
    group.traverse(o=>{if(o instanceof T.Mesh&&(o.material instanceof T.MeshStandardMaterial||o.material instanceof T.MeshStandardNodeMaterial)&&o.material.name==='paint')paint=o.material})
    holder.rotation.order='YXZ';holder.add(group)
    const beam=addBeam(holder,lamps[ride].half)
    fadeAll(holder)
    const v:Vehicle={...vehicle,ride:rides[ride],pos:new T.Vector3(),clip:{left:0,right:0},skid:0,down:0,rest:0,bursts:[],crash:undefined,broken:false,pro:undefined,loose:undefined,road:undefined}
    beam.visible=group.visible=false
    scene.add(holder)
    // `taken` is how many blows it shows.
    return {ride,breaks,model,holder,beam,brakes,v,painted:-1,taken:0,
      dye(color:number){
        if(this.painted===color)return
        this.painted=color
        if(ride==='bus')model.setPaint?.(color);else if(model.setPaint)model.setPaint('#'+color.toString(16).padStart(6,'0'));else paint?.color.set(color)
      }}
  }
  type Body=Awaited<ReturnType<typeof makeBody>>
  const spare:Body[]=[],warm=new Set<string>()
  // One at a time, so that many come in without the game stopping.
  let queue=Promise.resolve()
  async function getBody(ride:RideName,breaks:boolean){
    const kind=ride+breaks,found=spare.findIndex(b=>b.ride===ride&&b.breaks===breaks)
    if(found>=0)return spare.splice(found,1)[0]
    const body=await makeBody(ride,breaks)
    if(!warm.has(kind)){await warmUp(body.model.group);warm.add(kind)}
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
  const newcomer=(id:number,name:string,plate:string,color:string)=>({id,name,plate,color,title:name,placed:false,takes:false,full:false,blows:[] as readonly Blow[],since:0,track:follow(),press:ways(),bump:bumper(),piece:undefined as Piece|undefined,label:label(),body:undefined as Body|undefined,coming:false,seen:0,gone:false,chases:false,ride:undefined as Ride|undefined,input:coast,beacon:undefined as Beacon|undefined,guest:undefined as Guest|undefined,pos:new T.Vector3(),angle:0})
  type Player=ReturnType<typeof newcomer>
  const players=new Map<number,Player>(),leaving=new Set<Player>()

  function undress(p:Player){
    if(p.guest)guests.splice(guests.indexOf(p.guest),1)
    p.beacon?.group.removeFromParent()
    p.guest=undefined;p.label.sprite.visible=false
    if(p.body){p.body.beam.visible=p.body.model.group.visible=false;p.body.model.repair?.();p.body.taken=0;spare.push(p.body);p.body=undefined}
  }
  function dress(p:Player,ride:RideName,breaks:boolean){
    p.coming=true
    queue=queue.then(async()=>{
      const body=await getBody(ride,breaks)
      undress(p)
      if(p.gone){spare.push(body);return}
      p.body=body;body.model.setPlate?.(p.plate)
      p.guest={mesh:body.holder,angle:0,brake:0,...lamps[ride]}
    }).catch(console.error).finally(()=>{p.coming=false})
  }
  let pieces:Piece[]=[]
  /** Presses the tracks of a player into the snow, or notes where they went while they are far off. */
  function leave(p:Player,{v,model}:Body,far:number,hand:boolean){
    if(far<NEAR){p.piece=undefined;p.press(v,model.contacts(),hand);return}
    if(!winter){p.piece=undefined;return}
    const {x,y,z}=v.pos,last=p.piece?.way.at(-1),gone=last?Math.hypot(x-last.x,z-last.z):Infinity,here={x,y,z,angle:v.angle,airborne:v.airborne}
    if(gone<1)return
    if(!p.piece||gone>8||p.piece.ride!==v.ride)p.piece={contacts:model.contacts(),ride:v.ride,way:[here]}
    else if(p.piece.way.push(here)>PIECE){
      pieces.push(p.piece);p.piece={...p.piece,way:[here]}
      if(pieces.length>KEPT)pieces.shift()
    }
  }
  const ghost:Vehicle={...vehicle,pos:new T.Vector3(),clip:{left:0,right:0},lift:0,skid:0}
  /** Presses one of the pieces that the camera has come to: a few milliseconds of work. */
  function catchUp(){
    if(!winter)pieces=[]
    const {x,z}=camera.position,i=pieces.findIndex(({way:[at]})=>Math.hypot(at.x-x,at.z-z)<NEAR)
    if(i<0)return
    const [{contacts,ride,way}]=pieces.splice(i,1),press=ways()
    ghost.ride=ride
    for(const {x,y,z,angle,airborne} of way){ghost.pos.set(x,y,z);ghost.angle=angle;ghost.airborne=airborne;press(ghost,contacts,false,[],true)}
  }
  function show(p:Player,dt:number,now:number){
    // From nearby they are seen where they are by now, so that both who meet see the same. A passenger sees the smoother way.
    const pose=p.track.at(now,shotgun.driver===p?0:LATE*(1-T.MathUtils.smoothstep(p.pos.distanceTo(camera.position),40,90))),there=!!pose&&!p.gone&&!p.track.silent(now)
    // The name and the lamps fade, and halfway the vehicle goes too.
    p.seen=T.MathUtils.clamp(p.seen+(there&&p.body?dt:-dt)/.8,0,1)
    if(p.gone&&!p.seen){undress(p);leaving.delete(p);scene.remove(p.label.sprite);p.label.sprite.material.map!.dispose();p.label.sprite.material.dispose();return}
    if(!pose){p.takes=false;return}
    p.takes=there&&pose.mounted&&!!rides[pose.ride].seat
    p.pos.set(pose.x,pose.y,pose.z);p.angle=pose.angle;p.ride=rides[pose.ride];p.placed=true
    const hurt=p.blows.length>0&&fragile.has(pose.ride)
    if((p.body?.ride!==pose.ride||p.body.breaks!==hurt)&&!p.coming)dress(p,pose.ride,hurt)
    const {body,guest,label:{sprite}}=p
    if(!body||!guest)return
    const far=p.pos.distanceTo(camera.position),near=far<sight()+20,{holder,model,beam,v}=body,shown=near&&p.seen>.5&&body.ride===pose.ride
    holder.position.copy(p.pos);holder.rotation.set(pose.pitch,-pose.angle,pose.roll)
    model.group.visible=shown
    // The one the player rides with has the real headlights, which main.ts puts there.
    beam.visible=shown&&pose.mounted&&!pose.aloft&&shotgun.driver!==p&&!!guest.head
    guest.angle=pose.angle;guest.brake=+pose.brake
    const lit=guests.indexOf(guest),light=shown&&pose.mounted
    if(light&&lit<0)guests.push(guest);else if(!light&&lit>=0)guests.splice(lit,1)
    sprite.visible=near&&p.seen>0&&shotgun.driver!==p
    const size=T.MathUtils.clamp(far*.034,.42,9)
    sprite.scale.set(size*6.4,size,1);sprite.material.opacity=p.seen
    sprite.position.copy(p.pos);sprite.position.y+=v.ride.box.tall+.5+size*.5
    v.pos.copy(p.pos);v.pos.y-=.028
    Object.assign(v,{angle:pose.angle,roll:pose.roll,speed:pose.speed,lift:pose.lift,airborne:pose.aloft})
    // A sled that has gone over says no more than that, and the rest follows from how long it does and stands still.
    v.down=v.ride.sled&&pose.sink>OVER-.1?v.down+dt:0;v.rest=v.down&&Math.abs(pose.speed)<.05?v.rest+dt:0
    if(v.down)about({position:v.pos},pose,-1)
    leave(p,body,far,pose.hand)
    if(!shown)return
    const me=solid()
    if(me){const [vx,vz]=p.track.pace;p.bump(me,{v,vx,vz},dt)}
    model.passenger?.(p.full)
    body.dye(pose.paint);body.brakes.color.set(pose.brake?'#ff6655':'#ff0625')
    if(p.chases){
      p.beacon??=beacons.make()
      holder.add(p.beacon.group);p.beacon.fit(v.ride)
    }else p.beacon?.group.removeFromParent()
    // Farther off nobody sees what moves on it.
    if(far>200)return
    Object.assign(v,{pitch:pose.pitch,roll:pose.roll,steer:pose.steer,lean:pose.lean,rpm:pose.rpm,sink:pose.sink,height:pose.aloft?2:0,broken:pose.broken})
    const {gas,brake,hand,shift,mounted}=pose,travelled=pose.speed*dt
    // Those from before one saw them drive leave only their traces, a few in each frame.
    for(let n=0;n<3&&hurt&&body.breaks&&body.taken<p.blows.length;n++)model.take?.(p.blows[body.taken++],v,now-p.since>1500)
    if(model.lit){guest.head=model.lit('f')?lamps[body.ride].head:undefined;guest.tail=model.lit('r')?lamps[body.ride].tail:[]}
    p.input={...coast,gas,hand}
    holder.updateMatrixWorld()
    model.animate(v,{dt,travelled,driven:travelled,input:{gas,brake,hand,shift,clutch:false,steer:pose.steer},braking:brake,honking:pose.horn,mounted,rider:mounted})
    // The snow that their riders throw up goes with the player's own.
    vehicle.bursts.push(...v.bursts.splice(0))
  }
  return {
    players,
    /** A blue light that nobody has, to make its shaders with. */
    lamp,
    join({id,name,plate}:Joined){
      const p=newcomer(id,name,plate,tint(id))
      p.label.write(name,p.color);scene.add(p.label.sprite);players.set(id,p)
    },
    leave(id:number){
      const p=players.get(id)
      if(p){p.gone=true;players.delete(id);leaving.add(p)}
    },
    /** Seats passengers, whose ids `lifts` has with their drivers'. They are named with the driver, and not over their own ride. */
    seat(lifts:ReadonlyMap<number,number>){
      for(const p of players.values()){
        const guests=[...lifts].filter(([,driver])=>driver===p.id).map(([id])=>id),title=lifts.has(p.id)?'':[p.name,...guests.flatMap(id=>players.get(id)?.name??[])].join(' + ')
        p.full=guests.length>0
        if(title!==p.title)p.label.write(p.title=title,p.color)
      }
    },
    /** Gives a player's car these blows, all it has had since it was whole. */
    hurt(id:number,blows:readonly Blow[],now:number){
      const p=players.get(id)
      if(!p)return
      // Those who were hit before one came have not been seen yet.
      const more=blows.length>=p.blows.length&&p.blows.every((b,i)=>JSON.stringify(b)===JSON.stringify(blows[i]))
      if(!more&&p.body){p.body.model.repair?.();p.body.taken=0}
      p.since=p.placed&&(more||!blows.length)?now:-Infinity;p.blows=blows
    },
    push(id:number,pose:Pose,now:number){players.get(id)?.track.push(pose,now)},
    /** Gives a blue light to these players, and to the player's own ride if they chase too, `riding` this. */
    mark(ids:Set<number>,riding?:Ride){
      for(const [id,p] of players)p.chases=ids.has(id)
      mine.group.visible=!!riding
      if(riding)mine.fit(riding)
    },
    update(dt:number,now:number){beacons.flash(now);for(const p of [...players.values(),...leaving])show(p,dt,now);catchUp()},
  }
}
/** Another player. `takes` says whether they sit in something that has a second seat, and `full` whether somebody has it. */
export type Player=ReturnType<typeof others>['players'] extends Map<number,infer P>?P:never
