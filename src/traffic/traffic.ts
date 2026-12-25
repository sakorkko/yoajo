import * as T from 'three/webgpu'
import {exp,float,instancedDynamicBufferAttribute,length,mix,sin,smoothstep,time,uv,vec3} from 'three/tsl'
import {busWipers} from '../rides/bus.js'
import {ahead,limitAt,locate,loops,stops,trips,type Lane} from './network.js'
import {paint,ring} from '../render/stage.js'
import {blocked} from '../map/surfaces.js'
import {models} from '../render/models.js'
import {night} from '../weather/daytime.js'
import {lampsAt} from '../render/lights.js'
import {winter} from '../weather/season.js'
import {filming} from '../weather/timelapse.js'
import {level} from '../sound/volume.js'
import {Beat,createWipers,glassOf,need,screens} from '../rides/wipers.js'
import type * as driving from '../rides/driving.js'
import {crashed} from '../rides/moving.js'

export type VehicleKind='car'|'bus'|'plough'
export function trafficRoster(cold=winter):VehicleKind[]{
  return Array.from({length:12},(_,i)=>i===2?'bus':i===8&&cold?'plough':'car')
}

/** How far off a vehicle outside the town may appear, further than its lamps show; and where it is let go. */
export const SIGHT=900,GONE=1150
type Spec={parts:typeof models['parked-car'],half:number,width:number,height:number,
  // The right-hand lamps: how far out and how high.
  head?:readonly number[],tail:readonly number[]}
type Body=Spec&{mesh:T.Object3D,angle:number}
/** What else has lamps that glow like the traffic's: where they are from the middle of `mesh`, and `brake` over 0 while it brakes. */
export type Guest=Pick<Body,'mesh'|'angle'|'half'|'head'|'tail'>&{brake:number}
interface Car extends Body{
  bus:boolean,plough:boolean
  // What it pulls, and how far behind the car's middle that one's is.
  trailer?:Body&{back:number}
  rear:T.Mesh[],lane:Lane,u:number,speed:number,wait:number,brake:number
  // How fast it goes, as a share of what the lane allows.
  pace:number
  // The trip whose vehicle this is now, unless it drives the town's loop.
  trip?:Trip
}
const spec=(name:keyof typeof lampsAt&keyof typeof models,half:number,width:number,height:number):Spec=>({parts:models[name],half,width,height,head:lampsAt[name].head,tail:lampsAt[name].tail})
const fleet=[
  spec('parked-car',1.99,.84,1.55),spec('car-estate',2.36,.92,1.55),spec('car-saloon',2.27,.87,1.55),
  spec('car-suv',2.29,.95,1.55),spec('car-van',2.45,.97,1.55),spec('car-pickup',2.72,.95,1.55),
]
const ploughSpec:Spec={parts:models.snowplough,half:4.45,width:1.3,height:1.55,head:[.98,.89],tail:[1,.83]}
const lorry:Spec={parts:models['timber-lorry'],half:4.62,width:1.27,height:3.5,head:[.98,.88],tail:[1,.82]}
const trailer:Spec={parts:models['timber-trailer'],half:5.9,width:1.27,height:3.5,tail:[1,.82]}
const coachSpec:Spec={parts:[],half:6,width:1.31,height:3.5,head:[.88,.94],tail:[.88,.94]}
const paints=[0x8e2b2b,0xd3d7db,0x263c57,0x384b40,0xc1c6cb,0x22262c,0xe6e8ea,0x495562,0x5a3032,0x858d95,0xd8dce0]
const vanPaints=[0xe8eaec,0xc8cdd2]

// The trips' timetable: every vehicle on them moves all the time in here, and only those near the player are given a body.
type Trip={lane:Lane,at:number,seed:number,lorry:boolean,car?:Car}
const CRUISE=22
const timetable=trips.flatMap(({gap,lorries,lane},i)=>{
  const n=Math.max(1,Math.round(lane.length/gap))
  return Array.from({length:n},(_,k):Trip=>{
    const seed=T.MathUtils.euclideanModulo(Math.sin(i*127.1+k*311.7)*43758.5453,1)
    return {lane,at:(k+seed*.8)*lane.length/n,seed,lorry:lorries&&(k+i)%4===1}
  })
})

