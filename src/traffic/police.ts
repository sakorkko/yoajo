import {MathUtils,Object3D,Vector3} from 'three/webgpu'
import {contact as solidAt} from '../map/collide.js'
import type {Vehicle} from '../rides/driving.js'
import {onFell} from '../fell/fell.js'
import {crashed} from '../rides/moving.js'
import {ahead,limitAt,locate,loops,stops,trips,type Lane} from './network.js'
import {lampsAt} from '../render/lights.js'
import {vanBody} from './policeVan.js'
import {body as felt} from '../rides/pro.js'
import {coast,rides,type Ride} from '../rides/rides.js'
import {blocked,cover,groundHeight} from '../map/surfaces.js'
import {contact,follow,struck} from './traffic.js'

// The police's patrol cars, without the scene: when they are about, what makes them give chase, how they drive and how it ends.
// policeModel.ts draws and sounds them. An errand gets a chase of its own with `start` and `stop`, and reads `news`.
const {clamp,damp,euclideanModulo}=MathUtils,van=vanBody()
type Place={x:number,z:number}
/** The estate with the coupe's engine, on which `TOP` is the limit. */
const cruiser:Ride={...rides['car-estate'],step:rides.coupe.step}
/** How fast one goes, in km/h over the limit, before they mind. */
export const OVER=40
/** Metres they see, seconds out of their sight until one has got away, and seconds beside them at a standstill until one is caught. */
export const SEES=170,AWAY=12,CAUGHT=1.4
// Seconds they hold whom they have caught, until a second car comes, and that they leave one alone after a chase.
const HELD=2.6,SECOND=40,REST=20
// Their driving in m/s and m/s²: top speed, sideways in bends, and braking.
const TOP=49,GRIP=8.5,BRAKE=9
/** Where they stand now and then, facing the road: by the service station at Kuksa, on Keskustie's car parks and in the mouths of side roads along Nelostie. The angle is clockwise from north, and `out` is how far straight ahead the road is. */
export const spots:[x:number,z:number,angle:number,out:number][]=[
  [-668.3,-104.6,-2.69,6],[1172,-460,-1.49,18],[867.5,765.8,1.52,14],
  [-297.2,-1011.7,2.27,11],[1766.7,-3154.5,-.74,12],[6029.8,-5621.1,-.33,13],[7123.1,-6277,2.74,12],[9338.5,-7648.5,3.13,13],[14566.1,-8680.8,2.58,13],
]

/** The limit where a vehicle is, in km/h. */
export const limitOn=(name:string,{x,z}:Place)=>Math.hypot(x-1150,z)<950?50:name==='Nelostie'?100:/^(Itäpuolen|Ossauksen|Varejoen|Louen|Lehmikummun|Kivalon)tie$/.test(name)?80:60
/** The day-fines for so many km/h over it. */
export const fine=(over:number)=>clamp(Math.round((over-10)*.6),10,120)

const far=(a:Place,b:Place)=>Math.hypot(a.x-b.x,a.z-b.z)
const wrap=(a:number)=>euclideanModulo(a+Math.PI,2*Math.PI)-Math.PI
const bearing=(a:Place,b:Place)=>Math.atan2(b.x-a.x,a.z-b.z)
/** Whether nothing hides one place from another: neither a house nor more than a few trunks. */
export function sees(a:Place,b:Place){
  const d=far(a,b),n=Math.floor(d/2)
  if(d>SEES)return false
  let trunks=0
  for(let i=2;i<n-1;i++){
    const hit=solidAt(a.x+(b.x-a.x)*i/n,a.z+(b.z-a.z)*i/n,1)
    if(hit&&hit.tall!>2.2&&(!hit.pole||++trunks>5))return false
  }
  return true
}

/** The velocity of a vehicle over the ground, and what sets it. A sideways push at a crawl gives way, since nothing on wheels goes sideways. */
export const velocity=({speed,angle,slip}:Vehicle)=>[speed*Math.sin(angle-slip),-speed*Math.cos(angle-slip)] as const
export function push(v:Vehicle,x:number,z:number){
  const [a,b]=velocity(v),u=a+x,w=b+z,on=u*Math.sin(v.angle)-w*Math.cos(v.angle),off=u*Math.cos(v.angle)+w*Math.sin(v.angle),sign=on<0?-1:1
  const slip=-Math.atan2(off*sign,Math.abs(on))
  v.slip=clamp(slip,-.6,.6);v.speed=Math.abs(slip)>.6?on:sign*Math.hypot(on,off)
}

