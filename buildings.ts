import * as T from 'three/webgpu'
import {materialColor} from 'three/tsl'
import town,{type Building} from './town.js'
import {altitude} from './elevation.js'
import {breathe} from './pace.js'
import {column} from './cells.js'
import {drop} from './levels.js'
import {night} from './daytime.js'
import {buildingLights} from './lights.js'
import {roads} from './roads.js'
import {houses,type Look,type Own} from './houses.js'
import {pictures,shellMaterial,surfaces,trimMaterial,windowMaterial,type Surface} from './houseSurfaces.js'
import {landmarks,modelAt} from './landmarks.js'
import {mergedLater,SURFACED,type Packed} from './merge.js'
import type {models as loaded} from './models.js'
import type {Solid} from './collide.js'

const {buildings,route}=town
const housing=[
  [0x9b4332,0x44484c,0xf2e5d0], [0xd2b87e,0x693e35,0xf4ead8],
  [0xbfc6bf,0x414951,0xf2efe2], [0xe4dfd0,0x555351,0xf0ece2],
  [0x9db0ab,0x4a4b41,0xe8e7d8], [0x8a342c,0x6b6f72,0xf0ece4],
  [0xdcc98f,0x8a4a40,0xf4f0e4], [0xe8e6df,0x3c4046,0xf2f0ea],
  [0xa9b4ba,0x3a3e44,0xf1f2f0], [0x8a5b40,0x3f3b39,0xe9e0d0],
]
const area=(p:number[][])=>p.reduce((sum,[x,z],i)=>{
  const [u,v]=p[(i+1)%p.length]
  return sum+x*v-u*z
},0)/2

// Houses face their nearest street, and only those near one get windows and doors.
const boxed=(lines:number[][][])=>lines.map(line=>{
  const xs=line.map(p=>p[0]),zs=line.map(p=>p[1])
  return {line,x0:Math.min(...xs),x1:Math.max(...xs),z0:Math.min(...zs),z1:Math.max(...zs)}
})
const streets=boxed([route,...town.roads.filter(([kind])=>!['cycleway','footway','path','track','bridleway'].includes(kind)).map(([,,line])=>line)])
const ploughed=[...streets,...boxed(town.parking.map(lot=>[...lot,lot[0]]))]

// Whether a road or a path runs over a place.
const paths=boxed(roads.map(road=>road.coords)).map((box,i)=>({...box,half:roads[i].profile.half+.15}))
const onRoad=(x:number,z:number)=>paths.some(path=>nearest(x,z,[path],path.half).distance<path.half)

function nearest(x:number,z:number,lines=streets,most=Infinity){
  let distance=most**2,position
  for(const {line,x0,x1,z0,z1} of lines)if(Math.max(0,x0-x,x-x1)**2+Math.max(0,z0-z,z-z1)**2<distance)for(let i=1;i<line.length;i++){
    const [a,b]=line[i-1],[u,v]=line[i]
    const dx=u-a,dz=v-b
    const t=T.MathUtils.clamp(((x-a)*dx+(z-b)*dz)/(dx*dx+dz*dz||1),0,1)
    const p=a+t*dx,q=b+t*dz,d=(x-p)**2+(z-q)**2
    if(d<distance){distance=d;position=[p,q]}
  }
  return {distance:Math.sqrt(distance),position}
}

function style(kind:string,name:string,size:number,variant:number):Look{
  if(kind==='retail'||kind==='commercial'){
    return ['shop','brick',0xbca28a,0x525654,0xe6e2d9,3.45,.085]
  }
  if(['school','hospital','public','sports_hall','service','industrial'].includes(kind)||name==='Seurantalo'){
    const timber=name==='Seurantalo'
    const wall=timber?0xa64c38:kind==='hospital'?0xd1c4ad:variant%2?0xa66e55:0xc2b498
    const height=kind==='school'?6.25:kind==='hospital'?3.76:kind==='sports_hall'?6.9:4.15
    return ['civic',timber?'siding':'brick',wall,0x515453,0xe4e5e0,height,timber?.30:.10]
  }
  const [wall,roof,trim]=housing[variant%housing.length]
  if(size<32||['shed','garage','roof'].includes(kind))return ['shed','siding',wall,roof,trim,2.5,.24]
  const large=size>185&&kind!=='terrace'&&variant%4===0
  return ['home',variant%6===5?'plaster':'siding',wall,roof,trim,large?5.05:2.79,variant%4===0?.37:.55]
}

/** An upright block of a building: its middle, which way its ridge runs, its length along that, half its width, how high the ridge is above the eaves, which of its ends show a gable, and how far its other end reaches in under the roof of the house. */
export type Block={x:number,z:number,dx:number,dz:number,len:number,half:number,rise:number,ends:[boolean,boolean],inner:number}

const convex=(points:number[][])=>points.every(([x,z],i)=>{
  const [u,v]=points[(i+1)%points.length],[p,q]=points[(i+2)%points.length]
  return (u-x)*(q-v)-(v-z)*(p-u)>-.05
})
// Cuts an outline into blocks, the largest first, each under a roof of its own. One without square corners gives none if it is convex, and else blocks that fit it roughly.
function blocks(points:number[][],cx:number,cz:number,main:{dx:number,dz:number},pitch:number,most:number):Block[]{
  const {dx,dz}=main,local=points.map(([x,z])=>[(x-cx)*dx+(z-cz)*dz,(x-cx)*-dz+(z-cz)*dx])
  const askew=local.some((p,i)=>{const q=local[(i+1)%local.length],u=Math.abs(q[0]-p[0]),v=Math.abs(q[1]-p[1]);return Math.min(u,v)>.4&&Math.min(u,v)>.17*Math.max(u,v)})
  if(askew&&convex(points))return []
  const lines=[0,1].map(k=>{
    const groups:number[][]=[]
    for(const v of local.map(p=>p[k]).sort((a,b)=>a-b)){const last=groups.at(-1);if(last&&v-last[0]<(askew?2.4:.55))last.push(v);else groups.push([v])}
    return groups.map(g=>g.reduce((a,b)=>a+b)/g.length)
  })
  const [us,vs]=lines,inside=(u:number,v:number)=>local.reduce((odd,[a,b],i)=>{
    const [c,d]=local[(i+1)%local.length]
    return b>v!==d>v&&u<(c-a)*(v-b)/(d-b)+a?!odd:odd
  },false)
  const free=us.slice(1).map((u,i)=>vs.slice(1).map((v,j)=>inside((u+us[i])/2,(v+vs[j])/2)))
  const cut:number[][]=[]
  while(cut.length<7){
    let best=[0,0,0,0],size=0
    for(let i=0;i<free.length;i++)for(let j=0;j<free[i].length;j++)for(let k=i;k<free.length;k++)for(let l=j;l<free[i].length;l++){
      const room=(us[k+1]-us[i])*(vs[l+1]-vs[j])
      if(room>size&&free.slice(i,k+1).every(row=>row.slice(j,l+1).every(Boolean))){size=room;best=[i,j,k,l]}
    }
    if(!size)break
    const [i,j,k,l]=best
    for(let a=i;a<=k;a++)for(let b=j;b<=l;b++)free[a][b]=false
    cut.push([us[i],us[k+1],vs[j],vs[l+1]])
  }
  if(!cut.length)return []
  const [U0,U1,V0,V1]=cut[0],lying=U1-U0>=(V1-V0)*.98,body=Math.min(U1-U0,V1-V0)/2,top=Math.min(most,body*pitch)
  return cut.map(([u0,u1,v0,v1],n)=>{
    // A wing beside the house has its gable to the outside, and one at its end goes on with the ridge, unless it is broader than long.
    const beside=lying?v0>V1-.1||v1<V0+.1:u0>U1-.1||u1<U0+.1,[l,w]=lying?[u1-u0,v1-v0]:[v1-v0,u1-u0]
    const along=!n||!beside&&w<l*1.25?lying:!lying,half=(along?v1-v0:u1-u0)/2
    const rise=n?Math.min(half*pitch,top*(half>body-.3?1:.94)):top
    let [a0,a1]=along?[u0,u1]:[v0,v1]
    const ends:Block['ends']=[true,true],[A0,A1]=along?[U0,U1]:[V0,V1]
    const inner=n&&(a0>A1-.1||a1<A0+.1)?beside?body:.3:0
    if(inner)if(a0>A1-.1){a0-=inner;ends[0]=false}else{a1+=inner;ends[1]=false}
    const u=along?(a0+a1)/2:(u0+u1)/2,v=along?(v0+v1)/2:(a0+a1)/2
    return {x:cx+u*dx-v*dz,z:cz+u*dz+v*dx,dx:along?dx:-dz,dz:along?dz:dx,len:a1-a0,half,rise,ends,inner}
  })
}

// The roof of a convex outline that rises alike from all its walls: a slope for each, its corners as x, z and the height above the walls. It begins at the eaves, whose corners come first.
function slopes(edges:{a:number[],dx:number,dz:number}[],pitch:number,eaves:number){
  const above=(e:typeof edges[0],[x,z]:number[])=>(z-e.a[1])*e.dx-(x-e.a[0])*e.dz
  const outer=edges.map((e,i)=>{
    const f=edges.at(i-1)!,k=eaves/(1+e.dx*f.dx+e.dz*f.dz)
    return [e.a[0]+(e.dz+f.dz)*k,e.a[1]-(e.dx+f.dx)*k]
  })
  return edges.map((e,i)=>{
    let face=[...outer.slice(i),...outer.slice(0,i)]
    for(const f of edges)if(f!==e){
      const over=(p:number[])=>above(e,p)-above(f,p)
      face=face.flatMap((p,j)=>{
        const q=face[(j+1)%face.length],a=over(p),b=over(q),t=a/(a-b)
        return [...a<1e-6?[p]:[],...(a<-1e-6&&b>1e-6||a>1e-6&&b<-1e-6)?[[p[0]+(q[0]-p[0])*t,p[1]+(q[1]-p[1])*t]]:[]]
      })
    }
    return face.map(p=>[...p,above(e,p)*pitch])
  })
}

