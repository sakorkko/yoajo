import {move} from '../map/collide.js'
import {streetLamps} from '../town/placement.js'
import {bridgeHeight} from '../map/bridge.js'
import {lines} from '../map/roads.js'
import {grid} from '../render/cells.js'
import {at,outlines} from '../map/sideroads.js'
import {arms,centreSpan,crossings,heading,kerbOffset,kerbed,outer,point,polar,ring,ringEnd,routeStart,rural,section,widening} from '../render/stage.js'
import {fallen,press,shovelled,wading} from '../snow/snowpack.js'
import {disc,groundHeight,inside} from '../map/surfaces.js'
import {zebras} from '../town/townProps.js'
import town from '../map/town.js'
import {carOffset} from './walking.js'
import {rain,wind} from '../weather/weather.js'
import type {Vehicle} from '../rides/driving.js'

// The townspeople: where they can walk, who is out and what each does. peopleModel.ts draws them.
type Spot={x:number,z:number}
/** A place to walk through. `room` is how far to each side of it one can also walk. */
export type Stop=Spot&{room:number,links:Link[],door?:Stop|null}
// A stop's `door` is where a house beside it can be entered, once someone has looked for one, or null if there is none.
/** `cross` marks the stretch over a carriageway: a zebra, or a path carried on over a side street's mouth. */
type Link={to:Stop,cross:boolean}

const cells=<V>(size:number)=>{
  const places=grid(size),all:V[]=[]
  return {
    add(x:number,z:number,r:number,value:V){places.add(all.push(value)-1,x-r,z-r,x+r,z+r)},
    at(x:number,z:number){
      const found:V[]=[]
      for(let end=places.at(x,z),k=places.next(0,end);k;k=places.next(k,end))found.push(all[places.id(k)])
      return found
    },
  }
}

// Nobody walks out along the roads to Kivalontie and Loue, or along forest tracks.
const townRoads=outlines.filter(({line:{coords:[[x,z]],profile:{snow,surface}}})=>x<2700&&z>-2690&&(snow===undefined||surface==='chips'))
// Every carriageway but the route's, as segments with their half-width. Yards and drives, which people share, are not among them.
type Lane={x:number,z:number,dx:number,dz:number,w:number,major:boolean}
const lanes=cells<Lane>(8)
for(const {line:{profile:{rank}},rows} of townRoads)if(rank>=3)for(let i=1;i<rows.length;i++){
  const {x,z,w}=rows[i-1],b=rows[i]
  lanes.add((x+b.x)/2,(z+b.z)/2,Math.max(w,b.w)+2,{x,z,dx:b.x-x,dz:b.z-z,w:Math.max(w,b.w),major:rank>4.5})
}
// The route's stations with the kerb on each side, or the carriageway's edge where a side street opens.
const stations=cells<Spot&{cos:number,sin:number,left:number,right:number}>(8)
for(let s=routeStart;s<ringEnd;s++){
  const {x,z}=point(s),a=heading(s),[left,right]=[-1,1].map(side=>{const k=kerbOffset(s,side);return k<9?k:section(s).half+.3})
  stations.add(x,z,9,{x,z,cos:Math.cos(a),sin:Math.sin(a),left,right})
}
/** What carriageway a point lies on: 'major' where one may only cross at a zebra, 'minor' for a side street, or none. */
export function carriageway(x:number,z:number){
  const r=Math.hypot(x-ring.x,z-ring.z)
  if(r<19)return 'major'
  for(const p of stations.at(x,z)){
    const dx=x-p.x,dz=z-p.z,o=dx*p.cos+dz*p.sin
    if(Math.abs(dx*p.sin-dz*p.cos)<.6&&o>-p.left&&o<p.right)return 'major'
  }
  let minor=false
  for(const l of lanes.at(x,z)){
    const t=Math.max(0,Math.min(1,((x-l.x)*l.dx+(z-l.z)*l.dz)/(l.dx*l.dx+l.dz*l.dz)))
    if(Math.hypot(x-l.x-t*l.dx,z-l.z-t*l.dz)>=l.w)continue
    if(l.major)return 'major'
    minor=true
  }
  if(minor)return 'minor'
}
const free=(x:number,z:number)=>!disc(x,z,.36)
/** Whether someone can stand there: on land, clear of everything solid and off the carriageways. */
export const walkable=(x:number,z:number)=>!carriageway(x,z)&&free(x,z)

