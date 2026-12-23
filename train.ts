import {MathUtils,Vector3} from 'three/webgpu'
import {move,recover,type Solid} from './collide.js'
import type {Vehicle} from './driving.js'
import {stops} from './network.js'
import {tracks} from './railway.js'
import {disc,groundHeight,movableObstacle,vehicleHit} from './surfaces.js'
import type {Walker} from './walking.js'

// The trains on the main line and the crossings they close, without a scene: trainModel.ts draws them and trainSound.ts
// lets them be heard. The line is single, so one train runs at a time. It sets out beyond sight of the player, runs at an
// even speed past them and is gone once it is well out of sight again.

const STEP=2
// The rails' way at even steps. Between the stretches that are drawn, where there is no land, it runs straight.
const drawn:[from:number,to:number][]=[],xs:number[]=[],ys:number[]=[],zs:number[]=[]
{
  let along=0,next=0
  const points=[tracks[0],...tracks.slice(3)].flatMap(rows=>rows.map((r,i)=>({x:r.x,y:r.y+.34,z:r.z,first:!i,last:i===rows.length-1})))
  for(const [i,b] of points.entries()){
    const a=points[i-1]
    if(a){
      const l=Math.hypot(b.x-a.x,b.z-a.z)
      for(;next<=along+l;next+=STEP){const t=(next-along)/l;xs.push(a.x+(b.x-a.x)*t);ys.push(a.y+(b.y-a.y)*t);zs.push(a.z+(b.z-a.z)*t)}
      along+=l
    }
    if(b.first)drawn.push([along,0])
    if(b.last)drawn.at(-1)![1]=along
  }
}
type Position={x:number,z:number}
/** The top of the rails `s` metres along the line, south to north. Past either end it runs straight on. */
export function rail(s:number,out=new Vector3()){
  const f=s/STEP,i=MathUtils.clamp(Math.floor(f),0,xs.length-2),t=f-i,level=MathUtils.clamp(t,0,1)
  return out.set(xs[i]+(xs[i+1]-xs[i])*t,ys[i]+(ys[i+1]-ys[i])*level,zs[i]+(zs[i+1]-zs[i])*t)
}
/** The line's compass heading there, clockwise from north as a vehicle's angle. */
export function bearing(s:number){
  const i=MathUtils.clamp(Math.floor(s/STEP),0,xs.length-2)
  return Math.atan2(xs[i+1]-xs[i],zs[i]-zs[i+1])
}
/** Whether rails and land are drawn there; elsewhere a train is out of the world. */
export const onLand=(s:number)=>drawn.some(([from,to])=>s>from&&s<to)
/** How far along the line a place is, how far to the right of it, and how far off. */
export function project({x,z}:Position){
  const away=(i:number)=>(xs[i]-x)**2+(zs[i]-z)**2
  let best=0
  for(let i=0;i<xs.length;i+=32)if(away(i)<away(best))best=i
  for(let i=Math.max(0,best-32),end=Math.min(xs.length-1,best+32);i<=end;i++)if(away(i)<away(best))best=i
  const a=bearing(best*STEP),dx=x-xs[best],dz=z-zs[best]
  return {s:best*STEP+dx*Math.sin(a)-dz*Math.cos(a),o:dx*Math.cos(a)+dz*Math.sin(a),d:Math.sqrt(away(best))}
}

/** The vehicles of a train: length over the buffers and between the bogies' middles, and how big their wheels are to a coach's. */
const makes={
  loco:{length:18.98,pivot:9.5,wheel:1.3},
  coach:{length:26.4,pivot:20,wheel:1},
  timber:{length:20.7,pivot:14.6,wheel:1},
}
export type Make=keyof typeof makes
const trains=[
  {speed:38,makes:['loco','coach','coach','coach','coach','coach','coach']},
  {speed:23,makes:['loco',...Array.from({length:18},()=>'timber')]},
] as {speed:number,makes:Make[]}[]
/** The most of each that a train has. */
export const longest={loco:1,coach:6,timber:18}
/** `s` is the vehicle's middle, and its bogies stand on the rails half a `pivot` to either side. */
export type Wagon={make:Make,s:number,length:number,pivot:number,wheel:number}
export type Train={dir:1|-1,speed:number,length:number,head:number,wagons:(Wagon&{back:number})[],passenger:boolean}
const HALF=1.62,TALL=5.3,SIGHT=2200

