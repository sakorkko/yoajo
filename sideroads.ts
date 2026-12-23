import * as T from 'three/webgpu'
import {attribute,float,mix,mx_noise_float,normalMap,positionLocal,positionWorld,smoothstep,texture,uv,vec3} from 'three/tsl'
import {lying,snow,white} from './season.js'
import {altitude} from './elevation.js'
import {across as roadAt,legAt,photoAt} from './strips.js'
import {bridgeHeight,deckHeight} from './bridge.js'
import {crossingHeight} from './crossings.js'
import {lines,lots,type Rgb} from './roads.js'
import roadside from './roadside.json' with {type:'json'}
import {RUT,dim,soak} from './wetness.js'
import {arms,bankGrid,cutout,outer,point,type ground,ring,ringEnd,routeStart,section} from './stage.js'
import {later} from './nearby.js'

// Every road but the main route, as three stacked layers that follow the graded ground: a grass verge at the
// bottom, the gravel shoulder over its inner edge and the carriageway over that. Each reaches under the next,
// whose ragged edge is cut per pixel, so no joint shows. Overlapping carriageways stack by rank.
export type Station={x:number,z:number,nx:number,nz:number,along:number}

// The point `o` metres left of a station.
export const at=({x,z,nx,nz}:Station,o:number):[number,number]=>[x+o*nx,z+o*nz]

// Round each bend into a curve that stays within .4 m of the node, then place a station every 3 m.
export function stations(coords:[number,number][]){
  const path:[number,number][]=[coords[0]]
  for(let i=1;i+1<coords.length;i++){
    const [x,z]=coords[i],[a,b]=coords[i-1],[u,v]=coords[i+1],l=Math.hypot(x-a,z-b),m=Math.hypot(u-x,v-z)
    const bend=Math.sqrt(Math.max(0,(1-((x-a)*(u-x)+(z-b)*(v-z))/(l*m))/2)),d=Math.min(8,.45*l,.45*m,.8/Math.max(bend,.01))
    const p=[x+(a-x)*d/l,z+(b-z)*d/l],q=[x+(u-x)*d/m,z+(v-z)*d/m],n=Math.max(1,Math.ceil(bend*9))
    for(let k=0;k<=n;k++){
      const t=k/n,s=1-t
      path.push([s*s*p[0]+2*s*t*x+t*t*q[0],s*s*p[1]+2*s*t*z+t*t*q[1]])
    }
  }
  path.push(coords.at(-1)!)
  const spots=[path[0]]
  for(let i=1;i<path.length;i++){
    const [a,b]=path[i-1],[x,z]=path[i],n=Math.ceil(Math.hypot(x-a,z-b)/3)
    for(let k=1;k<=n;k++)spots.push([a+(x-a)*k/n,b+(z-b)*k/n])
  }
  let along=0
  return spots.map(([x,z],i):Station=>{
    const [a,b]=spots[Math.max(0,i-1)],[u,v]=spots[Math.min(spots.length-1,i+1)],d=Math.hypot(u-a,v-b)
    if(i)along+=Math.hypot(x-a,z-b)
    return {x,z,nx:(v-b)/d,nz:(a-u)/d,along}
  })
}

const boxes=lots.map(({coords})=>{
  const xs=coords.map(c=>c[0]),zs=coords.map(c=>c[1])
  return {coords,x0:Math.min(...xs),x1:Math.max(...xs),z0:Math.min(...zs),z1:Math.max(...zs)}
})
const lotsAt=new Map<number,typeof boxes>()
for(const box of boxes)for(let i=Math.floor(box.x0/8);i<=box.x1/8;i++)for(let j=Math.floor(box.z0/8);j<=box.z1/8;j++)lotsAt.set(i*4096+j,[...lotsAt.get(i*4096+j)??[],box])
const inLot=(x:number,z:number)=>!!lotsAt.get(Math.floor(x/8)*4096+Math.floor(z/8))?.some(({coords,x0,x1,z0,z1})=>{
  if(x<x0||x>x1||z<z0||z>z1)return false
  let within=false
  for(let i=0,j=coords.length-1;i<coords.length;j=i++){
    const [a,b]=coords[i],[u,v]=coords[j]
    if(b>z!==v>z&&x<a+(z-b)*(u-a)/(v-b))within=!within
  }
  return within
})