function network(){
  const stops:Stop[]=[],nearby=cells<Stop>(8),ends:Stop[]=[]
  const link=(a:Stop,b:Stop,cross:boolean)=>{a.links.push({to:b,cross});b.links.push({to:a,cross})}
  function stop(x:number,z:number,room=0){
    const s:Stop={x,z,room,links:[]}
    stops.push(s);nearby.add(x,z,5,s)
    return s
  }
  // A clear walk between two spots, which may lead over side streets.
  const clear=(a:Spot,b:Spot)=>{
    const n=Math.ceil(Math.hypot(b.x-a.x,b.z-a.z)/.4)
    let cross=false
    for(let i=1;i<n;i++){
      const x=a.x+(b.x-a.x)*i/n,z=a.z+(b.z-a.z)*i/n,road=carriageway(x,z)
      if(road==='major'||!free(x,z))return
      if(road)cross=true
    }
    return {cross}
  }
  // One way to walk, given across its middle as spots `o` metres to the side, up to `half` each way.
  function chain(count:number,half:number,spot:(i:number,o:number)=>Spot|undefined){
    let last:Stop|undefined
    for(let i=0;i<count;i++){
      const ok=(o:number)=>{const p=spot(i,o);return p&&inside(p.x,p.z)&&bridgeHeight(p.x,p.z)===undefined&&walkable(p.x,p.z)?p:undefined}
      const o=[0,.5,-.5,.9,-.9].find(o=>Math.abs(o)<=Math.max(0,half-.3)&&ok(o))
      if(o===undefined)continue
      const p=ok(o)!,room=o?0:[.55,.3].find(r=>r<half-.2&&ok(r)&&ok(-r))??0
      const next=stop(p.x,p.z,room),way=last&&Math.hypot(last.x-p.x,last.z-p.z)<20&&clear(last,p)
      if(last&&way)link(last,next,way.cross)
      else{
        if(last)ends.push(last)
        ends.push(next)
      }
      last=next
    }
    if(last)ends.push(last)
  }
  // The paths behind the route's kerbs, in the middle of their paving as streets.ts lays it.
  for(const side of [-1,1])chain(Math.floor((ringEnd-routeStart)/2.5),1.1,(i,o)=>{
    const s=routeStart+i*2.5,k=kerbOffset(s,side),t=widening(s)
    if(rural(s,side))return
    const inner=kerbed(s)?(1-t)*((k<9?k:4)+.15)+t*(side>0?7.85:7.5):(k<9?k:4)+.3
    return point(s,side*((inner+outer(s,side)-(kerbed(s)?.3*(1-t):0))/2+o))
  })
  // Mapped footways and cycleways, and the roadside: the raised path where there is one, else the verge's edge on side streets, lanes and yards.
  for(const {line:{profile:{half,rank,walk}},rows} of townRoads){
    if(rank<2)chain(rows.length,half,(i,o)=>{if(!rows[i].double){const [x,z]=at(rows[i],o);return {x,z}}})
    else if(walk)chain(rows.length,walk/2,(i,o)=>{const [x,z]=at(rows[i],rows[i].w+.2+walk/2+o);return {x,z}})
    else if(rank<4.5)chain(rows.length,0,i=>{const [x,z]=at(rows[i],rows[i].w+.4);return {x,z}})
  }
  function zebra(a:Spot,b:Spot){
    if(!walkable(a.x,a.z)||!walkable(b.x,b.z))return
    const from=stop(a.x,a.z),to=stop(b.x,b.z)
    link(from,to,true);ends.push(from,to)
  }
  for(const s of crossings)zebra(point(s,kerbOffset(s,1)+.5),point(s,-kerbOffset(s,-1)-.5))
  for(const [bearing] of arms.slice(1)){
    const side=(o:number)=>{
      while(Math.abs(o)<12&&!walkable(...polar(bearing,25,o)))o+=Math.sign(o)*.3
      const [x,z]=polar(bearing,25,o)
      return {x,z}
    }
    zebra(side(4),side(-4))
  }
  for(const [,[x,z]] of zebras){
    const row=townRoads.filter(o=>o.line.profile.rank>=3).flatMap(o=>o.rows).reduce((a,b)=>Math.hypot(a.x-x,a.z-z)<Math.hypot(b.x-x,b.z-z)?a:b)
    const [a,b]=[1,-1].map(side=>{const [x,z]=at(row,side*(row.w+.6));return {x,z}})
    zebra(a,b)
  }
  // Where a way ends it runs into the nearest ones.
  for(const end of ends){
    const reach=nearby.at(end.x,end.z).filter(s=>s!==end&&!end.links.some(l=>l.to===s)).map(s=>({s,d:Math.hypot(s.x-end.x,s.z-end.z)})).filter(({d})=>d<6).sort((a,b)=>a.d-b.d)
    let joined=0
    for(const {s} of reach){
      const way=clear(end,s)
      if(!way||way.cross)continue
      link(end,s,false)
      if(++joined>1)break
    }
  }
  return stops.filter(s=>s.links.length)
}

