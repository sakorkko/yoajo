import * as T from 'three/webgpu'
import {float} from 'three/tsl'
import {altitude} from './elevation.js'
import {drop} from './levels.js'
import {crossings,underpass} from './ditches.js'
import {handover} from './strips.js'
import {paint} from './stage.js'
import {frost} from './season.js'
import type {Deck,Solid} from './collide.js'
import {rinse} from './wetness.js'
import town from './town.js'

// The Oulu–Rovaniemi railway past Tervola station: the main line south to north, its siding and the yard track as in OSM.
// Siltatie runs under it and Kaisajoki too, and Ossauksentie over it. At either end it goes on until nobody can see it end, and
// so it does past the edges of the drawn land.
type Station={x:number,z:number,nx:number,nz:number,along:number,y:number,bridged:boolean}

// The two bridges from OSM, south to north along the main line. `s` runs along a bridge from its middle and `o` to the
// east; `left` and `right` are the deck's edges and `piers` where its pillars stand, in pairs under `rows`.
const bridges=[
  // Siltatie and the path beside it, under both tracks: pairs of round pillars on either side of the road.
  {from:[-505.5,5.7],to:[-489.2,-32.7],left:-9,right:3,piers:[-6.3,4.7],rows:[-5.6,-.4]},
  // Kaisajoki. No photo shows its underside: the pillars are a guess.
  {from:[-751.4,574.5],to:[-733.9,534.4],left:-2.8,right:2.8,piers:[-7,7],rows:[-1.5,1.5]},
].map(({from:[x,z],to:[u,v],...rest})=>{
  const length=Math.hypot(u-x,v-z)
  return {...rest,x:(x+u)/2,z:(z+v)/2,ux:(u-x)/length,uz:(v-z)/length,half:length/2}
})
type Bridge=typeof bridges[number]
const smoothstep=(a:number,b:number,x:number)=>{const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t)}
const spot=({x,z,ux,uz}:Bridge,s:number,o:number):[number,number]=>[x+s*ux-o*uz,z+s*uz+o*ux]

// A station every 5 m at the formation's height, which follows the graded survey but runs level over the bridges.
/** Every track as drawn, the main line first. */
export const tracks=town.railway.map(coords=>{
  const rows:Station[]=[]
  let along=0
  for(let i=1;i<coords.length;i++){
    const [x,z]=coords[i-1],[u,v]=coords[i],l=Math.hypot(u-x,v-z),nx=(z-v)/l,nz=(u-x)/l
    for(let d=0;d<l;d+=5){
      const a=x+(u-x)*d/l,b=z+(v-z)*d/l
      rows.push({x:a,z:b,nx,nz,along:along+d,y:Math.max(...[-2,0,2].map(o=>altitude(a+o*nx,b+o*nz)))-drop.land,bridged:bridges.some(b2=>Math.hypot(a-b2.x,b-b2.z)<b2.half+4)})
    }
    along+=l
  }
  for(let i=1;i<rows.length;i++)if(rows[i].bridged&&!rows[i-1].bridged){
    const end=rows.findIndex((r,j)=>j>i&&!r.bridged),a=rows[i-1],b=rows[end]
    for(let j=i;j<end;j++)rows[j].y=a.y+(b.y-a.y)*(rows[j].along-a.along)/(b.along-a.along)
  }
  // Out of the town the survey sinks into the stream valleys, which the line crosses on a level bank: no steeper than 1 in 80.
  const fall=(rows:Station[])=>{let y=-Infinity,at=0;return rows.map(r=>{y=Math.max(r.y,y-Math.abs(r.along-at)/80);at=r.along;return y})}
  const south=fall(rows),north=fall(rows.toReversed()).reverse()
  rows.forEach((r,i)=>r.y+=(Math.min(south[i],north[i])-r.y)*handover(r.x,r.z))
  const ys=rows.map(({x,z},i)=>{
    // The strips' ground is drawn coarser, so there the bed runs smoother and stands clear of it.
    const out=handover(x,z),reach=2+Math.round(6*out),near=rows.slice(Math.max(0,i-reach),i+reach+1),mean=near.reduce((sum,r)=>sum+r.y,0)/near.length+.25*out
    // Under Ossauksentie the ground is dug lower than the bed, or its coarse triangles would show through the ballast.
    const y=Math.hypot(x-underpass.x,z-underpass.z)<60?Math.max(mean,underpass.bed):mean
    const crossing=crossings.find(at=>Math.hypot(x-at.x,z-at.z)<50)
    return crossing?y+(altitude(crossing.x,crossing.z)-drop.paving-.2-y)*smoothstep(50,10,Math.hypot(x-crossing.x,z-crossing.z)):y
  })
  return rows.map((row,i)=>({...row,y:ys[i]}))
})
const [main]=tracks
const nearestRow=(x:number,z:number)=>main.reduce((a,b)=>Math.hypot(b.x-x,b.z-z)<Math.hypot(a.x-x,a.z-z)?b:a)
const decks=bridges.map(b=>({...b,y:nearestRow(b.x,b.z).y}))