// Road segments hashed into 8 m cells, for finding what else covers a point.
const size=8,reach=3
function index(){
  type Segment={line:number,level:number,half:number,hard:number,x:number,z:number,dx:number,dz:number,d:number,first:boolean,last:boolean}
  const cells=new Map<number,Segment[]>()
  function add(line:number,level:number,half:number,hard:number,[x,z]:number[],[u,v]:number[],first=false,last=false){
    const seg={line,level,half,hard,x,z,dx:u-x,dz:v-z,d:(u-x)**2+(v-z)**2,first,last},r=hard+reach
    for(let i=Math.floor((Math.min(x,u)-r)/size);i<=(Math.max(x,u)+r)/size;i++)for(let j=Math.floor((Math.min(z,v)-r)/size);j<=(Math.max(z,v)+r)/size;j++){
      const key=i*4096+j
      if(!cells.has(key))cells.set(key,[])
      cells.get(key)!.push(seg)
    }
  }
  for(const {id,level,profile:{half,shoulder},coords} of lines)for(let i=1;i<coords.length;i++)add(id,level,half,half+shoulder,coords[i-1],coords[i],i===1,i===coords.length-1)
  for(let s=routeStart;s<ringEnd;s+=3){
    const a=point(s),b=point(s+3),half=Math.min(outer(s,1),outer(s,-1))
    add(-1,9,section(s).half,half,[a.x,a.z],[b.x,b.z])
  }
  return (x:number,z:number)=>cells.get(Math.floor(x/size)*4096+Math.floor(z/size))
}

const cellAt=index()
function segDistance(seg:{x:number,z:number,dx:number,dz:number,d:number},x:number,z:number){
  const l=((x-seg.x)*seg.dx+(z-seg.z)*seg.dz)/seg.d
  const t=l<0?0:l>1?1:l
  return Math.hypot(x-seg.x-t*seg.dx,z-seg.z-t*seg.dz)
}
// Whether the carriageway's edge opens onto other paving, where it neither crumbles nor carries an edge line.
function joined(x:number,z:number,self:number){
  const list=cellAt(x,z)
  if(list)for(let i=0;i<list.length;i++){
    const seg=list[i]
    if(seg.line===self)continue
    const l=((x-seg.x)*seg.dx+(z-seg.z)*seg.dz)/seg.d
    if(seg.line<0&&Math.abs(l-.5)>.7)continue
    const t=l<0?0:l>1?1:l
    const rx=x-seg.x-t*seg.dx,rz=z-seg.z-t*seg.dz
    const limit=(seg.line<0?seg.hard:seg.half)+(seg.level<2?-.2:.6)
    if(rx*rx+rz*rz<limit*limit)return true
  }
  return inLot(x,z)
}

// Each road's stations with the half-width `w` of its carriageway there, which flares into junctions; the mesh
// and the collision raster are both cut to these outlines.
export const outlines=lines.filter(l=>l.profile.rank<9).map(line=>{
  const {id,level,coords,profile:{half,rank}}=line
  const path=stations(coords),length=path.at(-1)!.along
  // Corners: where the road meets a higher one it flares out to the other's edge, except among the
  // roundabout's legs, which run into each other.
  const mouths:{at:number,from:number,radius:number}[]=[],ends=[true,true]
  let k=0
  for(const [n,[x,z]] of coords.entries()){
    while(k+1<path.length&&Math.hypot(path[k+1].x-x,path[k+1].z-z)<=Math.hypot(path[k].x-x,path[k].z-z)+1e-6)k++
    const list=cellAt(x,z)
    if(list)for(let i=0;i<list.length;i++){
      const seg=list[i]
      if(seg.line===id)continue
      const l=((x-seg.x)*seg.dx+(z-seg.z)*seg.dz)/seg.d
      if(seg.line<0&&Math.abs(l-.5)>.7)continue
      const distance=segDistance(seg,x,z)
      if(distance>(seg.line<0?3:1))continue
      if(!n)ends[0]=false
      if(n===coords.length-1)ends[1]=false
      const {nx,nz,along}=path[k]
      if(seg.level>level&&(rank<4.5||Math.hypot(x-ring.x,z-ring.z)>60)&&Math.abs(nx*seg.dx+nz*seg.dz)/Math.sqrt(seg.d)>.35)
        mouths.push({at:along,from:seg.half,radius:rank<2?.8:rank<4?3.5:seg.level>5?7:5})
    }
  }
  const rows=path.map(p=>{
    let flare=0,quiet=1
    for(const {at,from,radius} of mouths){
      const e=Math.max(0,Math.abs(p.along-at)-from)
      if(e<radius)flare=Math.max(flare,radius-Math.sqrt(radius*radius-(radius-e)**2))
    }
    // A road that just ends is rounded off.
    for(const [i,free] of ends.entries()){
      const d=i?length-p.along:p.along
      if(free&&d<half)flare=Math.sqrt(half*half-(half-d)**2)-half
    }
    let double=false
    const list=cellAt(p.x,p.z)
    if(list)for(let i=0;i<list.length;i++){
      const seg=list[i]
      if(seg.line===id)continue
      const l=((p.x-seg.x)*seg.dx+(p.z-seg.z)*seg.dz)/seg.d
      if(seg.line<0&&Math.abs(l-.5)>.7)continue
      const distance=segDistance(seg,p.x,p.z)
      if(seg.level>=5&&distance<seg.hard+5)quiet=0
      // The map's paths along the main street are the ones drawn behind its kerbs.
      if(rank<2&&seg.line<0&&distance<seg.hard+2.3&&Math.abs(p.nx*seg.dx+p.nz*seg.dz)/Math.sqrt(seg.d)<.35)double=true
    }
    return {...p,w:Math.max(.05,half+flare),quiet,double}
  })
  return {line,rows}
})