/** Someone out and about. Facing `yaw` 0 is north, as for vehicles. */
export type Person=Spot&{
  y:number,yaw:number
  // How high a leap or a fall has them off the ground.
  air:number,vx:number,vz:number,vy:number
  does:'walk'|'pause'|'look'|'chat'|'leap'|'fall'|'rise'|'brush'|'fist'
  // Seconds into what they do, and for how long a pause lasts.
  t:number,wait:number
  from:Stop,to:Stop,
  /** On a stretch over a carriageway. */
  crossing:boolean
  /** Off the paths after a scare, on the way back. */
  astray:boolean
  /** Keeps to the middle of the way until the next stop. */
  narrow:boolean
  home:Spot,pace:number,speed:number,phase:number,size:number,with?:'dog'|'sled',lit:number,seed:number
  /** The foulest weather they stay out in, 0 to 1. */
  nerve:number
  /** Has gone in from the weather. Nobody draws them then. */
  indoors:boolean
  /** Dressed for the rain, with the hood up. */
  hooded:boolean
  /** How far their umbrella is open, 0 to 1. */
  cover:number
  /** Which way they face at `home` if they stand there talking. */
  chats?:number
  /** The way to the nearest door, for whoever heads home. */
  route:Stop[]
  /** Was within sight a moment ago. Who was not can come and go unnoticed. */
  seen:boolean
  // Where they last put a foot down, and which.
  trod:{x:number,z:number,side:number}
}
/** How much the weather drives people in, 0 to 1: by the rain, or by a storm in any season. */
function foul(){
  const t=Math.max(0,Math.min(1,(wind.value-.62)/.3))
  return Math.max(rain.value,t*t*(3-2*t))
}
/** Whether someone is of the kind that carries an umbrella. The others put up their hood. */
export const carries=(p:Person)=>p.size>.85&&!p.with&&p.seed*67%1<.68
/** How a car in traffic looks to people: enough to tell when it is safe to cross. */
export type Passing={mesh:{position:Spot},angle:number,speed:number,half:number}

const reach=170
// Where people are: the middle and radius of each area and how many are out there. The first are on the main street's own paths.
const areas:[name:string,x:number,z:number,r:number,count:number][]=[
  ['main street',1160,-450,330,14],['shops',1190,-520,80,4],['sale',1235,-790,100,3],['school',1360,-540,75,3],
  ['tervolahovi',765,745,130,3],['health centre',1190,-190,110,2],['churches',890,110,150,2],['lukio',1560,-930,170,2],
  ['station',-260,470,200,1],['kaisajoki',-560,890,170,1],['outer',1200,-300,2500,5],
]

