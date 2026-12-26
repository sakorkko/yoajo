import {altitude,shore} from '../map/elevation.js'
import {detail} from '../map/detail.js'
import {nearDitch} from '../map/ditches.js'
import {drop} from '../map/levels.js'
import * as T from 'three/webgpu'
import {abs,attribute,float,int,ivec2,min,mix,positionWorld,smoothstep,normalMap,texture,textureLoad,uv,vec2,vec3,vertexStage} from 'three/tsl'
import {EDGE,HALF,TOP,across,legAt,legs,photoAt,quarry,spot,waters,type Leg} from '../map/strips.js'
import {drop as spend,later} from './nearby.js'
import {quarried} from '../map/quarryModel.js'
import {strewn} from '../nature/ruska.js'
import {frost,frosted,lying,turning,white} from '../weather/season.js'
import {noiseAt} from '../weather/weather.js'
import {RUT,dim,soak} from '../weather/wetness.js'

import town from '../map/town.js'
import {breathe} from '../page/pace.js'
import {fineness,phone,release} from '../page/phone.js'
import {grown} from './cells.js'
import {keskustie,keskustieNorth,kurjentie,roads} from '../map/roads.js'


// Metres east and south of 66.08393, 24.78568. The main shopping street
// uses a smoothed centreline for kerbs, street furniture and crossing paint.
const survey=town.route.map(([x,z])=>[x,-z])
const line=new T.CurvePath<T.Vector3>()
for(let i=1;i<survey.length;i++){
  const [x,z]=survey[i-1], [u,v]=survey[i]
  line.add(new T.LineCurve3(new T.Vector3(x,0,-z),new T.Vector3(u,0,-v)))
}
export const length=1263
// Station 0 lies 133 m down the line, whose first point is Itäpuolentie's centreline; path[0] is station -lead.
const path:T.Vector3[]=[],lead=140
const total=line.getLength()
for(let s=-lead;s<length+185;s++){
  const p=new T.Vector3()
  for(let i=-12;i<=12;i++){
    const d=s+133+i
    const t=T.MathUtils.clamp(d,0,total)
    const v=line.getPoint(t/total)
    if(d!==t)v.addScaledVector(line.getTangent(t/total),d-t)
    p.add(v)
  }
  path.push(p.divideScalar(25))
}
export function heading(s:number){
  const i=Math.floor(s)+lead, t=s-Math.floor(s)
  const a=path[i-2],b=path[i+2],c=path[i-1],d=path[i+3]
  return Math.atan2((b.x-a.x)*(1-t)+(d.x-c.x)*t,(a.z-b.z)*(1-t)+(c.z-d.z)*t)
}
// The route starts at Itäpuolentie's edge.
export const routeStart=-129
export const junctions=[29,92,184,211,311,356,404,460,525,566,618,656,666,1000,1088,1197,1244]
export const crossings=[-119,116,193,222,345,541,705,977,1291]
// Through the centre Keskustie has granite kerbs, grass verges and a path on each side (sides are +1 right
// and -1 left of travel). Kurjentie, before it, has the path right behind each kerb; over its last 20 m
// the path swings out and the verge opens, `widening` going from 0 to 1. South of the centre the older generic
// section remains.
export const centreSpan=[160,730]
export const kerbed=(s:number)=>s<centreSpan[1]
export const widening=(s:number)=>T.MathUtils.smoothstep(s,140,centreSpan[0])
// The route is Kurjentie up to the centre and Keskustie from there.
export const section=(s:number)=>centre(s)?keskustie:s<centreSpan[0]?kurjentie:keskustieNorth
export const centre=(s:number)=>s>=centreSpan[0]&&s<centreSpan[1]
export const islands=[-119,222,345,541,705,977]
// The route ends where the north arm meets the roundabout's outer edge. The arm's paved splitter
// island runs from a rounded nose at 1272 and widens to 4.4 m at the ring.
export const ringEnd=length+38
export const ring={x:929.6,z:314.1}
// The four arms: splitter axis and nose radius (0 for the route's own, which follows it), then the centre
// and half-angle of the mouth each opens in the outer kerb, in degrees clockwise from north.
export const arms=[[15,0,15,20],[113,33,116,26],[197,45,202,28],[293,33,296,25]]
export function polar(bearing:number,r:number,across=0):[number,number]{
  const a=bearing*Math.PI/180
  return [ring.x+r*Math.sin(a)+across*Math.cos(a),ring.z-r*Math.cos(a)+across*Math.sin(a)]
}
// A side arm's splitter half-width r from the centre: 4.4 m wide at the ring, tapering to a rounded nose.
export const splitterWidth=(nose:number,r:number)=>Math.min(Math.sqrt(nose-r)*.5,.35+(nose-1-r)*1.85/(nose-20.3))
export function splitterOutline(bearing:number,nose:number){
  const edge=(side:number)=>Array.from({length:Math.ceil(nose-19.3)+1},(_,i)=>{
    const r=Math.min(19.3+i,nose)
    return polar(bearing,r,side*splitterWidth(nose,r))
  })
  return [...edge(1),...edge(-1).reverse().slice(1)]
}
const splitter=(s:number)=>s<1272?0:Math.min(Math.sqrt(s-1272)*.5,.35+(s-1273)*.066)
// From Jurvantie to the roundabout approach the west side has no kerb: an edge line, then a gravel shoulder.
export const rural=(s:number,side:number)=>side>0&&s>1000&&s<1250
// Gaps in the kerb line: station, side, half-width, corner radius (0 for a driveway with a dropped kerb).
const openings=[[-94,-1,4,6],[-31,1,2.5,0],[29,1,2.5,6],[92,-1,2.5,6],[138,1,3.5,0],[184,1,6,9],[211,1,3.5,7],[311,1,2.5,0],[311,-1,2.5,0],[356,1,3,6],[356,-1,3.5,0],[404,-1,3,0],[460,1,2.5,0],[460,-1,3,0],[525,1,2.5,0],[525,-1,3,7],[566,1,3,6],[566,-1,3,6],[618,-1,2.5,6],[656,1,3,6],[666,-1,3,6]]
// Offset of the kerb face, Infinity across a side-street mouth. The carriageway widens around refuge islands.
export function kerbOffset(s:number,side:number){
  if(!kerbed(s)){
    if(rural(s,side)||junctions.some(j=>Math.abs(s-j)<6))return Infinity
    // About 7 m between kerbs on the embankment over the stream; beside the splitter each lane keeps 3.3 m,
    // and the kerbs turn out into the ring over the last 8 m.
    const k=Math.max(section(s).half-.38*T.MathUtils.smoothstep(Math.min(s-740,875-s),0,10),splitter(s)+3.3),d=Math.min(8,s-ringEnd+8)
    return d>0?k+8-Math.sqrt(64-d*d):k
  }
  const base=T.MathUtils.lerp(kurjentie.half,keskustie.half,widening(s))
  let wide=0
  for(let i=0;i<islands.length;i++){
    const v=T.MathUtils.smoothstep(24-Math.abs(s-islands[i]),0,14)
    if(v>wide)wide=v
  }
  let k=base+1.25*wide
  for(const [at,on,w,r] of openings){
    const d=Math.abs(s-at)
    if(on===side&&r&&d<w+r)k=Math.max(k,d<w?Infinity:base+r-Math.sqrt(r*r-(w+r-d)**2))
  }
  // The kerbs turn out into Itäpuolentie over the first 9 m.
  const turn=Math.max(0,routeStart+9-s)
  return turn?k+9-Math.sqrt(81-Math.min(9,turn)**2):k
}
// Driveways and crossings drop the kerb and pave the verge.
const crossing=(s:number)=>crossings.some(c=>Math.abs(s-c)<1.7)
export const paved=(s:number,side:number)=>crossing(s)||openings.some(([at,on,w,r])=>on===side&&!r&&Math.abs(s-at)<w)
export const outer=(s:number,side:number)=>kerbed(s)?T.MathUtils.lerp(6.7,side>0?10.5:9.7,widening(s)):rural(s,side)?4.5:6.4
// Where the path begins behind the kerbed street's verge and its gravel margin.
export const pathEdge=(s:number,side:number)=>T.MathUtils.lerp(Math.min(99,kerbOffset(s,side))+.15,side>0?7.85:7.5,widening(s))
export function island(s:number){
  let d=Infinity
  for(let i=0;i<islands.length;i++){
    const a=Math.abs(s-islands[i])
    if(a<d)d=a
  }
  return Math.max(splitter(s),d<5.5?Math.min(1,(5.5-d)/2.5+.3):0)
}
export function point(s:number,o=0){
  const i=Math.floor(s)+lead,a=heading(s),r=Math.abs(o),side=Math.sign(o)||1
  const p=path[i].clone().lerp(path[i+1],s-Math.floor(s))
  p.x+=o*Math.cos(a);p.z+=o*Math.sin(a)
  const rise=r<island(s)?(crossing(s)?.02:.12):r>outer(s,side)?-.13:r<kerbOffset(s,side)?0:!kerbed(s)?.13:paved(s,side)?.03:.12
  p.y=altitude(p.x,p.z)-.61-.04*Math.min(1,r/3.7)+rise
  return p
}