// The centre lines painted on the state's roads, from the Finnish Transport Infrastructure Agency's road register: from each
// of these points on along its road, what is on the right half of the centre and what on the left. Two lines lie side by side;
// a lone one comes first. d: 3 m dashes every 12 m, w: 9 m ones, a warning, s: solid, t: 1 m every 4 m, in the town, l: 3 m every 6 m,
// between lanes, -: none. The other roads take their profile's.
const strokes:Record<string,[length:number,pitch:number]>={'-':[0,12],d:[3,12],w:[9,12],s:[12,12],t:[1,4],l:[3,6]}
const painted=new Map<typeof outlines[number],Map<number,string>>()
for(const [x,z,code] of roadside.marks as [number,number,string][]){
  let least=9,road:typeof outlines[number]|undefined,at=0
  for(const o of outlines)if(o.line.profile.rank>=4.5)for(const [i,row] of o.rows.entries()){
    const d=Math.hypot(row.x-x,row.z-z)
    if(d<least){least=d;road=o;at=i}
  }
  if(road)painted.set(road,(painted.get(road)??new Map<number,string>()).set(at,code))
}

// The roads are drawn, and their snowbanks piled up, by the square of land: the rows `from`-1 to `to` of each road that has its rows there.
type Stretch={outline:typeof outlines[number],from:number,to:number}
const wide=300,squareAt=(x:number,z:number)=>Math.floor(x/wide)*1024+Math.floor(z/wide)
const squares=new Map<number,Stretch[]>()
for(const outline of outlines){
  let last:Stretch|undefined,key=0
  for(let i=1;i<outline.rows.length;i++){
    const {x,z}=outline.rows[i],k=squareAt(x,z)
    if(last&&k===key)last.to=i
    else squares.set(key=k,[...squares.get(k)??[],last={outline,from:i,to:i}])
  }
}

const buffer=()=>({pos:[] as number[],uv:[] as number[],colors:[] as number[],lane:[] as number[],marks:[] as number[],bank:[] as number[],indices:[] as number[],beyond:[] as number[]})
type Buffer=ReturnType<typeof buffer>
const none=[0,0,99,0]