/** The amber lamp of whatever clears the roads. */
export function beaconMaterial(){
  const m=new T.MeshBasicNodeMaterial()
  const slow=smoothstep(float(.2),float(.55),sin(time.mul(6.2)))
  const doubleFlash=smoothstep(float(.55),float(.85),sin(time.mul(12.4).add(.9)))
  const flash=slow.max(doubleFlash)
  m.colorNode=mix(vec3(.28,.09,.01),vec3(1.65,.70,.05),flash)
  return m
}

// Who is tailed: in every season nothing but plain cars drives ahead of it for the next four, and the slow plough right
// behind. It starts so many metres short of the player, a countdown's way at the hurried pace.
const TAILED=9,SHORT=45,HURRY=1.4

const front=new T.Vector3(),behind=new T.Vector3()
// Stands a body on its lane, held by its axles, which are half its half length from the middle.
function stand(body:Body,lane:Lane,u:number){
  const axle=body.half*.6
  locate(lane,u+axle,front);locate(lane,u-axle,behind)
  const dx=front.x-behind.x,dz=front.z-behind.z
  body.angle=Math.atan2(dx,-dz)
  body.mesh.position.addVectors(front,behind).multiplyScalar(.5)
  body.mesh.rotation.set(Math.atan2(front.y-behind.y,Math.hypot(dx,dz)),-body.angle,0,'YXZ')
}
function put(car:Car){
  stand(car,car.lane,car.u)
  if(car.trailer)stand(car.trailer,car.lane,car.u-car.trailer.back)
}
const bodies=(car:Car):Body[]=>car.trailer?[car,car.trailer]:[car]
const tailOf=(car:Car)=>car.trailer?car.trailer.back+car.trailer.half:car.half

/** Tests both vehicles' longitudinal and lateral axes, retaining the shortest exit. */
export function contact<Met extends Pick<Body,'half'|'width'|'angle'>&{mesh:{position:{x:number,z:number}}}>(v:Pick<driving.Vehicle,'pos'|'angle'|'ride'>,car:Met){
  // The box's centre lies behind the origin when the tail is longer than the nose.
  const p=car.mesh.position,{w,nose,tail}=v.ride.box,l=(nose+tail)/2,back=(tail-nose)/2
  const dx=v.pos.x-Math.sin(v.angle)*back-p.x,dz=v.pos.z+Math.cos(v.angle)*back-p.z
  if(dx*dx+dz*dz>(car.half+car.width+w+l)**2)return
  let depth=Infinity,nx!:number,nz!:number
  for(const a of [car.angle,car.angle+Math.PI/2,v.angle,v.angle+Math.PI/2]){
    const x=Math.cos(a),z=Math.sin(a),d=x*dx+z*dz
    const overlap=car.width*Math.abs(Math.cos(a-car.angle))+car.half*Math.abs(Math.sin(a-car.angle))+
      w*Math.abs(Math.cos(a-v.angle))+l*Math.abs(Math.sin(a-v.angle))-Math.abs(d)
    if(overlap<=0)return
    if(overlap<depth){
      depth=overlap
      nx=d<0?-x:x;nz=d<0?-z:z
    }
  }
  return {nx,nz,depth,body:car}
}

/** Where a crash dents a vehicle that has run into `car`: the middle of that part of its outline which is inside it, not the middle of the car. */
export function struck({pos,angle,ride:{box:{w,nose,tail}}}:Pick<driving.Vehicle,'pos'|'angle'|'ride'>,car:Pick<Body,'half'|'width'|'angle'>&{mesh:{position:{x:number,z:number}}}){
  const p=car.mesh.position,cos=Math.cos(angle),sin=Math.sin(angle),c=Math.cos(car.angle),s=Math.sin(car.angle)
  let x=0,z=0,n=0
  for(let i=0;i<=20;i++){
    const across=(i/10-1)*w,back=i/20*(nose+tail)-nose
    for(const [r,b] of [[across,-nose],[across,tail],[-w,back],[w,back]]){
      const u=pos.x+r*cos-b*sin,v=pos.z+r*sin+b*cos,dx=u-p.x,dz=v-p.z
      if(Math.abs(dx*c+dz*s)<=car.width&&Math.abs(dz*c-dx*s)<=car.half){x+=u;z+=v;n++}
    }
  }
  return n?{x:x/n,z:z/n}:{x:p.x,z:p.z}
}