/** What the police meet on the road: the traffic's cars, and whoever is on foot or hooves in the way. */
type Met={mesh:{position:Vector3},half:number,width:number,angle:number,speed:number}
export type About={cars:readonly Met[],crossing:readonly Place[],
  /** Whether something can come or go at a place without anybody seeing it. */
  hides(p:Place,focus:Place):boolean
  /** When there is no police: during runs, online, and for whoever walks, or has switched it off. */
  off:boolean}
/** How a chase ended: how many were after the player, and the highest speed they saw with its day-fines, 0 for one who kept to the limit. */
export type News={end:'away'|'caught',cars:number,kmh:number,fine:number}

function createCar(v:Vehicle,n:number){
  const mesh=new Object3D(),{head,tail}=lampsAt['car-estate']
  const own:Vehicle={...v,ride:cruiser,pos:mesh.position,clip:{left:0,right:0},crash:undefined,broken:false,pro:undefined,loose:undefined,body:undefined,road:undefined}
  return {
    v:own,n,mesh,half:2.36,width:.92,height:1.6,head,tail,brake:0,bus:false,
    /** `away` is nowhere, `standing` by the road or where it gave up, `patrol` along a lane, `chase` after the player. */
    doing:'away' as 'away'|'standing'|'patrol'|'chase',
    /** The lane it is on, and how far along. In a chase it only brings a second car near. */
    lane:undefined as Lane|undefined,u:0,
    /** Where on the player's trail it is, and how fast the bends ahead let it go. */
    at:0,fast:0,seen:false,
    /** Where it gets onto the road from its spot, until it has. */
    gate:undefined as Place|undefined,
    stuck:0,back:0,
    get angle(){return own.angle},get speed(){return own.speed},
  }
}
export type Patrol=ReturnType<typeof createCar>