// Smooth deterministic noise in [-1, 1] so snowbank heights match between the GPU shader and trail placement.
const hash2=(i:number,j:number)=>{const s=Math.sin(i*127.1+j*311.7)*43758.5453123;return (s-Math.floor(s))*2-1}
function bankNoise(x:number,z:number){
  const ix=Math.floor(x),iz=Math.floor(z),fx=x-ix,fz=z-iz
  const ux=fx*fx*(3-2*fx),uz=fz*fz*(3-2*fz)
  const a=hash2(ix,iz),b=hash2(ix+1,iz),c=hash2(ix,iz+1),d=hash2(ix+1,iz+1)
  return a+(b-a)*ux+(c-a)*uz+(a-b-c+d)*ux*uz
}
function lotDistance(x:number,z:number){
  let best=Infinity
  for(const {coords,x0,x1,z0,z1} of boxes){
    if(x<x0-2.5||x>x1+2.5||z<z0-2.5||z>z1+2.5)continue
    let within=false,d=Infinity
    for(let i=0,j=coords.length-1;i<coords.length;j=i++){
      const [a,b]=coords[i],[u,v]=coords[j]
      if(b>z!==v>z&&x<a+(z-b)*(u-a)/(v-b))within=!within
      const l2=(u-a)**2+(v-b)**2,t=l2?Math.max(0,Math.min(1,((x-a)*(u-a)+(z-b)*(v-b))/l2)):0
      const dist=Math.hypot(x-a-t*(u-a),z-b-t*(v-b))
      if(dist<d)d=dist
    }
    const sd=within?-d:d
    if(sd<best)best=sd
  }
  return best
}
function ringDistance(x:number,z:number){
  const dx=x-ring.x,dz=z-ring.z,r=Math.hypot(dx,dz)
  if(r>26)return r-19.3
  const deg=(Math.atan2(dx,-dz)*180/Math.PI+360)%360
  const mouth=arms.some(([,,m,h])=>{const d=Math.abs(((deg-m+540)%360)-180);return d<h+6})
  return r-(mouth?21.5:19.3)
}

const vergeBanks=bankGrid()
const piled=new Set<number>()
// Spatial index of flared road edges (carriageway + shoulder + path) for tapering verge snowbanks clear of junctions.
type Flare={line:number,w:number,x:number,z:number,dx:number,dz:number,d:number}
const flareCells=new Map<number,Flare[]>()
function addFlare(line:number,w:number,[x,z]:number[],[u,v]:number[]){
  const seg={line,w,x,z,dx:u-x,dz:v-z,d:(u-x)**2+(v-z)**2},r=w+3
  for(let i=Math.floor((Math.min(x,u)-r)/size);i<=(Math.max(x,u)+r)/size;i++)for(let j=Math.floor((Math.min(z,v)-r)/size);j<=(Math.max(z,v)+r)/size;j++){
    const key=i*4096+j
    if(!flareCells.has(key))flareCells.set(key,[])
    flareCells.get(key)!.push(seg)
  }
}
for(const {line:{id,profile:{rank,shoulder,walk=0}},rows} of outlines){
  if(rank<1)continue
  for(let i=1;i<rows.length;i++){
    const a=rows[i-1],b=rows[i],w=Math.max(a.w,b.w)+shoulder+(walk?.2+walk:0)
    addFlare(id,w,[a.x,a.z],[b.x,b.z])
  }
}
for(let s=routeStart;s<ringEnd;s+=3){
  const r=outer(s,1),l=outer(s,-1),mid=(r-l)/2,a=point(s,mid),b=point(s+3,mid)
  addFlare(-1,(r+l)/2,[a.x,a.z],[b.x,b.z])
}
function bankClearance(x:number,z:number,self:number){
  if(bridgeHeight(x,z)!==undefined)return -1
  let clear=Math.min(ringDistance(x,z),lotDistance(x,z))
  const list=flareCells.get(Math.floor(x/size)*4096+Math.floor(z/size))
  if(list)for(let i=0;i<list.length;i++){
    const seg=list[i]
    if(seg.line===self)continue
    const d=segDistance(seg,x,z)-seg.w
    if(d<clear)clear=d
  }
  return clear
}
// Roads below this level run hidden under the car parks and yards they cross.
export const lotLevel=2.99
// How far inside something higher that hides it the point is: the main route, the bridge, a lot or another road.
function depthUnder(x:number,z:number,self:number,level:number,rank:number){
  if((deckHeight(x,z)??crossingHeight(x,z,rank<2?29:undefined))!==undefined)return 9
  let depth=19-Math.hypot(x-ring.x,z-ring.z)
  if(level<lotLevel&&inLot(x,z))depth=Math.max(depth,.6)
  const list=cellAt(x,z)
  if(list)for(let i=0;i<list.length;i++){
    const seg=list[i]
    if(seg.line===self||seg.level<=level)continue
    const l=((x-seg.x)*seg.dx+(z-seg.z)*seg.dz)/seg.d
    if(seg.line<0&&Math.abs(l-.5)>.7)continue
    // Nothing is paved past a road's end, where another one may run on.
    if(seg.first&&l<0||seg.last&&l>1)continue
    const distance=segDistance(seg,x,z)
    const d=(seg.line<0||level<-.15?seg.hard:seg.half)-distance
    if(d>depth)depth=d
  }
  return depth
}
function vergeBankAt(x:number,z:number,id:number,t:number,verge:number){
  const clear=t>0&&t<1?bankClearance(x,z,id):0
  return clear>.25?Math.min(t*2.5,(1-t)*1.67)*T.MathUtils.smoothstep(clear,.25,2)*Math.min(1,verge/1.5)*(.45+.12*bankNoise(x*.7,z*.7)):0
}
// Piles up the snowbanks of a square, a stretch at a time.
function* pile(key:number){
  const found:Parameters<typeof vergeBanks.add>[]=[]
  for(const {outline:{line:{id,profile:{shoulder,verge,walk=0,rank}},rows},from,to} of squares.get(key)??[]){
    if(!verge||rank<2)continue
    for(const side of [-1,1]){
      const rim=(w:number)=>w+(side>0&&walk?.2+walk:0)
      let last:[number,number,number,number][]|undefined,hid:boolean[]=[]
      for(const row of rows.slice(from-1,to+1)){
        const offs=[-.4,shoulder+.35,shoulder+.3+verge*.55,shoulder+.3+verge],lifts=[-.73,-.73,-.75,-.83],ts=[0,0,.4,1]
        const depths=offs.map(o=>row.double?9:depthUnder(...at(row,side*(rim(row.w)+o)),id,-.2,rank))
        const hidden=depths.map(d=>d>.6)
        const now=offs.map((o,j):[number,number,number,number]=>{
          const [x,z]=at(row,side*(rim(row.w)+o)),bank=vergeBankAt(x,z,id,ts[j],verge)
          return [x,altitude(x,z)+lifts[j]-Math.min(.04,Math.max(0,depths[j])*.08)+bank,z,bank]
        })
        if(last)for(let j=1;j<4;j++)if(!(hidden[j]&&hidden[j-1]&&hid[j]&&hid[j-1])){
          const tri=([a,b,c,d]:number[],[e,f,g,h]:number[],[i,j,k,l]:number[])=>{if(Math.max(d,h,l)>.001)found.push([a,b,c,e,f,g,i,j,k])}
          tri(last[j-1],last[j],now[j-1]);tri(now[j-1],last[j],now[j])
        }
        last=now;hid=hidden
      }
    }
    yield
  }
  if(piled.has(key))return
  piled.add(key)
  for(const tri of found)vergeBanks.add(...tri)
}
export function bankHeight(x:number,z:number){
  // A bank reaches at most 25 m from its road's rows, which may be in the next square.
  for(const u of [x-25,x+25])for(const w of [z-25,z+25])if(!piled.has(squareAt(u,w)))for(const _ of pile(squareAt(u,w)));
  return vergeBanks.height(x,z)
}

