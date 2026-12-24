import * as T from 'three/webgpu'
import type {Detail,TreeMaker,TreeShape} from './treeShapes.js'

// The spruces and pines. A tree is first laid out as stem, limbs and the sprays they bear, from the numbers of its variant, and then drawn in
// one of three details from that same layout. The pictures are drawn needle by needle: a spray is a whole bough, not a twig.

const {sin,cos,PI,max,min,hypot}=Math,tau=2*PI
type P=[x:number,y:number,z:number]
const mixed=(a:number,b:number,t:number)=>a+(b-a)*t,unit=([x,y,z]:P):P=>{const l=hypot(x,y,z)||1;return [x/l,y/l,z/l]}
const along=([x,y,z]:P,[a,b,c]:P,t:number):P=>[x+a*t,y+b*t,z+c*t]
const ramp=(a:number,b:number,x:number)=>{const t=min(1,max(0,(x-a)/(b-a)));return t*t*(3-2*t)}
function numbers(seed:number){
  return ()=>(seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296
}
type Random=()=>number

/** Where each spray is in the picture: its left, bottom, right and top, as parts of the whole. */
const tile=(x:number,y:number,w:number,h:number)=>[x/8,1-(y+h)/6,(x+w)/8,1-y/6] as const
const BOUGHS=[tile(0,0,2,4),tile(2,0,2,4)],COMB=tile(4,0,4,2),FAN=tile(4,2,2,2),LEADER=tile(6,2,1,2),DEAD=tile(7,2,1,2)
const CLOUDS=[tile(0,4,2,2),tile(2,4,2,2),tile(6,4,2,2)],STAR=tile(4,4,2,2)

function parts(names:Record<string,number>){
  const data=Object.entries(names).map(([name,size])=>({name,size,list:[] as number[]})),index:number[]=[]
  let count=0
  return {
    index,
    point(...values:number[][]){data.forEach((d,i)=>d.list.push(...values[i]));return count++},
    done(){
      const g=new T.BufferGeometry()
      for(const {name,size,list} of data)g.setAttribute(name,new T.Float32BufferAttribute(list,size))
      g.setIndex(index)
      return g
    },
  }
}
function drawing(){
  const wood=parts({position:3,normal:3,uv:2,give:2,tone:1}),sprays=parts({position:3,normal:3,uv:2,give:2,light:2})
  return {
    /** A round stem or limb through `path`, that ends in a point. */
    tube(path:P[],radius:(t:number)=>number,sides:number,own:number,gives:number,tone:(y:number)=>number){
      const n=path.length-1,first=path.map((p,i)=>{
        const [a,b]=[path[max(0,i-1)],path[min(n,i+1)]],d=unit([b[0]-a[0],b[1]-a[1],b[2]-a[2]]),e=unit(Math.abs(d[1])>.8?[0,-d[2],d[1]]:[d[2],0,-d[0]]),f:P=[d[1]*e[2]-d[2]*e[1],d[2]*e[0]-d[0]*e[2],d[0]*e[1]-d[1]*e[0]]
        const r=radius(i/n)
        return Array.from({length:sides+1},(_,j)=>{
          const c=cos(j/sides*tau),s=sin(j/sides*tau),out:P=[e[0]*c+f[0]*s,e[1]*c+f[1]*s,e[2]*c+f[2]*s]
          return wood.point(i<n?along(p,out,r):p,out,[j/sides,p[1]+hypot(p[0],p[2])],[gives*i/n,own],[tone(p[1])])
        })[0]
      })
      for(let i=0;i<n;i++)for(let j=0;j<sides;j++){
        const a=first[i]+j,b=first[i+1]+j
        wood.index.push(a,a+1,b)
        if(i<n-1)wood.index.push(a+1,b+1,b)
      }
    },
    /** A sheet of the picture `[l,b,r,t]`, bent over `nu` by `nv` squares. `at` says for a place on it, 0 to 1 across and up, where that is, how it is turned to the light, how much sky and how level. */
    sheet([l,b,r,t]:readonly [number,number,number,number],nu:number,nv:number,own:number,at:(u:number,v:number)=>{p:P,n:P,sky:number,level:number,give:number}){
      const from:number[]=[]
      for(let j=0;j<=nv;j++)for(let i=0;i<=nu;i++){
        const u=i/nu,v=j/nv,{p,n,sky,level,give}=at(u,v)
        // The lowest boughs lie on the ground.
        p[1]=max(p[1],.04)
        from.push(sprays.point(p,unit(n),[mixed(l,r,u),mixed(b,t,v)],[give,own],[min(1,sky),level]))
      }
      for(let j=0;j<nv;j++)for(let i=0;i<nu;i++){const a=from[j*(nu+1)+i];sprays.index.push(a,a+1,a+nu+1,a+1,a+nu+2,a+nu+1)}
    },
    done:():TreeShape=>({wood:wood.done(),sprays:sprays.done()}),
  }
}

/** Metres. `from` is where the live boughs begin, `full` how far down the crown it is widest, `sag` how far the lower boughs hang, `ragged` how uneven they are, `scale` how large a bough's picture is. */
type Spruce={wide:number,from:number,whorls:number,each:number,taper:number,sag:number,ragged:number,dead:number,scale:number,stem:number}
const spruces:Spruce[]=[
  {wide:1.75,from:.9,whorls:31,each:5,taper:.8,sag:.62,ragged:.28,dead:9,scale:2.1,stem:.125},
  {wide:1.4,from:.35,whorls:33,each:4.6,taper:.55,sag:.8,ragged:.22,dead:3,scale:1.9,stem:.11},
  {wide:1.35,from:3.4,whorls:25,each:4.4,taper:.6,sag:.75,ragged:.62,dead:22,scale:1.8,stem:.1},
  {wide:2.6,from:.3,whorls:28,each:5.8,taper:.85,sag:.5,ragged:.2,dead:0,scale:2.7,stem:.17},
  {wide:2.9,from:.15,whorls:20,each:5.6,taper:.95,sag:.2,ragged:.25,dead:0,scale:3.1,stem:.13},
]
const SPRUCE=13
function spruce(variant:number,detail:Detail){
  const s=spruces[variant],random=numbers(7001+variant*977),d=drawing(),fine=detail==='fine',rough=detail==='rough'
  const way=random()*tau,bow=(random()-.5)*.35,stem=(y:number):P=>{const b=bow*sin(y/SPRUCE*PI);return [cos(way)*b,y,sin(way)*b]}
  const rings=fine?8:rough?2:4
  d.tube(Array.from({length:rings+1},(_,i)=>stem(SPRUCE*.96*(i/rings)**1.3)),t=>s.stem*(1-t**1.3*.94)+(t?0:s.stem*.45),fine?8:rough?4:5,0,0,()=>0)
  let count=0
  for(let w=0;w<s.whorls;w++){
    const t=w/(s.whorls-.4),y0=mixed(s.from,SPRUCE-.6,t**.94),many=Math.round(s.each+random()*1.2-.6),turn=random()*tau
    const reach=s.wide*(1-t**1.25)**s.taper*mixed(.72,1,ramp(0,.16,t))+.24
    for(let k=0;k<many;k++){
      const a=turn+(k+(random()-.5)*.6)/many*tau,own=random(),long=reach*(1+(random()-.6)*2*s.ragged),y=y0+(random()-.5)*.35,pick=random()<.62?0:1,lost=random()<s.ragged*.35
      if(lost||long<.12)continue
      count++
      const turned=rough?1.5:detail==='plain'?1.18:1,out:P=[cos(a),0,sin(a)],side:P=[-out[2],0,out[0]],base=stem(y)
      const slope=mixed(-s.sag,.5,ramp(.3,1,t))+(random()-.5)*.28,lift=mixed(.3,.1,t)*(.4+own*1.1),path=(u:number):P=>along([base[0],max(.06,base[1]+long*(slope*u+lift*u**2.4)),base[2]],out,long*u*(1-.12*Math.abs(slope)))
      // A short bough shows the outer end of the picture, so that its twigs are as large as the others'.
      const [l,b,r,top]=BOUGHS[pick],cut=max(0,1-long/s.scale)*.62,half=max(long,s.scale*.42)*mixed(.27,.36,t)*turned,sky=(u:number)=>mixed(.22,1,u**.75)*mixed(.8,1,t)
      const low=t<.72
      if(!rough||count%4===0)d.sheet([l,mixed(b,top,cut),r,top],fine?2:rough?1:t<.35?2:1,fine?low?3:2:rough?1:2,own,(u,v)=>{
        const x=u*2-1,wing=Math.abs(x),p=along(path(v*(rough?1.08:1)),side,x*half)
        p[1]-=(fine||!rough&&t<.35?wing:0)*half*mixed(.75,.45,t)*(1-v*.4)
        return {p,n:[out[0]*.75+side[0]*x*.45,.62,out[2]*.75+side[2]*x*.45],sky:sky(v)*(1-.12*wing),level:mixed(.95,.6,wing),give:v}
      })
      // What hangs from it, seen from the side, and seen from its end.
      const deep=min(.95,max(.35,long*.46))*mixed(1,.6,t)*(rough?1.9:1)
      if(rough?count%2===1:t<(fine?.9:.78))d.sheet([mixed(COMB[0],COMB[2],cut),COMB[1],COMB[2],COMB[3]],fine&&low?2:1,1,own,(u,v)=>{
        const p=along(path(u),side,(own-.5)*.5*(1-v)*deep);p[1]+=deep*(v-.76)
        return {p,n:[out[0]+side[0]*(own-.5),.12+v*.3,out[2]+side[2]*(own-.5)],sky:sky(u)*mixed(.62,1,v),level:v*.45,give:u}
      })
      if(fine&&low)d.sheet(FAN,t<.4?2:1,1,own,(u,v)=>{
        const x=u*2-1,p=along(along(path(.66),side,x*half*1.15),out,-.35*half*x*x);p[1]+=deep*1.05*(v-.82)
        return {p,n:[out[0]+side[0]*x*.5,.1+v*.35,out[2]+side[2]*x*.5],sky:sky(.7)*mixed(.6,1,v),level:v*.5,give:.7}
      })
      if(fine&&t<.62)d.tube([path(0),path(.7)],u=>mixed(.1,.05,t)*.2*(1.3-u),3,own,.8,()=>0)
    }
  }
  if(!rough)for(let i=0;i<s.dead;i++){
    const y=mixed(.6,s.from+2.5,random()),a=random()*tau,long=.5+random()*.7,own=random(),out:P=[cos(a),-.25,sin(a)]
    if(fine||i%2)d.sheet(DEAD,1,1,own,(u,v)=>{const p=along(stem(y),out,v*long);p[1]+=(u-.5)*long*.5;return {p,n:[out[0],.3,out[2]],sky:.45,level:.1,give:v}})
  }
  for(let k=0;k<(fine?3:2);k++)d.sheet(LEADER,1,1,.5,(u,v)=>{
    const a=way+k*PI/(fine?3:2),x=(u-.5)*.72,p=stem(SPRUCE-1.45);p[1]+=1.45*v
    return {p:[p[0]+cos(a)*x,p[1],p[2]+sin(a)*x],n:[cos(a)*(u*2-1),.5,sin(a)*(u*2-1)],sky:1,level:.35,give:.2+.3*v}
  })
  return d.done()
}

/** `from` is where the crown begins, `wide` its reach and `high` where that is, 0 to 1 up the crown; `rise` how steeply its limbs go up, `cloud` the size of a cloud of needles, `stubs` how many dead limbs are below. */
type Pine={from:number,wide:number,high:number,limbs:number,rise:number,cloud:number,forks:number,bow:number,crook:number,stubs:number,stem:number}
const pines:Pine[]=[
  {from:8.6,wide:1.9,high:.35,limbs:19,rise:.35,cloud:1.05,forks:6.6,bow:.35,crook:.5,stubs:7,stem:.15},
  {from:9.6,wide:1.6,high:.5,limbs:15,rise:.5,cloud:1,forks:7,bow:-.6,crook:.7,stubs:10,stem:.135},
  {from:6.8,wide:2.2,high:.3,limbs:20,rise:.25,cloud:1.05,forks:6.4,bow:.9,crook:.8,stubs:6,stem:.16},
  {from:4,wide:3.7,high:.25,limbs:20,rise:.22,cloud:1.3,forks:7.4,bow:.3,crook:.6,stubs:3,stem:.24},
  {from:1.1,wide:2.9,high:.05,limbs:26,rise:.6,cloud:1.25,forks:4.8,bow:.15,crook:.25,stubs:0,stem:.15},
]
const PINE=15
function pine(variant:number,detail:Detail){
  const s=pines[variant],random=numbers(3301+variant*1409),d=drawing(),fine=detail==='fine',rough=detail==='rough',young=variant===4
  const way=random()*tau,kink=random()*tau,stem=(y:number):P=>{
    const t=y/PINE,b=s.bow*sin(t*PI*.85),c=.12*s.crook*sin(t*9+kink)*t
    return [cos(way)*b-sin(way)*c,y,sin(way)*b+cos(way)*c]
  }
  const tone=(y:number)=>ramp(PINE*.24,PINE*.5,y),rings=fine?11:rough?2:5
  d.tube(Array.from({length:rings+1},(_,i)=>stem((PINE-.7)*(i/rings)**1.15)),t=>s.stem*(t>.99?.1:1-t*.78)+(t?0:s.stem*.35),fine?9:rough?4:5,0,0,tone)
  let count=0
  /** A cloud of needles whose limb comes in from below, towards `out`. */
  const cloud=(at:P,out:P,size:number,own:number,sky:number,give:number)=>{
    count++
    if(rough&&count%5>1)return
    const big=size*(rough?1.6:detail==='plain'?1.12:1),heart=along(at,[0,1,0],big*.3),n=([x,y,z]:P):P=>[(x-heart[0])/big*1.1+out[0]*.5,(y-heart[1])/big*1.2+.6,(z-heart[2])/big*1.1+out[2]*.5]
    const cards=fine?3:2
    for(let k=0;k<cards;k++){
      const a=own*tau+k*PI/cards,lean=(own*7+k*.37)%1*.5-.25
      d.sheet(CLOUDS[Math.floor(own*17+k)%(young?3:2)],1,1,own,(u,v)=>{
        const x=(u-.5)*big*1.08,h=v*big*.94,p:P=[at[0]+cos(a)*x+sin(a)*lean*h+out[0]*h*.25,at[1]+h-big*.1,at[2]+sin(a)*x-cos(a)*lean*h+out[2]*h*.25]
        return {p,n:n(p),sky:sky*mixed(.55,1.05,v),level:v*.5,give:give+.1*v}
      })
    }
    // Its top, a shallow dome tipped outwards.
    if(!rough)d.sheet(STAR,fine?2:1,fine?2:1,own,(u,v)=>{
      const x=(u-.5)*big*1.1,z=(v-.5)*big*1.1,c=cos(own*40),e=sin(own*40),dx=x*c-z*e,dz=x*e+z*c,fall=(dx*out[0]+dz*out[2])*(own*1.1-.1)+(x*x+z*z)/big*(fine?.7:.2)
      const p:P=[at[0]+dx+out[0]*big*.12,at[1]+big*(fine?.56:.45)-fall,at[2]+dz+out[2]*big*.12]
      return {p,n:n(p),sky:sky*.98,level:.95,give:give+.1}
    })
  }
  for(let i=0;i<s.limbs;i++){
    const t=(i+random()*.7)/s.limbs,y=mixed(s.from,PINE-1.5,t),a=i*2.4+random()*.9,own=random()
    const reach=s.wide*mixed(.62,1,ramp(0,s.high,t))*(1-ramp(s.high,1.12,t)*.86)*(.72+random()*.5),rise=s.rise+t*.55+(random()-.5)*.3
    // Crooked: every length of a limb turns a little, and the end lifts.
    const path:P[]=[stem(y)],lengths=4
    let b=a,up=young?rise:rise-.25
    for(let j=0;j<lengths;j++){b+=(random()-.5)*s.crook*1.3;up+=(random()-.3)*s.crook*.45;path.push(along(path[j],unit([cos(b),up,sin(b)]),reach/lengths))}
    const at=(u:number):P=>{const f=min(lengths-.001,u*lengths),j=Math.floor(f),[p,q]=[path[j],path[j+1]];return [mixed(p[0],q[0],f-j),mixed(p[1],q[1],f-j),mixed(p[2],q[2],f-j)]}
    if(!rough)d.tube(fine?path:[path[0],path[2],path[4]],u=>max(.012,s.stem*mixed(.36,.2,t)*(1-u*.75)*min(1,.5+reach/s.wide*.5)),fine?4:3,own,.8,()=>1)
    const sky=(u:number)=>mixed(.42,1,min(1,u*.75+t*.45))
    cloud(at(1),unit([cos(b),0,sin(b)]),s.cloud*mixed(1,.8,t),own,sky(1),.9)
    const forks=Math.round(s.forks*min(1,.35+reach/s.wide*.75)+random()*.8-.4)
    for(let k=0;k<forks;k++){
      const u=mixed(young?.25:.36,.85,(k+random()*.6)/max(1,forks)),from=at(u),turned=b+(k%2?1:-1)*(.65+random()*.6),long=reach*.36*(1.25-u*.6)+.1,fork=random(),out:P=[cos(turned),0,sin(turned)],end=along(from,[out[0],random()*1.3-.05,out[2]],long*(.7+fork*.7))
      if(fine)d.tube([from,end],w=>.02*(1-w*.5),3,own,.9,()=>1)
      cloud(end,out,s.cloud*(.72+random()*.3)*mixed(1,.85,t),fork,sky(u),.6+u*.3)
    }
  }
  cloud(stem(PINE-1),[0,0,0],1.05,.3,1,.3)
  if(!rough)for(let i=0;i<s.stubs;i++){
    const y=mixed(PINE*.2,s.from+.8,random()),a=random()*tau,long=.25+random()**2*1.1,p=stem(y),out:P=[cos(a),(random()-.6)*.5,sin(a)]
    if(fine||i%2)d.tube([p,along(along(p,out,long*.6),[0,-.1,0],long),along(p,out,long)],u=>.022*(1-u*.6),3,.5,.3,()=>.35)
  }
  return d.done()
}

/** Spruces: 0 of the forest, 1 slender and dense to the ground, 2 thin and ragged, 3 broad, of a yard, 4 young and bushy. Pines: 0 to 2 of the forest, with
 *  high crowns, the last one bent, 3 grown in the open, 4 young and conical. The young ones are as tall as the rest and look right at a third of that. */
export const conifers:TreeMaker={
  kinds:['spruce','pine'],
  size:{spruce:{tall:SPRUCE,wide:3.8},pine:{tall:PINE,wide:4.8}},
  variants:kind=>kind==='pine'?pines.length:spruces.length,
  shape:(kind,variant,detail)=>kind==='pine'?pine(variant,detail):spruce(variant,detail),
  pictures:{sprays:'conifers.avif',bark:{spruce:'spruce-bark.avif',pine:'pine-trunk.avif'}},
}