export function createPolice(player:Vehicle,random=Math.random){
  const all=[createCar(player,0),createCar(player,1)] as const
  // Where the player has driven, a point every STEP metres. `first` have been forgotten.
  const STEP=3,KEEP=800,trail:Place[]=[]
  let first=0,last:Place|undefined
  let chase:{time:number,unseen:number,stood:number,kmh:number,over:number,forced:number}|undefined
  let on=true,wait=30+30*random(),rest=0,held=0,late=0,look=0,news:News|undefined
  const point=(i:number)=>trail[clamp(i-first,0,trail.length-1)],end=()=>first+trail.length-1
  const chasing=()=>all.filter(c=>c.doing==='chase')

  function put(car:Patrol,x:number,z:number,angle:number,speed=0){
    const {v}=car
    v.pos.set(x,groundHeight(x,z),z);v.angle=angle;v.speed=speed
    v.slip=v.steer=v.vy=v.sink=v.ramp=v.skid=car.stuck=car.back=0;v.airborne=false;car.gate=undefined
  }
  const spot=new Vector3()
  function onLane(car:Patrol,lane:Lane,u:number,speed=limitAt(lane,u)){
    locate(lane,u+2,spot);const {x,z}=spot
    locate(lane,u-2,spot)
    car.lane=lane;car.u=u
    put(car,(x+spot.x)/2,(z+spot.z)/2,bearing(spot,{x,z}),speed)
  }
  /** A place on a lane that `fits`, some metres from the player and with them within half a kilometre on the way. */
  function onRoads(p:Place,near:number,most:number,fits:(at:Place)=>boolean){
    const found:{lane:Lane,u:number}[]=[]
    for(const lane of [...trips.map(t=>t.lane),loops.car]){
      const n=lane.x.length
      for(let k=0,i=Math.floor(random()*20);i<n-30;i+=20,k++){
        const at={x:lane.x[i],z:lane.z[i]},d=far(at,p)
        if(i<10||d<near||d>most)continue
        let on=false
        for(let j=i;j<Math.min(n-10,i+170+most/4)&&!on;j+=6)on=far({x:lane.x[j],z:lane.z[j]},p)<22
        if(on&&fits(at))found.push({lane,u:i*lane.length/n})
      }
    }
    return found[Math.floor(random()*found.length)]
  }
  function comeAbout(p:Place,{hides,cars}:About){
    const [car]=all,free=(at:Place)=>hides(at,p)&&!cars.some(c=>far(c.mesh.position,at)<40)
    const stand=spots.filter(([x,z])=>far({x,z},p)<1100&&free({x,z}))
    if(stand.length&&random()<.6){
      const [x,z,angle,out]=stand[Math.floor(random()*stand.length)]
      put(car,x,z,angle);car.lane=undefined;car.doing='standing'
      car.gate={x:x+out*Math.sin(angle),z:z-out*Math.cos(angle)}
    }else{
      const at=onRoads(p,300,1100,free)
      if(!at)return
      onLane(car,at.lane,at.u);car.doing='patrol'
    }
  }
  function pursue(car:Patrol,lane=false){
    car.doing='chase';car.seen=!lane;car.fast=0
    if(!lane)car.lane=undefined
    // Whoever comes the other way has not been here yet.
    let best=25
    car.at=end()
    for(let i=end();i>Math.max(first,end()-60);i--){const d=far(point(i),car.v.pos);if(d<best){best=d;car.at=i}}
  }
  /** Lets one more car join from where nobody sees it come: on a road towards the player, or else on their trail behind them. */
  function join(p:Place,{hides,cars}:About){
    const car=all.find(c=>c.doing!=='chase')
    if(!car)return
    const unseen=(at:Place)=>(!sees(p,at)||hides(at,p))&&!cars.some(c=>far(c.mesh.position,at)<25)
    if(car.doing!=='away'&&!hides(car.v.pos,p))return
    const at=onRoads(p,110,420,unseen)
    if(at){onLane(car,at.lane,at.u,18);pursue(car,true);return}
    for(let i=end()-40;i>first+3;i--){
      const q=point(i),d=far(q,p)
      if(d<110||d>420||!unseen(q))continue
      put(car,q.x,q.z,bearing(point(i-2),point(i+2)),18);pursue(car);car.at=i
      return
    }
  }
  /** They turn off their lamps, and drive on along the road if they stand on one. */
  function over(){
    for(const car of chasing()){
      const {x,z}=car.v.pos
      let best=14
      car.doing='standing';car.lane=undefined
      for(const lane of [...trips.map(t=>t.lane),loops.car])for(let i=2;i<lane.x.length-40;i++){
        const at={x:lane.x[i],z:lane.z[i]},d=far(at,{x,z})
        if(d<best&&Math.cos(bearing(at,{x:lane.x[i+1],z:lane.z[i+1]})-car.v.angle)>0){best=d;car.lane=lane;car.u=i*lane.length/lane.x.length;car.doing='patrol'}
      }
    }
    chase=undefined;rest=REST;held=0
  }
  function finish(how:News['end']){
    news={end:how,cars:chasing().length,kmh:Math.round(chase!.kmh),fine:chase!.over>0?fine(chase!.over):0}
    over()
    if(how==='caught')held=HELD
  }

  // Turns the wheel and works the pedals towards a place, as fast as `fast`.
  function drive(car:Patrol,dt:number,to:Place,fast:number){
    const {v}=car,speed=Math.abs(v.speed),away=far(v.pos,to),d=Math.max(4,Math.min(away,Math.max(9,speed))),off=wrap(bearing(v.pos,to)-(v.angle-v.slip*.5))
    // One that has come to a stop against something backs off with the wheel the other way.
    car.stuck=fast>3&&speed<.8?car.stuck+dt:Math.max(0,car.stuck-dt)
    if(car.stuck>1){car.stuck=0;car.back=1.2}
    if(!car.back&&Math.abs(off)>1.6&&away<14&&speed<3&&fast>1)car.back=1.4
    car.back=Math.max(0,car.back-dt)
    if(Math.abs(off)>.8)fast=Math.min(fast,7)
    const most=Math.max(.05,Math.min(speed*.217,1.9,22/Math.max(1,speed))),turn=Math.abs(off)>1.4?Math.sign(off):clamp(2*Math.max(speed,2)*Math.sin(off)/d/most,-1,1)
    const slow=v.speed>fast+(fast<1?.2:1.5),{crank}=felt
    car.brake=car.back||slow?.3:Math.max(0,car.brake-dt)
    if(!car.back&&fast<.3&&speed<1){v.speed=0;car.brake=.3}
    v.ride.step(v,dt,{...coast,gas:!car.back&&v.speed<fast-.4,brake:!!car.back||slow&&v.speed>.3,steer:car.back?-Math.sign(off):turn})
    // The easy handling notes the engine's speed for the player's dial.
    felt.crank=crank
    v.crash=undefined
  }
  /** The speed that what lies ahead leaves, and how far to pull over to pass it, in metres to the right. */
  function heed(car:Patrol,fast:number,{cars,crossing}:About,passing:boolean){
    const {v}=car,sin=Math.sin(v.angle),cos=Math.cos(v.angle),speed=Math.abs(v.speed)
    let aside=0
    const place=({x,z}:Place)=>{const dx=x-v.pos.x,dz=z-v.pos.z;return [dx*sin-dz*cos,dx*cos+dz*sin] as const}
    for(const other of cars){
      const [on,off]=place(other.mesh.position)
      if(on<0||on>speed*2+14||Math.abs(off)>3)continue
      const lead=other.speed*Math.cos(other.angle-v.angle)
      if(!passing){fast=Math.min(fast,follow(Math.max(0,on-car.half-other.half-2),Math.max(0,lead)));continue}
      aside=off>.6?off-3:off<-1.2?off+3:off-3
      if(on<9+other.half)fast=Math.min(fast,Math.max(5,lead+5))
    }
    if(passing){
      const [on,off]=place(van)
      if(on>-van.half&&on<speed*2+14&&Math.abs(off)<3.4)aside=3*(off>0?off-3.4:off+3.4)
    }
    for(const at of crossing){
      const [on,off]=place(at)
      if(on>0&&Math.abs(off)<2)fast=Math.min(fast,follow(Math.max(0,on-car.half-2),0))
    }
    for(const at of stops){
      const [on,off]=place(at)
      if(on>at.clear-3&&Math.abs(off)<5)fast=Math.min(fast,follow(Math.max(0,on-car.half-at.clear),0))
    }
    return {fast,aside}
  }
  // Along its lane. Far from the player it glides, which costs next to nothing.
  function cruise(car:Patrol,dt:number,p:Place,about:About,hurry=1){
    const {v}=car,lane=car.lane!,{length,closed}=lane
    if(!closed&&car.u>length-70){car.doing='standing';return}
    const {fast}=heed(car,Math.min(TOP,limitAt(lane,car.u)*hurry),about,hurry>1)
    if(far(v.pos,p)>150&&hurry===1){
      const speed=damp(v.speed,fast,1.5,dt)
      onLane(car,lane,car.u+speed*dt,speed)
      return
    }
    const on=ahead(lane,Math.max(0,car.u-4),v.pos.x,v.pos.z,9,40)
    if(on!==undefined)car.u=Math.max(0,car.u-4)+on
    locate(lane,car.u+clamp(v.speed*.6,6,20),spot)
    if(far(spot,v.pos)>45){car.doing='standing';return}
    drive(car,dt,spot,fast)
  }
  // After the player: along their trail, and beside them once there.
  function hunt(car:Patrol,dt:number,about:About,tick:boolean){
    const {v}=car,p=player.pos,d=far(v.pos,p)
    if(car.lane){
      if(car.seen||d<45)pursue(car)
      else if(chase!.time-late>30&&about.hides(v.pos,p)){car.doing='away';return}
      else{cruise(car,dt,p,about,1.5);if(car.doing!=='chase'){car.doing='chase';car.lane=undefined};return}
    }
    if(car.gate){
      if(far(v.pos,car.gate)<5||car.back)car.gate=undefined
      else{drive(car,dt,car.gate,heed(car,9,about,true).fast);return}
    }
    // The furthest point of the trail it has got to, however the player has turned round since.
    for(let i=Math.min(end(),car.at+14);i>car.at;i--)if(far(point(i),v.pos)<9){car.at=i;break}
    if(tick){
      const lost=far(point(car.at),v.pos)
      let best=lost>14?lost:9
      for(let i=end();i>car.at;i--){const at=far(point(i),v.pos);if(at<best){car.at=i;if(lost<=14)break;best=at}}
      // How fast the bends ahead can be taken, with room to brake.
      car.fast=TOP
      for(let i=1;i<Math.min(45,end()-car.at);i++){
        const [a,b,c]=[i-3,i,i+3].map(k=>point(car.at+k)),turn=a===b||b===c?0:Math.abs(wrap(bearing(b,c)-bearing(a,b)))/(3*STEP)
        car.fast=Math.min(car.fast,Math.sqrt(Math.max(36,GRIP/Math.max(turn,1e-3))+2*BRAKE*Math.max(0,i*STEP-6)))
      }
    }
    const speed=Math.abs(player.speed),sin=Math.sin(player.angle),cos=Math.cos(player.angle),dx=v.pos.x-p.x,dz=v.pos.z-p.z,on=dx*sin-dz*cos,off=dx*cos+dz*sin
    let to:Place=point(car.at+Math.ceil(clamp(v.speed*.55,6,22)/STEP)),fast=car.fast
    if(car.at>=end()-1)to=p
    if(d<26&&car.seen&&(end()-car.at)*STEP<45){
      // One comes past to the front and the other stays by the tail. Now and then they lean on whoever will not stop.
      const lead=chasing().indexOf(car)===0,side=Math.abs(off)>.8?Math.sign(off):car.n?1:-1,lean=speed>5&&(chase!.time+car.n*2)%5<1.3
      const wide=lean?1.3:2.6,before=lead?speed<4?2.4:3.4:-3.2
      const beside={x:p.x+sin*before+cos*side*wide,z:p.z-cos*before+sin*side*wide},gap=before-on
      fast=Math.min(TOP,Math.max(0,player.speed+clamp(gap*.9,-5,9)))
      if(speed<4)fast=Math.min(car.fast,Math.max(0,far(beside,v.pos)-.8)*1.1)
      if(cover(beside.x,beside.z,v.pos.y)==='road'&&!blocked(beside.x,beside.z,player.angle,v,v.pos.y)){
        const further=speed<4?0:clamp(speed*.5,4,14)
        to={x:beside.x+sin*further,z:beside.z-cos*further}
      }else if(on<0)fast=Math.min(fast,Math.max(0,player.speed+(d-6)*.8))
    }
    // It meets nobody head on: it slows down on its own side of the road, and turns round once they have passed.
    if(d<150&&Math.cos(v.angle-player.angle)<-.3&&dx*Math.sin(v.angle)-dz*Math.cos(v.angle)<0&&speed>3){
      to={x:p.x-cos*3.4,z:p.z-sin*3.4};fast=Math.min(fast,Math.max(8,(d-30)*.3))
    }
    const ways=heed(car,fast,about,true)
    if(ways.aside&&d>12)to={x:to.x+Math.cos(v.angle)*ways.aside,z:to.z+Math.sin(v.angle)*ways.aside}
    drive(car,dt,to,ways.fast)
  }

  // Two bodies push each other apart, by their weight. The player's car may get a dent from it, but nothing breaks.
  const FORCE=1700
  function meet(car:Patrol){
    const {v}=car,p=player.pos
    if(far(v.pos,p)>12||p.y-v.pos.y>car.height||v.pos.y-p.y>player.ride.height)return
    const hit=contact(player,car)
    if(!hit)return
    const {nx,nz,depth}=hit,mass=player.ride.pro?.mass??(player.ride.voice==='tractor'?4000:350),share=mass/(mass+FORCE)
    const shift=(who:Vehicle,by:number)=>{
      const x=who.pos.x+nx*by,z=who.pos.z+nz*by
      if(blocked(x,z,who.angle,who,who.pos.y))return false
      who.pos.x=x;who.pos.z=z
      return true
    }
    if(!shift(player,(depth+.01)*(1-share)))shift(v,-depth-.01)
    else if(!shift(v,-(depth+.01)*share))shift(player,(depth+.01)*share)
    const [a,b]=velocity(player),[c,d]=velocity(v),closing=(c-a)*nx+(d-b)*nz
    if(closing<=0)return
    const mine=Math.min(5,1.1*closing*(1-share)),lost=Math.min(4,mine)
    if(lost>1)crashed(player,{...struck(player,car),dx:nx,dz:nz,lost,tall:car.height,pole:false})
    push(player,nx*mine,nz*mine);push(v,-nx*1.1*closing*share,-nz*1.1*closing*share)
  }
  // Off the traffic and each other, at the price of the speed that took.
  function bump(car:Patrol,others:readonly Met[]){
    const {v}=car
    for(const other of others){
      const q=other.mesh.position
      if(far(v.pos,q)>9||Math.abs(q.y-v.pos.y)>2)continue
      const hit=contact(v,other)
      if(!hit)continue
      const x=v.pos.x+hit.nx*(hit.depth+.02),z=v.pos.z+hit.nz*(hit.depth+.02)
      if(!blocked(x,z,v.angle,v,v.pos.y)){v.pos.x=x;v.pos.z=z}
      const [a,b]=velocity(v),into=a*hit.nx+b*hit.nz
      if(into<0)push(v,-into*hit.nx,-into*hit.nz)
    }
  }

  return {
    /** Both cars, for the model. */
    all,
    /** The cars that are about, for whoever draws them or has to look out. */
    get cars():readonly Patrol[]{return all.filter(c=>c.doing!=='away')},
    /** Those after the player now. */
    get chasing():readonly Patrol[]{return chase?chasing():[]},
    /** How the last chase ended. Whoever reads it takes it. */
    news(){const now=news;news=undefined;return now},
    /** Whether they are holding the player for a moment. */
    get held(){return held>0},
    set on(value:boolean){on=value},
    /** Sends so many cars after the player from out of sight, whatever else is `off`, until they get away, are caught or `stop` is called. */
    start(cars=1){
      chase={time:0,unseen:0,stood:0,kmh:Math.abs(player.speed)*3.6,over:0,forced:cars};news=undefined;held=rest=0;late=-1
    },
    /** Ends a chase without a word. */
    stop(){if(chase)over()},
    step(dt:number,about:About){
      const p=player.pos
      if(!last||far(p,last)>30){
        // They come from somewhere else.
        if(last&&chase&&!chase.forced)over()
        trail.length=0;first=0;last={x:p.x,z:p.z};trail.push(last)
        for(const car of all)if(car.doing==='chase')car.at=0
      }else if(far(p,last)>STEP){
        trail.push(last={x:p.x,z:p.z})
        if(trail.length>KEEP){trail.shift();first++}
      }
      if(held>0){held-=dt;player.speed=player.slip=0}
      const off=!chase?.forced&&(about.off||!on||!!player.ride.flies||onFell(p.x,p.z)),[car]=all
      if(off){
        if(chase)over()
        // It goes once nobody looks.
        for(const c of all)if(c.doing!=='away'&&about.hides(c.v.pos,p))c.doing='away'
      }
      rest=Math.max(0,rest-dt)
      const tick=(look-=dt)<0
      if(tick){
        look=.2
        for(const c of all)if(c.doing!=='away'){
          c.seen=sees(c.v.pos,p)
          const d=far(c.v.pos,p)
          if(c.doing!=='chase'&&(d>1150||(c.n||rest)&&d>250&&about.hides(c.v.pos,p))){c.doing='away';if(!c.n)wait=50+100*random()}
        }
        if(!off&&!chase){
          if(car.doing==='away'){if((wait-=.2)<0){wait=3;comeAbout(p,about)}}
          const kmh=Math.abs(player.speed)*3.6,over=kmh-limitOn(player.road?.street.name??'',p)
          const eyes=all.filter(c=>c.doing!=='away'&&c.seen)
          if(over>OVER&&!rest&&eyes.length&&player.road!.distance<12){
            chase={time:0,unseen:0,stood:0,kmh,over,forced:0}
            late=0
            for(const c of eyes)pursue(c)
          }
        }
      }
      if(chase){
        chase.time+=dt
        const after=chasing(),seen=after.some(c=>c.seen)
        if(seen){
          const kmh=Math.abs(player.speed)*3.6,over=kmh-limitOn(player.road?.street.name??'',p)
          if(over>chase.over){chase.over=over;chase.kmh=kmh}
        }
        const wanted=chase.forced||(chase.time>SECOND?2:1)
        if(tick&&after.length<wanted&&(chase.forced||seen)&&chase.time-late>(chase.forced?0:3)){late=chase.time;join(p,about)}
        chase.unseen=seen||!after.length||after.every(c=>c.lane)?0:chase.unseen+dt
        chase.stood=Math.abs(player.speed)<1&&after.some(c=>Math.abs(c.v.speed)<2&&far(c.v.pos,p)<9)?chase.stood+dt:0
        if(chase.stood>CAUGHT)finish('caught')
        else if(chase.unseen>AWAY)finish('away')
      }
      for(const c of all){
        if(c.doing==='away')continue
        if(c.doing==='chase')hunt(c,dt,about,tick)
        else if(c.doing==='patrol'&&held<=0)cruise(c,dt,p,{...about,cars:[...about.cars,{mesh:{position:p},half:player.ride.box.nose,width:player.ride.box.w,angle:player.angle,speed:player.speed}]})
        else if(c.v.speed)drive(c,dt,{x:c.v.pos.x+10*Math.sin(c.v.angle),z:c.v.pos.z-10*Math.cos(c.v.angle)},0)
        bump(c,[...about.cars,...all.filter(o=>o!==c&&o.doing!=='away')])
        if(!about.off||chase)meet(c)
      }
    },
  }
}
export type Police=ReturnType<typeof createPolice>