/** A building without a model as it is drawn: outline, look, walls, its `blocks`, whether their ends slope too, and `top` above the ground. With no blocks its roof is a pyramid of `facets`, or else flat. `port` is the open bay of a carport and `solid` the outline without it. */
export function plan([kind,name,raw,id]:Building){
  const points=raw.filter(([x,z],i)=>i===0||x!==raw[i-1][0]||z!==raw[i-1][1])
  if(area(points)<0)points.reverse()
  const size=area(points)
  const cx=points.reduce((sum,p)=>sum+p[0],0)/points.length
  const cz=points.reduce((sum,p)=>sum+p[1],0)/points.length
  const variation=Math.abs(Math.floor(cx*37+cz*123))
  const edges=points.map((a,i)=>{
    const b=points[(i+1)%points.length],dx=b[0]-a[0],dz=b[1]-a[1]
    const w=Math.hypot(dx,dz)
    return {a,b,w,dx:dx/w,dz:dz/w}
  }).filter(e=>e.w>.05)
  const main=edges.reduce((a,b)=>a.w>b.w?a:b),known=houses[id]??style(kind,name,size,variation)
  // Six or eight walls round a small room are those of a hut to grill in, with a hearth under its smoke hood.
  const hut=!known[7]&&size<45&&points.length>4&&convex(points)&&!blocks(points,cx,cz,main,1,1).length
  const look:Look=hut?['shed','siding',[0x8a5a38,0x6b4630,0x7c3a30][variation%3],known[3],0x5a4030,1.9,.72,{wall:'logs',door:0x5a3b28}]:known
  const [use,,,,,height,pitch,own]=look
  const parts=pitch<.08?[]:blocks(points,cx,cz,main,pitch,use==='shop'?1:3.72)
  const facets=!parts.length&&pitch>=.08&&convex(points)?slopes(edges,pitch,.38):[]
  // A square bungalow has no side for a gable.
  const hip=own?.hip??(!houses[id]&&use==='home'&&pitch<.45&&parts.length===1&&parts[0].len<parts[0].half*2.4)
  let solid:number[][]=points,port
  if(own?.carport){
    const [wall,from,to,deep]=own.carport,{a,b,w,dx,dz}=edges[wall],at=(u:number,d:number)=>[a[0]+dx*u-dz*d,a[1]+dz*u+dx*d]
    port={wall,from,to,deep,corners:[at(from,0),at(to,0),at(to,deep),at(from,deep)]}
    const [p,q,r,s]=port.corners
    solid=points.flatMap(c=>c===a?[...from?[a,p]:[],s,r,...to<w?[q]:[]]:c===b&&to>=w?[]:[c])
  }
  return {points,size,cx,cz,variation,look,edges,main,blocks:parts,facets,hut,hip,port,solid,top:height+(parts.length?parts[0].rise:facets.length?Math.max(...facets.flat().map(p=>p[2])):.3)}
}

// Deterministic integer hash so window states stay identical every load and independent of array order.
function winHash(a:number,b:number){
  let h=Math.imul(a|0,0x27d4eb2d)^Math.imul(b|0,0x165667b1)
  h=Math.imul(h^(h>>>15),0x85ebca6b)
  h=Math.imul(h^(h>>>13),0xc2b2ae35)
  return ((h^(h>>>16))>>>0)/4294967296
}

// World positions of chimney caps selected to emit winter smoke, populated by addBuildings.
export const chimneys:[number,number,number][]=[]

// How far off the small parts of houses are drawn, from the middle of their square of 120 m.
const NEAR=190,CELL=120
const WHITE=0xf0efe9,GREY=0x8d8d87,IRON=0x3a3c3e
const DOORS=[0x5a3b28,0xe9e7e0,0x3d4a3f,0x6b2f29,0x38424c,0x8a6238]
const LAMPS=[0xffba6b,0xffae52,0xffd99c,0xffe5bc,0xf0a860,0xe39e5c,0xffcc88,0xffdfa8,0xf2b574,0xbad8ff]
const light=(c:number)=>((c>>16)*.3+(c>>8&255)*.59+(c&255)*.11)/255
const vivid=(c:number)=>Math.max(c>>16,c>>8&255,c&255)-Math.min(c>>16,c>>8&255,c&255)
// The light of the sky turns yellow paint in the shade to the green of grass, so it is mixed warmer and stronger than it looks in the sun.
const mixed=new T.Color(),hsl={h:0,s:0,l:0}
function shaded(c:number){
  mixed.setHex(c).getHSL(hsl,T.SRGBColorSpace)
  const {h,s,l}=hsl,yellow=T.MathUtils.smoothstep(h,.07,.1)*(1-T.MathUtils.smoothstep(h,.2,.27))*T.MathUtils.smoothstep(s,.15,.35)
  return yellow?mixed.setHSL(h-.03*yellow,Math.min(1,s*(1+.45*yellow)),l*(1-.04*yellow),T.SRGBColorSpace).getHex():c
}
const red=(c:number)=>(c>>16)>(c>>8&255)*1.5

/** What a wall and a roof are made of, unless the look says so. */
function cladding([use,wall,colour,roof,,height,pitch,own]:Look,size:number,variant:number):{wall:Surface,roof:Surface}{
  const dull=vivid(colour)<45,roofing=own?.roof??(use==='shed'
    ?size>220?'sheet':light(roof)<.33&&variant%3?'felt':variant%2?'sheet':'seam'
    :pitch<.2?light(roof)<.4&&variant%3?'felt':'seam'
    :use==='home'?pitch>=.45?variant%2?'seam':'tiles':variant%5?'tiles':'felt':'seam')
  if(own?.wall)return {wall:own.wall,roof:roofing}
  if(wall!=='siding')return {wall,roof:roofing}
  if(use==='shed')return {wall:size>240&&(dull||!red(colour))?'sheet':size<42&&light(colour)<.56&&!red(colour)?'logs':variant%5<3?'boards':'planks',roof:roofing}
  return {wall:(pitch>=.45?variant%2:variant%5>2)?'planks':'boards',roof:roofing}
}

type Plan=ReturnType<typeof plan>
/** What follows from a building's look, size and place, the same each time: `roll` gives a number from 0 to 1 for each of its choices. */
function character({look,size,variation,cx,cz,main}:Plan){
  const [use,,,,,height,pitch,own]=look,seed=Math.imul(Math.round(cx*10),73856093)^Math.imul(Math.round(cz*10),19349663)
  const {wall:cover,roof:roofing}=cladding(look,size,variation),home=use==='home',shed=use==='shed'
  const old=home&&pitch>=.45,row=home&&main.w>23&&height<4.7
  return {cover,roofing,home,shed,own,height,old,row,low:home&&pitch<=.3&&!row,masonry:cover==='brick'||cover==='plaster',plinth:home?old?.55:.32:shed?.16:.27,roll:(n:number)=>winHash(seed,n)}
}
type Character=ReturnType<typeof character>
/** The slots for windows and doors along a wall of a home. A long row house repeats a dwelling of three. */
const slotsOf=(w:number,{row,old}:Character)=>Math.max(1,Math.round((w-(old?1.2:.6))/(row?2.6:old?2.9:3.3)))
const baysOf=(use:string,w:number)=>Math.max(1,Math.round((w-.65)/(use==='shop'?2.45:2.9)))

/** The size of a porch in a slot `room` wide, up on a plinth: its deck, and the steps before it, each `d` deep with its middle `at` metres from the wall and its top `y` up. */
function porchOf(style:Own['porch'],room:number,plinth:number){
  const [wide,deep]=style==='veranda'?[Math.min(2.5,room+.3),1.7]:style==='posts'?[Math.min(2.7,room+.2),1.6]:style==='canopy'?[1.7,1.15]:[1.6,1.1]
  const n=style==='veranda'?2:Math.max(1,Math.round(plinth/.17)-1)
  const steps=Array.from({length:n},(_,i)=>({y:(plinth-.03)*(n-i)/(n+1),...style==='veranda'?i?{at:deep+.75,d:.3}:{at:deep+.3,d:.6}:{at:deep+.14+i*.28,d:.28}}))
  return {wide,deep,steps,out:steps[n-1].at+steps[n-1].d/2}
}
/** Where the screen between two neighbours in a row stands, beside the middle of a door. */
const screenAt=(room:number)=>-Math.min(room*.62,1.7)

/** A door in the front wall: its middle along the wall, its width, how far out its steps or porch come, its slot and how wide that is, and what it is. */
type Door={at:number,wide:number,out:number,slot:number,room:number,kind:'home'|'gate'|'plain'|'hall',porch?:Own['porch']}
/** The doors of a building without a model, all in the first `w` metres of its wall `e` towards the street. */
function doorways({a,dx,dz}:Plan['main'],w:number,{look:[use],size}:Plan,c:Character):Door[]{
  const {own,roll,height,home,shed,cover,masonry,row,old,plinth}=c
  if(w<1.6)return []
  if(shed){
    const hall=size>=95,garage=own?.doors??(size>17&&size<95&&cover!=='logs'&&roll(9)<.75)
    if(!garage&&(!hall||own?.doors===0))return [{at:w>3?w*(.3+roll(11)*.35):w/2,wide:Math.min(.95,w-.5),out:.7,slot:0,room:w,kind:'plain'}]
    const dw=hall?Math.min(4,w*.45):2.5,n=typeof garage==='number'?garage:Math.max(1,Math.min(hall?3:4,Math.floor((w-.5)/(hall?9:3.1))))
    const wide=Math.min(dw,(w-.5)/n-.35),rest=w/n-wide,own1=n===1&&w>dw*2.2&&!hall?-(w/2-wide/2-.8)*.6:0
    return [...Array.from({length:n},(_,k):Door=>({at:(k+.5)*w/n+own1,wide,out:.9,slot:k,room:w/n,kind:'gate'})),
      ...rest>1.9&&!own?.doors?[{at:w/n-Math.min(rest/3,.9),wide:.88,out:.5,slot:n,room:rest,kind:'plain'} as const]:[]]
  }
  if(!home){
    const bays=baysOf(use,w),spacing=(w-.5)/bays,slot=Math.floor(bays/2)
    return [{at:.25+(slot+.5)*spacing,wide:use==='shop'?Math.min(spacing-.11,1.63):Math.min(1.7,spacing-.3),out:1.2,slot,room:spacing,kind:'hall'}]
  }
  const n=slotsOf(w,c),spacing=(w-.7)/n,main=n>2?1+Math.floor(roll(13)*(n-2)):n-1
  const wish=own?.porch??(row?'canopy':old?roll(16)<.6?'veranda':'posts':roll(16)<.55?'posts':'canopy')
  const garage=own?.garage||!row&&!old&&!masonry===roll(14)<.5&&w>13&&size>135&&roll(15)<.5
  return Array.from({length:n},(_,slot):Door[]=>{
    const at=.35+(slot+.5)*spacing
    if(row?slot%3===1:slot===main){
      // Where a road or a path runs close by, the porch is smaller.
      const free=(style:Own['porch'])=>{const {wide,out}=porchOf(style,spacing,plinth);return [-.5,0,.5].every(s=>!onRoad(a[0]+dx*(at+s*wide)+dz*out,a[1]+dz*(at+s*wide)-dx*out))}
      const porch=([wish,'canopy','none'] as const).find(free)??'none',{wide,out}=porchOf(porch,spacing,plinth)
      return [{at,wide,out,slot,room:spacing,kind:'home',porch}]
    }
    return garage&&slot===n-1&&spacing>2.7?[{at,wide:2.4,out:.8,slot,room:spacing,kind:'gate'}]:[]
  }).flat()
}