// The box of paakontie.avif, the sharper of the two north-up orthophotos. maa.avif covers all of `bounds`.
export const townBounds={x:-527.936,z:-2460.805,w:2260,h:3010.5}
// The ground mesh, on a 5 m grid that keeps the town's vertices where they were.
export const bounds={x:-1502.936,z:-2800.46,w:4320,h:4800}
export function landCover(photo:HTMLImageElement){
  // Downsampled aerial mask for the distant woodland outside the CHM tree data.
  const canvas=document.createElement('canvas')
  const w=canvas.width=photo.width>>1,h=canvas.height=photo.height>>1
  const c=canvas.getContext('2d',{willReadFrequently:true})!
  c.drawImage(photo,0,0,w,h)
  c.scale(w/bounds.w,h/bounds.h)
  c.translate(-bounds.x,-bounds.z)
  c.lineJoin=c.lineCap='round'
  c.fillStyle=c.strokeStyle='#ff0000'
  function clearing(coords:number[][],width:number){
    c.beginPath()
    for(const [x,z] of coords)c.lineTo(x,z)
    c.lineWidth=width;c.stroke()
  }
  clearing(town.bridge,11)
  clearing(town.river,11);c.fill()
  for(const {coords,profile:{half,shoulder}} of roads)clearing(coords,2*(half+shoulder)+6)
  for(const [,,footprint] of town.buildings){clearing(footprint,6);c.fill()}
  const {data}=c.getImageData(0,0,w,h)
  return ({x,z}:{x:number,z:number})=>{
    const u=Math.floor((x-bounds.x)/bounds.w*w),v=Math.floor((z-bounds.z)/bounds.h*h)
    if(u<0||v<0||u>=w||v>=h)return false
    const [r,g,b]=data.subarray(4*(v*w+u))
    return g>r*1.05&&g>b*.94&&g<130
  }
}
/** For a material cut out by its picture's alpha, with smooth edges. The canvas is left opaque under them, or three.js would darken the edges, which shows against fog. */
export const cutout={alphaToCoverage:true,blending:T.CustomBlending,blendSrc:T.OneFactor,blendDst:T.ZeroFactor,blendDstAlpha:T.OneFactor} as const
export function paint(w:number,h:number,draw:(c:CanvasRenderingContext2D,w:number,h:number)=>void){
  const canvas=document.createElement('canvas')
  const c=canvas.getContext('2d')!,scale=w*h<2**20?1:fineness
  canvas.width=w*scale;canvas.height=h*scale;c.scale(scale,scale)
  draw(c,w,h)
  const tex=new T.CanvasTexture(canvas)
  if(phone)tex.onUpdate=()=>{canvas.width=canvas.height=0}
  tex.colorSpace=T.SRGBColorSpace
  tex.wrapS=tex.wrapT=T.RepeatWrapping
  tex.anisotropy=8
  return tex
}