export type Crossing={name:string,x:number,z:number,s:number,guarded:boolean,
  /** Nobody may drive onto it now: its lights blink, or a train is about to pass where there are none. */
  closed:boolean
  /** How far the barriers are down, 0 to 1, and for how long the lights have been on. */
  down:number,lit:number
  /** Each approach's post, right of the road: where it stands, the way its boom reaches over the lane, and how far. */
  posts:{x:number,z:number,angle:number,reach:number,solid:ReturnType<typeof movableObstacle>}[]
  /** Where traffic waits: `all` of it, or what drives in one of the two directions, since the road beyond the track is taken. */
  all:Stop,ways:(Stop&{angle:number})[]}
type Stop=Parameters<typeof stops.add>[0]
// The level crossings on roads one can drive, from OpenStreetMap: the road's way over, and half its width.
/** Which crossings are closed right now, for whoever drives there. */
export const crossings:Crossing[]=([
  ['Petivaarantie',1546.7,-2863.4,.65,.76,0],
  ['Tapalisentie',1803.3,-3107.3,.66,.75,0],
  ['Raanionperäntie',6053.9,-5532.7,.26,.966,1.9],
  ['Jounila',7062.2,-6104.7,.255,.967,1.9],
  ['Louesaarentie',7564.6,-6390.3,.563,.826,3.6],
  ['Louentie',8372.6,-6847.3,.84,.543,3],
] as const).map(([name,x,z,ux,uz,half])=>{
  const {s}=project({x,z}),a=bearing(s),sin=Math.abs(ux*Math.cos(a)+uz*Math.sin(a)),cos=Math.abs(ux*Math.sin(a)-uz*Math.cos(a))
  const right=half+.95,back=(3.9+right*cos)/sin
  const clear=back+1.1
  return {name,x,z,s,all:{x,z,clear},ways:[1,-1].map(way=>({x:x-way*uz*3.5,z:z+way*ux*3.5,clear,angle:Math.atan2(way*ux,-way*uz)})),guarded:half>0,closed:false,down:0,lit:0,posts:half?[1,-1].map(way=>{
    const u=way*ux,w=way*uz
    return {x:x-u*back-w*right,z:z-w*back+u*right,angle:Math.atan2(u,-w),reach:right-.1,solid:movableObstacle()}
  }):[]}
})
/** The posts that carry the barriers and the lights. */
export const crossingPosts=crossings.flatMap(c=>c.posts.map(({x,z}):Solid=>[x,z,.45,.45]))
const WARN=30
/** A vehicle of the traffic. */
type Driver={mesh:{position:Position},angle:number,speed:number,half:number,trailer?:{half:number,back:number}}
// What stands or crawls on a road; `tail` is how far back it reaches, and `angle` is stated for who drives in a lane.
type Slow=Position&{tail:number,angle?:number}
// The longest of the traffic, the timber lorry with its trailer, is 23.4 m and needs this much road beyond the track.
const ROOM=27

/** What a train can meet: the player's vehicle, or one left standing. */
export type Body=Pick<Vehicle,'pos'|'angle'|'ride'>&Partial<Pick<Vehicle,'speed'|'slip'|'lift'|'steer'>>
/** The train on the line, if one is, and how long its horn still blows. */
export const line={train:undefined as Train|undefined,horn:0,wait:25}

/** Sets a train on the line with its nose at `head`. */
export function dispatch(passenger:boolean,dir:1|-1,head:number){
  const {speed,makes:list}=trains[passenger?0:1]
  let length=0
  const wagons=list.map(make=>{
    const {length:l,...rest}=makes[make],back=length+l/2
    length+=l
    return {make,length:l,...rest,back,s:head-dir*back}
  })
  line.train={dir,speed,length,head,wagons,passenger};line.horn=0;was=undefined
  for(const c of crossings){
    const near=due(c,line.train)
    c.closed=near<WARN;c.down=+(c.guarded&&c.closed);c.lit=c.closed?WARN:0
  }
}
/** Seconds until a train's nose reaches a crossing, none while it is on it, or for ever once it has cleared it. */
const due=(c:Crossing,{dir,head,length,speed}:Train)=>{
  const far=(c.s-head)*dir
  return far<-length-8?Infinity:Math.max(0,far-8)/speed
}