// The speed that leaves room to stop or to fall in behind something `room` metres off that moves `lead` m/s the same way.
export const follow=(room:number,lead:number)=>{
  const spare=room-1.1*lead
  return spare<0?Math.max(0,room/1.1):Math.sqrt(lead*lead+5.6*spare)
}
const near=(a:{x:number,z:number},b:{x:number,z:number},d:number)=>(a.x-b.x)**2+(a.z-b.z)**2<d*d

// Every lamp of the traffic as a glow, one draw for all. One far off keeps the size of a point of light, long after the
// car itself has gone in the dark, and is drawn as far away as the camera sees, behind all that stands nearer.
function glows(scene:T.Scene,shown:()=>readonly (Guest&{trailer?:Guest|Body})[],seen:(camera:T.Camera)=>void){
  const most=80,at=new T.InstancedBufferAttribute(new Float32Array(most*4),4),tint=new T.InstancedBufferAttribute(new Float32Array(most*3),3)
  const material=new T.SpriteNodeMaterial({transparent:true,depthWrite:false,blending:T.AdditiveBlending,fog:false})
  const place=instancedDynamicBufferAttribute<'vec4'>(at,'vec4'),out=length(uv().sub(.5)),rim=out.mul(-2).add(1).max(0)
  material.positionNode=place.xyz;material.scaleNode=place.w
  material.colorNode=instancedDynamicBufferAttribute<'vec3'>(tint,'vec3').mul(exp(out.mul(-6)).mul(.22).add(exp(out.mul(-45)).mul(3)).mul(rim).mul(rim)).mul(night.mul(.8).add(.2))
  // Lit by day too, only fainter.
  material.userData.fades=true
  const sprite=new T.Sprite(material),eye=new T.Vector3(),way=new T.Vector3(),p=new T.Vector3()
  sprite.frustumCulled=false
  sprite.onBeforeRender=(_renderer,_scene,camera)=>{
    seen(camera)
    const thick=(scene.fog as T.FogExp2|null)?.density??0,edge=(camera as T.PerspectiveCamera).far*.93
    camera.getWorldPosition(eye);camera.getWorldDirection(way)
    let n=0
    for(const car of shown())for(const {mesh,angle,half,head,tail} of car.trailer?[car,car.trailer]:[car]){
      const {x,y,z}=mesh.position,d=mesh.position.distanceTo(eye)
      if(d>SIGHT)continue
      const facing=((eye.x-x)*Math.sin(angle)-(eye.z-z)*Math.cos(angle))/d,lamp=facing>0?head:tail
      if(!lamp?.length)continue
      // Nobody sees a headlight from behind it, such as over the bonnet.
      if(facing>0&&facing*d<half)continue
      const end=-(lamp[2]??(facing>0?-half:half)),haze=Math.exp(-((thick*d*.42)**2))*T.MathUtils.smoothstep(SIGHT-d,0,250)
      const bright=haze*(facing>0?.15+3.2*T.MathUtils.smoothstep(facing,.4,.998):(car.brake>0?1.9:.9)*T.MathUtils.smoothstep(-facing,.05,.6))
      for(const side of [-1,1]){
        if(n===most)break
        p.set(x+Math.sin(angle)*end+Math.cos(angle)*side*lamp[0],y+lamp[1],z-Math.cos(angle)*end+Math.sin(angle)*side*lamp[0]).sub(eye)
        // Towards the camera, so that the bodywork round the lamp does not cut into its glow.
        const depth=p.dot(way),size=Math.max(1.6,d*(facing>0?.05:.03)),nearer=Math.min(1-.6/p.length(),depth>edge?edge/depth:1)
        p.multiplyScalar(nearer).add(eye)
        at.setXYZW(n,p.x,p.y,p.z,size*nearer)
        if(facing>0)tint.setXYZ(n++,bright,bright*.95,bright*.86);else tint.setXYZ(n++,bright,bright*.03,bright*.05)
      }
    }
    sprite.count=Math.max(1,n)
    if(!n)at.setXYZW(0,0,-1e4,0,0)
    at.needsUpdate=tint.needsUpdate=true
  }
  scene.add(sprite)
}