export function sideRoads(scene:T.Scene,{maps:{asphalt:stone,'asphalt-n':relief,grass_ground:turf,'asphalt-worn':worn,gravel:loose,'gravel-packed':packed,woodchips:chips,'gravel-n':grit},cover,blades}:Awaited<ReturnType<typeof ground>>){
  function vertex(to:Buffer,x:number,z:number,lift:number,color:Rgb,lane:number[],marks=none,bank=0){
    to.pos.push(x,altitude(x,z)+lift,z);to.uv.push(x/8,z/8);to.colors.push(...color);to.lane.push(...lane);to.marks.push(...marks);to.bank.push(bank)
    return to.pos.length/3-1
  }
  type Layer=keyof typeof materials
  // Lays the part of a stretch that is of one layer.
  function lay(layer:Layer,to:Buffer,{outline,from,to:end}:Stretch){
    const {line,rows}=outline,{id,profile,level}=line,{shoulder,verge,tint,edge,ragged,dashes=[0,1],lines:edges,paint,walk=0,rank}=profile
    // One pitch to a road, which its dashes are counted by.
    const codes=painted.get(outline),pitch=codes?strokes[[...codes.values()].join('').match(/[dwtl]/)?.[0]??'d'][1]:dashes[1]
    const started=[...codes?.keys()??[]].sort((a,b)=>b-a)
    const halvesAt=(i:number)=>{
      const code=codes?.get(started.find(at=>at<=i)??-1)
      return code?[...code].map(c=>c==='s'?1:strokes[c][0]/pitch):[codes?0:dashes[0]/pitch,0]
    }
    // A strip between two stations, `cols` giving offset, lift, colour and attributes across it.
    type Column=[offset:number,lift:number,color:Rgb,lane:number[],marks?:number[],bank?:number]
    function strip(under:number,margin:number,cols:(row:typeof rows[0],i:number)=>Column[]){
      let last:number[]=[],hid:boolean[]=[]
      // A row more at either end, whose triangles only shape the light at the ends of the stretch.
      for(let i=Math.max(0,from-2);i<=Math.min(rows.length-1,end+1);i++){
        const row=rows[i],c=cols(row,i),indices=i<from||i>end?to.beyond:to.indices
        const depths=c.map(([o])=>row.double?9:depthUnder(...at(row,o),id,under,rank)),hidden=depths.map(d=>d>margin)
        // What is partly covered dips under its cover, so the two surfaces never share a height.
        const now=c.map(([o,lift,color,lane,marks,bank],j)=>vertex(to,...at(row,o),lift-Math.min(.04,Math.max(0,depths[j])*.08),color,lane,marks,bank))
        if(last.length)for(let j=1;j<c.length;j++)if(!(hidden[j]&&hidden[j-1]&&hid[j]&&hid[j-1]))indices.push(last[j-1],last[j],now[j-1],now[j-1],last[j],now[j])
        last=now;hid=hidden
      }
    }
    const lift=-.704+.005*level
    if(layer===profile.surface)strip(level,.5,(row,i)=>{
      const {w,along,quiet}=row,halves=halvesAt(i)
      return [-1,-.5,0,.5,1].map((f):Column=>{
        const open=f&&joined(...at(row,Math.sign(f)*w),id),o=edges?.[f>0?0:1]
        return [f*w,lift,tint,[f*w,w,along/pitch,open?0:ragged],[halves[0],halves[1],f&&!open&&o?o:99,profile.surface==='asphalt'?codes?paint:paint*quiet:rank>2?1:0]]
      })
    })
    // Causeway: a pale concrete kerb and the raised path behind it, on the left of the way, level across mouths.
    const raised=walk&&layer==='asphalt',mouth=raised?rows.slice(Math.max(0,from-5),end+5).filter(row=>joined(...at(row,row.w+1),id)):[]
    if(raised)strip(level,0,row=>{
      const {w,along}=row,up=mouth.some(m=>Math.abs(m.along-along)<6)?.004:.15
      const kerb:Rgb=[2.1,2,1.85],pale:Rgb=[1.45,1.4,1.3],solid=[0,9,along,0]
      return [[w-.01,lift,kerb,solid],[w,lift+up,kerb,solid],[w+.18,lift+up,kerb,solid],[w+.2,lift+up,pale,solid],[w+.2+walk,lift+up,pale,solid],[w+.22+walk,lift-.05,pale,solid]]
    })
    if(verge)for(const side of [-1,1]){
      const rim=(w:number)=>w+(side>0&&walk?.2+walk:0)
      if(layer==='gravel')strip(-.1,.6,row=>[-.5,shoulder+.16].map((o):Column=>
        [side*(rim(row.w)+o),-.715,edge,[rim(row.w)+o,rim(row.w)+shoulder+.16,row.along,.22],none]))
      if(layer==='verge')strip(-.2,.6,row=>[-.4,shoulder+.35,shoulder+.3+verge*.55,shoulder+.3+verge].map((o,j):Column=>{
        const t=[0,0,.4,1][j],p=at(row,side*(rim(row.w)+o))
        const bank=rank>=2?vergeBankAt(p[0],p[1],id,t,verge):0
        return [side*(rim(row.w)+o),[-.73,-.73,-.75,-.83][j],[1,1,1],[t,0,row.along,0],none,bank]
      }))
    }
  }
  // Lots: the polygon cut into 3 m cells, with each vertex's distance to the lot's edge.
  function* pave(to:Buffer,{coords,x0,x1,z0,z1}:typeof boxes[number],profile:typeof lots[number]['profile']){
    const depth=(x:number,z:number)=>Math.min(...coords.map(([a,b],i)=>{
      const [u,v]=coords[(i+1)%coords.length],d=(u-a)**2+(v-b)**2,t=d&&Math.min(1,Math.max(0,((x-a)*(u-a)+(z-b)*(v-b))/d))
      return Math.hypot(x-a-t*(u-a),z-b-t*(v-b))
    }))
    for(let x=x0;x<x1;x+=3,yield)for(let z=z0;z<z1;z+=3){
      let cell=coords as number[][]
      for(const [axis,limit,sign] of [[0,x,1],[0,x+3,-1],[1,z,1],[1,z+3,-1]]){
        const cut:number[][]=[]
        cell.forEach((a,i)=>{
          const b=cell[(i+1)%cell.length],p=(a[axis]-limit)*sign,q=(b[axis]-limit)*sign
          if(p>=0)cut.push(a)
          if(p*q<0)cut.push([a[0]+(b[0]-a[0])*p/(p-q),a[1]+(b[1]-a[1])*p/(p-q)])
        })
        cell=cut
      }
      if(cell.length<3)continue
      const ids=cell.map(([a,b])=>vertex(to,a,b,-.698,profile.tint,[0,depth(a,b),a,profile.ragged]))
      for(const t of T.ShapeUtils.triangulateShape(cell.map(([a,b])=>new T.Vector2(a,b)),[]))to.indices.push(...t.map(i=>ids[i]))
    }
  }

  const lane=attribute<'vec4'>('lane','vec4'),marks=attribute<'vec4'>('marks','vec4'),world=positionWorld.xz,tint=attribute<'vec3'>('color','vec3')
  const across=lane.x.abs(),margin=lane.y.sub(across),rag=lane.w
  const noise=mx_noise_float(world.mul(1.9)),fine=mx_noise_float(world.mul(7)),broad=mx_noise_float(world.mul(.11))
  // Distance from the wheel tracks, .78 m to each side of a lane's centre, or of the road's where it has one lane.
  const track=smoothstep(.12,.5,across.sub(lane.y.greaterThan(2.9).select(lane.y.mul(.5),0)).abs().sub(.78).abs()).oneMinus()
  const frayed=margin.sub(noise.mul(.65).add(fine.mul(.25)).add(.7).mul(rag))
  const material=(color:T.Node<'vec3'>,roughness:T.Node<'float'>,relief?:T.Texture,repeat=1,depth=.5,muddy=0)=>{
    const m=new T.MeshStandardNodeMaterial({side:T.DoubleSide,alphaTest:.5,...cutout})
    m.opacityNode=frayed.mul(30).add(.5).clamp()
    if(relief)soak(m,color,roughness,normalMap(texture(relief,uv().mul(repeat)),float(depth)),track.mul(RUT),muddy)
    else{m.colorNode=color;m.roughnessNode=roughness}
    return m
  }
  // Tints are relative to the main street's asphalt, so each texture is first scaled to its brightness.
  const grain=texture(worn,uv().mul(2)).rgb.div(vec3(.24,.222,.211)).mul(.1)
  const cracks=smoothstep(.012,.05,texture(stone,uv()).g)
  const dust=smoothstep(0,.16,margin.sub(noise.mul(.12)).sub(rag.mul(1.6))).oneMinus().mul(smoothstep(0,.02,rag)).mul(.7)
  const surface=grain.mul(tint).mul(broad.mul(.16).add(noise.mul(.07)).add(track.mul(.1)).add(1)).mul(mix(.5,1,cracks))
  const band=(d:T.Node<'float'>,width:number)=>{const f=d.fwidth().max(.004);return smoothstep(f.negate(),f,d.sub(width)).oneMinus().mul(float(width).div(f).clamp(0,1))}
  // The centre's two halves, .1 m to each side where both are there.
  const apart=marks.x.min(marks.y).greaterThan(.001).select(.1,0),half=(d:T.Node<'float'>,share:T.Node<'float'>)=>band(d.abs(),.05).mul(lane.z.fract().lessThan(share).select(1,0))
  const dash=half(lane.x.add(apart),marks.x).max(half(lane.x.sub(apart),marks.y)).mul(marks.w)
  const line=band(across.sub(marks.z).abs(),.05).mul(rag.greaterThan(0).select(1,0)).mul(marks.w)
  const wear=smoothstep(-.9,.5,noise.add(fine).add(marks.w.mul(1.6)).sub(.9))
  // In winter the ways are ploughed to packed snow, darker in the wheel tracks.
  const ploughed=(summer:T.Node<'vec3'>)=>mix(summer,mix(vec3(.52,.54,.58),vec3(.3,.31,.33),track).mul(noise.mul(.15).add(fine.mul(.08)).add(1)),lying.mul(.85))
  const asphalt=material(ploughed(mix(mix(surface,vec3(.2,.17,.125),dust),vec3(.6,.585,.53),dash.max(line).mul(wear).clamp())),track.mul(-.06).add(.77),relief,1,.4)
  const stones=texture(loose,uv().mul(4.3)).rgb.div(vec3(.402,.381,.328)).mul(.1),bed=texture(packed,uv().mul(3.1)).rgb.div(vec3(.423,.366,.305)).mul(.118)
  const crown=smoothstep(.1,.5,across.add(noise.mul(.3))).oneMinus().mul(marks.w).mul(.45)
  const lanes=mix(stones,bed,track.mul(marks.w).mul(.8).add(noise.mul(.25)).clamp()).mul(tint).mul(broad.mul(.15).add(1))
  const gravel=material(ploughed(mix(lanes,vec3(.085,.085,.035),crown)),float(.95),grit,4.3,.8,1)
  const wood=material(mix(texture(chips,uv().mul(5)).rgb.mul(2.6).mul(tint).mul(dim),white,lying.mul(.9)),float(1))
  const grass=texture(turf,uv().mul(1.35)).rgb.mul(blades).mul(broad.mul(.2).add(noise.mul(.12)).add(.86)).mul(vec3(.82,.95,.8)).mul(dim)
  const verges=new T.MeshStandardNodeMaterial({roughness:1,side:T.DoubleSide})
  verges.colorNode=mix(mix(grass,white,lying),cover,smoothstep(-.4,.95,lane.x.add(noise.mul(.15))))
  // The plough leaves a bank along the verge, baked into `bank` so it tapers to zero across junctions.
  verges.positionNode=positionLocal.add(vec3(0,snow.mul(attribute('bank','float')),0))
  const materials={asphalt,gravel,chips:wood,verge:verges}
  function* build(layer:Layer,key:number,stretches:Stretch[],paved:{box:typeof boxes[number],profile:typeof lots[number]['profile']}[]){
    if(layer==='verge')yield* pile(key)
    const b=buffer(),geo=new T.BufferGeometry()
    for(const s of stretches){lay(layer,b,s);yield}
    for(const {box,profile} of paved)yield* pave(b,box,profile)
    if(!b.indices.length)return []
    for(const [name,data,n] of [['position',b.pos,3],['uv',b.uv,2],['color',b.colors,3],['lane',b.lane,4],['marks',b.marks,4]] as const)geo.setAttribute(name,new T.Float32BufferAttribute(data,n))
    if(layer==='verge'){
      geo.setAttribute('bank',new T.Float32BufferAttribute(b.bank,1))
      geo.setAttribute('photo',new T.Float32BufferAttribute(b.bank.flatMap((_,i)=>{
        const x=b.pos[i*3],z=b.pos[i*3+2],leg=legAt(x,z)
        return leg.turned?photoAt(leg,z,x-roadAt(leg,z)):photoAt(leg,x,z-roadAt(leg,x))
      }),2))
    }
    geo.setIndex([...b.indices,...b.beyond]);geo.computeVertexNormals()
    geo.setIndex(b.indices);geo.computeBoundingSphere()
    const mesh=new T.Mesh(geo,materials[layer])
    mesh.receiveShadow=true
    return [mesh]
  }
  for(const layer of Object.keys(materials) as Layer[]){
    const paved=boxes.flatMap((box,i)=>lots[i].profile.surface===layer?[{box,profile:lots[i].profile,key:squareAt((box.x0+box.x1)/2,(box.z0+box.z1)/2)}]:[])
    const has=({outline:{line:{profile:{surface,verge,walk}}}}:Stretch)=>surface===layer||layer==='asphalt'&&!!walk||!!verge&&(layer==='gravel'||layer==='verge')
    const pieces=[...new Set([...squares.keys(),...paved.map(p=>p.key)])].map(key=>({key,stretches:(squares.get(key)??[]).filter(has),paved:paved.filter(p=>p.key===key)})).filter(p=>p.stretches.length+p.paved.length)
    // The fullest first, for `later`.
    later(pieces.sort((a,b)=>b.stretches.length-a.stretches.length).map(({key,stretches,paved})=>{
      const i=Math.round(key/1024),j=key-i*1024
      return {x:(i+.5)*wide,z:(j+.5)*wide,r:wide*.75+Math.max(0,...paved.map(({box:{x0,x1,z0,z1}})=>Math.hypot(x1-x0,z1-z0)/2)),parent:scene,build:()=>build(layer,key,stretches,paved)}
    }))
  }
  return Object.values(materials)
}