// What a train threw aside still slides: metres a second over the ground.
const slides=new Map<Body,{x:number,z:number}>()
const drag=4.5
function slide(b:Body,dt:number){
  const v=slides.get(b)
  if(!v)return false
  if(!move(b.pos,v.x*dt,v.z*dt,(x,z)=>vehicleHit(x,z,b.angle,b,b.pos.y))){v.x*=Math.exp(-drag*dt);v.z*=Math.exp(-drag*dt)}
  if(Math.hypot(v.x,v.z)<.3){
    slides.delete(b)
    recover(b.pos,(x,z)=>!!vehicleHit(x,z,b.angle,b,b.pos.y))
  }
  settle(b)
  return true
}
function settle({pos,ride}:Body){if(!ride.flies)pos.y=groundHeight(pos.x,pos.z,pos.y)}
const at=new Vector3()
// Shoves a vehicle out of the train's way: the nose carries it along until it is out at the side, the wagons push it straight out.
function shove(b:Body,{dir,head,length,speed}:Train,dt:number){
  const p=b.pos,{s,o,d}=project(p)
  if(d>14||!onLand(s))return false
  const y=rail(s,at).y
  if(p.y>y+TALL||p.y+b.ride.height<y-.2)return false
  const {w,nose,tail}=b.ride.box,l=Math.max(nose,tail),turn=b.angle-bearing(s),c=Math.abs(Math.cos(turn)),n=Math.abs(Math.sin(turn))
  const wide=HALF+w*c+l*n,long=l*c+w*n,ahead=(s-head)*dir
  if(ahead>=long||ahead<=-length-long||Math.abs(o)>=wide)return false
  const side=o<0?-1:1,front=ahead>-9,a=bearing(s)
  // On a bridge there may be no room beside the train yet.
  const put=(s:number,o:number)=>{
    rail(s,at)
    const x=at.x+o*Math.cos(a),z=at.z+o*Math.sin(a)
    if(vehicleHit(x,z,b.angle,b,p.y))return false
    p.x=x;p.z=z
    return true
  }
  const out=side*Math.min(wide+.05,Math.abs(o)+(front?11*dt:9)),to=front?head+dir*(long+.02):s
  if(!put(to,out)&&front){rail(to,at);p.x=at.x+o*Math.cos(a);p.z=at.z+o*Math.sin(a)}
  settle(b)
  if(b.speed!==undefined)b.speed=b.slip=b.lift=b.steer=0
  const along=front?dir*speed*.45:0
  slides.set(b,{x:Math.sin(a)*along+Math.cos(a)*side*4,z:-Math.cos(a)*along+Math.sin(a)*side*4})
  return true
}

let leap:{x:number,z:number,t:number}|undefined
// The player on foot leaps clear a moment before the train is there, and nobody walks in between the wagons.
function dodge(w:Walker,{dir,head,length,speed}:Train,dt:number){
  const clear=HALF+.5
  if(leap){
    move(w.pos,leap.x*dt,leap.z*dt,(x,z)=>disc(x,z,.45,w.pos.y))
    leap.t-=dt
    if(leap.t<=0)leap=undefined
  }
  const {s,o,d}=project(w.pos),y=rail(s,at).y,ahead=(s-head)*dir
  if(d>5||Math.abs(o)>=clear||!onLand(s)||w.pos.y>y+TALL||w.pos.y<y-2||ahead<-length||ahead>speed*.9)return
  const a=bearing(s),side=o<0?-1:1
  if(ahead<1.5){w.pos.x+=Math.cos(a)*side*(clear-Math.abs(o));w.pos.z+=Math.sin(a)*side*(clear-Math.abs(o))}
  else if(!leap){
    leap={x:Math.cos(a)*side*4.6,z:Math.sin(a)*side*4.6,t:.6}
    w.vy=4.2;w.grounded=false
  }
}