/** Puts the townspeople out. `step` moves those near `focus`; `crossing` lists who is out on a carriageway, for the traffic to yield to. */
export function createPeople(){
  let bad=foul()
  let seed=20
  const random=()=>(seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296
  const stops=network(),people:Person[]=[],crossing:Person[]=[],near:Person[]=[]
  function add(s:Stop,does:Person['does'],x=s.x,z=s.z,yaw=random()*6.28,luck?:number){
    const child=random()<(Math.hypot(x-1360,z+540)<130?.6:.14),size=child?.66+random()*.16:.94+random()*.12
    const p:Person={x,z,y:groundHeight(x,z),yaw,air:0,vx:0,vz:0,vy:0,does,t:random()*9,wait:0,from:s,to:s,crossing:false,astray:false,narrow:false,
      home:{x,z},pace:1.12+random()*.46,speed:0,phase:random()*6.28,size,lit:0,seed:random(),
      nerve:0,indoors:false,hooded:false,cover:0,route:[],seen:false,trod:{x,z,side:1}}
    // Two who talk go in together, and nobody stands about in a storm.
    p.nerve=luck===undefined?.1+.97*(p.seed*71%1):.3+.5*luck
    if(does==='chat'){p.chats=yaw;shovelled.push([x,z,1.1])}
    if(does==='walk'&&!child&&random()<.24)p.with=random()<.6?'dog':'sled'
    light(p);people.push(p)
  }
  for(const [name,x,z,r,count] of areas){
    const here=stops.filter(s=>s.links.every(l=>!l.cross)&&Math.hypot(s.x-x,s.z-z)<r&&(name!=='main street'||stations.at(s.x,s.z).length))
    for(let n=0;n<count&&here.length;n++){
      const s=here[Math.floor((n+random())/count*here.length)]
      // Every fifth stops for a chat, in a pair beside the path, where the others pass.
      if(n%5===4&&name!=='outer'){
        const d=s.links[0].to,l=Math.hypot(d.x-s.x,d.z-s.z)||1,ux=(d.x-s.x)/l,uz=(d.z-s.z)/l
        const o=[1.3,-1.3,1.7,-1.7].find(o=>[-.45,.45].every(k=>walkable(s.x-uz*o+ux*k,s.z+ux*o+uz*k)))
        if(o){
          for(const k of [-.45,.45])add(s,'chat',s.x-uz*o+ux*k,s.z+ux*o+uz*k,Math.atan2(-ux*k,uz*k),Math.abs(s.x*7.3)%1)
          n++;continue
        }
      }
      add(s,'walk')
    }
  }
  // Somebody waits for the bus at each shelter, between it and the road.
  for(const [,name,coords] of town.buildings)if(name.startsWith('Bussipysäkki')){
    const x=coords.reduce((sum,c)=>sum+c[0],0)/coords.length,z=coords.reduce((sum,c)=>sum+c[1],0)/coords.length
    let best=Infinity,road={x,z}
    for(let s=routeStart;s<ringEnd;s++){const p=point(s),d=Math.hypot(p.x-x,p.z-z);if(d<best){best=d;road=p}}
    const ux=(road.x-x)/best,uz=(road.z-z)/best,o=[.8,1.2,1.6,2,2.4,2.8].find(o=>walkable(x+ux*o,z+uz*o))
    if(o)add(closest(x,z),'chat',x+ux*o,z+uz*o,Math.atan2(ux,-uz),Math.abs(x*7.3)%1)
  }
  function closest(x:number,z:number){
    let best=Infinity,stop=stops[0]
    for(const s of stops){const d=(s.x-x)**2+(s.z-z)**2;if(d<best){best=d;stop=s}}
    return stop
  }
  // How much of the nearest street lamp's light falls on someone.
  function light(p:Person){
    let d=Infinity
    for(const {heads} of streetLamps)for(const h of heads)d=Math.min(d,(h.x-p.x)**2+(h.z-p.z)**2)
    p.lit=Math.max(0,1-Math.sqrt(d)/19)**1.5
  }
  function act(p:Person,does:Person['does'],wait=0){p.does=does;p.t=0;p.wait=wait}
  // The nearest wall of a house that one can walk straight up to from a stop.
  function door(s:Stop){
    if(s.door!==undefined)return s.door
    s.door=null
    let best=16
    for(const [,,coords] of town.buildings)if(Math.hypot(coords[0][0]-s.x,coords[0][1]-s.z)<70)coords.forEach(([x,z],i)=>{
      const [u,w]=coords[(i+1)%coords.length],l=(u-x)**2+(w-z)**2
      if(l<9)return
      const t=Math.max(.2,Math.min(.8,((s.x-x)*(u-x)+(s.z-z)*(w-z))/l)),dx=x+t*(u-x)-s.x,dz=z+t*(w-z)-s.z,d=Math.hypot(dx,dz)
      if(d>=best||d<1.2)return
      let to=0
      while(to<d-.3&&walkable(s.x+dx/d*to,s.z+dz/d*to))to+=.3
      // Something else stands before the wall.
      if(to<d-1.1)return
      best=d;to=Math.max(0,to-.45)
      s.door={x:s.x+dx/d*to,z:s.z+dz/d*to,room:0,links:[{to:s,cross:false}]}
    })
    return s.door
  }
  // The stops from `s` to the nearest door, which comes last, or none if there is no house close by.
  function wayHome(s:Stop){
    const from=new Map<Stop,Stop|undefined>([[s,undefined]]),queue=[s]
    for(let i=0;i<queue.length&&i<90;i++){
      const at=queue[i],end=door(at)
      if(end){
        const way=[end]
        for(let b:Stop|undefined=at;b&&b!==s;b=from.get(b))way.unshift(b)
        return way
      }
      for(const {to} of at.links)if(!from.has(to)&&free(to.x,to.z)){from.set(to,at);queue.push(to)}
    }
    return []
  }
  const entered=(p:Person)=>p.to.links[0]?.to.door===p.to
  // One more stop on the way in from the weather. False where no house is near.
  function homewards(p:Person){
    const s=p.to
    if(!p.route.length||p.route[0]!==s.door&&!s.links.some(l=>l.to===p.route[0]))p.route=wayHome(s)
    const to=p.route.shift()
    if(!to)return false
    p.from=s;p.to=to
    p.crossing=p.narrow=false
    if(s.links.some(l=>l.to===to&&l.cross))act(p,'look')
    light(p)
    return true
  }
  // Back out to where they were when the game began, for those whom nobody sees go there.
  function putOut(p:Person){
    const s=closest(p.home.x,p.home.z)
    p.indoors=p.astray=p.crossing=p.narrow=false;p.route=[]
    p.x=p.home.x;p.z=p.home.z;p.y=groundHeight(p.x,p.z);p.air=p.speed=0;p.from=p.to=s
    if(p.chats!==undefined)p.yaw=p.chats
    act(p,p.chats===undefined?'walk':'chat')
    light(p)
  }
  function next(p:Person){
    if(entered(p)){p.indoors=true;p.speed=0;p.route=[];return}
    if(bad>=p.nerve&&homewards(p))return
    const back=p.from,s=p.to
    const far=Math.hypot(s.x-p.home.x,s.z-p.home.z)
    let sum=0,pick:Link|undefined
    for(const link of s.links){
      const {to}=link
      if(to===back||!free(to.x,to.z))continue
      const dot=((to.x-s.x)*(s.x-back.x)+(to.z-s.z)*(s.z-back.z))/((Math.hypot(to.x-s.x,to.z-s.z)*Math.hypot(s.x-back.x,s.z-back.z))||1)
      let weight=dot>.5?4:1
      if(link.cross&&dot<.5)weight=.8
      if(far>130&&Math.hypot(to.x-p.home.x,to.z-p.home.z)>far)weight*=.05
      sum+=weight
      if(random()*sum<weight)pick=link
    }
    if(!pick||random()<.004||far>130&&sum<.3)pick=s.links.find(l=>l.to===back)??pick??s.links[0]
    p.from=s;p.to=pick.to
    p.crossing=p.narrow=false
    if(pick.cross)act(p,'look')
    else if(random()<.012&&bad<.3)act(p,'pause',3+random()*7)
    light(p)
  }
  // Whether nothing that moves reaches the crossing between two stops in the next seconds.
  function safe({from,to}:Person,v:Vehicle,cars:readonly Passing[]){
    const x=(from.x+to.x)/2,z=(from.z+to.z)/2,wide=Math.hypot(to.x-from.x,to.z-from.z)/2
    const clear=(p:Spot,angle:number,speed:number,half:number)=>{
      if(speed<0){angle+=Math.PI;speed=-speed}
      const dx=x-p.x,dz=z-p.z,along=dx*Math.sin(angle)-dz*Math.cos(angle),across=Math.abs(dx*Math.cos(angle)+dz*Math.sin(angle))
      return along<-half-2||across>wide+3||along>half+2&&(speed<.8||along>half+4+speed*(2*wide/1.1+1.5))
    }
    return clear(v.pos,v.angle-v.slip,v.speed,v.ride.box.nose)&&cars.every(c=>clear(c.mesh.position,c.angle,c.speed,c.half))
  }
  const probe=(x:number,z:number)=>disc(x,z,.3)
  // Out of the way of a vehicle that comes at them, to the side with the shorter and safer way out.
  function dodge(p:Person,v:Vehicle){
    const sign=v.speed<0?-1:1,speed=Math.abs(v.speed)
    if(speed<.8)return false
    const a=v.angle-v.slip,dx=p.x-v.pos.x,dz=p.z-v.pos.z,{w,nose,tail}=v.ride.box
    const along=(dx*Math.sin(a)-dz*Math.cos(a))*sign,across=dx*Math.cos(a)+dz*Math.sin(a),front=sign>0?nose:tail
    if(along<-1||along>front+1+speed*1.25||Math.abs(across)>w+.6)return false
    const [way]=[-1,1].map(side=>{
      const far=side*(w+1.5)-across,x=p.x+far*Math.cos(a),z=p.z+far*Math.sin(a)
      return {far,cost:Math.abs(far)+(free(x,z)?0:50)+(carriageway(x,z)?1:0)}
    }).sort((a,b)=>a.cost-b.cost)
    const hurry=Math.min(1,speed/6),time=.75-.25*hurry
    p.vx=way.far*Math.cos(a)/time;p.vz=way.far*Math.sin(a)/time;p.vy=2.6*hurry
    p.yaw=Math.atan2(p.vx,-p.vz)
    act(p,'leap',time)
    p.astray=true;p.crossing=false
    return true
  }
  // Bowled over softly: they slide aside through the snow or grass, and the vehicle rolls on.
  function tumble(p:Person,v:Vehicle,nx:number,nz:number){
    const a=v.angle-v.slip,push=Math.min(4,Math.abs(v.speed)*.3)*Math.sign(v.speed)
    p.vx=nx*2.6+Math.sin(a)*push;p.vz=nz*2.6-Math.cos(a)*push;p.vy=2.2
    p.yaw=Math.atan2(-p.vx,p.vz)
    act(p,'fall',1.7)
    p.astray=true;p.crossing=false
  }
  function fly(p:Person,dt:number){
    move(p,p.vx*dt,p.vz*dt,probe)
    p.vy-=9.8*dt
    p.air=Math.max(0,p.air+p.vy*dt)
    if(!p.air&&p.vy<0)p.vy=0
  }
  return {
    people,crossing,near,
    step(dt:number,v:Vehicle,focus:Spot,foot:Spot|undefined,cars:readonly Passing[],police:readonly Vehicle[]=[]){
      near.length=crossing.length=0
      bad=foul()
      for(const p of people){
        const gap=(p.x-focus.x)**2+(p.z-focus.z)**2,out=bad<p.nerve
        if(gap>=reach*reach){p.seen=false;continue}
        if(!p.seen){
          p.seen=true
          if(!out)p.indoors=true
          else if(p.indoors||p.chats!==undefined&&p.does!=='chat')putOut(p)
          p.hooded=needsHood(p)
        }else if(p.indoors&&out&&random()<dt*.12){
          // Out again by the nearest door, or not before one looks away if there is none.
          const from=entered(p)?p.to:wayHome(closest(p.x,p.z)).at(-1)
          if(from){
            p.indoors=false;p.from=from;p.to=from.links[0].to;p.x=from.x;p.z=from.z;p.y=groundHeight(p.x,p.z)
            p.hooded=needsHood(p)
            act(p,'walk')
          }
        }
        if(p.indoors)continue
        // Nobody changes clothes before one's eyes.
        if(gap>30*30)p.hooded=needsHood(p)
        if(!out&&p.does==='chat'){p.astray=true;resume(p)}
        near.push(p)
      }
      for(const p of near){
        p.t+=dt
        const down=p.does==='fall'||p.does==='rise'
        let speed=0
        if((p.x-v.pos.x)**2+(p.z-v.pos.z)**2<70*70&&Math.abs(v.pos.y-p.y)<2.2){
          const off=carOffset(p.x,p.z,v),{d}=off
          if(d<.3){
            // From inside the footprint, out over its nearer side.
            const side=(p.x-v.pos.x)*Math.cos(v.angle)+(p.z-v.pos.z)*Math.sin(v.angle)<0?-1:1
            const nx=d?off.x/d:side*Math.cos(v.angle),nz=d?off.z/d:side*Math.sin(v.angle)
            if(!down&&Math.abs(v.speed)>1)tumble(p,v,nx,nz)
            else move(p,nx*Math.min(.3-d+.01,6*dt),nz*Math.min(.3-d+.01,6*dt),probe)
          }else if(!down&&p.does!=='leap')dodge(p,v)
        }
        for(const car of police)if(!down&&p.does!=='leap'&&(p.x-car.pos.x)**2+(p.z-car.pos.z)**2<70*70)dodge(p,car)
        switch(p.does){
          case 'leap':
            fly(p,dt)
            if(p.t>p.wait)act(p,p.seed<.45?'fist':'pause',1.8)
            break
          case 'fall':{
            fly(p,dt)
            const drag=Math.exp(-2.2*dt)
            p.vx*=drag;p.vz*=drag
            if(p.t>p.wait)act(p,'rise',1.1)
            break
          }
          case 'rise':if(p.t>p.wait)act(p,'brush',1.8);break
          case 'brush':if(p.t>p.wait)act(p,p.seed<.7?'fist':'pause',2);break
          case 'fist':
            turn(p,Math.atan2(v.pos.x-p.x,p.z-v.pos.z),dt)
            if(p.t>p.wait)resume(p)
            break
          case 'pause':if(p.t>p.wait)resume(p);break
          case 'look':
            turn(p,Math.atan2(p.to.x-p.from.x,p.from.z-p.to.z),dt)
            if(p.t>1&&safe(p,v,cars)){act(p,'walk');p.crossing=true}
            // Tired of waiting, back the way they came.
            else if(p.t>25){const s=p.from;act(p,'walk');p.from=p.to;p.to=s}
            break
          case 'walk':speed=walk(p,dt,v,foot)
        }
        if(foot&&!down){
          const dx=p.x-foot.x,dz=p.z-foot.z,d=Math.hypot(dx,dz)
          if(d<.7&&d>0)move(p,dx/d*(.7-d),dz/d*(.7-d),probe)
        }
        p.speed+=(speed-p.speed)*Math.min(1,8*dt)
        const ground=wading(p.x,p.z)
        // Every other step leaves a hole to one side.
        if(!p.air&&Math.hypot(p.x-p.trod.x,p.z-p.trod.z)>.55){
          const deep=fallen(p.x,p.z),side=p.trod.side*.1,x=p.x+Math.cos(p.yaw)*side,z=p.z+Math.sin(p.yaw)*side
          p.trod={x:p.x,z:p.z,side:-p.trod.side}
          if(deep>.06)press(x,z,x+Math.sin(p.yaw)*.2,z-Math.cos(p.yaw)*.2,.2,deep*.4)
        }
        p.y+=(ground-p.y)*Math.min(1,12*dt)
        if(Math.abs(ground-p.y)>1)p.y=ground
        if(p.crossing)crossing.push(p)
      }
    },
  }
  // An umbrella would turn inside out in a storm.
  function needsHood(p:Person){return bad>.75||bad>.1&&!carries(p)}
  // They hurry in the rain.
  function pace(p:Person){return p.pace*(1+.45*bad)}
  function turn(p:Person,to:number,dt:number){
    p.yaw+=Math.atan2(Math.sin(to-p.yaw),Math.cos(to-p.yaw))*Math.min(1,7*dt)
  }
  function resume(p:Person){
    if(p.astray)p.from=p.to=closest(p.x,p.z)
    act(p,'walk')
  }
  function walk(p:Person,dt:number,v:Vehicle,foot:Spot|undefined){
    const {from,to}=p,l=Math.hypot(to.x-from.x,to.z-from.z),room=p.astray||p.narrow||!l?0:Math.min(from.room,to.room)
    // Keep right.
    const tx=to.x-(l&&(to.z-from.z)/l*room),tz=to.z+(l&&(to.x-from.x)/l*room)
    const dx=tx-p.x,dz=tz-p.z,d=Math.hypot(dx,dz),step=pace(p)*(p.crossing?1.15:1)*dt
    if(d<=step){
      p.x=tx;p.z=tz;p.astray=false
      next(p)
      return pace(p)
    }
    let ux=dx/d,uz=dz/d
    turn(p,Math.atan2(ux,-uz),dt)
    // Neither into a vehicle nor into the player on foot, nor through someone else.
    const x=p.x+ux*.8,z=p.z+uz*.8
    if(!p.crossing&&Math.abs(v.pos.y-p.y)<2.2&&carOffset(x,z,v).d<.6||foot&&Math.hypot(x-foot.x,z-foot.z)<.7){
      if(p.t>3){p.t=0;p.to=from===to?from.links[0].to:from;p.from=to}
      return 0
    }
    if(!p.astray)for(const q of near)if(q!==p&&Math.abs(q.x-x)<.8&&Math.abs(q.z-z)<.8){
      const side=(q.x-p.x)*-uz+(q.z-p.z)*ux>0?-1:1,sx=-uz*side*.7,sz=ux*side*.7
      if(p.crossing||walkable(p.x+sx*.6,p.z+sz*.6)){ux=ux*.7+sx;uz=uz*.7+sz}
      break
    }
    if(p.astray){
      if(!move(p,ux*step,uz*step,probe))return pace(p)
      // Something is in the way back: try the next place from here.
      if(p.t>4){p.t=0;p.to=p.from=closest(p.x+(random()-.5)*16,p.z+(random()-.5)*16)}
      return pace(p)*.6
    }
    if(!p.crossing&&carriageway(p.x+ux*step,p.z+uz*step)){
      // Keeping right would cut a corner of the road: back to the middle of the way until the next stop.
      p.narrow=true
      const t=l?Math.max(0,Math.min(1,((p.x-from.x)*(to.x-from.x)+(p.z-from.z)*(to.z-from.z))/(l*l))):0
      ux=from.x+(to.x-from.x)*t-p.x;uz=from.z+(to.z-from.z)*t-p.z
      const off=Math.hypot(ux,uz)||1
      ux/=off;uz/=off
    }
    p.x+=ux*step;p.z+=uz*step
    return pace(p)
  }
}
