import type {Gait} from './animalModel.js'
import {decks} from '../map/bridge.js'
import {roads} from '../map/roads.js'
import signs from '../town/signs.json' with {type:'json'}
import {point,ring,routeStart,length} from '../render/stage.js'
import {cover,disc,inside,onRiver} from '../map/surfaces.js'

// The reindeer and moose on the roads out of the town, without the scene: when and where they turn up, and what they do about
// whoever comes. There is one herd at a time, some way ahead on the road that the player drives. animalModel.ts draws them.
export type Kind='reindeer'|'moose'
type Spot={x:number,z:number}
export type Animal=Spot&{
  kind:Kind,size:number,kit:number,dye:readonly [number,number,number],seed:number
  // Which way it faces, as a vehicle's angle, and how fast it goes that way.
  yaw:number,speed:number
  does:'graze'|'stand'|'go'|'leap'
  // Where it goes, how fast, and for how long it stays at what it does.
  to:Spot,pace:number,due:number
  // How far through a leap it is, 0 to 1, how high that has it, and which way it flies in m/s.
  leap:number,air:number,vx:number,vz:number
  // What it turns its head to, and how many seconds before a car would reach it it moves.
  look?:Spot,nerve:number
  // For how long it still trots along ahead of a car.
  leads:number
  // The way round what stands before it, and when it looks again.
  veer:number,feel:number
  // Whether the player is near enough for the snow under it to count.
  near:boolean,gait?:Gait
}
/** Whoever may run into them: the player's vehicle and the traffic. `half` and `width` are half its length and width. */
export type Comer=Spot&{angle:number,speed:number,half:number,width:number,horn?:boolean}
type Place=Spot&{angle:number,half:number,reindeer:number,moose:number}

const {hypot,sin,cos,abs,min,max,random,sign,PI}=Math
const between=(a:number,b:number)=>a+(b-a)*random(),wrap=(a:number)=>Math.atan2(sin(a),cos(a)),off=(a:Spot,b:Spot)=>hypot(a.x-b.x,a.z-b.z)
const bearing=(a:Spot,b:Spot)=>Math.atan2(b.x-a.x,a.z-b.z)

// The signs that warn of moose, with the way of the traffic that reads them: the stretch begins there.
const warned=(signs as unknown as [number,number,number,string[]][]).filter(([,,,boards])=>boards.includes('A20.1')).map(([x,z,degrees])=>({x,z,dx:sin(degrees*PI/180),dz:-cos(degrees*PI/180)}))
const CHURCHYARD={x:815,z:120},TOWN=620
const street=Array.from({length:Math.ceil((length-routeStart)/60)},(_,i)=>point(routeStart+i*60))
/** Whether a place is one for animals: out of the town, off the bridges and away from the churchyard. */
export const wild=(p:Spot)=>off(p,CHURCHYARD)>500&&off(p,ring)>450&&street.every(q=>off(p,q)>TOWN)&&
  decks.every(d=>hypot(p.x-d.x,p.z-d.z)>(d.to-d.from)/2+90)&&inside(p.x,p.z,45)
/** Without a look at the ground, whose map is worked out near the player only: every 40 m of the roads out there, and how likely each kind is on them: moose by the small ones and where a sign warns of them. */
export function findPlaces(){
  const places:Place[]=[]
  for(const {kind,name,coords,profile:{half,rank}} of roads){
    if(rank<3||rank>8||kind==='service'||kind==='cycleway'||kind==='footway'||kind==='trunk_link')continue
    let left=20
    for(let i=1;i<coords.length;i++){
      const [x,z]=coords[i-1],[u,w]=coords[i],d=hypot(u-x,w-z)
      for(;left<d;left+=40){
        const p={x:x+(u-x)*left/d,z:z+(w-z)*left/d}
        if(!wild(p))continue
        const sign=warned.some(s=>{const on=(p.x-s.x)*s.dx+(p.z-s.z)*s.dz;return on>0&&on<1500&&abs((p.x-s.x)*s.dz-(p.z-s.z)*s.dx)<250})
        const big=name==='Nelostie'
        places.push({...p,angle:Math.atan2(u-x,z-w),half,reindeer:big?.35:1,moose:sign?6:big?.15:rank<5?1.6:1})
      }
      left-=d
    }
  }
  return places
}