function runCrossings(dt:number,v:Vehicle,slow:readonly Slow[]){
  const wait=(at:Stop,on:boolean)=>{if(on)stops.add(at);else stops.delete(at)}
  for(const c of crossings){
    c.closed=!!line.train&&due(c,line.train)<(c.guarded?WARN:8)
    // Nobody drives onto the track without room to leave it.
    for(const way of c.ways)wait(way,slow.some(({x,z,tail,angle})=>{
      const dx=x-c.x,dz=z-c.z,sin=Math.sin(way.angle),cos=Math.cos(way.angle),on=dx*sin-dz*cos,off=dx*cos+dz*sin
      return on>-4&&on-tail<ROOM&&(angle===undefined?off>-1&&off<7:Math.abs(off)<9&&Math.cos(angle-way.angle)>.5)
    }))
    wait(c.all,c.closed||c.down>.2)
    if(!c.guarded)continue
    c.lit=c.closed||c.down>0?c.lit+dt:0
    c.down=MathUtils.clamp(c.down+(c.closed?c.lit>5?dt/9:0:-dt/7),0,1)
    for(const {x,z,angle,reach,solid} of c.posts){
      const mid=reach/2+.3
      solid(c.down>.75?[x-Math.cos(angle)*mid,z-Math.sin(angle)*mid,reach-.4,.12,angle]:undefined)
      // It never comes down on a car: whoever stands under it drives out first.
      if(c.down>.75&&vehicleHit(v.pos.x,v.pos.z,v.angle,v,v.pos.y))solid()
    }
  }
}

let was:Position|undefined
/** Runs the trains. `left` are the vehicles standing about and `drivers` the traffic; it returns those of `left` that a train moved. */
export function stepTrains<P extends Body>(dt:number,v:Vehicle,walker:Walker,left:readonly P[],drivers:readonly Driver[]=[]){
  const player=walker.active?walker.pos:v.pos,{s,o,d}=project(player)
  // Whoever has just come from somewhere else finds the line empty, or a train could stand before their eyes at once.
  if(was&&Math.hypot(player.x-was.x,player.z-was.z)>200&&line.train){line.train=undefined;line.wait=20}
  was={x:player.x,z:player.z}
  // Out of earshot of the line nothing runs, and close to it the next train is due sooner.
  if(!line.train&&d<2000&&(line.wait-=dt*(d<800?1:.4))<0){
    const dir=Math.random()<.5?1:-1
    dispatch(Math.random()<.55,dir,s-dir*SIGHT)
  }
  const {train}=line,moved:P[]=left.filter(p=>slide(p,dt))
  slide(v,dt)
  line.horn=Math.max(0,line.horn-dt)
  if(train){
    const before=train.head
    train.head+=train.dir*train.speed*dt
    for(const w of train.wagons)w.s=train.head-train.dir*w.back
    shove(v,train,dt)
    for(const p of left)if(shove(p,train,dt)&&!moved.includes(p))moved.push(p)
    if(walker.active)dodge(walker,train,dt)
    // The horn blows before a crossing without barriers, and at whoever is on the line.
    const passes=(s:number)=>{const mark=s-train.dir*train.speed*7;return (mark-before)*train.dir>=0&&(mark-train.head)*train.dir<0}
    const far=(s-train.head)*train.dir
    if(crossings.some(c=>!c.guarded&&passes(c.s)))line.horn=2.6
    else if(!line.horn&&Math.abs(o)<2.6&&d<4&&Math.abs(player.y-rail(s,at).y)<2&&far>0&&far<train.speed*8)line.horn=1.6
    const past=(train.head-s)*train.dir
    if(past-train.length>1500||past<-6000){line.train=undefined;line.wait=40+Math.random()*100}
  }else leap=undefined
  const slow:Slow[]=[...left,...Math.abs(v.speed)<3?[v]:[]].map(({pos:{x,z},ride})=>({x,z,tail:ride.box.tail}))
  if(walker.active)slow.push({x:walker.pos.x,z:walker.pos.z,tail:0})
  for(const {mesh:{position:{x,z}},angle,speed,half,trailer} of drivers)if(speed<3)slow.push({x,z,angle,tail:trailer?trailer.back+trailer.half:half})
  runCrossings(dt,v,slow)
  return moved
}