// The platforms as strips 2.4 m wide, level with the rails.
const platforms=town.platforms.flatMap(line=>line.slice(1).map(([u,v],i)=>{
  const [x,z]=line[i],length=Math.hypot(u-x,v-z)
  return {x,z,ux:(u-x)/length,uz:(v-z)/length,length}
}))
const platformTop=.36-drop.land
/** The bridges to stand on, for whoever is up there. */
export const railwayDecks:Deck[]=decks.map(({x,z,ux,uz,half,left,right,piers,rows,y})=>({
  x,z,ux,uz,from:-half-1.5,to:half+1.5,left,right,rails:[[left+.1,1.05],[right-.1,1.05]],top:()=>y+.2,depth:1.45,aloft:true,
  piers:piers.flatMap(s=>rows.map(o=>({s,o,along:.9,across:.9}))),
}))
/** The height of a station platform. */
export function railwayHeight(x:number,z:number){
  if(x<-690||x>-480||z<-40||z>420)return
  for(const {x:a,z:b,ux,uz,length} of platforms){
    const s=(x-a)*ux+(z-b)*uz
    if(s>=0&&s<=length&&Math.abs((z-b)*ux-(x-a)*uz)<=1.2)return altitude(x,z)+platformTop
  }
}
// The square metres under the ballast.
const cell=(x:number,z:number)=>Math.round(x)*65536+Math.round(z),bed=new Int32Array(tracks.reduce((sum,track)=>sum+track.length*35,0))
{
  let n=0
  for(const track of tracks)for(const {x,z,nx,nz} of track)for(let s=0;s<5;s++)for(let o=-3;o<=3;o++)bed[n++]=cell(x+o*nx+s*nz,z+o*nz-s*nx)
  bed.sort()
}
function ballast(key:number){
  let from=0,to=bed.length
  while(from<to){const middle=from+to>>1;if(bed[middle]<key)from=middle+1;else to=middle}
  return bed[from]===key
}
/** Whether the tracks or a platform keep anything from growing there. */
export const onRailway=(x:number,z:number)=>ballast(cell(x,z))||railwayHeight(x,z)!==undefined

// Masts of the overhead line every 55 m, on the east side but behind the platform and clear of the bridges. Where a road
// crosses over the line its wires hang low from the bridge instead.
const under=main.find(r=>Math.hypot(r.x-underpass.x,r.z-underpass.z)<=2.6)
const masts=main.filter((row,i)=>row===under||i%11===4&&!row.bridged&&!(under&&Math.abs(row.along-under.along)<14)).map(row=>{
  const out=platforms.some(p=>Math.hypot(p.x+p.ux*p.length/2-row.x,p.z+p.uz*p.length/2-row.z)<p.length/2+5)?5.4:3.1
  return {row,low:row===under,out,x:row.x+out*row.nx,z:row.z+out*row.nz}
})
export const railwaySolids=masts.filter(m=>!m.low).map(({x,z}):Solid=>[x,z,.4,.4,8.5])