/** The wall that a building shows to its nearest street, how much of it is no carport, how far off the street is, and how well a wall faces it. */
function faced({cx,cz,edges,main,port,look:[use]}:Plan){
  const {distance,position}=nearest(cx,cz),[rx,rz]=position!
  const score=(e:typeof main)=>{
    const x=rx-(e.a[0]+e.b[0])/2,z=rz-(e.a[1]+e.b[1])/2
    return (x*e.dz-z*e.dx)/Math.max(1,Math.hypot(x,z))*.91+Math.min(e.w/23,1)*.52
  }
  const best=edges.filter(e=>e.w>2.9).sort((a,b)=>score(b)-score(a))
  // The door of a home does not open onto a road or a path.
  const front=use==='home'&&best.find(({a,w,dx,dz})=>[.2,.5,.8].every(t=>!onRoad(a[0]+dx*w*t+dz*1.7,a[1]+dz*w*t-dx*1.7)))||best[0]||main
  return {distance,score,front,wide:port&&edges[port.wall]===front?port.from:front.w}
}
// How far from a street houses have windows and doors.
const SEEN=260
/** Where people keep the snow off by a building, as walks `r` metres to each side from one point to another: from its doors over their steps to the street or the car park, and along the walls of one with a model that has either before it. */
export function* walks(building:Building):Generator<[x:number,z:number,r:number,u:number,w:number]>{
  const p=plan(building),modelled=modelAt.has(building[1]),{distance,front,wide:shown}=faced(p)
  if(p.size<1||distance>(modelled?150:SEEN))return
  if(p.port){
    const [a,b]=p.port.corners,{dx,dz}=p.edges[p.port.wall],mid=(out:number)=>[(a[0]+b[0])/2+dz*out,(a[1]+b[1])/2-dx*out] as const,[x,z]=mid(3)
    yield [...mid(-p.port.deep/2),2,x,z]
    yield [x,z,1.6,...nearest(x,z,ploughed).position! as [number,number]]
  }
  for(const e of modelled?p.edges.filter(e=>e.w>2.5):[front]){
    const at=(t:number,out:number)=>[e.a[0]+e.dx*t+e.dz*out,e.a[1]+e.dz*t-e.dx*out] as const
    const along:[number,number,number,number,number]=[...at(.5,.8),1.2,...at(e.w-.5,.8)]
    if(!modelled&&p.look[0]==='shop')yield along
    for(const {at:t,wide,out,kind} of modelled?[{at:e.w/2,wide:1.2,out:.5,kind:'hall'}]:doorways(front,shown,p,character(p))){
      const [x,z]=at(t,.5),{distance:d,position}=nearest(x,z,ploughed),[u,w]=position!
      const before=(u-x)*e.dz-(w-z)*e.dx>.5*d&&d<45
      if(modelled&&!before)continue
      if(modelled)yield along
      else yield [x,z,wide/2+.5,...at(t,out+.6)]
      if(before)yield [...at(t,modelled?.5:out),kind==='gate'?1.3:.9,u,w]
    }
  }
}

const levelOf=({a,b}:Plan['main'])=>altitude((a[0]+b[0])/2,(a[1]+b[1])/2)-.76
/** What stands out from the walls of a building without a model and is in the way: porches, steps, railings and posts, as high as they are drawn. */
export function* outworks(building:Building):Generator<Solid>{
  if(modelAt.has(building[1]))return
  const p=plan(building),{port}=p
  if(p.size<1||p.look[0]==='shed'&&!port)return
  const {distance,front,wide:shown}=faced(p)
  if(distance>SEEN)return
  const c=character(p),{plinth,row,height}=c,base=levelOf(front)
  function* box(e:typeof front,u:number,out:number,w:number,d:number,top:number):Generator<Solid>{
    const at=(u:number,out:number)=>[e.a[0]+e.dx*u+e.dz*out,e.a[1]+e.dz*u-e.dx*out],[x,z]=at(u,out)
    // A solid stands on the highest ground under it.
    const foot=Math.max(...(w===d?[[0,0]]:[[-1,-1],[1,-1],[1,1],[-1,1]]).map(([i,j])=>{const [x,z]=at(u+i*w/2,out+j*d/2);return altitude(x,z)-drop.land}))
    if(base+top-foot>.06)yield [x,z,w,d,base+top-foot,Math.atan2(e.dz,e.dx)]
  }
  if(port)for(const {e,u} of postsOf(p))yield* box(e,u,-.08,.14,.14,height)
  if(p.look[0]==='civic'){
    const half=Math.min(front.w-.28,4.2)/2-.15
    for(const s of [-1,1])yield* box(front,front.w/2+s*half,.98,.09,.09,2.42)
  }
  for(const {at,room,kind,porch} of doorways(front,shown,p,c))if(kind==='home'){
    const {wide,deep,steps}=porchOf(porch,room,plinth)
    for(const {y,at:out,d} of steps)yield* box(front,at,out,Math.min(wide,1.4),d,y)
    yield* box(front,at,deep/2,wide,deep,porch==='veranda'?plinth+2.4:plinth-.03)
    if(porch==='posts')for(const s of [-1,1]){
      const u=at+s*(wide/2-.1),rail=wide/2-.1-.72
      yield* box(front,u,deep-.1,.11,.11,plinth+2.22)
      yield* box(front,u,deep/2,.07,deep-.2,plinth+.9)
      if(rail>.1)yield* box(front,at+s*(.72+rail/2),deep-.1,rail,.07,plinth+.9)
    }
    if(porch==='canopy'&&plinth>.3&&!row)yield* box(front,at+.8,.6,.05,1.1,plinth+.9)
    if(row&&porch==='canopy')yield* box(front,at+screenAt(room),.95,.07,1.9,1.8)
  }
}
/** The posts of a carport, by the wall they stand under and how far along it, one at each open corner. */
function postsOf({edges,port}:Plan){
  if(!port)return []
  const {wall,from,to,deep}=port,n=edges.length,e=edges[wall],long=to-from,posts:{e:typeof e,u:number}[]=[]
  const row=(e:typeof posts[0]['e'],from:number,to:number,count:number)=>{for(let i=1;i<=count;i++)posts.push({e,u:from+(to-from)*i/(count+1)})}
  row(e,from,to,Math.max(0,Math.ceil(long/2.9)-(long<6?2:1)))
  if(to>=e.w){posts.push({e,u:e.w-.08});row(edges[(wall+1)%n],0,deep,Math.floor(deep/1.7))}
  if(from<=0){posts.push({e,u:.08});const f=edges[(wall+n-1)%n];row(f,f.w-deep,f.w,Math.floor(deep/1.7))}
  return posts
}