export async function ground(scene:T.Scene,photo:HTMLImageElement,landPhoto:HTMLImageElement,stripPhoto:HTMLImageElement){
  const names=['asphalt','asphalt-n','grass_ground','asphalt-worn','gravel','gravel-packed','gravel-n','woodchips'] as const
  const maps=Object.fromEntries(await Promise.all(names.map(async name=>{
      const tex=await new T.TextureLoader().loadAsync('./'+name+'.avif')
      if(!name.endsWith('-n'))tex.colorSpace=T.SRGBColorSpace
      tex.wrapS=tex.wrapT=T.RepeatWrapping
      tex.anisotropy=8
      return [name,tex]
    }))) as Record<typeof names[number],T.Texture>
  const makeAerial=(img:HTMLImageElement)=>{
    const tex=new T.Texture(img)
    tex.colorSpace=T.SRGBColorSpace;tex.needsUpdate=true;tex.anisotropy=8
    tex.wrapS=tex.wrapT=T.ClampToEdgeWrapping
    return tex
  }
  const map=makeAerial(photo),landMap=makeAerial(landPhoto),stripMap=makeAerial(stripPhoto)
  const {w,h,x,z}=bounds
  // 5 m between vertices, fine enough to follow the banks beside the roads, and 20 m in the tiles away from roads and shores
  // where the ground is no rougher than the 10 m survey. The frustum-culled tiles share one vertex and normal buffer, so normals stay seamless at their edges.
  const sx=w/5,sz=h/5,cells=48,cols=sx/cells,rows=sz/cells,stride=sx+1,far=4
  const near=new Set<number>()
  for(const line of [town.river,town.stream,town.route,...roads.map(r=>r.coords)])for(let i=1;i<line.length;i++){
    const [ax,az]=line[i-1],[bx,bz]=line[i],steps=Math.ceil(Math.hypot(bx-ax,bz-az)/20)
    for(let k=0;k<=steps;k++)for(const dx of [-60,60])for(const dz of [-60,60]){
      const tx=Math.floor((ax+(bx-ax)*k/steps+dx-x)/5/cells)
      if(tx<cols)near.add(Math.floor((az+(bz-az)*k/steps+dz-z)/5/cells)*cols+tx)
    }
  }
  await breathe()
  for(let i=0;i<cols*rows;i++)for(let k=0;k<144&&!near.has(i);k++)
    if(Math.abs(detail(x+(i%cols*12+k%12+.5)*20,z+(Math.floor(i/cols)*12+Math.floor(k/12)+.5)*20))>.5)near.add(i)
  const stepOf=(tx:number,ty:number)=>near.has(ty*cols+tx)?1:far
  const pos=new T.BufferAttribute(new Float32Array(stride*(sz+1)*3),3)
  const tiles:{idx:Uint32Array,box:T.Box3}[]=[],at=new T.Vector3()
  for(let ty=0;ty<rows;ty++)for(let tx=0;tx<cols;tx++){
    await breathe()
    const step=stepOf(tx,ty),idx=new Uint32Array((cells/step)**2*6),box=new T.Box3(),x0=tx*cells,z0=ty*cells
    let n=0
    for(let iz=z0;iz<=z0+cells;iz+=step)for(let ix=x0;ix<=x0+cells;ix+=step){
      const i=iz*stride+ix
      if(!pos.getX(i))pos.setXYZ(i,x+ix*5,altitude(x+ix*5,z+iz*5)-drop.land,z+iz*5)
      box.expandByPoint(at.fromBufferAttribute(pos,i))
      if(ix<x0+cells&&iz<z0+cells){idx.set([i,i+step*stride,i+step,i+step*stride,i+step*stride+step,i+step],n);n+=6}
    }
    tiles.push({idx,box})
  }
  // Where a fine tile meets a coarse one, it follows the coarse edge, so no gap opens.
  for(let ty=0;ty<rows;ty++)for(let tx=0;tx<cols;tx++)if(stepOf(tx,ty)===far)for(const [from,along] of [[0,1],[cells*stride,1],[0,stride],[cells,stride]])
    for(let k=0;k<cells;k++){
      const i=(ty*stride+tx)*cells+from+k*along,a=i-k%far*along
      if(k%far)pos.setY(i,pos.getY(a)+(pos.getY(a+far*along)-pos.getY(a))*(k%far)/far)
    }
  const whole=new Uint32Array(tiles.reduce((sum,t)=>sum+t.idx.length,0))
  tiles.reduce((n,{idx})=>{whole.set(idx,n);return n+idx.length},0)
  const land=new T.BufferGeometry().setAttribute('position',pos).setIndex(new T.BufferAttribute(whole,1))
  await breathe()
  land.computeVertexNormals()
  release(whole)
  await breathe()
  const landMaterial=new T.MeshStandardNodeMaterial({roughness:1})
  // Placed by world position, so that the road verges can fade into the same ground.
  const within=(b:typeof bounds)=>{const p=positionWorld.xz.sub(vec2(b.x,b.z)).div(vec2(b.w,b.h));return vec2(p.x,p.y.oneMinus())}
  const place=within(townBounds),{x:u,y:v}=place
  const ofTown=u.greaterThan(0).and(u.lessThan(1)).and(v.greaterThan(0)).and(v.lessThan(1)).select(texture(map,place),texture(landMap,within(bounds)))
  // On the strips' photo each vertex brings its own place.
  const beyond=positionWorld.z.lessThan(TOP-4).or(positionWorld.x.greaterThan(EDGE+7)).select(texture(stripMap,attribute<'vec2'>('photo','vec2')),ofTown)
  // The turf's own pattern again, small and askew, for the blades one sees close by. It averages 1, which is all that is left of it from afar.
  const blades=texture(maps.grass_ground,vec2(positionWorld.x.mul(.8).add(positionWorld.z.mul(.45)),positionWorld.z.mul(.8).sub(positionWorld.x.mul(.45)))).g.div(.227).sub(1).mul(2.2).add(1).max(.2)
  const turf=texture(maps.grass_ground,place.mul(vec2(440,580))).rgb.mul(blades)
  const loose=texture(maps.gravel,place.mul(vec2(500,666))).rgb
  // What is pale and neither green nor yellow is a yard. The photo is blurred there, so it only says how light the gravel is.
  const paleOf=(aerial:T.Node<'vec3'>)=>smoothstep(.17,.34,aerial.g).mul(smoothstep(1.22,1.1,aerial.g.div(aerial.r.max(.001)))).mul(smoothstep(.8,.93,aerial.b.div(aerial.r.max(.001))))
  // What turns the summer's green into the autumn's at `p`: fields are straw where they are cut and still green where the grass has
  // grown again, and what is dark in the photo is the floor of a wood, where the dwarf shrubs are red and rust.
  const fallen=(p:T.Node<'vec2'>,aerial:T.Node<'vec3'>)=>{
    const field=mix(vec3(.86,.8,.4),vec3(1.5,1.08,.62),smoothstep(.4,.62,noiseAt(p.div(110)).mul(.8).add(noiseAt(p.div(23)).mul(.2))))
    const floor=mix(vec3(1.02,.8,.36),vec3(1.5,.62,.32),smoothstep(.45,.7,noiseAt(p.div(9)).mul(.6).add(noiseAt(p.div(2.3)).mul(.4))))
    return mix(field,floor,smoothstep(.17,.1,aerial.g))
  }
  function summery(aerial:T.Node<'vec3'>,turf:T.Node<'vec3'>,loose:T.Node<'vec3'>,p=positionWorld.xz){
    const pale=paleOf(aerial).toVar()
    const green=smoothstep(-.05,.05,aerial.g.sub(aerial.b)).max(smoothstep(.2,.08,aerial.g)).mul(pale.oneMinus())
    // As dark and warm as the plants that plants.ts sows on it, so that it does not shine through between them.
    return mix(mix(aerial.rgb,loose.mul(aerial.g.mul(.35).add(.3)),pale.max(smoothstep(0,.04,aerial.b.sub(aerial.g)))),turf.mul(aerial.g.mul(2).add(.44)),green.mul(.77)).mul(mix(vec3(1,1,1),mix(vec3(.74,.76,.42),fallen(p,aerial),turning),green)).mul(dim)
  }
  function covered(aerial:typeof ofTown){
    // Snow shades a little with the photo, so woods and clearings still read from afar.
    return mix(frosted(strewn(summery(aerial.rgb,turf,loose),smoothstep(.2,.09,aerial.g).mul(.6).add(.25)),paleOf(aerial.rgb).oneMinus().mul(smoothstep(.08,.2,aerial.g).mul(.6).add(.2))),white.mul(aerial.g.mul(.4).add(.78)),lying)
  }
  // The photo at `p`, where `photo` is its place on the strips' picture.
  const aerialAt=({x,z}:T.Node<'vec3'>,photo:T.Node<'vec2'>)=>{
    const from=(tex:T.Texture,b:typeof bounds)=>texture(tex,vec2(x.sub(b.x).div(b.w),z.sub(b.z).div(b.h).oneMinus())).level(float(0)).rgb,b=townBounds
    const inTown=x.greaterThan(b.x).and(x.lessThan(b.x+b.w)).and(z.greaterThan(b.z)).and(z.lessThan(b.z+b.h))
    return z.lessThan(TOP-4).or(x.greaterThan(EDGE+7)).select(texture(stripMap,photo).level(float(0)).rgb,inTown.select(from(map,townBounds),from(landMap,bounds)))
  }
  /** How bright the snow on the land is at `p`. */
  const brightness=(p:T.Node<'vec3'>,photo:T.Node<'vec2'>)=>aerialAt(p,photo).g.mul(.4).add(.78)
  /** The ground in summer at `p`, for what grows out of it: its colour, which is the land's (`photo` is its place on the strips' picture) or `verge` of a road's, 1, or the main street's, 2, and how green the photo is there. */
  const under=(p:T.Node<'vec3'>,photo:T.Node<'vec2'>,verge:T.Node<'float'>)=>{
    const aerial=aerialAt(p,photo).toVar(),mean=vec3(.179,.227,.051)
    return {color:mix(summery(aerial,mean,vec3(.4,.38,.33),p.xz),mean.mul(verge.greaterThan(1.5).select(vec3(1),vec3(.7,.82,.69))),verge.clamp()),green:smoothstep(.95,1.08,aerial.g.div(aerial.r.max(.001))).mul(paleOf(aerial).oneMinus())}
  }
  const cover=covered(beyond),stripMaterial=new T.MeshStandardNodeMaterial({roughness:1})
  landMaterial.colorNode=covered(ofTown);stripMaterial.colorNode=quarried(cover)
  // The 5 m grid would cut the stream's waterline into saw teeth and miss the bigger roads' ditches, so cells near those get a 1.25 m
  // grid instead. Where that grid meets a coarse cell it follows the shared edge, so no seam opens.
  const n=4,fine=new Uint8Array(sx*sz)
  for(let iz=0;iz<sz;iz++){
    await breathe()
    for(let ix=0;ix<sx;ix++){
      const cx=x+(ix+.5)*5,cz=z+(iz+.5)*5
      fine[iz*sx+ix]=+(shore(cx,cz)>-6||nearDitch(cx,cz))
    }
  }
  const isFine=(ix:number,iz:number)=>ix>=0&&iz>=0&&ix<sx&&iz<sz&&fine[iz*sx+ix]===1
  const coarseY=(ix:number,iz:number)=>pos.getY(iz*stride+ix)
  // In a block of its own, or what is returned below would keep all of these alive.
  {
    // The corners made so far of the row of cells at hand, by one more than their number: `n` rows and the first of the next.
    const wide=sx*n+1,ids=new Int32Array(wide*(n+1)),fineIdx=new Uint32Array(fine.reduce((sum,is)=>sum+is,0)*n*n*6)
    let finePos=new Float32Array(1<<18),corners=0,ends=0
    function fineVertex(fx:number,fz:number){
      const key=(fz-top)*wide+fx
      if(ids[key])return ids[key]-1
      const ix=Math.floor(fx/n),iz=Math.floor(fz/n),u=fx%n/n,v=fz%n/n,px=x+fx*5/n,pz=z+fz*5/n
      const y=!u&&v&&!(isFine(ix-1,iz)&&isFine(ix,iz))?coarseY(ix,iz)+(coarseY(ix,iz+1)-coarseY(ix,iz))*v
        :!v&&u&&!(isFine(ix,iz-1)&&isFine(ix,iz))?coarseY(ix,iz)+(coarseY(ix+1,iz)-coarseY(ix,iz))*u
        :altitude(px,pz)-drop.land
      if(3*corners+3>finePos.length)finePos=grown(finePos)
      finePos.set([px,y,pz],3*corners)
      ids[key]=++corners
      return corners-1
    }
    let top=0
    for(let iz=0;iz<sz;iz++){
      await breathe()
      if(iz){top=iz*n;ids.copyWithin(0,wide*n).fill(0,wide)}
      for(let ix=0;ix<sx;ix++)if(fine[iz*sx+ix])for(let j=0;j<n;j++)for(let i=0;i<n;i++){
        const fx=ix*n+i,fz=iz*n+j,a=fineVertex(fx,fz),b=fineVertex(fx,fz+1),c=fineVertex(fx+1,fz+1),d=fineVertex(fx+1,fz)
        fineIdx.set([a,b,d,b,c,d],ends);ends+=6
      }
    }
    await breathe()
    const fineGeo=new T.BufferGeometry()
    fineGeo.setAttribute('position',new T.BufferAttribute(finePos.slice(0,3*corners),3))
    fineGeo.setIndex(new T.BufferAttribute(fineIdx,1));fineGeo.computeVertexNormals()
    const shoreTile=new T.Mesh(fineGeo,landMaterial)
    shoreTile.receiveShadow=true;shoreTile.matrixAutoUpdate=false
    scene.add(shoreTile)
  }
  // Each tile has corners of its own, so that the GPU gets only those of the land near by. All that leave out no cell share one list of triangles.
  const normals=land.attributes.normal,lists=new Map<number,T.BufferAttribute>()
  for(const [n,{box}] of tiles.entries()){
    await breathe()
    const tx=n%cols,ty=Math.floor(n/cols),step=stepOf(tx,ty),side=cells/step+1,corners=[pos,normals].map(({array})=>{
      const own=new Float32Array(side*side*3)
      for(let j=0;j<side;j++)for(let i=0;i<side;i++){
        const from=3*((ty*cells+j*step)*stride+tx*cells+i*step)
        for(let k=0;k<3;k++)own[3*(j*side+i)+k]=array[from+k]
      }
      return new T.BufferAttribute(own,3)
    })
    const index=new Uint16Array((side-1)**2*6)
    let ends=0
    for(let j=0;j<side-1;j++)for(let i=0;i<side-1;i++)if(!fine[(ty*cells+j*step)*sx+tx*cells+i*step]){
      const a=j*side+i
      index.set([a,a+side,a+1,a+side,a+side+1,a+1],ends);ends+=6
    }
    if(!ends)continue
    const whole=ends===index.length,list=whole&&lists.get(step)||new T.BufferAttribute(index.slice(0,ends),1)
    if(whole)lists.set(step,list)
    const tileGeo=new T.BufferGeometry().setAttribute('position',corners[0]).setAttribute('normal',corners[1]).setIndex(list)
    tileGeo.boundingBox=box
    tileGeo.boundingSphere=box.getBoundingSphere(new T.Sphere())
    const tile=new T.Mesh(tileGeo,landMaterial)
    tile.receiveShadow=true
    tile.matrixAutoUpdate=false
    scene.add(tile);spend(tile)
  }
  release(pos.array as Float32Array);release(normals.array as Float32Array)
  // The strips: rows across the road every 5 m with a post every 10 m, closer beside it for its slopes and ditches and all over by water.
  const spread=(gap:number)=>[...new Set([...[4.5,5.5,6.5,7.5,8.5,9.5,11,12.5,14,16,18,22,25,35].flatMap(v=>[-v,v]),...Array.from({length:2*HALF/gap+1},(_,i)=>gap*i-HALF)])].sort((a,b)=>a-b)
  const posts=spread(10),dense=spread(5)
  // The quarry's sides are sheer, so its tiles have a post every metre there, and closer ones on the heaps beyond it.
  const QUARRY=[0,1].flatMap(way=>[0,1].map(k=>(way?Math.max:Math.min)(...quarry.coords.map(p=>p[k])))),quarryOn=(leg:Leg,from:number)=>leg.turned&&from+240>QUARRY[1]&&from<QUARRY[3]+60&&Math.abs(across(leg,QUARRY[1])-QUARRY[0])<HALF
  const close=[...new Set([...dense,...Array.from({length:123},(_,i)=>i-124),...Array.from({length:75},(_,i)=>2*i-8)])].sort((a,b)=>a-b)
  // Whether water lies on the tile that starts at `from`, or it is as close for another reason.
  const isWet=(leg:Leg,from:number)=>{
    if(quarryOn(leg,from))return true
    for(let u=from;u<=Math.min(leg.to,from+240);u+=12)for(let v=-HALF;v<=HALF;v+=12){const [x,z]=spot(leg,u,v);if(waters.some(w=>w.depth(x,z)>-8))return true}
    return false
  }
  function* strip(leg:Leg,from:number){
    // Only the land beyond the town's own ground.
    const position:number[]=[],photo:number[]=[],index:number[]=[],mines:boolean[]=[],end=Math.min(leg.to,from+240),[start,to]=leg.turned?[from,across(leg,end)<EDGE?Math.min(end,TOP):end]:[leg.from===2700?Math.max(EDGE,from):from,end]
    if(to<=start)return []
    const wet=isWet(leg,from)
    yield
    const before=wet&&from>leg.from&&isWet(leg,from-240),after=wet&&isWet(leg,from+240)
    yield
    const own=quarryOn(leg,from),line=own?close:wet?dense:posts
    const stepAt=(u:number)=>own&&u>=QUARRY[1]-3&&u<QUARRY[3]+2?1:own&&u<QUARRY[3]+130?2:wet?4:5
    for(let u=start;;u=Math.min(to,Math.floor(u/stepAt(u))*stepAt(u)+stepAt(u))){
      const row=position.length/3
      for(const v of line){
        const [x,w]=spot(leg,u,v),z=x<EDGE?Math.min(w,TOP):w,best=legAt(x,z),at=best.turned?z:x,mine=best===leg||at<=best.from||at>=best.to
        // It starts under the edge of the town's ground, and runs in under the leg that is nearer, unless that one ends before.
        position.push(x,altitude(x,z)-drop.land-(z===TOP||x===EDGE?.4:mine?0:.6),z)
        photo.push(...photoAt(leg,u,v));mines.push(mine)
      }
      // Where a tile without the close posts begins, the ground runs straight between those of both, or it would crack.
      if(wet&&(u===start&&!before||u===to&&!after))for(let i=0,a=0;i<line.length;i++){
        if(posts.includes(line[i])){a=i;continue}
        const b=line.findIndex((v,n)=>n>i&&posts.includes(v)),y=(n:number)=>position[(row+n)*3+1]
        position[(row+i)*3+1]=y(a)+(y(b)-y(a))*(line[i]-line[a])/(line[b]-line[a])
      }
      if(row)for(let i=1;i<line.length;i++){
        const a=row-line.length+i-1,b=row+i-1
        if(mines[a]||mines[a+1]||mines[b]||mines[b+1])index.push(...leg.turned?[a,b,a+1,a+1,b,b+1]:[a,a+1,b,b,a+1,b+1])
      }
      if(u===to)break
      yield
    }
    if(!index.length)return []
    const geometry=new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(position,3)).setAttribute('photo',new T.Float32BufferAttribute(photo,2)).setIndex(index)
    geometry.computeVertexNormals()
    const tile=new T.Mesh(geometry,stripMaterial)
    tile.receiveShadow=true
    return [tile]
  }
  later(legs.flatMap(leg=>Array.from({length:Math.ceil((leg.to-leg.from)/240)},(_,i)=>leg.from+i*240).map(from=>{
    const [x,z]=spot(leg,from+120,0),r=Math.max(...[0,120,240].flatMap(u=>[-HALF,HALF].map(v=>{const [a,b]=spot(leg,from+u,v);return Math.hypot(a-x,b-z)})))
    return {x,z,r,parent:scene,build:()=>strip(leg,from)}
  })))
  const asphalt=new T.MeshStandardNodeMaterial({side:T.DoubleSide,vertexColors:true})
  const lawn=new T.MeshStandardNodeMaterial({roughness:1,side:T.DoubleSide,vertexColors:true})
  lawn.colorNode=frosted(strewn(texture(maps.grass_ground,uv()).rgb.mul(blades).mul(mix(vec3(1),vec3(1.12,.95,.75),turning)).mul(dim),float(.5)))
  // Ploughed packed snow, darker in the wheel tracks, which lie about 1 and 2.5 m out from the centreline (u is offset/7.4+.6).
  const out=abs(uv().x.sub(.6).mul(7.4)),grain=texture(maps.grass_ground,positionWorld.xz.mul(.37)).g
  const rut=smoothstep(.5,.1,min(abs(out.sub(1)),abs(out.sub(2.5))))
  // Rain gathers in the tracks and against the kerbs.
  const gutter=smoothstep(3.05,3.6,out).mul(smoothstep(3.75,3.9,out).oneMinus())
  soak(asphalt,strewn(texture(maps.asphalt).rgb,gutter.mul(.75).add(.035)),float(.48),normalMap(texture(maps['asphalt-n']),float(.42)),rut.mul(RUT).max(gutter.mul(.3)))
  frost(asphalt,float(.85),mix(vec3(.5,.52,.56),vec3(.3,.31,.33),rut).mul(grain.add(.7)))
  frost(lawn,float(.95))
  return {asphalt,lawn,land:landMaterial,strip:stripMaterial,cover,under,brightness,blades,maps}
}