const HERD=[3,4,4,5,5,6,7],RADIUS={reindeer:.55,moose:.8}
// How far ahead they turn up, when they are let go, and how many metres of road lie between two meetings.
const FROM=300,TO=520,GONE=680,APART=[2200,5200] as const
const blocked=(x:number,z:number,r=.6)=>!inside(x,z,8)||cover(x,z)==='solid'||cover(x,z)==='ice'||onRiver(x,z)||!!disc(x,z,r)

export function createAnimals(){
  // `?poro` and `?hirvi` in the page's address bring that kind, soon and again and again.
  const asked:Kind|undefined=/[?&]hirvi\b/.test(location.search)?'moose':/[?&]poro\b/.test(location.search)?'reindeer':undefined
  const animals:Animal[]=[]
  const places=findPlaces()
  let nearby:Place[]=[],road:Place|undefined,due=asked?60:between(900,2600),wait=0

  const one=(kind:Kind,size:number,kit:number,p:Spot,does:Animal['does']):Animal=>{
    const shade=between(.82,1.12),pale=kind==='reindeer'&&random()<.09
    return {...p,kind,size,kit,dye:pale?[1.9,1.95,2.05]:[shade*between(.97,1.05),shade,shade*between(.94,1.02)],seed:random(),yaw:between(-PI,PI),speed:0,does,to:p,pace:0,
      due:between(3,14),leap:0,air:0,vx:0,vz:0,nerve:between(1.7,3.6),leads:0,veer:0,feel:0,near:false}
  }
  // A free place beside the road, so many metres along it and to its right.
  function beside({x,z,angle}:Place,along:number,across:number){
    for(let i=0;i<8;i++){
      const u=x+sin(angle)*along+cos(angle)*across,w=z-cos(angle)*along+sin(angle)*across
      if(!blocked(u,w)&&animals.every(a=>off(a,{x:u,z:w})>1.6))return {x:u,z:w}
      along+=between(-5,5);across+=across>0?.8:-.8
    }
  }
  /** Brings a herd to a place. `winter` says whether the bulls have shed their antlers. */
  function gather(at:Place,kind:Kind,winter:boolean){
    animals.length=0;road=at;nearby=places.filter(q=>off(q,at)<260)
    const add=(along:number,across:number,...looks:[size:number,kit:number,does:Animal['does']])=>{const p=beside(at,along,across);if(p)animals.push(one(kind,looks[0],looks[1],p,looks[2]))}
    const side=random()<.5?-1:1
    if(kind==='moose'){
      const family=random()<.4
      add(0,side*between(0,at.half+3),family?.93:between(.96,1.04),+(!family&&!winter),'stand')
      if(family)add(-3,side*(at.half+3),.64,0,'stand')
    }else{
      const n=HERD[Math.floor(random()*HERD.length)]
      for(let i=0;i<n;i++){
        const on=i<2||random()<.25,calf=i>1&&random()<.3
        add(between(-13,13),on?between(-at.half*.7,at.half*.7):(random()<.7?side:-side)*between(at.half+2,at.half+11),calf?between(.68,.76):between(.92,1.08),+!calf+(random()<.45?2:0),on&&random()<.6?'stand':'graze')
      }
    }
  }
  /** Finds a place ahead of whoever goes `way` at p, weighted by how likely the kind is there. */
  function choose(p:Spot,way:number,kind:Kind){
    const near=places.filter(q=>{const d=off(p,q);return d>FROM&&d<TO&&cos(bearing(p,q)-way)>.85})
    let pick=random()*near.reduce((sum,q)=>sum+q[kind],0)
    return near.find(q=>(pick-=q[kind])<0)
  }

  // Off the road on the side it is on, or on `side`, some metres past the edge.
  function away(a:Animal,side:number,pace:number,far=between(6,14)){
    if(!road)return
    const {x,z,angle,half}=line(a),along=between(-3,6)*(random()<.5?1:-1)
    a.does='go';a.pace=pace;a.leads=a.veer=a.feel=0
    a.to={x:x+cos(angle)*side*(half+far)+sin(angle)*along,z:z+sin(angle)*side*(half+far)-cos(angle)*along}
  }
  // The road beside an animal: the nearest of the places, whose road goes on straight for the 20 m to the next.
  function line(a:Spot){
    let best=road!,least=Infinity
    for(const p of nearby){const d=off(a,p);if(d<least){least=d;best=p}}
    const {x,z,angle,half}=best,on=(a.x-x)*sin(angle)-(a.z-z)*cos(angle)
    return {x:x+sin(angle)*on,z:z-cos(angle)*on,angle,half,right:(a.x-x)*cos(angle)+(a.z-z)*sin(angle)}
  }

  function jump(a:Animal,c:Comer,side:number,need:number){
    // Across the car's way and a little on with it, far enough to be clear when it lands.
    const fast=min(9,max(3.4,need/.5)),on=min(4,abs(c.speed)*.25)*sign(c.speed||1)
    a.does='leap';a.leap=a.leads=a.veer=0
    a.vx=cos(c.angle)*side*fast+sin(c.angle)*on;a.vz=sin(c.angle)*side*fast-cos(c.angle)*on
  }
  function heed(a:Animal,comers:readonly Comer[],dt:number){
    const r=RADIUS[a.kind]*a.size
    let look:Comer|undefined,close=Infinity
    for(const c of comers){
      const way=sign(c.speed||1),dx=a.x-c.x,dz=a.z-c.z,d=hypot(dx,dz)
      if(d>150)continue
      const ahead=(dx*sin(c.angle)-dz*cos(c.angle))*way,across=dx*cos(c.angle)+dz*sin(c.angle),fast=abs(c.speed),gap=ahead-c.half-r,need=c.width+r+.45-abs(across)
      if(ahead>-6&&d<close&&(d<45||fast>1.5||c.horn)){look=c;close=d}
      if(a.does==='leap'||gap<-c.half*2-1)continue
      const left=gap/max(fast,.5),side=(across||a.seed-.5)>0?1:-1
      if(need>0&&fast>3&&left<min(1.15,.45+need*.22)){jump(a,c,side,need);continue}
      if(gap<0)continue
      if(need>-.7&&(left<a.nerve||c.horn&&d<70||fast<3&&gap<9)&&a.leads<=0&&(a.does!=='go'||a.pace<2.5)){
        const {angle,right}=line(a),home=abs(right)>.6?sign(right):side
        // Reindeer often trot on along the road ahead of a slow car, for a while.
        if(a.kind==='reindeer'&&fast<13&&!c.horn&&a.seed<.75){
          a.leads=between(4,11);a.does='go'
          a.veer=cos(angle-c.angle)*way>0?0:PI
        }else away(a,home,left<2.4||c.horn?between(4.5,6.5):between(2.2,3.6))
      }else if(c.horn&&d<55&&a.does!=='go')away(a,sign(line(a).right)||side,between(3,5),between(9,18))
      // It keeps its distance while it leads, and gives way in the end.
      if(a.leads>0){a.pace=min(a.kind==='moose'?11:9,max(2.6,fast+(gap<14?1.6:gap<26?.3:-2)));if((a.leads-=dt)<=0||gap<4)away(a,sign(line(a).right)||side,max(4,a.speed))}
    }
    a.look=look
    // It lifts its head from the grass for a car that comes near.
    if(look&&close<75&&a.does==='graze'&&close/max(4,abs(look.speed))<5+a.seed*3){a.does='stand';a.due=between(3,7)}
  }
  function idle(a:Animal,busy:boolean){
    const {right,half,angle}=line(a),on=abs(right)<half+1,side=right<0?-1:1
    // Those that drivers wait for go sooner or later.
    if(on&&(busy||random()<.5)){away(a,random()<.6?side:-side,between(.9,1.4));return}
    const cross=!busy&&random()<(a.kind==='moose'?.45:.3)
    if(cross){away(a,random()<.55?-side:side,between(.8,1.3),random()<.4?-half:between(2,9));return}
    a.does=a.does==='graze'||random()<.4?'stand':'graze';a.due=between(4,15)
    if(random()<.5){const to=angle+between(-1,1)+(random()<.5?PI:0),d=between(2,6);a.does='go';a.pace=between(.6,1.1);a.to={x:a.x+sin(to)*d,z:a.z-cos(to)*d}}
  }
  function go(a:Animal,dt:number){
    if(a.does==='leap'){
      a.leap=min(1,a.leap+dt/.72);a.air=sin(PI*a.leap)*(a.kind==='moose'?.7:.85)*a.size
      a.x+=a.vx*dt;a.z+=a.vz*dt
      a.yaw+=max(-9*dt,min(9*dt,wrap(Math.atan2(a.vx,-a.vz)-a.yaw)))
      a.speed=hypot(a.vx,a.vz)
      if(a.leap===1){a.air=0;a.does='go';a.pace=5.5;a.to={x:a.x+a.vx*2,z:a.z+a.vz*2}}
      return
    }
    let want=0,to=a.yaw
    if(a.does==='go'){
      want=a.pace
      if(a.leads>0){
        // Along the road and back towards its own side of the middle.
        const {angle,right,half}=line(a),turned=a.veer?-1:1
        to=angle+a.veer+max(-.5,min(.5,((a.seed-.5)*half-right)*.25))*turned
      }else{
        to=bearing(a,a.to)
        if(off(a,a.to)<max(.6,a.speed*.35)){a.does='stand';a.due=abs(line(a).right)<road!.half?between(6,18):between(1,4);want=0}
        else if((a.feel-=dt)<0){
          // Round trunks and fences, the shorter way.
          a.feel=.15
          const free=[0,.5,-.5,1,-1,1.6,-1.6].find(t=>!blocked(a.x+sin(to+t)*1.7,a.z-cos(to+t)*1.7,.45*a.size))
          if(free===undefined){a.does='stand';a.due=2}else a.veer=free
        }
        to+=a.veer
      }
    }
    const turn=wrap(to-a.yaw)
    // Nobody turns on the spot: it steps round.
    if(want&&abs(turn)>1.2)want=min(want,1.6)
    a.speed+=max(-7*dt,min((a.pace>3?7:2.5)*dt,want-a.speed))
    a.yaw+=max(-1,min(1,turn*3))*dt*(1+min(2,a.speed*.6))*(a.speed>.1?1:0)
    a.x+=sin(a.yaw)*a.speed*dt;a.z-=cos(a.yaw)*a.speed*dt
  }
  // Whatever happens, nobody is ever touched.
  function spare(a:Animal,c:Comer){
    const r=RADIUS[a.kind]*a.size,dx=a.x-c.x,dz=a.z-c.z,on=dx*sin(c.angle)-dz*cos(c.angle),across=dx*cos(c.angle)+dz*sin(c.angle),need=c.width+r-abs(across)
    if(need<=0||abs(on)>c.half+r)return
    const side=across<0?-1:1
    a.x+=cos(c.angle)*side*need;a.z+=sin(c.angle)*side*need
    if(a.does!=='leap'&&abs(c.speed)>1)jump(a,c,side,1.5)
  }

  return {
    animals:animals as readonly Animal[],
    gather,
    /**
     * Moves them. `p` is the player, who went `far` metres `way` since the last frame. While `quiet`, on the clock, none come and
     * those that are there make off. `dark` is how much of the night there is, when moose are about.
     */
    step(dt:number,{p,way,far,comers,quiet,dark,winter}:{p:Spot,way:number,far:number,comers:readonly Comer[],quiet:boolean,dark:number,winter:boolean}){
      if(!animals.length){
        if(quiet)return
        due-=min(far,60*dt)
        if(due>0||(wait-=dt)>0)return
        wait=.7
        const kind=asked??(random()<.04+.2*dark?'moose':'reindeer'),at=choose(p,way,kind)
        if(at)gather(at,kind,winter)
        return
      }
      const d=animals.reduce((least,a)=>min(least,off(a,p)),Infinity)
      if(d>(quiet?170:GONE)){animals.length=0;due=asked?100:between(...APART);return}
      const waits=comers.some(c=>abs(c.speed)<3&&animals.some(a=>off(a,c)<18))
      for(const a of animals){
        a.near=off(a,p)<100
        if(quiet&&a.does!=='leap'&&a.does!=='go'&&abs(line(a).right)<road!.half+5)away(a,sign(line(a).right)||1,5,18)
        heed(a,comers,dt)
        if(a.does!=='leap'&&a.does!=='go'&&(a.due-=dt)<0)idle(a,waits)
        go(a,dt)
        // They give each other room.
        for(const b of animals)if(b!==a){const gap=off(a,b),room=1.15*(a.size+b.size)/2*(a.kind==='moose'?1.7:1);if(gap<room&&gap>.01){a.x+=(a.x-b.x)/gap*(room-gap)*min(1,dt*2);a.z+=(a.z-b.z)/gap*(room-gap)*min(1,dt*2)}}
        for(const c of comers)spare(a,c)
      }
    },
  }
}