type Vec=[number,number,number]
// Each mesh covers one material in one city block so frustum and shadow passes can cull it.
export async function addBuildings(scene:T.Scene,models:typeof loaded){
  chimneys.length=0
  const signs=[...new Set(buildings.map(([,name])=>name).filter(name=>name&&!modelAt.has(name)))]
  const maps=pictures(signs),chunks=new Map<string,typeof chunk>(),cells=new Map<string,typeof cell>()
  const materials={
    signs:new T.MeshBasicMaterial({map:maps.signs,vertexColors:true}),
    rooms:new T.MeshBasicNodeMaterial({map:maps.interiors,vertexColors:true,colorNode:materialColor.mul(night.mul(.65).add(.35))}),
    glow:new T.MeshBasicMaterial({map:maps.glow,vertexColors:true,transparent:true,depthWrite:false,blending:T.AdditiveBlending,opacity:.22}),
  }
  const shell=shellMaterial(),glass=windowMaterial(maps.interiors),trimmed=trimMaterial(),cube=new T.BoxGeometry()
  type Material=keyof typeof materials
  const colors=new Map<number,number[]>(),roots=new Map<number,number[]>(),tone=new T.Color()
  const root=(color:number)=>{
    let c=roots.get(color)
    if(!c)roots.set(color,c=tone.setHex(color).toArray().map(v=>Math.round(Math.sqrt(v)*255)))
    return c
  }
  const floats=()=>column(Float32Array),bytes=()=>column(Uint8Array),faces=()=>({p:floats(),n:column(Int8Array),index:column(Uint32Array)})
  // Boxes, each by its place and its colour.
  const bars=()=>({at:floats(),rgb:floats()})
  const empty=()=>({flat:new Map<Material,{p:ReturnType<typeof floats>,uv:ReturnType<typeof floats>,rgb:ReturnType<typeof floats>}>(),far:bars(),shell:{...faces(),tint:bytes(),uv:floats()},panes:{...faces(),win:floats(),pane:floats(),lamp:bytes(),frame:bytes()}})
  let chunk:ReturnType<typeof empty>
  let cell:{x:number,y:number,z:number,boxes:ReturnType<typeof bars>}
  const tintOf=(color:number)=>{
    if(!colors.has(color))colors.set(color,new T.Color(color).toArray())
    return colors.get(color)!
  }
  function polygon(material:Material,vertices:number[][],uv:number[][],color:number){
    if(!chunk.flat.has(material))chunk.flat.set(material,{p:floats(),uv:floats(),rgb:floats()})
    const dest=chunk.flat.get(material)!
    const tint=tintOf(color)
    for(let i=1;i<vertices.length-1;i++)for(const j of [0,i,i+1]){dest.p.push(...vertices[j]);dest.uv.push(...uv[j]);dest.rgb.push(...tint)}
  }
  const fullUV=[[0,0],[0,1],[1,1],[1,0]]
  const lampUV=Array<number[]>(4).fill([.006,.994])
  const solids=new Map<string,{material:T.Material,parts:{packed:Packed,matrix:T.Matrix4}[]}>(),place=new T.Object3D()
  for(const building of buildings){
    await breathe()
    const [,name,raw]=building,model=modelAt.get(name)
    if(model){
      const [[x,z],[u,v]]=raw
      const yaw=Math.atan2(x-u,z-v),y0=altitude(x,z)-.66
      place.position.set(x,y0,z);place.rotation.y=yaw;place.updateMatrix()
      const {parts,solid}=models[model],key=`${Math.round(x/150)}:${Math.round(z/150)}`
      if(!solids.has(key))solids.set(key,{material:solid.material,parts:[]})
      solids.get(key)!.parts.push({packed:solid,matrix:place.matrix.clone()})
      for(const {geometry,material} of parts){
        const mesh=new T.Mesh(geometry,material)
        mesh.applyMatrix4(place.matrix)
        mesh.castShadow=mesh.receiveShadow=true
        scene.add(mesh)
      }
      for(const {at:[a,b,c],color,intensity,distance,decay} of landmarks[model].lights??[]){
        const light=new T.PointLight(color,intensity,distance,decay)
        light.position.set(a,c,-b).applyAxisAngle(new T.Vector3(0,1,0),yaw).add(new T.Vector3(x,y0,z))
        buildingLights.push(light)
      }
    }
    if(modelAt.has(name))continue // drawn by the model above, or by the one that covers it
    const p=plan(building),{points,size,cx,cz,variation,look,edges,main,blocks:parts,facets,hut,hip,port}=p,[use,,painted,roof,trim,height,pitch,own]=look,wall=shaded(painted)
    if(size<1)continue
    const {distance,score,front,wide:shown}=faced(p),close=distance<SEEN
    const key=`${Math.floor(cx/600)}:${Math.floor(cz/600)}`
    if(!chunks.has(key))chunks.set(key,empty())
    chunk=chunks.get(key)!
    const groundMin=Math.min(...points.map(([x,z])=>altitude(x,z)-drop.land))
    // The ground at the front is at 0 above this.
    const base=levelOf(front)
    const small=`${Math.floor(cx/CELL)}:${Math.floor(cz/CELL)}`
    if(!cells.has(small))cells.set(small,{x:(Math.floor(cx/CELL)+.5)*CELL,y:base+2,z:(Math.floor(cz/CELL)+.5)*CELL,boxes:bars()})
    cell=cells.get(small)!
    const kind=character(p),{cover,roofing,home,shed,old,row,low,masonry,plinth,roll}=kind,civic=use==='civic'
    const plain=vivid(trim)<60&&light(trim)>.5?trim:WHITE
    const bottom=Math.min(-.2,groundMin-base-.33)

    /** A flat piece whose corners go round it, seen from the side that `out` points to. */
    function piece(surface:Surface,color:number,corners:Vec[],out:Vec){
      const [a,b,c]=corners,{p,n,tint,uv,index}=chunk.shell
      const ux=b[0]-a[0],uy=b[1]-a[1],uz=b[2]-a[2],vx=c[0]-a[0],vy=c[1]-a[1],vz=c[2]-a[2]
      let x=uy*vz-uz*vy,y=uz*vx-ux*vz,z=ux*vy-uy*vx
      const turn=x*out[0]+y*out[1]+z*out[2]<0?-1:1,l=turn/(Math.hypot(x,y,z)||1)
      x*=l;y*=l;z*=l
      // Along is level and up is across it, as the material works them out from the normal.
      const flat=Math.hypot(x,z),tx=flat>1e-3?-z/flat:1,tz=flat>1e-3?x/flat:0,bx=-tz*y,by=tz*x-tx*z,bz=tx*y
      const s=root(color),kind=surfaces.indexOf(surface),first=p.length/3
      for(const [u,v,w] of corners){
        p.push(u,v,w);n.push(x*127,y*127,z*127,0);tint.push(s[0],s[1],s[2],kind)
        uv.push(((u-cx)*tx+(w-cz)*tz)/2,((u-cx)*bx+(v-base)*by+(w-cz)*bz)/2)
      }
      for(let i=1;i<corners.length-1;i++)turn>0?index.push(first,first+i,first+i+1):index.push(first,first+i+1,first+i)
    }
    /** A box that casts a shadow and shows from any distance, `yaw` as `along` gives it, standing on `at`. */
    function block(surface:Surface,color:number,[x,y,z]:Vec,[dx,dz]:number[],w:number,h:number,d:number,lid:[Surface,number]=[surface,color]){
      const at=(a:number,b:number,c:number):Vec=>[x+dx*a*w/2-dz*c*d/2,y+b*h,z+dz*a*w/2+dx*c*d/2]
      piece(lid[0],lid[1],[at(-1,1,-1),at(1,1,-1),at(1,1,1),at(-1,1,1)],[0,1,0])
      if(y>base+1)piece(surface,color,[at(-1,0,-1),at(1,0,-1),at(1,0,1),at(-1,0,1)],[0,-1,0])
      for(const s of [-1,1]){
        piece(surface,color,[at(-1,0,s),at(1,0,s),at(1,1,s),at(-1,1,s)],[-dz*s,0,dx*s])
        piece(surface,color,[at(s,0,-1),at(s,0,1),at(s,1,1),at(s,1,-1)],[dx*s,0,dz*s])
      }
    }
    /** A bar from `p` to `q`, `w` wide on the level, for an upright one towards `level`, and `h` high. It only shows near; `far` ones always do. */
    function bar(p:Vec,q:Vec,w:number,h:number,color:number,far=false,level:number[]=[main.dx,main.dz]){
      const x=q[0]-p[0],y=q[1]-p[1],z=q[2]-p[2],l=Math.hypot(x,y,z),f=Math.hypot(x,z)
      const ax=x/l,ay=y/l,az=z/l,sx=f>1e-4?-z/f:level[0],sz=f>1e-4?x/f:level[1]
      const o=far?{x:0,y:0,z:0}:cell,{at,rgb}=far?chunk.far:cell.boxes
      at.push(x,y,z,0, (-sz*ay)*h,(sz*ax-sx*az)*h,(sx*ay)*h,0, sx*w,0,sz*w,0, (p[0]+q[0])/2-o.x,(p[1]+q[1])/2-o.y,(p[2]+q[2])/2-o.z,1)
      rgb.push(...tintOf(color))
    }
    type Roof={x:number,z:number,dx:number,dz:number,len:number,half:number,rise:number,y:number,side:number,over:number[],thick:number,surface:Surface,color:number,edge:number,under:number,gable:[Surface,number],ends:boolean[]}
    /** A roof with two slopes, its underside, boarded edges and gables, or slopes for them with `hip`. `y` is the top of the walls; it starts at the middle of one end. */
    function gabled({x,z,dx,dz,len,half,rise,y,side,over,thick,surface,color,edge,under,gable,ends}:Roof){
      const slope=rise/half,P=(a:number,b:number,h:number):Vec=>[x+dx*a-dz*b,h,z+dz*a+dx*b]
      const top=(b:number,a=half)=>y+thick+rise-Math.max(Math.abs(b),hip&&ends[0]?half-a:0,hip&&ends[1]?half-len+a:0)*slope
      const a0=-over[0],a1=len+over[1],e=half+side,r0=hip&&ends[0]?Math.min(half,len/2):a0,r1=hip&&ends[1]?Math.max(len-half,len/2):a1
      for(const s of [-1,1]){
        const b=s*e,out:Vec=[-dz*s,0,dx*s]
        piece(surface,color,[P(a0,b,top(b)),P(a1,b,top(b)),P(r1,0,top(0,r1)),P(r0,0,top(0,r0))],[0,1,0])
        piece('planks',under,[P(a0,b,top(b)-thick),P(a1,b,top(b)-thick),P(r1,0,top(0,r1)-thick),P(r0,0,top(0,r0)-thick)],[0,-1,0])
        piece('plain',edge,[P(a0,b,top(b)-thick-.05),P(a1,b,top(b)-thick-.05),P(a1,b,top(b)-.015),P(a0,b,top(b)-.015)],out)
        for(const [i,a] of [a0,a1].entries())if(ends[i]&&!hip){
          const way:Vec=i?[dx,0,dz]:[-dx,0,-dz],deep=thick+.06
          piece('plain',edge,[P(a,b,top(b)-deep),P(a,0,top(0)-deep),P(a,0,top(0)-.012),P(a,b,top(b)-.012)],way)
        }
      }
      if(hip)for(const [i,a] of [a0,a1].entries())if(ends[i]){
        const way:Vec=i?[dx,0,dz]:[-dx,0,-dz],r=i?r1:r0,t=top(e)
        piece(surface,color,[P(a,-e,t),P(a,e,t),P(r,0,top(0,r))],[0,1,0])
        piece('planks',under,[P(a,-e,t-thick),P(a,e,t-thick),P(r,0,top(0,r)-thick)],[0,-1,0])
        piece('plain',edge,[P(a,-e,t-thick-.05),P(a,e,t-thick-.05),P(a,e,t-.015),P(a,-e,t-.015)],way)
      }
      if(!hip)for(const i of [0,1])if(ends[i])piece(gable[0],gable[1],[P(i*len,-half,y),P(i*len,half,y),P(i*len,0,y+rise)],i?[dx,0,dz]:[-dx,0,-dz])
      return {P,top,a0,a1,e}
    }

    const cool=!name&&variation%2===0
    const shopLight=cool?0xc0f4ff:0xffcf94
    const homeRate=.34+roll(1)*.18
    const tvHome=home&&roll(2)<1/12
    const xmasHome=home&&roll(3)<.25
    let tvPlaced=false,xmasPlaced=false
    const wood=own?.frame??(low&&!red(wall)&&roll(5)<.45?0x55392a:plain),casing=masonry?wood:plain
    const doorColor=own?.door??DOORS[Math.floor(roll(6)*DOORS.length)]
    const gutter=light(roof)<.3&&roll(7)<.35?IRON:plain
    const lean=!own?.flat&&shed&&size<26&&parts.length===1&&(own?.lean??roll(8)<.3)
    const flat=!parts.length&&!facets.length||own?.flat
    const thick=shed?size<40?.1:.15:.2,eaves=shed?size<40?.24:.34:old?.42:home?.58:.4,verge=shed?.22:old?.36:.42
    // How high the wall goes at a place on it, up to the roof.
    const wallTop=(x:number,z:number)=>{
      let y=height
      if(!flat&&!hip)for(const {x:u,z:w,dx,dz,len,half,rise,ends} of parts){
        const a=(x-u)*dx+(z-w)*dz,b=(z-w)*dx-(x-u)*dz
        if(Math.abs(b)<half&&(ends[0]&&Math.abs(a+len/2)<.35||ends[1]&&Math.abs(a-len/2)<.35))y=Math.max(y,height+(lean?rise*(1-b/half)/2:rise*(1-Math.abs(b)/half)))
      }
      return y
    }

    for(const [edgeIdx,e] of edges.entries()){
      const {a,w,dx,dz}=e,out:Vec=[dz,0,-dx],yaw=[dx,dz]
      const frame=(u:number,y:number,depth:number):Vec=>[a[0]+dx*u+dz*depth,base+y,a[1]+dz*u-dx*depth]
      const top=(u:number)=>wallTop(a[0]+dx*u,a[1]+dz*u)
      const rect=(surface:Surface,color:number,u:number,y:number,width:number,tall:number,depth:number)=>
        piece(surface,color,[frame(u,y,depth),frame(u+width,y,depth),frame(u+width,y+tall,depth),frame(u,y+tall,depth)],out)
      const rail=(u:number,y:number,v:number,z:number,depth:number,wide:number,deep:number,color:number,far=false)=>{
        // Boards on a wall are `wide` across it, whichever way they run.
        const upright=u===v
        bar(frame(u,y,depth),frame(v,z,depth),upright?wide:deep,upright?deep:wide,color,far,yaw)
      }
      const face=(x:number,y:number,width:number,tall:number,depth:number,material:Material,color:number,uv=fullUV)=>
        polygon(material,[frame(x,y,depth),frame(x,y+tall,depth),frame(x+width,y+tall,depth),frame(x+width,y,depth)],uv,color)
      const halo=(x:number,y:number,width:number,tall:number,color:number)=>face(x-width*.56,y-tall*.55,width*2.12,tall*2.1,.007,'glow',color)
      // Under the beam of a carport there is no wall.
      const next=port&&(port.wall+1)%edges.length,before=port&&(port.wall+edges.length-1)%edges.length
      const gap=!port?undefined:edgeIdx===port.wall?[port.from,port.to]:edgeIdx===next&&port.to>=edges[port.wall].w?[0,port.deep]:edgeIdx===before&&port.from<=0?[w-port.deep,w]:undefined
      const hole=(u:number)=>gap&&u>gap[0]&&u<gap[1]
      for(const [u,v] of gap?[[0,gap[0]],[gap[1],w]]:[[0,w]])if(v>u){
        rect(cover,wall,u,plinth,v-u,height-plinth+.02,0)
        rect('concrete',shed?0x85847f:0x8f8f8a,u,bottom,v-u,plinth-bottom,.025)
        piece('concrete',0x8f8f8a,[frame(u,plinth,0),frame(v,plinth,0),frame(v,plinth,.025),frame(u,plinth,.025)],[0,1,0])
      }
      if(gap)block(cover,wall,frame((gap[0]+gap[1])/2,height-.3,-.06),yaw,gap[1]-gap[0],.32,.12)

      /** Glass of `gw` by `gh` with its lower left corner at (x,y), and `up` and `across` for its bars. */
      function pane(x:number,y:number,gw:number,gh:number,across:number,up:number,seed:number,mode:number,tile:number,lamp:number,at=.012,border=masonry?.045:.1){
        const {p,n,win,pane,lamp:lamps,frame:frames,index}=chunk.panes,first=p.length/3,l=root(lamp),f=root(wood)
        for(const [i,j] of [[0,0],[1,0],[1,1],[0,1]]){
          const u=i?gw+border:-border,v=j?gh+border:-border
          p.push(...frame(x+u,y+v,at));n.push(dz*127,0,-dx*127,0)
          win.push(u,v,seed,mode);pane.push(gw,gh,across,up);lamps.push(...l,tile);frames.push(...f,masonry?90:255)
        }
        index.push(first,first+2,first+1,first,first+3,first+2)
        const c=border-.01,s=c/2+.005
        if(!masonry){
          rail(x-s,y-c,x-s,y+gh+.005,.025,c,.05,casing);rail(x+gw+s,y-c,x+gw+s,y+gh+.005,.025,c,.05,casing)
          rail(x-c-.03,y+gh+s,x+gw+c+.03,y+gh+s,.03,c+.02,.06,casing)
          if(old)rail(x-c-.06,y+gh+c+.03,x+gw+c+.06,y+gh+c+.03,.05,.035,.1,casing)
        }
        rail(x-border-.03,y-border-.005,x+gw+border+.03,y-border-.005,.045,.03,.09,masonry?GREY:casing)
      }
      /** A window of a home or an office, lit by chance. */
      function window(x:number,y:number,gw:number,gh:number,across:number,up:number,wid:number,rate:number,frontal:boolean){
        const wantTv=tvHome&&!tvPlaced&&frontal,lit=wantTv||roll(wid+101)<rate,xmasRoll=roll(wid+503),arch=roll(wid+607)<.65&&gw>.8
        const wantXmas=xmasHome&&!wantTv&&gw>.7&&gh>.8&&(frontal&&(!xmasPlaced||xmasRoll<.55)||!frontal&&xmasRoll<.24)
        const mode=wantTv?2:wantXmas?(lit?(arch?5:6):(arch?3:4)):lit?1:0
        if(wantTv)tvPlaced=true
        if(wantXmas&&frontal)xmasPlaced=true
        const lamp=LAMPS[Math.floor(roll(wid+211)*LAMPS.length)],seed=roll(wid+19)
        pane(x,y,gw,gh,across,up,seed,mode,Math.floor(roll(wid+307)*12),lamp)
        // A room whose light goes on and off, as `windowMaterial` picks them by the seed, has no halo to leave behind.
        if(lit&&(wantTv||(seed*71.83+.11)%1>=.26))halo(x,y,gw,gh,wantTv?0x6d9cff:lamp)
      }
      /** A door leaf in its frame from `foot` up. */
      function door(centre:number,foot:number,dw:number,dh:number,surface:Surface,color:number,trims=plain){
        rect('plain',trims,centre-dw/2-.09,foot-.02,dw+.18,dh+.11,.02)
        rect(surface,color,centre-dw/2,foot,dw,dh,.045)
        for(const s of [-1,1])rail(centre+s*(dw/2+.045),foot-.02,centre+s*(dw/2+.045),foot+dh+.09,.04,.09,.08,trims)
        rail(centre-dw/2-.1,foot+dh+.05,centre+dw/2+.1,foot+dh+.05,.045,.1,.09,trims)
      }
      const frontFace=e===front,facing=frontFace||score(e)>-.25,doors=frontFace?doorways(front,shown,p,kind):[]
      const storefront=use==='shop'&&frontFace
      if(!close||w<1.6)continue

      // Boards over the corners, and a pipe from the gutter down at one of them.
      if(!masonry&&cover!=='logs')for(const x of [.05,w-.05])if(!hole(x))rail(x,plinth-.03,x,top(x)-.02,.014,.12,.034,cover==='sheet'?roof:plain,true)
      if(!flat&&!lean&&top(w/2)>height+.5){
        // A gable: a board where its own cladding begins, and a hatch or an opening for air.
        if(!masonry&&!shed&&cover!=='logs')rail(.05,height+.02,w-.05,height+.02,.012,.13,.03,plain)
        const free=top(w/2)-height
        if(port&&free>1.3)window(w/2-.45,height+.35,.9,Math.min(.8,free-.75),.5,0,edgeIdx*97+61,.2,false)
        else if(free>.95&&(shed||free<1.75)){
          const y=height+free*.42
          rail(w/2,y-.2,w/2,y+.2,.02,.5,.04,plain);rail(w/2,y-.14,w/2,y+.14,.03,.38,.035,shed?0x4a4845:0x77756f)
        }
      }

      if(shed){
        const hall=size>=95
        if(frontFace){
          const lift=!hall||cover==='sheet'||masonry||!!port,color=own?.door??(lift?roll(10)<.6?WHITE:0x6d6f6e:roll(10)<.5?wall:0x8b7a63)
          const gates=doors.some(d=>d.kind==='gate')
          for(const {at:c,wide,kind} of doors){
            if(kind==='gate'){
              const dh=Math.min(height-.42,hall?3.9:2.15)
              if(lift){
                door(c,.1,wide,dh,'panel',color)
                if(hall)for(let i=0;i<3;i++)pane(c+(i-1)*wide*.3-.28,.1+dh*.56,.56,.3,0,0,.5,0,0,LAMPS[0],.05,.03)
              }else{
                door(c,.1,wide,dh,'boards',color)
                for(const s of [-1,1]){
                  const l=c+(s<0?-wide/2+.08:.05),r=c+(s<0?-.05:wide/2-.08)
                  for(const y of [.24,.1+dh-.14])rail(l,y,r,y,.065,.14,.035,color)
                  rail(s<0?l:r,.3,s<0?r:l,dh-.1,.065,.13,.03,color)
                }
                rail(Math.max(.1,c-wide),dh+.24,Math.min(w-.1,c+wide),dh+.24,.09,.07,.06,IRON)
              }
              rail(c+(lift?0:-.12),1.05,c+(lift?.16:-.12),lift?1.05:1.3,.085,.035,.04,IRON)
              block('concrete',0x96948d,frame(c,-.3,.45),yaw,wide+.3,.36,.9)
            }else if(gates)door(c,.14,wide,Math.min(2,height-.4),'boards',color)
            else{
              const dh=Math.min(1.92,height-.3)
              door(c,.14,wide,dh,'boards',own?.door??(cover==='logs'?0x7a6a56:wall),cover==='logs'?0x8a7a64:plain)
              rail(c+.3,1,c+.3,1.18,.09,.035,.05,IRON)
              for(const y of [.4,dh-.1])rail(c-.4,y,c+.2,y,.055,.05,.02,IRON)
              block('concrete',0x96948d,frame(c,-.3,.35),yaw,1.2,.4,.7)
              if(w>3.4)pane(c>w/2?.55:w-1.2,1.15,.65,.6,.5,.5,roll(12),0,0,LAMPS[0],.012,cover==='logs'?.07:.09)
            }
          }
        }
        // Windows in the walls without doors, and in what is left of the front past the bay of a carport.
        const from=frontFace?port?.to??w:0,long=w-from
        if(long>4&&(frontFace||!gap)&&(roll(20+edgeIdx)<.65||hall)&&top(w/2)<height+.1){
          const n=hall?Math.floor(long/4.2):1+ +(long>8),gw=hall?1.1:.7,gh=hall?.6:.55
          for(let k=0;k<n;k++)window(from+(k+.5)*long/n-gw/2,Math.max(1.1,height-gh-.55),gw,gh,.5,0,edgeIdx*97+k*7,.08,false)
        }
        continue
      }

      if(use==='shop'||civic){
        const bays=baysOf(storefront?use:'civic',w),spacing=(w-.5)/bays
        for(let k=0;k<bays;k++){
          const centre=.25+(k+.5)*spacing,hasDoor=doors.find(d=>d.slot===k)
          if(hasDoor){
            const dw=hasDoor.wide
            pane(centre-dw/2,.16,dw,2.1,.5,.42,roll(edgeIdx*97+k*17+7),storefront?7:1,storefront?13:4,shopLight,.03,.07)
            if(storefront)halo(centre-dw/2,.12,dw,2.08,shopLight)
            block('concrete',0x99978c,frame(centre,-.3,.6),yaw,dw+.8,.42,1.2)
            for(const s of [-.07,.07])rail(centre+s,.95,centre+s,1.35,.08,.03,.04,0xc8c8c4)
          }
          for(let floor=0;floor<(height>4.7?2:1);floor++){
            if(hasDoor&&!floor)continue
            const ww=Math.min(spacing-.4,storefront?2.2:1.84),wid=edgeIdx*97+floor*31+k*7
            if(ww<.43)continue
            const y=(storefront?.62:1.1)+floor*2.65,tall=Math.min(storefront?1.7:1.35,height-y-.25)
            if(storefront){
              pane(centre-ww/2,y,ww,tall,.5,0,roll(wid+19),7,12+Math.floor(roll(wid+307)*4),shopLight)
              halo(centre-ww/2,y,ww,tall,shopLight)
            }else window(centre-ww/2,y,ww,tall,ww>1.3?.3:0,0,wid,.58,false)
          }
        }
      }

      if(home){
        // Windows stand in the slots without a door, their heads in one line with the door's.
        const floors=height>4.7?2:1,gable=top(w/2)>height+.6,n=slotsOf(w,kind),spacing=(w-.7)/n
        const head=Math.min(plinth+2.14,height-(masonry?.3:.34))
        for(let k=0;k<n;k++){
          const centre=.35+(k+.5)*spacing,unit=row?k%3:-1,wid=edgeIdx*97+k*7
          const hasDoor=doors.find(d=>d.slot===k)
          if(hasDoor?.kind==='gate'){
            door(centre,.08,2.4,2.1,'panel',WHITE,wood)
            block('concrete',0x96948d,frame(centre,-.3,.4),yaw,2.8,.36,.8)
            continue
          }
          if(hasDoor)entrance(centre,spacing,k,hasDoor.porch)
          for(let floor=0;floor<floors;floor++){
            if(hasDoor&&!floor)continue
            const r=roll(wid+floor*31+401),living=row?unit===2:r<.34&&facing&&spacing>2.6
            let [gw,gh,across,up]=old?[1.02,1.32,.5,.7]:floors>1?living?[1.75,1.35,.28,0]:[1.15,1.3,.5,0]
              :low||row?living?[2.1,1.35,.27,0]:r>.8&&!row?[1.2,.5,.5,0]:[1.25,1.2,.33,0]
              :living?[1.65,1.25,.3,0]:r>.84?[.55,.6,0,0]:[1.15,1.25,.5,0]
            if(!facing&&r>.55){gw=.6;gh=.6;across=0}
            gw=Math.min(gw,spacing-.45);gh=Math.min(gh,head-plinth-.35)
            if(gw<.4)continue
            // Two windows of a gable stand symmetrically about its middle.
            const c=gable&&n===2?w/2+(k?1:-1)*Math.min(w*.24,2.3):centre
            window(c-gw/2,head-gh+floor*2.7,gw,gh,across,up,wid+floor*31,homeRate,frontFace&&!floor)
          }
          if(old&&!hasDoor&&facing&&k===(edgeIdx%n)&&n>1)pane(centre-.32,.12,.64,.24,.5,0,.4,0,0,LAMPS[0],.04,.04)
        }
        const free=top(w/2)-height
        if(gable&&free>1.75&&floors<2){
          // Rooms in the attic, as high as the slopes allow.
          const gh=Math.min(1.2,free-.95),gw=.98,y=height+.3,pair=top(w/2-1.45)>y+gh+.22&&w>8.4
          for(const [i,c] of (pair?[w/2-.75,w/2+.75]:[w/2]).entries())window(c-gw/2,y,gw,gh,.5,old?.7:0,edgeIdx*97+61+i,homeRate*.8,false)
          if(old&&free>2.7)rail(w/2,height+free-.72,w/2,height+free-.42,.03,.3,.04,plain)
        }
      }

      /** The way in: steps, a door, a lamp, and what keeps the rain off them. */
      function entrance(centre:number,room:number,k:number,style:Own['porch']){
        const gable=top(centre)>height+.5
        const {wide,deep,steps}=porchOf(style,room,plinth),dh=2.08,stairs=()=>{for(const {y,at,d} of steps)block('concrete',0x94928b,frame(centre,bottom,at),yaw,Math.min(wide,1.4),y-bottom,d)}
        const deck=()=>{
          block('concrete',0x9a9891,frame(centre,bottom,deep/2),yaw,wide,plinth-bottom-.03,deep,[own?.wall==='logs'||style==='posts'?'planks':'concrete',style==='posts'?0x8a7862:0x9a9891])
          stairs()
        }
        const leaf=(at:number)=>{
          const f=(u:number,v:number)=>frame(centre+u,v,at)
          piece('plain',plain,[f(-.56,plinth),f(.56,plinth),f(.56,plinth+dh+.09),f(-.56,plinth+dh+.09)],out)
          piece('boards',doorColor,[frame(centre-.47,plinth+.03,at+.02),frame(centre+.47,plinth+.03,at+.02),frame(centre+.47,plinth+dh,at+.02),frame(centre-.47,plinth+dh,at+.02)],out)
          for(const s of [-1,1])rail(centre+s*.515,plinth,centre+s*.515,plinth+dh+.09,at+.03,.09,.08,plain)
          rail(centre-.56,plinth+dh+.045,centre+.56,plinth+dh+.045,at+.03,.09,.08,plain)
          rail(centre+.3,plinth+1,centre+.42,plinth+1,at+.07,.03,.05,0xc9c5b8)
          const lit=roll(k+31)<.5
          pane(centre-.2,plinth+1.25,.4,.55,0,2,.72,+lit,3,LAMPS[2],at+.03,.03)
        }
        const lamp=(u:number,at:number)=>{
          rail(centre+u,plinth+1.72,centre+u,plinth+1.98,at+.09,.12,.12,0x39332f)
          if(variation%3){
            face(centre+u-.06,plinth+1.74,.12,.2,at+.16,'rooms',0xffca80,lampUV)
            face(centre+u-1.23,plinth+.6,2.46,2.48,at+.17,'glow',0xffab50)
          }
        }
        const posts=(half:number,at:number,to:number,foot=plinth)=>{for(const s of [-1,1])block('plain',plain,frame(centre+s*half,foot-.03,at),yaw,.11,to-foot+.03,.11)}
        // A roof out from the wall, with a gable where the wall is high enough for one and else sloping away from it.
        const shelter=(wide:number,deep:number,high:number)=>{
          if(gable||height>3.15){
            const [x,,z]=frame(centre,0,-.05)
            gabled({x,z,dx:dz,dz:-dx,len:deep,half:wide/2,rise:wide*(old?.3:.2),y:base+high,side:.2,over:[0,.2],thick:.1,surface:roofing,color:roof,edge:plain,under:plain,gable:[cover==='brick'||cover==='plaster'?'boards':cover,masonry?plain:wall],ends:[false,true]})
          }else{
            const y1=Math.min(high+.28,height-.12-eaves*pitch),y0=y1-.24,h=wide/2+.15,d=deep+.2
            const c=[frame(centre-h,y1,0),frame(centre+h,y1,0),frame(centre+h,y0,d),frame(centre-h,y0,d)],b=c.map(([x,y,z]):Vec=>[x,y-.12,z])
            piece(roofing,roof,c,[0,1,0]);piece('planks',plain,b,[0,-1,0])
            for(const [i,j,way] of [[3,2,out],[0,3,[-dx,0,-dz]],[1,2,[dx,0,dz]]] as [number,number,Vec][])piece('plain',plain,[b[i],b[j],c[j],c[i]],way)
          }
        }
        if(style==='veranda'){
          const high=plinth+2.3,wallAt=(s:number)=>[frame(centre+s*wide/2,plinth-.03,0),frame(centre+s*wide/2,plinth-.03,deep),frame(centre+s*wide/2,high,deep),frame(centre+s*wide/2,high,0)]
          block('concrete',0x9a9891,frame(centre,bottom,deep/2),yaw,wide+.04,plinth-bottom-.02,deep+.04)
          for(const s of [-1,1])piece(cover,wall,wallAt(s),[dx*s,0,dz*s])
          piece(cover,wall,[frame(centre-wide/2,plinth-.03,deep),frame(centre+wide/2,plinth-.03,deep),frame(centre+wide/2,high,deep),frame(centre-wide/2,high,deep)],out)
          for(const s of [-1,1])for(const at of [deep+.01])rail(centre+s*(wide/2-.04),plinth,centre+s*(wide/2-.04),high,at,.11,.05,plain)
          leaf(deep+.012)
          for(const s of [-1,1])if(wide>2.2)pane(centre+(s<0?-wide/2+.17:.66),plinth+.95,wide/2-.83,1.05,0,3,roll(k+40),0,2,LAMPS[1],deep+.014,.05)
          for(const s of [-1,1])side(centre+s*wide/2,s,plinth+.95,deep)
          stairs();shelter(wide,deep,high);lamp(.72,deep+.02)
          return
        }
        leaf(.012);lamp(.78,.02)
        if(style==='posts'){
          const high=plinth+2.22
          deck();posts(wide/2-.1,deep-.1,gable||height>3.15?high:high+.02);shelter(wide,deep,high)
          for(const s of [-1,1]){
            const u=centre+s*(wide/2-.1)
            for(const y of [plinth+.5,plinth+.9])bar(frame(u,y,.05),frame(u,y,deep-.12),.05,.09,plain)
            for(let i=1;i<9;i++)bar(frame(u,plinth+.1,i*deep/9.3),frame(u,plinth+.9,i*deep/9.3),.025,.03,plain)
            bar(frame(u,plinth+.9,deep-.1),frame(centre+s*.72,plinth+.9,deep-.1),.09,.05,plain)
          }
        }else if(style==='canopy'){
          deck();shelter(1.7,1.1,plinth+2.22)
          for(const s of [-1,1])bar(frame(centre+s*.8,plinth+1.75,.03),frame(centre+s*.8,plinth+2.2,.8),.06,.07,plain)
          if(plinth>.3)for(const s of row?[]:[1]){
            for(const at of [.1,1.1])bar(frame(centre+s*.8,plinth-.03,at),frame(centre+s*.8,plinth+.9,at),.035,.035,IRON)
            bar(frame(centre+s*.8,plinth+.9,.06),frame(centre+s*.8,plinth+.9,1.12),.04,.04,IRON)
          }
          if(row){
            // A screen between two neighbours' doorsteps.
            const u=centre+screenAt(room)
            block('planks',light(wall)>.6?plain:wall,frame(u,.05,.95),yaw,.07,1.75,1.9)
          }
        }else deck()
        // Glass in a side of a veranda.
        function side(u:number,s:number,y:number,deep:number){
          const {p,n,win,pane,lamp:lamps,frame:frames,index}=chunk.panes,first=p.length/3,gw=deep-.6,gh=1.05,at=u+s*.014
          for(const [i,j] of [[0,0],[1,0],[1,1],[0,1]]){
            p.push(...frame(at,y+(j?gh+.06:-.06),(s>0)===!!i?.24:.36+gw))
            n.push(dx*s*127,0,dz*s*127,0)
            win.push(i?gw+.06:-.06,j?gh+.06:-.06,.33,0);pane.push(gw,gh,3,3);lamps.push(...root(LAMPS[1]),2);frames.push(...root(wood),200)
          }
          index.push(first,first+2,first+1,first,first+3,first+2)
        }
      }

      if(frontFace&&(storefront||civic)){
        const awning=Math.min(w-.28,storefront?14:4.2)
        block('plain',storefront?trim:roof,frame(w/2,2.42,.54),yaw,awning,.16,1.08,['seam',roof])
        if(!storefront)for(const s of [-1,1])block('plain',GREY,frame(w/2+s*(awning/2-.15),0,.98),yaw,.09,2.42,.09)
        if(storefront){
          const accent=cool?0x84f3ef:0xffbb60
          face((w-awning)/2,2.435,awning,.07,1.09,'rooms',accent,lampUV)
          face((w-awning)/2,1.99,awning,.96,1.1,'glow',accent)
          // A half ellipse starting at the wall follows the parking apron in short strips.
          const span=Math.min(w+5,28),cols=Math.ceil(span/2)
          function pavement(i:number,j:number){
            const [x,,z]=frame(w/2+span*(i/cols-.5),0,j*1.6)
            return [x,altitude(x,z)-.625,z]
          }
          for(let i=0;i<cols;i++)for(let j=0;j<5;j++){
            const corners=[[i,j],[i+1,j],[i+1,j+1],[i,j+1]]
            polygon('glow',corners.map(([u,v])=>pavement(u,v)),corners.map(([u,v])=>[u/cols,.5+v*.1]),shopLight)
          }
        }
      }
      if(name&&frontFace){
        const id=signs.indexOf(name)
        const sw=Math.min(w-.28,storefront?Math.max(5,name.length*.45):Math.max(2.2,name.length*.24))
        const sh=storefront?.78:.48, y=storefront?Math.min(height-sh-.13,2.65):Math.min(height-sh-.15,2.78)
        const v=1-(id+1)/signs.length, top=1-id/signs.length
        rail(w/2-sw/2-.034,y+sh*.5,w/2+sw/2+.034,y+sh*.5,.057,sh+.056,.092,0x66615a,true)
        face((w-sw)/2,y,sw,sh,.111,'signs',storefront?0xffffff:0x928982,[[.999,v+.004],[.999,top-.004],[.001,top-.004],[.001,v+.004]])
        if(storefront)face(w/2-sw*.82,y-sh,sw*1.64,sh*3,.13,'glow',shopLight)
      }
    }

    if(port){
      const {from,to,deep,corners:c}=port,e=edges[port.wall],{dx,dz}=e,sill=height-.02
      const up=(i:number,y:number):Vec=>[c[i][0],base+y,c[i][1]]
      const lining=(i:number,j:number,out:Vec)=>piece(cover,wall,[up(i,bottom),up(j,bottom),up(j,sill),up(i,sill)],out)
      lining(2,3,[dz,0,-dx])
      if(from>0)lining(0,3,[dx,0,dz])
      if(to<e.w)lining(1,2,[-dx,0,-dz])
      piece('planks',0xb9aa92,[0,1,2,3].map(i=>up(i,sill)),[0,-1,0])
      piece('concrete',0x8b8983,[0,1,2,3].map(i=>up(i,.04)),[0,1,0])
      for(const {e,u} of postsOf(p))block('plain',plain,[e.a[0]+e.dx*u-e.dz*.08,base+bottom,e.a[1]+e.dz*u+e.dx*.08],[e.dx,e.dz],.14,height-.3-bottom,.14)
    }

    const edge=own?.edge??(low&&light(trim)<.5||home&&light(trim)<.4?trim:shed&&cover==='logs'?0x7d6f5c:plain),under=light(edge)>.5?edge:0xb9aa92
    if(flat){
      // Every corner of the outline moves out by the eaves, square to both of its walls.
      const o=shed?.25:.5,y=base+height,rim=own?.flat?.42:.34
      const outer=edges.map((e,i)=>{
        const f=edges[(i+edges.length-1)%edges.length],k=o/Math.max(.35,1+e.dx*f.dx+e.dz*f.dz)
        return [e.a[0]+(e.dz+f.dz)*k,e.a[1]-(e.dx+f.dx)*k]
      })
      for(const t of T.ShapeUtils.triangulateShape(outer.map(([x,z])=>new T.Vector2(x,z)),[])){
        piece('felt',roof,t.map((i):Vec=>[outer[i][0],y+rim,outer[i][1]]),[0,1,0])
        piece('planks',under,t.map((i):Vec=>[outer[i][0],y,outer[i][1]]),[0,-1,0])
      }
      outer.forEach(([x,z],i)=>{
        const [u,w]=outer[(i+1)%outer.length],{dx,dz}=edges[i]
        piece('boards',edge,[[x,y-.03,z],[u,y-.03,w],[u,y+rim+.03,w],[x,y+rim+.03,z]],[dz,0,-dx])
      })
    }else if(lean){
      const {x,z,dx,dz,len,half,rise:high}=parts[0],rise=high/2,P=(a:number,b:number,y:number):Vec=>[x+dx*a-dz*b,base+height+y,z+dz*a+dx*b]
      const s=rise/half,h=len/2+.2,b=half+.26,up=(b:number)=>rise-b*s,corners=[[-h,-b],[h,-b],[h,b],[-h,b]]
      piece(roofing,roof,corners.map(([a,c])=>P(a,c,up(c)+.11)),[0,1,0]);piece('planks',under,corners.map(([a,c])=>P(a,c,up(c))),[0,-1,0])
      corners.forEach(([a,c],i)=>{
        const [d,f]=corners[(i+1)%4],way=i%2?(i===1?1:-1):0,across=i%2?0:i?1:-1
        piece('plain',edge,[P(a,c,up(c)-.04),P(d,f,up(f)-.04),P(d,f,up(f)+.1),P(a,c,up(c)+.1)],[dx*way-dz*across,0,dz*way+dx*across])
      })
      for(const s of [-1,1])piece(cover,wall,[P(s*len/2,-half,0),P(s*len/2,half,0),P(s*len/2,-half,rise*2)],[dx*s,0,dz*s])
      piece(cover,wall,[P(-len/2,-half,0),P(len/2,-half,0),P(len/2,-half,rise*2),P(-len/2,-half,rise*2)],[dz,0,-dx])
    }else if(facets.length){
      const lift=(y:number)=>([a,b,h]:number[]):Vec=>[a,base+height+h+y,b]
      facets.forEach((face,i)=>{
        const {dx,dz}=edges[i],[a,b]=face
        piece(roofing,roof,face.map(lift(thick)),[0,1,0]);piece('planks',under,face.map(lift(0)),[0,-1,0])
        piece('plain',edge,[lift(-.05)(a),lift(-.05)(b),lift(thick-.015)(b),lift(thick-.015)(a)],[dz,0,-dx])
      })
      if(hut){
        const [x,y,z]=lift(thick)(facets.flat().reduce((a,b)=>a[2]>b[2]?a:b)),[dx,dz]=[main.dx,main.dz]
        block('seam',IRON,[x,y-.35,z],[dx,dz],.42,.75,.42);block('seam',IRON,[x,y+.5,z],[dx,dz],.62,.06,.62)
      }
    }else for(const [i,b] of parts.entries()){
      // What of a crooked outline its blocks leave out lies under a flat roof.
      if(!i&&Math.abs(parts.reduce((sum,b)=>sum+(b.len-b.inner)*b.half*2,0)-size)>size*.03)for(const t of T.ShapeUtils.triangulateShape(points.map(([x,z])=>new T.Vector2(x,z)),[]))piece(roofing,roof,t.map((i):Vec=>[points[i][0],base+height+.02,points[i][1]]),[0,1,0])
      const {dx,dz,len,half,rise,ends,inner}=b
      const gable:[Surface,number]=own?.gable?['boards',own.gable]:cover==='brick'&&home&&roll(17)<.6?['boards',light(edge)>.5?edge:trim]:[cover,wall]
      // Only the part of a wing that stands outside the house has eaves.
      const from=ends[0]?0:inner,to=ends[1]?len:len-inner
      const part=(from:number,to:number,side:number,over:number[],shown:boolean[])=>gabled({x:b.x+dx*(from-len/2),z:b.z+dz*(from-len/2),dx,dz,len:to-from,half,rise,y:base+height-i*.012,side,over,thick,surface:roofing,color:roof,edge,under,gable,ends:shown})
      const side=Math.min(eaves,(height-1.9)/Math.max(.1,rise/half)),{P,top,a0,a1,e}=part(from,to,side,ends.map(e=>e?hip?side:verge:0),ends)
      if(inner)part(ends[0]?to:0,ends[0]?len:from,-.03,[0,0],[false,false])
      if(!close)continue
      const r0=hip&&ends[0]?Math.min(half,len/2):a0,r1=hip&&ends[1]?Math.max(len-half,len/2):a1
      if(r1-r0>.1)bar(P(r0,0,top(0,r0)+.01),P(r1,0,top(0,r1)+.01),.26,.05,roof)
      if(hip)for(const [r,a,end] of [[r0,a0,ends[0]],[r1,a1,ends[1]]] as const)if(end){
        for(const s of [-1,1])bar(P(a,s*e,top(e)+.01),P(r,0,top(0,r)+.01),.2,.05,roof)
        const o=a<r?-.06:.06
        bar(P(a+o,-e,top(e)-thick*.6),P(a+o,e,top(e)-thick*.6),.12,.09,gutter)
      }
      if(shed&&cover!=='sheet'&&size<130&&roll(18)<.6)for(let a=a0+.3;a<a1-.1;a+=.95)for(const s of [-1,1])bar(P(a,s*(half-.05),top(half)-thick-.06),P(a,s*(e-.02),top(e)-thick-.06),.05,.11,edge)
      if(home||civic||size>40)for(const s of [-1,1]){
        // The gutter hangs under the edge of the roof, and its pipe bends back to the wall.
        const g=s*(e+.06),y=top(e)-thick*.6
        const start=a0+(ends[0]?.05:eaves),end=a1-(ends[1]?.05:eaves)
        if(end-start<1)continue
        const near=start+.25+(ends[0]?verge:.2),far=end-.2-(ends[1]?verge:.2),wallAt=s*(half+.07)
        bar(P(start,g,y),P(end,g,y),.12,.09,gutter)
        for(const a of len>16&&far-near>6?[near,far]:[s>0?far:near]){
          bar(P(a,g,y-.03),P(a,g,y-.16),.08,.08,gutter)
          bar(P(a,g,y-.14),P(a,wallAt,y-.42),.08,.08,gutter)
          bar(P(a,wallAt,y-.4),P(a,wallAt,base+.25),.08,.08,gutter)
          bar(P(a,wallAt,base+.27),P(a,wallAt+s*.18,base+.12),.08,.08,gutter)
        }
      }
      if(i||shed)continue
      if(home&&len>5){
        // The chimney stands by the ridge, with a hat, and a ladder leads to it from the eaves, at the back if the door is under them.
        const n=row?Math.floor(len/15)+1:1,facing=front.dx*dx+front.dz*dz
        for(let k=0;k<n;k++){
          const a=n>1?(k+.5)*len/n:len*(.36+roll(21)*.28),side=Math.abs(facing)>.5?Math.sign(facing):roll(22)<.5?1:-1,c=side*.25,tall=old?1.05:.8,stack=low||row?.95:.62
          const [x,y,z]=P(a,c,top(.6,a)-(hip?.2:0)),bricks=own?.stack??(roll(23)<.55?0x8d5546:roll(23)<.8?0x55575a:0xc8c3b8),metal=bricks===0x55575a
          block(metal?'seam':'brick',bricks,[x,y,z],[dx,dz],stack,tall,.56)
          block('plain',0x4a4a49,[x,y+tall,z],[dx,dz],stack+.12,.07,.7)
          for(const s of [-1,1])bar(P(a+s*stack*.36,c,y+tall+.06),P(a+s*stack*.36,c,y+tall+.24),.03,.5,IRON)
          bar(P(a-stack/2-.08,c,y+tall+.26),P(a+stack/2+.08,c,y+tall+.26),.7,.03,IRON)
          bar(P(a-stack/2-.04,c,y+.09),P(a+stack/2+.04,c,y+.09),.64,.16,IRON)
          if(!k&&roll(17)<.42)chimneys.push([x,y+tall+.1,z])
          if(k||hip||roll(24)<.25)continue
          const b0=side*(e-.1),b1=side*.75,l=a+stack/2+.35
          for(const d of [-.17,.17])bar(P(l+d,b0,top(b0)+.09),P(l+d,b1,top(b1)+.09),.04,.05,IRON)
          const rungs=Math.floor(Math.abs(b0-b1)/.36)
          for(let i=0;i<=rungs;i++){const b=b0+(b1-b0)*i/rungs;bar(P(l-.17,b,top(b)+.1),P(l+.17,b,top(b)+.1),.035,.03,IRON)}
          const w=side*(half+.34)
          for(const d of [-.19,.19])bar(P(l+d,side*(e+.14),base+1),P(l+d,side*(e+.14),top(e)+.55),.04,.05,IRON)
          for(let h=1.2;h<height+.2;h+=.31)bar(P(l-.19,side*(e+.14),base+h),P(l+.19,side*(e+.14),base+h),.035,.03,IRON)
          for(const h of [1.4,height-.8])for(const d of [-.19,.19])bar(P(l+d,w-side*.34,base+h),P(l+d,side*(e+.14),base+h),.03,.03,IRON)
        }
        // Pipes that air the drains and the rooms, a guard against sliding snow over the door's side, and an old aerial.
        for(const [k,at] of [.2,.72].entries())if(roll(25+k)<.75){
          const a=len*at+roll(27)*1.2,b=(k?1:-1)*half*.3,y=top(b,a)
          bar(P(a,b,y-.05),P(a,b,y+.42),.13,.13,light(roof)<.4?IRON:roof);bar(P(a,b,y+.42),P(a,b,y+.52),.22,.22,light(roof)<.4?IRON:roof)
        }
        if(!hip&&roll(28)<.4)for(const s of [-1,1])for(const h of [.1,.22]){
          const b=s*(half-.35)
          bar(P(.4,b,top(b)+h),P(len-.4,b,top(b)+h),.035,.035,light(roof)<.4?IRON:roof)
        }
        if(roll(29)<.3){
          const a=len*.12,y=top(0,a),h=2.3
          bar(P(a,0,y),P(a,0,y+h),.04,.04,0x9a9c9c);bar(P(a-.8,0,y+h-.1),P(a+.7,0,y+h-.1),.025,.025,0x9a9c9c)
          for(let i=0;i<7;i++){const l=.28+i*.04;bar(P(a-.75+i*.22,-l,y+h-.08),P(a-.75+i*.22,l,y+h-.08),.015,.015,0x9a9c9c)}
        }
      }else if(!home)for(let k=0;k<Math.min(5,Math.floor(len/9));k++){
        const a=(k+.7)*9,b=(k%2?1:-1)*half*.35,y=top(b)
        block('sheet',GREY,P(a,b,y-.15),[dx,dz],.7+roll(30+k)*.5,.65,.7)
      }
    }
  }
  const group=new T.Group()
  group.name='Tervola buildings'
  scene.add(group)
  const boxes=({at,rgb}:typeof cell.boxes)=>{
    const mesh=new T.InstancedMesh(cube,trimmed,0)
    mesh.count=at.length/16
    mesh.instanceMatrix=new T.InstancedBufferAttribute(at.take(),16);mesh.instanceColor=new T.InstancedBufferAttribute(rgb.take(),3)
    mesh.computeBoundingSphere();mesh.receiveShadow=true
    return mesh
  }
  const attribute=(list:ReturnType<typeof floats|typeof bytes>|ReturnType<typeof faces>['n'],size:number)=>{const array=list.take();return new T.BufferAttribute(array,size,!(array instanceof Float32Array))}
  function solid(name:string,geometry:T.BufferGeometry,material:T.Material,shadow=false){
    const mesh=new T.Mesh(geometry,material)
    mesh.name=name;mesh.castShadow=shadow;mesh.receiveShadow=true
    group.add(mesh)
  }
  for(const [key,{flat,far,shell:s,panes:w}] of chunks){
    await breathe()
    const walls=new T.BufferGeometry(),windows=new T.BufferGeometry()
    for(const [to,{p,n,index}] of [[walls,s],[windows,w]] as const){
      const few=p.length/3<65536,all=index.take()
      to.setAttribute('position',attribute(p,3)).setAttribute('normal',attribute(n,4)).setIndex(new T.BufferAttribute(few?Uint16Array.from(all):all,1))
    }
    walls.setAttribute('tint',attribute(s.tint,4)).setAttribute('uv',attribute(s.uv,2))
    solid(`${key} shell`,walls,shell,true)
    if(w.win.length){
      windows.setAttribute('win',attribute(w.win,4)).setAttribute('pane',attribute(w.pane,4)).setAttribute('lamp',attribute(w.lamp,4)).setAttribute('frame',attribute(w.frame,4))
      solid(`${key} glass`,windows,glass)
    }
    for(const [material,data] of flat){
      const geometry=new T.BufferGeometry()
      geometry.setAttribute('position',attribute(data.p,3)).setAttribute('uv',attribute(data.uv,2)).setAttribute('color',attribute(data.rgb,3))
      geometry.computeVertexNormals()
      solid(`${key} ${material}`,geometry,materials[material])
    }
    if(far.at.length)group.add(boxes(far))
  }
  // The small parts are drawn near only: three.js picks the level of a `LOD` by itself, and the far one is empty.
  for(const {x,y,z,boxes:list} of cells.values())if(list.at.length){
    const lod=new T.LOD()
    lod.position.set(x,y,z)
    lod.addLevel(boxes(list),0).addLevel(new T.Object3D(),NEAR,.04)
    group.add(lod)
  }
  // The modelled buildings of a block are one mesh.
  mergedLater(scene,solids.values(),mesh=>{mesh.castShadow=mesh.receiveShadow=true},SURFACED)
}