export function traffic(scene:T.Scene,coaches:T.Group[]){
  const beams=paint(128,256,c=>{
    const g=c.createRadialGradient(64,185,0,64,185,63)
    g.addColorStop(0,'#c7e4ff');g.addColorStop(1,'#789bff00')
    c.save();c.scale(1,2.4);c.translate(0,-120);c.fillStyle=g;c.fillRect(0,120,128,110);c.restore()
    // It fades out towards the bumper too, where the picture ends.
    const near=c.createLinearGradient(0,170,0,250)
    near.addColorStop(0,'#000');near.addColorStop(1,'#0000')
    c.globalCompositeOperation='destination-in';c.fillStyle=near;c.fillRect(0,0,128,256)
  })
  const pool=new T.MeshBasicMaterial({map:beams,transparent:true,opacity:.38,depthWrite:false,blending:T.AdditiveBlending})
  const head=new T.MeshBasicMaterial({color:0xe6faff}),lit=new T.MeshBasicMaterial({color:0xf01025}),braking=new T.MeshBasicMaterial({color:0xff7350})
  const lens=new T.BoxGeometry(1,1,.045),beam=new T.PlaneGeometry(5,10).rotateX(-Math.PI/2)
  const roundLamp=new T.CircleGeometry(.117,24).rotateY(Math.PI)
  const swaps:Record<string,T.Material>={headglow:head,tailglow:lit,beacon:beaconMaterial()},coats=new Map<number,T.Material>()
  // Each model's wipers are shared by all its vehicles, and all go to one beat. They are laid when one of them is drawn.
  const beat=new Beat(),wipers=new Map((['parked-car','car-estate','car-saloon','car-suv','car-van','car-pickup','snowplough','timber-lorry'] as const).map(name=>[models[name],createWipers(screens[name],glassOf(models[name]))]))
  // A vehicle of the models' parts, in a colour that all vehicles painted in it share.
  function assemble({parts,half,head}:Spec,color:number,reach=1){
    const group=new T.Group()
    for(const {geometry,material} of parts){
      if(material.name==='wiper')continue
      if(material.name==='paint'&&!coats.has(color))coats.set(color,Object.assign(material.clone(),{color:new T.Color(color)}))
      group.add(new T.Mesh(geometry,swaps[material.name]??(material.name==='paint'?coats.get(color)!:material)))
    }
    const wiper=wipers.get(parts)
    if(wiper){
      const blades=wiper.mesh.clone()
      blades.onBeforeRender=()=>wiper.lay(beat.across)
      group.add(blades)
    }
    if(head)addBeam(group,half,reach)
    return group
  }
  // The light on the road ahead: `reach` times as long as in the town, and tilted up a little to clear the bumps.
  function addBeam(target:T.Object3D,half:number,reach=1){
    const glow=new T.Mesh(beam,pool)
    glow.scale.set(1+.3*(reach-1),1,reach);glow.rotation.x=.004*(reach-1)
    glow.position.set(0,.075+.02*(reach-1),-half-4.54*reach);target.add(glow)
    return glow
  }
  function coach(){
    const group=coaches[0].clone()
    for(const side of [-1,1])for(const front of [true,false]){
      const lamp=new T.Mesh(front?roundLamp:lens,front?head:lit)
      if(!front)lamp.scale.set(.24,.208,1.1)
      lamp.position.set(side*.88,.94,(front?-1:1)*6.01)
      group.add(lamp)
    }
    addBeam(group,6)
    return group
  }
  function make(spec:Spec,mesh:T.Object3D,lane:Lane,u:number,own:Partial<Car>={}):Car{
    const car:Car={...spec,mesh,bus:false,plough:false,angle:0,rear:[],lane,u,speed:0,wait:0,brake:0,pace:1,...own}
    for(const {mesh} of bodies(car)){
      mesh.traverse(o=>{if(o instanceof T.Mesh&&o.material===lit)car.rear.push(o)})
      scene.add(mesh)
    }
    return car
  }
  // The vehicles of others who play online, whose lamps glow like the traffic's.
  const guests:Guest[]=[]
  let made=0
  const nextCar=():[Spec,number]=>{
    const spec=fleet[made%fleet.length],color=spec.parts===models['car-van']?vanPaints[Math.floor(made/fleet.length)%vanPaints.length]:paints[made%paints.length]
    made++
    return [spec,color]
  }
  const ploughBody=assemble(ploughSpec,0xdce0e4)
  let ploughCar!:Spec,carBody!:T.Group
  const town=trafficRoster(true).map((kind,i,{length})=>{
    const u=(lane:Lane)=>40+i*lane.length/length
    if(kind==='bus')return make(coachSpec,coach(),loops.wide,u(loops.wide),{bus:true})
    const [spec,color]=nextCar(),mesh=assemble(spec,color)
    if(kind==='car')return make(spec,mesh,loops.car,u(loops.car))
    // This one is a plough in winter.
    ploughCar=spec;carBody=mesh
    return make(ploughSpec,new T.Group().add(mesh,ploughBody),loops.wide,u(loops.wide),{plough:true})
  })
  const plough=town.find(c=>c.plough)!
  // While the player looks on as the season turns, the plough drives on until it is out of sight.
  let patient=false
  function syncSeason(focus?:{x:number,z:number}){
    if(ploughBody.visible===winter&&carBody.visible!==winter)return
    patient||=filming()
    if(patient&&!(focus&&hides(plough.mesh.position,focus)))return
    patient=false
    Object.assign(plough,winter?ploughSpec:ploughCar)
    plough.plough=winter;plough.pace=winter?.8:1
    ploughBody.visible=winter
    carBody.visible=!winter
    put(plough)
  }
  for(const car of town){put(car);car.speed=limitAt(car.lane,car.u)*car.pace}
  syncSeason()
  // Those that drive the trips, while they are near the player.
  const away=[...Array.from({length:9},()=>{const [spec,color]=nextCar();return make(spec,assemble(spec,color,3),trips[0].lane,0)}),
    ...[0x263c57,0x8e2b2b].map(color=>make(lorry,assemble(lorry,color,3),trips[0].lane,0,{pace:.82,trailer:{...trailer,mesh:assemble(trailer,color),angle:0,back:12.9}}))]
  function show(car:Car,on:boolean){for(const {mesh} of bodies(car))mesh.visible=on}
  for(const car of away)show(car,false)
  let out:Car[]=[],all:readonly Car[]=town
  // A driver who is hit shouts, but not again until the last shout is well over.
  const shout=new Audio('./perkele.mp3')
  let remaining=0,on=true
  // The car that the player tails, whether they have touched it, and how much faster the loop drives meanwhile.
  let tailed:Car|undefined,touched=false,hurry=1
  const mark=new T.Mesh(new T.ConeGeometry(.42,.8,4).rotateX(Math.PI),new T.MeshBasicMaterial({color:0xffa21f,fog:false}))
  mark.visible=false
  scene.add(mark)
  let kickX=0,kickZ=0,spin=0
  function reset(){
    remaining=0
    shout.pause()
    kickX=kickZ=spin=0
  }

  // Where the player was at the last step, and what the camera last looked at.
  let last:{x:number,z:number}|undefined,due=0
  let eye:T.Vector3|undefined
  const look=new T.Vector3()
  glows(scene,()=>on?[...all,...guests]:guests,camera=>{camera.getWorldPosition(eye??=new T.Vector3());camera.getWorldDirection(look)})
  const hides=(p:{x:number,z:number},focus:{x:number,z:number})=>!near(p,focus,SIGHT)||
    !!eye&&!near(p,eye,180)&&(p.x-eye.x)*look.x+(p.z-eye.z)*look.z<-60
  const spot=new T.Vector3()
  // Lets go of who is far away or stands at the end of its road, and gives the timetable's vehicles near by a body, out of
  // sight. `anywhere` fills the roads at once, when the player has just come from somewhere else.
  function dispatch(focus:{x:number,z:number},others:readonly {pos:{x:number,z:number}}[],anywhere:boolean){
    for(const car of out)if(anywhere||bodies(car).every(({mesh:{position:p}})=>!near(p,focus,GONE)||car.u>car.lane.length-60&&hides(p,focus))){
      car.trip!.car=undefined;car.trip=undefined;show(car,false)
    }
    out=out.filter(c=>c.trip)
    for(const trip of timetable){
      const {lane,at,seed,lorry,car:busy}=trip
      if(busy||at<30||at>lane.length-80)continue
      const n=Math.floor(at/lane.length*lane.x.length),rough={x:lane.x[n],z:lane.z[n]}
      if(!near(rough,focus,GONE-50))continue
      locate(lane,at,spot)
      if(anywhere?near(spot,focus,120):!hides(spot,focus))continue
      if(all.some(c=>near(c.mesh.position,spot,60))||others.some(o=>near(o.pos,spot,60))||[...stops].some(at=>near(at,spot,40)))continue
      const free=away.filter(c=>!c.trip&&!!c.trailer===lorry),car=free[Math.floor(seed*free.length)]
      if(!car)continue
      car.trip=trip;trip.car=car
      car.lane=lane;car.u=at;car.wait=car.brake=0
      if(!lorry)car.pace=.84+.2*seed
      car.speed=limitAt(lane,at)*car.pace
      put(car)
      out.push(car)
      all=[...town,...out]
    }
    all=[...town,...out]
  }
  // Whether someone comes so near a junction that a turn there must wait. Two who both turn go in order of their places in the list.
  function busy(car:Car,{u,x,z}:Lane['gives'][number],v:driving.Vehicle){
    const comes=(p:{x:number,z:number},angle:number,speed:number,long:number)=>{
      const dx=x-p.x,dz=z-p.z,d=Math.hypot(dx,dz),toward=dx*Math.sin(angle)-dz*Math.cos(angle)
      return speed>.6&&d<18+speed*4.5&&(toward>-long-12)
    }
    if(comes(v.pos,v.angle-v.slip,v.speed,2)&&Math.cos(v.angle-car.angle)<.7)return true
    return all.some((c,i)=>{
      if(c===car||!comes(c.mesh.position,c.angle,c.speed,tailOf(c)))return false
      if(c.lane===car.lane)return c.u>car.u&&c.u-tailOf(c)<u+16
      // Another one behind on the same approach.
      if(Math.cos(c.angle-car.angle)>.7&&(c.mesh.position.x-car.mesh.position.x)*Math.sin(car.angle)-(c.mesh.position.z-car.mesh.position.z)*Math.cos(car.angle)<0)return false
      const his=c.lane.gives.find(g=>near(g,{x,z},25)&&g.u>c.u+c.half-1)
      return !his||i<all.indexOf(car)
    })
  }

  return {
    shout,addBeam,guests,
    /** Whether nobody who looks from the camera, near `focus`, would see something come or go at a place. */
    hides,
    reset,
    roster():VehicleKind[]{syncSeason();return town.map(c=>c.bus?'bus':c.plough?'plough':'car')},
    plough(){syncSeason();const {mesh:{position:{x,y,z}},angle,half,width}=plough;return {x,y,z,angle,half,width,active:on&&winter&&plough.plough}},
    // The cars on the road, for those who cross it.
    get cars():readonly Car[]{return on?all:[]},
    // Switched off, the cars are hidden and neither move nor collide.
    toggle(value:boolean){
      on=value;reset()
      last=undefined
      for(const car of all)show(car,on)
      mark.visible&&=on
    },
    /**
     * Lays the town's loop out anew, evenly, so that one plain car comes to (x, z), a place beside the loop, in some three
     * seconds with an open road ahead, and lets the whole loop hurry until `end`.
     */
    tail(x:number,z:number){
      const {x:xs,z:zs}=loops.car,off=(i:number)=>(xs[i]-x)**2+(zs[i]-z)**2
      const at=xs.reduce((best,_,i)=>off(i)<off(best)?i:best,0)/xs.length-SHORT/loops.car.length
      const car=tailed=town[TAILED]
      touched=false;hurry=HURRY
      for(const [i,c] of town.entries()){
        c.u=T.MathUtils.euclideanModulo(at+(i-TAILED)/town.length,1)*c.lane.length
        c.speed=limitAt(c.lane,c.u)*c.pace*hurry;c.wait=c.brake=0
        put(c)
      }
      return {car,touched:()=>touched,end(){tailed=undefined;hurry=1}}
    },
    step(dt:number,v:driving.Vehicle,nearest:typeof driving.nearest,foot?:{x:number,y:number,z:number},crossing:readonly {x:number,y?:number,z:number}[]=[],strays:readonly (Pick<driving.Vehicle,'pos'|'ride'>&{speed?:number,angle?:number})[]=[]){
      if(!on)return
      syncSeason(foot??v.pos)
      if(beat.tick(dt,need()))busWipers.lay(beat.across)
      remaining=Math.max(0,remaining-dt)
      const p=v.pos,{room,knock}=v.ride,focus=foot??p,parked=[v,...strays]
      for(const trip of timetable)trip.at=(trip.at+CRUISE*dt)%trip.lane.length
      const jumped=!last||!near(last,focus,60)
      last={x:focus.x,z:focus.z}
      if(jumped||(due-=dt)<0){due=.25;dispatch(focus,parked,jumped)}
      if(Math.abs(kickX)+Math.abs(kickZ)>.05){
        const x=p.x+kickX*dt,z=p.z+kickZ*dt
        const angle=v.angle+spin*dt
        if(!blocked(x,z,angle,v,p.y)){
          p.x=x;p.z=z;v.angle=angle;v.road=nearest(x,z)
        }
        const damping=Math.exp(-5*dt)
        kickX*=damping;kickZ*=damping;spin*=damping
      }
      const afoot=foot?[foot,...crossing]:crossing
      // The town's loop rests while the player is far from it.
      for(const car of near(focus,ring,2600)?all:out){
        const {mesh,lane,u}=car,at=mesh.position,sin=Math.sin(car.angle),cos=Math.cos(car.angle)
        // On another level: jumping over the car, or passing under its bridge.
        const apart=(y:number,height:number)=>y-at.y>car.height||at.y-y>height,above=apart(p.y,v.ride.height)
        if(car.wait>0){
          const dx=p.x-at.x,dz=p.z-at.z
          const inFront=dx*sin-dz*cos
          const across=Math.abs(dx*cos+dz*sin)
          if(above||inFront<=0||inFront>car.half+room.hold||across>car.width+room.side)car.wait=Math.max(0,car.wait-dt)
        }
        const far=car.speed*car.speed/5.6+1.1*car.speed+car.half+16
        let target=limitAt(lane,u)*car.pace*(car.trip?1:hurry)
        // Keep behind whoever is ahead in the lane: `gap` is the room to leave from the place at (x, z).
        const keep=(x:number,z:number,side:number,gap:number,lead=0)=>{
          if(Math.abs(x-at.x)+Math.abs(z-at.z)>1.5*far)return
          const d=ahead(lane,u,x,z,car.width+side,far)
          if(d!==undefined)target=Math.min(target,follow(Math.max(0,d-car.half-gap),lead))
        }
        for(const other of all)if(other!==car&&near(other.mesh.position,at,far+30))for(const {mesh:{position:q},half,width,angle} of bodies(other)){
          // One beside or behind has to look out itself.
          if((q.x-at.x)*sin-(q.z-at.z)*cos<0&&lane===other.lane&&!lane.closed)continue
          const lead=other.speed*Math.max(0,Math.cos(angle-car.angle))
          for(const end of [-half,0,half])keep(q.x+Math.sin(angle)*end,q.z-Math.cos(angle)*end,width+.15,1.7,lead)
        }
        for(const {pos,ride,speed=0,angle=0} of parked)if(!apart(pos.y,ride.height))
          keep(pos.x,pos.z,ride.room.side+.05,ride.room.gap,Math.max(0,speed*Math.cos(angle-car.angle)))
        for(const {x,y=at.y,z} of afoot)if(Math.abs(y-at.y)<3)keep(x,z,.85,2.5)
        for(const {x,z,clear} of stops){
          const d=near(at,{x,z},far+clear)?ahead(lane,u,x,z,4,far+clear):undefined
          if(d!==undefined&&d>car.half+clear-2)target=Math.min(target,follow(Math.max(0,d-car.half-clear),0))
        }
        for(const give of lane.gives){
          const d=give.u-u-car.half
          if(d>-1.5&&d<far&&busy(car,give,v))target=Math.min(target,follow(Math.max(0,d),0))
        }
        if(car.wait)target=0
        const before=car.speed
        car.speed=target<.05?0:Math.max(Math.min(target,before),Math.min(target,before+dt*2.6*(1-before/45)))
        car.brake=before-car.speed>.9*dt||car.speed<.2?.3:Math.max(0,car.brake-dt)
        car.u=lane.closed?T.MathUtils.euclideanModulo(u+car.speed*dt,lane.length):u+car.speed*dt
        put(car)
        if(above)continue
        const hit=bodies(car).map(body=>contact(v,body)).find(Boolean)
        if(!hit)continue
        touched||=car===tailed
        const {nx,nz,depth,body}=hit,met=struck(v,body)
        const impact=Math.abs(v.speed)+car.speed
        car.u=u;put(car)
        if(!remaining&&impact>.2){
          remaining=2.7
          if(!shout.muted){
            shout.currentTime=0
            shout.volume=.3*level()
            shout.play().catch(()=>{})
          }
        }
        car.speed=0;car.wait=1.6
        const x=p.x+nx*(depth+.04),z=p.z+nz*(depth+.04)
        if(!blocked(x,z,v.angle,v,p.y)){
          p.x=x;p.z=z;v.road=nearest(x,z)
        }else{
          // Pinned against scenery: let the player drive out along or away from the contact.
          const dir=v.angle-v.slip
          if(v.speed*(nx*Math.sin(dir)-nz*Math.cos(dir))>=0)continue
        }
        const dir=v.angle-v.slip,closing=car.speed*(nx*Math.sin(car.angle)-nz*Math.cos(car.angle))-v.speed*(nx*Math.sin(dir)-nz*Math.cos(dir))
        crashed(v,{...met,dx:nx,dz:nz,lost:Math.max(0,closing),tall:car.height,pole:false})
        v.speed=v.lift=v.slip=0
        if(impact>1){
          const force=Math.min(impact*.58,knock.max)
          kickX=nx*force;kickZ=nz*force
          const facing=nx*Math.sin(v.angle)-nz*Math.cos(v.angle)
          const side=nx*Math.cos(v.angle)+nz*Math.sin(v.angle)
          spin=facing<-.5?(side<0?-1:1)*force*knock.spin:0
        }
      }
    },
    draw(v:driving.Vehicle,focus:T.Vector3=v.pos){
      if(!on)return
      syncSeason(focus)
      for(const car of all){
        show(car,near(car.mesh.position,focus,car.trip?460:240))
        for(const lamp of car.rear)lamp.material=car.brake>0?braking:lit
      }
      mark.visible=!!tailed?.mesh.visible
      if(tailed){mark.position.copy(tailed.mesh.position);mark.position.y+=tailed.height+.9;mark.rotation.y=-tailed.angle}
    },
  }
}