export function addRailway(scene:T.Scene){
  // Ballast and sleepers are one repeating texture, 5.2 m across and two sleepers long.
  let seed=11
  const random=()=>(seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296
  const stones=rinse(new T.MeshStandardNodeMaterial({roughness:.95,side:T.DoubleSide,map:paint(512,128,(c,w,h)=>{
    c.fillStyle='#5b5650';c.fillRect(0,0,w,h)
    for(let i=0;i<5200;i++){
      const g=60+random()*70|0
      c.fillStyle=`rgb(${g+4},${g},${g-6})`;c.fillRect(random()*w,random()*h,2+random()*3,2+random()*3)
    }
    c.fillStyle='#98958c'
    for(const y of [18,82])c.fillRect(w*.26,y,w*.48,27)
  })}),.75)
  frost(stones,float(.72))
  const steel=new T.MeshStandardMaterial({color:0x80807f,metalness:.5,roughness:.4,side:T.DoubleSide})
  const buffer=()=>({pos:[] as number[],uv:[] as number[],indices:[] as number[]})
  const ballast=buffer(),rails=buffer()
  // A strip along a track through the points [offset, height], the outermost ballast reaching down to the ground.
  function strip(to:typeof ballast,rows:Station[],cols:(row:Station)=>number[][]){
    for(const [i,row] of rows.entries()){
      const c=cols(row),base=to.pos.length/3
      for(const [o,y] of c){to.pos.push(row.x+o*row.nx,y,row.z+o*row.nz);to.uv.push(.5+o/5.2,row.along/1.2)}
      if(i)for(let j=0;j+1<c.length;j++)to.indices.push(base+j-c.length,base+j,base+j+1-c.length,base+j+1-c.length,base+j,base+j+1)
    }
  }
  for(const rows of tracks){
    strip(ballast,rows,({x,z,nx,nz,y,bridged})=>[-2.6,-1.75,1.75,2.6].map((o,i)=>[o,i%3?y+.2:bridged?y+.02:Math.min(y+.1,altitude(x+o*nx,z+o*nz)-drop.land-.08)]))
    for(const o of [-.762,.762])strip(rails,rows,({y})=>[[o-.036,y+.19],[o-.036,y+.34],[o+.036,y+.34],[o+.036,y+.19]])
  }
  for(const [b,material] of [[ballast,stones],[rails,steel]] as const){
    const geo=new T.BufferGeometry()
    geo.setAttribute('position',new T.Float32BufferAttribute(b.pos,3))
    geo.setAttribute('uv',new T.Float32BufferAttribute(b.uv,2))
    geo.setIndex(b.indices);geo.computeVertexNormals()
    const mesh=new T.Mesh(geo,material)
    mesh.receiveShadow=true;scene.add(mesh)
  }

  const concrete=0x8f918b,galv=0x9aa3a5,wire=0x33383a,obj=new T.Object3D()
  const cube=new T.BoxGeometry(),round=new T.CylinderGeometry(.5,.5,1,14)
  const batches=new Map<string,{geo:T.BufferGeometry,color:number,poses:T.Matrix4[]}>()
  // A box or a pillar between two points, `width` across and `height` tall.
  function piece(geo:T.BufferGeometry,color:number,width:number,height:number,length:number){
    obj.scale.set(width,height,length);obj.updateMatrix()
    const key=geo.id+' '+color
    if(!batches.has(key))batches.set(key,{geo,color,poses:[]})
    batches.get(key)!.poses.push(obj.matrix.clone())
  }
  function beam(color:number,a:number[],b:number[],width:number,height:number){
    const [dx,dy,dz]=b.map((v,i)=>v-a[i]),l=Math.hypot(dx,dy,dz)
    obj.position.set((a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2)
    obj.rotation.set(-Math.asin(dy/l),Math.atan2(dx,dz),0,'YXZ')
    piece(cube,color,width,height,l)
  }
  for(const b of decks){
    const line=(s0:number,s1:number,o:number,y:number,width:number,height:number,color=concrete)=>{
      const [x,z]=spot(b,s0,o),[u,v]=spot(b,s1,o)
      beam(color,[x,b.y+y,z],[u,b.y+y,v],width,height)
    }
    const mid=(b.left+b.right)/2,width=b.right-b.left,end=b.half+1
    line(-end,end,mid,-.2,width,.36)
    line(-end,end,mid,-.8,width*.72,.9)
    for(const o of [b.left,b.right]){
      const side=o===b.left?.1:-.1
      line(-end,end,o+side,-.02,.24,.5)
      for(const h of [.7,1.2])line(-end,end,o+side,h,.05,.05,galv)
      for(let s=-end;s<=end;s+=2)line(s-.03,s+.03,o+side,.7,.06,1.05,galv)
    }
    for(const s of [-end,end])line(s-.5,s+.5,mid,-1.6,width,2.6)
    for(const s of b.piers)for(const o of b.rows){
      const [x,z]=spot(b,s,o),foot=altitude(x,z)-1.6,top=b.y-1.2
      obj.position.set(x,(foot+top)/2,z);obj.rotation.set(0,0,0)
      piece(round,concrete,.9,top-foot,.9)
    }
  }
  for(const {x,z,ux,uz,length} of platforms)for(let s=0;s<length;s+=5){
    const t=Math.min(length,s+5),[a,b,u,v]=[x+s*ux,z+s*uz,x+t*ux,z+t*uz]
    beam(concrete,[a,altitude(a,b)+platformTop-.3,b],[u,altitude(u,v)+platformTop-.3,v],2.4,.6)
  }
  // The boarded walk across the main line between the two platforms.
  const walk=nearestRow(-625,281)
  beam(0x5d564d,[walk.x-1.9*walk.nx,walk.y+.29,walk.z-1.9*walk.nz],[walk.x+2.2*walk.nx,walk.y+.29,walk.z+2.2*walk.nz],3,.08)
  // The planks between and beside the rails at the level crossings.
  for(const {x:cx,z:cz,clear} of crossings){
    const {x,z,nx,nz,y}=tracks.flat().reduce((a,b)=>Math.hypot(b.x-cx,b.z-cz)<Math.hypot(a.x-cx,a.z-cz)?b:a),half=clear+.6
    for(const [o,wide] of [[-1.25,.8],[0,1.4],[1.25,.8]])beam(0x5d564d,[x+o*nx+half*nz,y+.31,z+o*nz-half*nx],[x+o*nx-half*nz,y+.31,z+o*nz+half*nx],wide,.08)
  }
  masts.forEach(({row,low,out,x,z},i)=>{
    const {y}=row,track=(h:number)=>[row.x,y+h,row.z],before=masts[i-1]
    if(before&&Math.hypot(before.row.x-row.x,before.row.z-row.z)<130)for(const top of [0,1]){
      const at=(m:typeof before)=>[m.row.x,m.row.y+(m.low?[4.9,5.05]:[5.75,7.1])[top],m.row.z]
      beam(wire,at(before),at(masts[i]),.035,.035)
    }
    if(low)return
    beam(galv,[x,altitude(x,z)-1.2,z],[x+.001,y+8.2,z],.22,.22)
    beam(galv,[x,y+7.4,z],track(7.1),.07,.07)
    beam(galv,[x,y+5.9,z],track(7.05),.05,.05)
    if(out>5)beam(galv,track(7.1),track(5.75),.03,.03)
  })
  for(const {geo,color,poses} of batches.values()){
    const material=rinse(new T.MeshStandardNodeMaterial({color,roughness:.8,metalness:color===galv?.3:0}))
    if(color===concrete)frost(material)
    const mesh=new T.InstancedMesh(geo,material,poses.length)
    poses.forEach((m,i)=>mesh.setMatrixAt(i,m))
    mesh.receiveShadow=true;mesh.castShadow=color===concrete;scene.add(mesh)
  }
}
