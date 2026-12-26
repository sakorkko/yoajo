import * as T from 'three/webgpu'
import {float,mix,mx_noise_float,positionWorld,smoothstep,vec3} from 'three/tsl'
import {altitude} from './elevation.js'
import {drop} from './levels.js'
import {waterMaterial} from './water.js'
import {boxAlong,type Deck,type Solid} from './collide.js'
import {ICE_LEVEL} from './pier.js'
import town from './town.js'
import {railwayHeight} from './railway.js'
import {roads} from './roads.js'
import {buildingLights} from '../render/lights.js'
import {frost,snow,upturned} from '../weather/season.js'
import {spans as nelostie,waters} from './strips.js'
import {rinse} from '../weather/wetness.js'

// Local 2D frame along a straight road/path crossing: `s` runs northbound along (ux, uz), `o` runs east along (ex, ez).
type Frame={cx:number,cz:number,ux:number,uz:number,ex:number,ez:number}
const frame=(x0:number,z0:number,x1:number,z1:number):Frame=>{
  const l=Math.hypot(x1-x0,z1-z0),ux=(x1-x0)/l,uz=(z1-z0)/l
  return {cx:(x0+x1)/2,cz:(z0+z1)/2,ux,uz,ex:-uz,ez:ux}
}
const toWorld=({cx,cz,ux,uz,ex,ez}:Frame,s:number,o:number):[number,number]=>[cx+s*ux+o*ex,cz+s*uz+o*ez]
const vec=(f:Frame,s:number,o:number,y:number)=>{const [x,z]=toWorld(f,s,o);return new T.Vector3(x,y,z)}
const toLocal=({cx,cz,ux,uz,ex,ez}:Frame,x:number,z:number):[number,number]=>{
  const dx=x-cx,dz=z-cz
  return [dx*ux+dz*uz,dx*ex+dz*ez]
}

// 1. Itäpuolentie stream bridge (OSM road[135]: 1283.8,-41.9 -> 1289.2,-58.2, length 17.17 m)
//    and separate west footbridge (OSM road[137]: 1274.5,-44.5 -> 1280.2,-60.6, length 17.08 m).
const stream=frame(1283.8,-41.9,1289.2,-58.2)
const foot=frame(1274.5,-44.5,1280.2,-60.6)
// 2. Itäpuolentie pedestrian/cycle underpass next to Hakkauksentie and the sports arena (centre 1203.09, 193.72).
const under:Frame={cx:1203.09,cz:193.72,ux:.3242,uz:-.9460,ex:.9460,ez:.3242}

const streamSpan=8.6,footSpan=8.54,blendSpan=12
const underPortal=3.8,underBlend=13.5,underSplitY=30.8
export const streamY=27.3
export const streamRails=[-1,1].flatMap(side=>[
  {line:[-1,1].map(end=>toWorld(stream,end*(streamSpan+.3),side*4.15)),width:.45,height:.98},
  {line:[-1,1].map(end=>toWorld(foot,end*(footSpan+.2),side*1.72)),width:.3,height:1.21},
])
/** The railings of the road over the underpass, higher where they stand on its portals. */
export const deckRails=[-1,1].flatMap(side=>[[-underBlend,-5.8,.75],[-5.8,5.8,1.18],[5.8,underBlend,.75]].map(([a,b,height])=>({line:[a,b].map(s=>toWorld(under,s,side*4.25)),width:.66,height})))

// 3. The beam bridges over Kaisajoki, whose ends are OSM's: Paakkolantie's, the one of the path beside it, and Nelostie's
//    Lampelan silta. Decks, railings and the road's two shore piers follow Street View; no photo shows below the others.
//    Then the rest on the roads out of town, but for the two dams, the only spans over 80 m.
//    Ossauksentie's bridge over the railway is one deck that bends at its two piers. The two over Varejoki in the west have bare
//    concrete decks, as Street View shows: Löylyvaarantie's with a post of concrete at each end of its railings, and
//    Forssellintie's narrower one with railings of new timber. Their width is measured there, and what holds them up guessed.
const bend=[[14444.8,-8318],[14450.5,-8306.5],[14457.4,-8295.9],[14467.7,-8284.8]],bent=deckLine(frame(14444.8,-8318,14467.7,-8284.8),20.2)
const bare={piers:[],legs:[],pickets:false,tint:[2.3,2.2,2],dashes:[0,1],line:0,paint:0}
const trunk={wide:5.1,legs:[-2.6,2.6],pickets:false,tint:[.92,.94,.97],dashes:[3,12],line:3.6,paint:.9}
type Beam={ends:number[],wide:number,piers:number[],legs:number[],pickets:boolean,tint:number[],dashes:number[],line:number,paint:number,joins?:[boolean,boolean],posts?:boolean,wooden?:boolean,top?:(s:number)=>number}
const beams=([
  {ends:[-307.7,610,-288.3,564.9],wide:4.4,piers:[-14,14],legs:[-2.3,2.3],pickets:false,tint:[1.15,1.14,1.12],dashes:[3,12],line:3.1,paint:.75},
  {ends:[-319.5,603.1,-300.7,559.4],wide:2.2,piers:[-14,14],legs:[0],pickets:true,tint:[.98,.95,.93],dashes:[0,1],line:0,paint:0},
  {...trunk,ends:[-1273.9,1050.2,-1277.4,1011.4],piers:[-10,10]},
  {...bare,ends:[367.4,-3921,380.9,-3936.6],wide:3.7,posts:true},
  {...bare,ends:[-957.1,-4324.6,-953.1,-4340.2],wide:3.1,wooden:true},
  ...nelostie.filter(({x,half})=>half<40&&x>2000).flatMap(({x,z,ux,uz,half}):Beam[]=>{
    const ends=[x-ux*half,z-uz*half,x+ux*half,z+uz*half],way=roads.find(({coords})=>coords.some(([a,b])=>Math.hypot(a-ends[0],b-ends[1])<.2))!.profile
    const wide=way.half+.7,own={...trunk,wide,legs:[-wide/2,wide/2],tint:way.tint,dashes:way.dashes??[0,1],line:way.lines?.[0]??0,paint:way.paint}
    if(Math.hypot(ends[0]-bend[0][0],ends[1]-bend[0][1])>1)return [{...own,ends,piers:half>15?[-10,10]:[]}]
    let from=-20.2
    return bend.slice(1).map((b,i)=>{
      const [a,c]=bend[i],length=Math.hypot(b[0]-a,b[1]-c),middle=from+length/2
      from+=length
      return {...own,ends:[a,c,...b],piers:i<2?[length/2]:[],joins:[i>0,i<2],top:s=>bent(middle+s)}
    })
  }),
] satisfies Beam[] as Beam[]).map(({ends:[x,z,u,v],joins=[false,false],...rest})=>{
  const f=frame(x,z,u,v),half=Math.hypot(u-x,v-z)/2
  return {top:deckLine(f,half),...rest,f,half,joins}
})
// 4. The old timber bridge (OSM 429902435) that carries the running track over Jurvanoja, 1.2 m above the water. Its
//    deck is measured from the orthophoto; what holds it up and its railings are guessed.
const timber={f:frame(1408.5,-221,1415.5,-212.8),half:5.4,wide:1.5}
const timberTop=deckLine(timber.f,timber.half)
// 5. The two dams at Ossauskoski, whose concrete decks carry the road: the power station's and the flood dam's. The river is
//    held up on their left. On the right a walkway runs behind a kerb and `rails` stand, but for the station's own wall.
//    What rises out of the water below them is in models/ossauskoski*.sculta.
const dams=[
  {ends:[15291.9,-8032.6,15440,-8030.4],wide:4.5,kerb:3.25,rails:[[0,17.4],[112,148.1]],down:9},
  {ends:[16161.7,-8214.2,16262.8,-8197.2],wide:4.4,kerb:3.1,rails:[[0,102.5]],down:13},
].map(({ends:[x,z,u,v],rails,...rest})=>{
  const f=frame(x,z,u,v),half=Math.hypot(u-x,v-z)/2
  return {...rest,f,half,top:deckLine(f,half),rails:rails.map(([a,b])=>[a-half,Math.min(half,b-half)])}
})
const [station]=dams
// The station's forecourt beside its deck, high over the yard: from, to, and how far out it reaches. It runs on into the recess
// at the entrance, behind the station's west wall at `wall`.
const court={from:17.4-station.half,to:40.6-station.half,wall:30.4-station.half,out:27}
/** The walkways lie this far above the decks. */
const rise=.16
const courtRails=[[court.from,station.wide],[court.from,court.out],[court.wall,court.out]].map(([s,o])=>toWorld(station.f,s,o-.15))
const between=(line:[number,number][],width:number,height:number)=>line.slice(1).map(([x,z],i)=>boxAlong({x:line[i][0],z:line[i][1]},{x,z},width,Math.hypot(x-line[i][0],z-line[i][1]),height))
// At each corner of the dams' decks a guard rail flares out to meet the one along the embankment, as one does from the bridges over Varejoki.
const flares=[...dams,...beams.filter(({posts,wooden})=>posts||wooden)].flatMap(({f,half,wide})=>[-1,1].flatMap(end=>[-1,1].map(side=>[toWorld(f,end*half,side*(wide-.15)),toWorld(f,end*(half+5.6),side*(wide<4?wide+.4:4.8))])))
// Lamps along the embankment east of the station.
const damLamps=[[15424,-8025.4],[15452,-8024.4],[15482.4,-8025.4],[15511.8,-8028.5],[15542.1,-8033.7],[15572.7,-8041.3],[15601.2,-8051.3]]
export const crossingDecks=[...dams.map(({f,half,wide,kerb,top,down}):Deck=>({
  x:f.cx,z:f.cz,ux:f.ux,uz:f.uz,from:-half,to:half,left:-wide,right:wide,rails:[[.15-wide,1.2]],walk:[kerb,wide],top,depth:down,piers:[],
})),{
  x:station.f.cx,z:station.f.cz,ux:station.f.ux,uz:station.f.uz,from:court.from,to:court.to,left:station.wide,right:court.out,
  rails:[],top:s=>station.top(s)+rise,depth:9,piers:[],
} satisfies Deck,...beams.map(({f,half,wide,piers,legs,top,joins,pickets,posts,wooden}):Deck=>({
  x:f.cx,z:f.cz,ux:f.ux,uz:f.uz,from:-half-(joins[0]?.45:0),to:half+(joins[1]?.45:0),left:-wide,right:wide,rails:[.2-wide,wide-.2].map(o=>[o,pickets?1.24:posts?1.05:wooden?1.18:1.2]),top,depth:1.2,
  piers:piers.flatMap(s=>legs.map(o=>({s,o,along:.8,across:.8}))),
})),{
  x:timber.f.cx,z:timber.f.cz,ux:timber.f.ux,uz:timber.f.uz,from:-timber.half,to:timber.half,left:-timber.wide,right:timber.wide,
  rails:[[.1-timber.wide,1.06],[timber.wide-.1,1.06]],top:timberTop,depth:.5,piers:[],step:.7,
} satisfies Deck]

function deckLine(f:Frame,half:number){
  const a=altitude(...toWorld(f,-half,0))-drop.paving,b=altitude(...toWorld(f,half,0))-drop.paving
  return (s:number)=>a+(b-a)*(s+half)/(2*half)
}
const roadDeck=deckLine(stream,blendSpan)
const footDeck=deckLine(foot,blendSpan)
const underDeck=deckLine(under,underBlend)

// The feet of the guard rails' posts on each side, from the bridges' ends outwards in direction `dir`, and right
// across the underpass.
const roadPosts=(side:number,dir:number)=>Array.from({length:6},(_,i)=>{
  const s=dir*(8.72+i*3.75),[x,z]=toWorld(stream,s,side*4.15)
  return new T.Vector3(x,Math.abs(s)<=blendSpan?roadDeck(s):altitude(x,z)-.72,z)
})
const footPosts=(side:number,dir:number)=>Array.from({length:4},(_,i)=>{
  const s=dir*(8.48+i*3.0),[x,z]=toWorld(foot,s,side*1.72)
  return new T.Vector3(x,Math.abs(s)<=blendSpan?footDeck(s):altitude(x,z)-.7,z)
})
const underPosts=(side:number)=>{
  const posts:T.Vector3[]=[]
  for(let s=-27.2;s<=27.3;s+=3.885){
    const [x,z]=toWorld(under,s,side*4.22)
    posts.push(new T.Vector3(x,Math.abs(s)<=underBlend?underDeck(s):altitude(x,z)-.72,z))
  }
  return posts
}
// Slim grey path lamp outside each underpass portal (north side of path, matching west-down-s.png & east-down-s.png).
const underLamp=(side:number)=>toWorld(under,2.35,side*11.5)

const spans=(posts:T.Vector3[],width:number,length:number,height:number)=>posts.slice(1).map((post,i)=>boxAlong(posts[i],post,width,length,height))
export const crossingSolids:Solid[]=[-1,1].flatMap((side):Solid[]=>[
  ...[-1,1].flatMap(dir=>[...spans(roadPosts(side,dir),.45,4,.74),...spans(footPosts(side,dir),.3,3.2,1.06)]),
  // Only clear of the lower cycleway; inside |s| < underBlend stand `deckRails`.
  ...spans(underPosts(side),.45,4.1,.74).filter((_,i)=>Math.abs(-27.2+i*3.885+1.94)>underBlend-.5),
  [...underLamp(side),.35,.35,4.3],
]).concat(
  dams.flatMap(({f,wide,rails})=>rails.flatMap(([a,b])=>between([toWorld(f,a,wide-.15),toWorld(f,b,wide-.15)],.3,1.36))),
  between(courtRails,.3,1.36),
  flares.flatMap(line=>between(line,.4,.75)),
  damLamps.map(([x,z]):Solid=>[x,z,.24,.24,8]),
)

// Deck height for the stream road bridge, west footbridge, and the upper road deck over the Hakkauksentie underpass.
// The railway's platforms answer here too.
// When `y` is below `underSplitY`, the underpass returns undefined so vehicles on the lower cycleway follow the tunnel floor.
export function crossingHeight(x:number,z:number,y?:number){
  if(y!==undefined&&y<=ICE_LEVEL)return
  const [ss,so]=toLocal(stream,x,z)
  if(Math.abs(ss)<=blendSpan&&Math.abs(so)<=4.6)return roadDeck(ss)
  const [fs,fo]=toLocal(foot,x,z)
  if(Math.abs(fs)<=blendSpan&&Math.abs(fo)<=2.1)return footDeck(fs)
  if(y===undefined||y>=underSplitY){
    const [us,uo]=toLocal(under,x,z)
    if(Math.abs(us)<=underBlend&&Math.abs(uo)<=5.0)return underDeck(us)
  }
  return railwayHeight(x,z)
}

// Collision under two bridges, whatever stands up on them: the concrete ends over the stream, and at the Hakkauksentie underpass the
// tunnel's concrete walls and flared wing walls, which guide path users underneath (and reject anything over 3 m tall).
export function crossingBlocked(x:number,z:number,y?:number,height=1.9,r=0){
  // The concrete ends are solid down to the bed. The two open spans
  // have just over two metres under their beams at ice level.
  if(y!==undefined){
    const [ss,so]=toLocal(stream,x,z),[fs,fo]=toLocal(foot,x,z)
    const top=y+height
    if(y<roadDeck(ss)-1.5&&Math.abs(so)<4.9+r&&Math.abs(ss)<10.65+r&&(Math.abs(ss)+r>8.25||top>roadDeck(ss)-.67))return true
    if(y<footDeck(fs)-1.5&&Math.abs(fo)<2.25+r&&Math.abs(fs)<10.44+r&&(Math.abs(fs)+r>8.24||top>footDeck(fs)-.45))return true
  }
  const [s,o]=toLocal(under,x,z)
  if(Math.abs(s)>underBlend||Math.abs(o)>9.5)return false
  if(y===undefined||y>=underSplitY)return false
  if(Math.abs(o)<5.3)return height>3||Math.abs(s)>1.86-r
  const t=(Math.abs(o)-5.3)/3.7
  const wall=1.95+t*2.4
  return Math.abs(s)>wall-.15-r&&Math.abs(s)<wall+.65+r
}

// Build the stream bridge, its separate west footbridge, the stream water surface, and the Hakkauksentie underpass.
export function addCrossings(scene:T.Scene,lamps:T.Vector3[],sideAsphalt:T.Material,lawn:T.Material){
  const batches=new Map<number,T.Matrix4[]>(),obj=new T.Object3D()
  const concrete=0x8a8d87,concreteLight=0x979a93,concreteDark=0x737772,dam=0x8b877c,damLight=0xa19d92
  const planks=[0x84705a,0x6f5d4a,0x927e66],log=0x4d4033,fresh=0xa8835c
  const sage=0x8fa38e,galv=0xa7afb2,milky=0xc6c8ad,postGrey=0x767f83,led=0xfff2d8

  // Add a box positioned in a local crossing frame: (s, o) horizontal, y world elevation, sizes (along, height, across).
  function addBox(f:Frame,s:number,o:number,y:number,along:number,height:number,across:number,color:number,turn=0,pitch=0){
    const [x,z]=toWorld(f,s,o)
    const yaw=Math.atan2(f.ux,f.uz)+turn
    obj.position.set(x,y,z)
    obj.rotation.set(pitch,yaw,0,'YXZ')
    obj.scale.set(across,height,along)
    obj.updateMatrix()
    if(!batches.has(color))batches.set(color,[])
    batches.get(color)!.push(obj.matrix.clone())
  }

  // W-section steel guard rail beam (unit length along local z), matching townProps.ts.
  const wave=[[0,-.155],[.075,-.11],[.075,-.06],[0,-.015],[0,.015],[.075,.06],[.075,.11],[0,.155]]
  const beamGeo=new T.ExtrudeGeometry(
    new T.Shape([...wave,...wave.map(([x,y])=>[x-.02,y]).reverse()].map(([x,y])=>new T.Vector2(x,y))),
    {depth:1,bevelEnabled:false}
  ).translate(0,0,-.5)
  const beamMats:T.Matrix4[]=[]
  function addBeam(a:T.Vector3,b:T.Vector3,flip=false){
    const p=flip?b:a,q=flip?a:b
    const d=q.clone().sub(p),l=d.length()
    obj.position.copy(p).add(q).multiplyScalar(.5)
    obj.rotation.set(-Math.asin(d.y/l),Math.atan2(d.x,d.z),0,'YXZ')
    obj.scale.set(1,1,l)
    obj.updateMatrix()
    beamMats.push(obj.matrix.clone())
  }
  function addBar(a:T.Vector3,b:T.Vector3,w:number,h:number,color:number){
    const d=b.clone().sub(a),l=d.length()
    obj.position.copy(a).add(b).multiplyScalar(.5)
    obj.rotation.set(-Math.asin(d.y/l),Math.atan2(d.x,d.z),0,'YXZ')
    obj.scale.set(w,h,l)
    obj.updateMatrix()
    if(!batches.has(color))batches.set(color,[])
    batches.get(color)!.push(obj.matrix.clone())
  }

  // Side-road asphalt buffer matching sideroads.ts vertex attributes so bridge decks blend seamlessly into Itäpuolentie & paths.
  const aPos:number[]=[],aUv:number[]=[],aCol:number[]=[],aLane:number[]=[],aMarks:number[]=[],aIdx:number[]=[]
  function asphaltStrip(f:Frame,s0:number,s1:number,steps:number,half:number,yAt:(s:number)=>number,tint:number[],dashes:number[],edgeLine:number,paint:number,rag:number){
    const cols=[-1,-.5,0,.5,1],n=cols.length
    const base=aPos.length/3
    for(let i=0;i<=steps;i++){
      const s=s0+(s1-s0)*i/steps,y=yAt(s)
      for(const c of cols){
        const o=c*half,[x,z]=toWorld(f,s,o)
        aPos.push(x,y,z);aUv.push(x/8,z/8);aCol.push(...tint)
        aLane.push(o,half+.06,s+100,c?rag:0)
        aMarks.push(dashes[0],dashes[1],c&&edgeLine?edgeLine:99,paint)
      }
      if(i)for(let j=1;j<n;j++){
        const a=base+(i-1)*n+j-1,b=a+1,c=a+n,d=c+1
        aIdx.push(a,b,c,c,b,d)
      }
    }
  }

  // Sloped grass/gravel embankment skirts (using `lawn` material) to close coarse 5 m terrain gaps around abutments & wing walls.
  const gPos:number[]=[],gUv:number[]=[],gCol:number[]=[],gIdx:number[]=[]
  function skirt(f:Frame,s0:number,s1:number,steps:number,oIn:number,oOut:number,yIn:(s:number)=>number,col:[number,number,number]=[.86,.94,.8]){
    const base=gPos.length/3,flip=oOut<oIn
    for(let i=0;i<=steps;i++){
      const s=s0+(s1-s0)*i/steps
      const pIn:[number,number]=[oIn,yIn(s)],pOut:[number,number]=[oOut,altitude(...toWorld(f,s,oOut))-.84]
      for(const [o,y] of flip?[pOut,pIn]:[pIn,pOut]){
        const [x,z]=toWorld(f,s,o)
        gPos.push(x,y,z);gUv.push(x/6,z/6);gCol.push(...col)
      }
      if(i){const a=base+(i-1)*2;gIdx.push(a,a+1,a+2,a+2,a+1,a+3)}
    }
  }

  // Smooth sloped concrete prisms for flared wing walls (no stair-stepping).
  const wPos:number[]=[],wIdx:number[]=[]
  function wingWall(f:Frame,s0:number,o0:number,yTop0:number,s1:number,o1:number,yTop1:number,yBot:number,thick=.42){
    const [x0,z0]=toWorld(f,s0,o0),[x1,z1]=toWorld(f,s1,o1)
    const dx=x1-x0,dz=z1-z0,l=Math.hypot(dx,dz),nx=-dz/l*(thick/2),nz=dx/l*(thick/2)
    const b=wPos.length/3
    for(const [x,z,yt] of [[x0,z0,yTop0],[x1,z1,yTop1]] as const)
      for(const s of [-1,1])
        for(const y of [yBot,yt])wPos.push(x+s*nx,y,z+s*nz)
    // 0:p0-b, 1:p0-t, 2:p0+b, 3:p0+t, 4:p1-b, 5:p1-t, 6:p1+b, 7:p1+t
    const quad=(a:number,c:number,d:number,e:number)=>wIdx.push(b+a,b+c,b+d,b+a,b+d,b+e)
    quad(0,4,5,1);quad(2,3,7,6);quad(1,5,7,3);quad(0,2,6,4);quad(4,6,7,5);quad(0,1,3,2)
  }

  // The stream's water, whose banks elevation.ts carves below it.
  const water=new T.Mesh(
    new T.ShapeGeometry(new T.Shape(town.stream.map(([x,z])=>new T.Vector2(x,-z)))),
    waterMaterial(stream.cx-4.7*stream.ex,stream.cz-4.7*stream.ez,stream.ux,stream.uz,70,2,true)
  )
  water.rotation.x=-Math.PI/2
  water.position.y=streamY
  water.receiveShadow=true
  scene.add(water)

  // The rivers by the roads out of town, out of reach of any bridge lamps. They freeze over, but for the 300 m below each
  // dam, where the water runs too fast; its edge is ragged.
  const wild=waterMaterial(1e5,1e5,1,0,70,2,true),rapid=waterMaterial(1e5,1e5,1,0,70,2,true),{x,z}=positionWorld
  const thaw=snow.mul(smoothstep(-7650,-7720,z.add(mx_noise_float(positionWorld.xz.mul(.03)).mul(40)).add(smoothstep(15800,15900,x).mul(190))))
  rapid.colorNode=mix(rapid.colorNode as T.Node<'vec3'>,vec3(.018,.03,.042),thaw)
  rapid.roughnessNode=mix(rapid.roughnessNode as T.Node<'float'>,float(.25),thaw)
  for(const {coords,level,beach} of waters){
    // quarryModel.ts draws the quarry's.
    if(beach)continue
    const below=level<40&&coords.some(([x,z])=>x>15200&&x<16400&&z<-7900)
    const river=new T.Mesh(new T.ShapeGeometry(new T.Shape(coords.map(([x,z])=>new T.Vector2(x,-z)))),below?rapid:wild)
    river.rotation.x=-Math.PI/2;river.position.y=level-.53;river.receiveShadow=true
    scene.add(river)
  }

  // === 1. STREAM ROAD BRIDGE ===
  const roadLift=.011
  asphaltStrip(stream,-12.6,12.6,24,3.95,s=>roadDeck(s)+roadLift,[1.5,1.31,1.28],[3,9],3.35,.45,.002)
  // Concrete deck slab, twin edge beams (visible from the side and bank) and deep concrete abutments into the banks.
  const rMid=roadDeck(0),rSlope=Math.atan2(roadDeck(streamSpan)-roadDeck(-streamSpan),2*streamSpan)
  addBox(stream,0,0,rMid-.35,2*streamSpan+.2,.64,8.66,concrete,0,-rSlope)
  for(const side of [-1,1]){
    addBox(stream,0,side*4.14,rMid-.28,2*streamSpan+.2,.74,.44,concreteLight,0,-rSlope)
    // Concrete end pylons with bevelled caps at all four deck corners (as photographed in approach-n.png).
    for(const end of [-1,1]){
      const y=roadDeck(end*streamSpan)
      addBox(stream,end*8.52,side*4.12,y+.46,.42,.98,.36,concreteLight)
      addBox(stream,end*8.52,side*4.12,y+.97,.34,.05,.28,concreteLight)
      // Wing cheeks framing the abutment into the grass banks (kept below approach verge).
      addBox(stream,end*(streamSpan+1.3),side*4.32,y-1.75,2.6,3.1,.44,concreteDark)
    }
    // Bridge railing over water: 8 bays of pale sage-green steel with 2 horizontal rails and an inner W-beam wheel guard.
    const railA=vec(stream,-8.32,side*4.12,roadDeck(-8.32))
    const railB=vec(stream,8.32,side*4.12,roadDeck(8.32))
    for(const h of [.58,.94])addBar(railA.clone().setY(railA.y+h),railB.clone().setY(railB.y+h),.07,.065,sage)
    addBeam(
      vec(stream,-8.32,side*3.96,roadDeck(-8.32)+.3),
      vec(stream,8.32,side*3.96,roadDeck(8.32)+.3),
      side<0
    )
    for(let k=1;k<8;k++){
      const s=-8.32+k*16.64/8,y=roadDeck(s)
      addBox(stream,s,side*4.12,y+.48,.075,.96,.075,sage)
    }

    // Approach W-beam guard rails bolted into the outer faces of the 4 concrete pylons, dipping into the grass at far ends.
    for(const dir of [-1,1]){
      const pts=roadPosts(side,dir)
      for(let i=0;i<pts.length;i++){
        const p=pts[i]
        if(i>0){
          obj.position.set(p.x,p.y+.32,p.z);obj.rotation.set(0,Math.atan2(stream.ux,stream.uz),0)
          obj.scale.set(.1,.72,.1);obj.updateMatrix()
          if(!batches.has(postGrey))batches.set(postGrey,[])
          batches.get(postGrey)!.push(obj.matrix.clone())
        }
        if(i+1<pts.length){
          const a=p.clone(),b=pts[i+1].clone()
          a.y+=i===0?.58:.56
          b.y+=i+1===pts.length-1?.2:.56
          addBeam(a,b,(dir>0)!==(side>0))
        }
      }
      // Approach gravel shoulders & grass bank skirts between abutments and terrain blend edge.
      const s0=dir>0?8.5:-12.6,s1=dir>0?12.6:-8.5
      skirt(stream,s0,s1,4,side*3.68,side*4.35,s=>roadDeck(s)-.02,[.82,.77,.71])
      skirt(stream,s0,s1,4,side*4.32,side*6.8,s=>roadDeck(s)-.06)
    }
  }
  // Full-width concrete abutment walls extending deep into the banks and below riverbed (y = 25.8) so there are zero gaps.
  for(const end of [-1,1]){
    const y=roadDeck(end*streamSpan),h=y-.45-25.8
    addBox(stream,end*(streamSpan+.85),0,25.8+h/2,2.4,h,9.8,concreteDark)
  }

  // === 2. SEPARATE WEST FOOTBRIDGE ===
  asphaltStrip(foot,-12.6,12.6,24,1.52,s=>footDeck(s)-.008,[.98,.95,.93],[0,1],0,0,0)
  const fMid=footDeck(0),fSlope=Math.atan2(footDeck(footSpan)-footDeck(-footSpan),2*footSpan)
  // Thinner concrete slab (0.42 m thick) with proud edge beams clearly visible from Itäpuolentie.
  addBox(foot,0,0,fMid-.24,2*footSpan+.2,.42,3.76,concreteLight,0,-fSlope)
  for(const end of [-1,1]){
    const y=footDeck(end*footSpan),h=y-.36-25.8
    addBox(foot,end*(footSpan+.8),0,25.8+h/2,2.2,h,4.5,concreteDark)
  }
  for(const side of [-1,1]){
    addBox(foot,0,side*1.70,fMid-.18,2*footSpan+.2,.54,.36,concreteLight,0,-fSlope)
    // Vertical-picket galvanized steel bridge railing (8 bays, bolted baseplates, dense pickets).
    const rA=vec(foot,-8.48,side*1.72,footDeck(-8.48))
    const rB=vec(foot,8.48,side*1.72,footDeck(8.48))
    for(const [h,thick] of [[1.18,.06],[.24,.045]] as const)addBar(rA.clone().setY(rA.y+h),rB.clone().setY(rB.y+h),.055,thick,galv)
    for(let k=0;k<=8;k++){
      const s=-8.48+k*16.96/8,y=footDeck(s)
      addBox(foot,s,side*1.72,y+.64,.065,1.08,.065,galv)
      addBox(foot,s,side*1.72,y+.12,.16,.04,.16,galv)
    }
    for(let s=-8.32;s<=8.35;s+=.19){
      const y=footDeck(s)
      addBox(foot,s,side*1.72,y+.71,.02,.94,.02,galv)
    }

    // Footbridge approach 3-bar horizontal steel railings (~9 m on both north & south approaches).
    for(const dir of [-1,1]){
      const pts=footPosts(side,dir)
      for(let i=0;i<pts.length;i++){
        const p=pts[i]
        if(i>0){
          obj.position.set(p.x,p.y+.52,p.z);obj.rotation.set(0,Math.atan2(foot.ux,foot.uz),0)
          obj.scale.set(.055,1.08,.055);obj.updateMatrix()
          if(!batches.has(galv))batches.set(galv,[])
          batches.get(galv)!.push(obj.matrix.clone())
        }
        if(i+1<pts.length)for(const h of [.36,.70,1.04])addBar(pts[i].clone().setY(pts[i].y+h),pts[i+1].clone().setY(pts[i+1].y+h),.045,.045,galv)
      }
      const s0=dir>0?8.5:-12.6,s1=dir>0?12.6:-8.5
      skirt(foot,s0,s1,4,side*1.52,side*3.4,s=>footDeck(s)-.04)
    }
  }

  // === 3. HAKKAUKSENTIE / SPORTS ARENA PEDESTRIAN UNDERPASS ===
  const uMid=underDeck(0),uCeil=31.74,uFloor=28.4
  // Level Itäpuolentie asphalt deck spanning seamlessly over the underpass cutting.
  asphaltStrip(under,-14.2,14.2,28,3.95,s=>underDeck(s)+roadLift,[1.5,1.31,1.28],[3,9],3.35,.45,.002)
  // Crisp flat asphalt floor through the underpass tunnel & portals (keeps clear above 5 m terrain mesh).
  const tunnelFrame:Frame={cx:under.cx,cz:under.cz,ux:under.ex,uz:under.ez,ex:-under.ux,ez:-under.uz}
  asphaltStrip(tunnelFrame,-11.5,11.5,16,1.62,()=>29.06,[.98,.95,.93],[0,1],0,0,0)
  // Concrete tunnel box: roof slab (0.53 m thick), concrete side walls (4.0 m clear width, 10.2 m long), portal headwalls.
  const wallH=uMid-.03-uFloor
  addBox(under,0,0,(uCeil+uMid-.03)/2,5.6,uMid-.03-uCeil,10.2,concreteDark)
  for(const side of [-1,1]){
    addBox(under,side*2.35,0,uFloor+wallH/2,.7,wallH,10.2,concrete)
    // Concrete curb strips along the tunnel wall bases so no grass strip shows inside the concrete box.
    addBox(under,side*1.82,0,29.02,.46,.16,10.2,concreteDark)
    // Concrete road edge beams / kerbs above both tunnel portals (7.6 m long, as in west-down-s.png).
    addBox(under,0,side*4.24,(uCeil+uMid+.1)/2,2*underPortal,.66,.52,concreteLight)
    // Portal headwall coping above each tunnel mouth.
    addBox(under,0,side*5.05,(uCeil+uMid+.06)/2,5.4,uMid+.06-uCeil,.32,concreteLight)
    // Smooth sloped flared concrete wing walls (4 walls flaring out at ~35° into the grass cut slopes).
    for(const end of [-1,1]){
      wingWall(under,end*2.15,side*5.05,uMid+.06,end*4.75,side*8.85,29.55,uFloor,.42)
      // Sloped grass embankment & shoulder skirts anchored cleanly behind the wing walls (no corner overhang).
      const s0=end>0?underPortal:-14.2,s1=end>0?14.2:-underPortal
      skirt(under,s0,s1,6,side*3.92,side*4.35,s=>underDeck(s)-.02,[.82,.77,.71])
      // Taper the outer slope smoothly down from the road shoulder into the wing wall and terrain behind it.
      const base=gPos.length/3,steps=8,flip=side<0
      for(let i=0;i<=steps;i++){
        const t=i/steps,sRoad=end*(underPortal+t*(14.2-underPortal))
        const oIn=side*4.32,oOut=side*(5.15+Math.min(1,t/.45)*4.2)
        const sOut=t<.45?end*(2.35+(t/.45)*2.55):sRoad
        const yIn=underDeck(sRoad)-.06
        const yOut=t<.45?uMid-.05-(t/.45)*2.75:altitude(...toWorld(under,sOut,oOut))-.82
        const pIn:[number,number,number]=[...toWorld(under,sRoad,oIn),yIn]
        const pOut:[number,number,number]=[...toWorld(under,sOut,oOut),yOut]
        for(const [x,z,y] of (flip!==(end<0))?[pOut,pIn]:[pIn,pOut]){
          gPos.push(x,y,z);gUv.push(x/6,z/6);gCol.push(.86,.94,.8)
        }
        if(i){const a=base+(i-1)*2;gIdx.push(a,a+1,a+2,a+2,a+1,a+3)}
      }
    }
    // Bridge railing over concrete edge beam (3 bays, bolted baseplates, vertical mesh bars) + diagonal ramp transitions + continuous W-beam.
    for(const s of [-3.6,-1.2,1.2,3.6]){
      const y=underDeck(s)
      addBox(under,s,side*4.22,y+.62,.085,1.12,.085,galv)
      addBox(under,s,side*4.22,y+.12,.22,.04,.22,galv)
    }
    const topA=vec(under,-underPortal,side*4.22,underDeck(-underPortal)+1.15)
    const topB=vec(under,underPortal,side*4.22,underDeck(underPortal)+1.15)
    addBar(topA,topB,.075,.065,galv)
    addBar(topA.clone().setY(topA.y-.92),topB.clone().setY(topB.y-.92),.055,.045,galv)
    for(let s=-3.5;s<=3.55;s+=.24)addBox(under,s,side*4.22,underDeck(s)+.69,.02,.88,.02,galv)
    // Diagonal transition rails ramping down from bridge top rail to approach W-beam.
    for(const dir of [-1,1]){
      const hi=vec(under,dir*underPortal,side*4.22,underDeck(dir*underPortal)+1.15)
      const lo=vec(under,dir*7.8,side*4.22,underDeck(dir*7.8)+.6)
      addBar(hi,lo,.065,.06,galv)
    }
    // Continuous W-beam guard rail along the entire underpass & approaches (s = -27..+27).
    const gPts=underPosts(side)
    for(let i=0;i<gPts.length;i++){
      const p=gPts[i],s=-27.2+i*3.885
      if(Math.abs(s)>underPortal){
        obj.position.set(p.x,p.y+.32,p.z);obj.rotation.set(0,Math.atan2(under.ux,under.uz),0)
        obj.scale.set(.09,.7,.09);obj.updateMatrix()
        if(!batches.has(postGrey))batches.set(postGrey,[])
        batches.get(postGrey)!.push(obj.matrix.clone())
      }
      if(i+1<gPts.length){
        const a=p.clone(),b=gPts[i+1].clone()
        a.y+=i===0?.2:.58
        b.y+=i+1===gPts.length-1?.2:.58
        addBeam(a,b,side<0)
      }
    }
    const [lx,lz]=underLamp(side),ly=altitude(lx,lz)-.74
    obj.position.set(lx,ly+2.1,lz);obj.rotation.set(0,0,0);obj.scale.set(.08,4.2,.08);obj.updateMatrix()
    if(!batches.has(galv))batches.set(galv,[])
    batches.get(galv)!.push(obj.matrix.clone())
    obj.position.set(lx,ly+4.22,lz);obj.scale.set(.44,.12,.44);obj.updateMatrix()
    batches.get(galv)!.push(obj.matrix.clone())
    obj.position.set(lx,ly+4.14,lz);obj.scale.set(.28,.06,.28);obj.updateMatrix()
    if(!batches.has(led))batches.set(led,[])
    batches.get(led)!.push(obj.matrix.clone())
    lamps.push(new T.Vector3(lx,ly+4.05,lz))
  }
  // Recessed warm ceiling strip fixtures & subtle interior tunnel light.
  for(const o of [-2.2,2.2])addBox(under,0,o,uCeil-.02,.24,.04,1.6,led)
  const tunnelLight=new T.PointLight(0xffdfb0,7,14,1.8)
  tunnelLight.position.set(under.cx,uCeil-.58,under.cz)
  buildingLights.push(tunnelLight)

  // A steel railing along a deck, of bars at some heights and thicknesses, with or without pickets.
  const pipes=[[1.15,.1],[.93,.06],[.7,.06],[.47,.06],[.27,.06]]
  function railing(f:Frame,from:number,to:number,o:number,top:(s:number)=>number,bars:number[][],pickets:boolean){
    const mid=(from+to)/2,pitch=-Math.atan2(top(to)-top(from),to-from),bays=Math.round((to-from)/2)
    for(const [h,thick] of bars)addBox(f,mid,o,top(mid)+h,to-from,thick,thick,galv,0,pitch)
    for(let k=0;k<=bays;k++){
      const s=from+(to-from)*k/bays
      addBox(f,s,o,top(s)+.6,.08,1.12,.08,galv)
      addBox(f,s,o,top(s)+.12,.2,.05,.2,galv)
    }
    if(pickets)for(let s=from+.15;s<to;s+=.15)addBox(f,s,o,top(s)+.72,.02,.94,.02,galv)
  }

  // === 4. BEAM BRIDGES OVER KAISAJOKI ===
  for(const {f,half,wide,piers,legs,pickets,top,tint,dashes,line,paint,joins,posts,wooden} of beams){
    const mid=top(0),pitch=-Math.atan2(top(half)-top(-half),2*half),length=2*half+.6
    // Where gravel meets the deck, the concrete runs on over the ground until it overlaps the road.
    const on=wooden?1.6:.6
    asphaltStrip(f,-half-on,half+on,24,wide-.35,s=>(wooden&&Math.abs(s)>half?Math.max(top(s),altitude(...toWorld(f,s,0))-drop.paving):top(s))+roadLift,tint,dashes,line,paint,0)
    addBox(f,0,0,mid-.27,length,.5,2*wide-.1,concrete,0,pitch)
    addBox(f,0,0,mid-.8,length,.8,1.3*wide,concreteDark,0,pitch)
    for(const s of piers){
      for(const o of legs)addBox(f,s,o,(24.8+top(s)-1.1)/2,.8,top(s)-1.1-24.8,.8,concrete)
      addBox(f,s,0,top(s)-1,.9,.4,1.4*wide,concrete)
    }
    for(const end of [-1,1])if(!joins[(end+1)/2])addBox(f,end*(half+.1),0,top(end*half)-3.05,.8,6,2*wide,concreteDark)
    for(const side of [-1,1]){
      const o=side*(wide-.2)
      addBox(f,0,o,mid-.2,length,.62,.4,concreteLight,0,pitch)
      if(wooden){
        for(const [h,thick,deep] of [[1.1,.05,.15],[.68,.12,.05],[.26,.14,.05]])addBox(f,0,o,mid+h,length,thick,deep,fresh,0,pitch)
        for(let k=0;k<=8;k++)addBox(f,(k/4-1)*half,o+side*.07,top((k/4-1)*half)+.45,.1,1.3,.1,fresh)
      }else railing(f,-half,half,o,top,pickets?[[1.2,.07],[.24,.05]]:posts?[[1,.09],[.68,.06],[.34,.14]]:pipes,pickets)
      if(posts)for(const end of [-1,1])addBox(f,end*(half+.25),o,top(end*half)+.4,.5,1.4,.32,concreteLight)
      // Over the railway's wires stand a concrete-grey panel and milky glass behind the railing.
      if(joins[0]&&joins[1]){
        addBox(f,0,o+side*.12,mid+.5,2*half,.94,.05,concreteLight,0,pitch);addBox(f,0,o+side*.12,mid+1.5,2*half,.96,.03,milky,0,pitch)
        for(const h of [1,2])addBox(f,0,o+side*.12,mid+h,2*half,.07,.08,galv,0,pitch)
        for(let k=0;k<=5;k++)addBox(f,(2*k/5-1)*half,o+side*.12,top((2*k/5-1)*half)+1,.08,2,.08,galv)
      }
    }
  }

  // === 5. THE DAMS AT OSSAUSKOSKI ===
  for(const {f,half,wide,kerb,rails,top,down} of dams){
    const mid=top(0),pitch=-Math.atan2(top(half)-top(-half),2*half),walk=(s:number)=>top(s)+rise
    // The bare concrete is paler than any asphalt and has no paint.
    const middle={...f,cx:f.cx+(kerb-wide)/2*f.ex,cz:f.cz+(kerb-wide)/2*f.ez}
    asphaltStrip(middle,-half,half,40,(kerb+wide)/2-.06,s=>top(s)+roadLift,[2.9,2.75,2.45],[0,1],0,0,0)
    addBox(f,0,0,mid-.02-down/2,2*half,down,2*wide,dam,0,pitch)
    addBox(f,0,(kerb+wide)/2,mid+rise/2,2*half,rise,wide-kerb,damLight,0,pitch)
    addBox(f,0,.12-wide,mid+.04,2*half,.12,.3,damLight,0,pitch)
    for(let s=-half+12.3;s<half;s+=20.2)addBox(f,s,(kerb-wide)/2,top(s)+.012,.14,.02,kerb+wide,postGrey)
    railing(f,-half,half,.15-wide,top,pipes,false)
    for(const [from,to] of rails)railing(f,from,to,wide-.15,walk,pipes,true)
  }
  {
    const {f,wide,top}=station,{from,to,wall,out}=court,s=(from+to)/2,walk=(s:number)=>top(s)+rise
    addBox(f,s,(wide+out)/2,walk(s)-4.5,to-from,9,out-wide,damLight)
    railing(f,from,wall,out-.15,walk,pipes,true)
    const west:Frame={...f,ux:f.ex,uz:f.ez,ex:-f.ux,ez:-f.uz}
    railing(west,wide,out,.15-from,()=>walk(from),pipes,true)
  }
  for(const line of flares){
    const [a,b]=line.map(([x,z])=>new T.Vector3(x,altitude(x,z)-drop.paving,z))
    for(const t of [.4,.98]){
      const foot=a.clone().lerp(b,t)
      addBar(foot.clone().setY(foot.y-.5),foot.setY(foot.y+.7),.1,.1,postGrey)
    }
    a.y+=.6;b.y+=.6
    addBeam(a,b)
  }
  for(const [i,[x,z]] of damLamps.entries()){
    const y=i?altitude(x,z)-drop.land:station.top(station.half),[u,w]=damLamps[Math.min(i+1,damLamps.length-1)],[a,b]=damLamps[Math.max(i-1,0)],l=Math.hypot(u-a,w-b),out=[(w-b)/l,(a-u)/l]
    const head=new T.Vector3(x+out[0]*1.5,y+8,z+out[1]*1.5)
    addBar(new T.Vector3(x,y-.4,z),new T.Vector3(x,y+7.7,z),.14,.14,galv)
    addBar(new T.Vector3(x,y+7.7,z),head,.08,.08,galv)
    obj.position.copy(head).setY(head.y-.02);obj.rotation.set(0,Math.atan2(out[0],out[1]),0);obj.scale.set(.26,.12,.62);obj.updateMatrix()
    batches.get(galv)!.push(obj.matrix.clone())
    obj.position.y-=.07;obj.scale.set(.2,.03,.5);obj.updateMatrix()
    batches.get(led)!.push(obj.matrix.clone())
    lamps.push(head.setY(head.y-.12))
  }

  // === 6. TIMBER BRIDGE OVER JURVANOJA ===
  {
    const {f,half,wide}=timber,pitch=-Math.atan2(timberTop(half)-timberTop(-half),2*half),count=Math.round(2*half/.16)
    for(let i=0;i<count;i++){
      const s=((i+.5)/count*2-1)*half
      addBox(f,s,(i*7%5-2)*.015,timberTop(s)-.03,.145,.06,2*wide,planks[i*7%3],0,pitch)
    }
    for(const o of [-.95,0,.95])addBox(f,0,o,timberTop(0)-.33,2*half,.3,.28,log,0,pitch)
    for(const end of [-1,1])for(let k=0;k<5;k++)addBox(f,end*(half-.25+k%2*.05),0,timberTop(end*half)-.62-k*.27,.27,.25,2*wide+.5,log)
    for(const side of [-1,1]){
      const o=side*(wide-.1)
      for(const [h,thick,deep] of [[1.03,.06,.15],[.55,.13,.04],[.06,.12,.12]])addBox(f,0,o,timberTop(0)+h,2*half,thick,deep,planks[1],0,pitch)
      for(let k=0;k<5;k++){
        const s=(k/2-1)*(half-.3),y=timberTop(s)
        addBox(f,s,o+side*.06,y+.42,.11,1.2,.11,planks[2])
        addBox(f,s,side*(wide+.1),y-.12,.12,.12,1.3,log)
        addBar(vec(f,s,side*(wide+.62),y-.08),vec(f,s,o+side*.1,y+.72),.08,.08,planks[0])
      }
    }
  }

  // Flush instanced meshes (boxes + W-beams), seamless asphalt decks, and embankment grass skirts.
  const boxGeo=new T.BoxGeometry()
  for(const [hex,matrices] of batches){
    const basic=hex===led
    const mat=basic?new T.MeshBasicMaterial({color:hex}):rinse(new T.MeshStandardNodeMaterial({color:hex,roughness:hex===galv||hex===sage||hex===postGrey?.52:.86,metalness:hex===galv||hex===sage||hex===postGrey?.28:0}))
    if(planks.includes(hex)||hex===damLight)frost(mat,upturned.mul(.8))
    const mesh=new T.InstancedMesh(boxGeo,mat,matrices.length)
    matrices.forEach((m,i)=>mesh.setMatrixAt(i,m))
    mesh.receiveShadow=!basic;mesh.castShadow=!basic
    scene.add(mesh)
  }
  if(beamMats.length){
    const mat=new T.MeshStandardMaterial({color:0xa9b1b4,roughness:.55,metalness:.26})
    const mesh=new T.InstancedMesh(beamGeo,mat,beamMats.length)
    beamMats.forEach((m,i)=>mesh.setMatrixAt(i,m))
    mesh.receiveShadow=true;mesh.castShadow=true
    scene.add(mesh)
  }
  const aGeo=new T.BufferGeometry()
  aGeo.setAttribute('position',new T.Float32BufferAttribute(aPos,3))
  aGeo.setAttribute('uv',new T.Float32BufferAttribute(aUv,2))
  aGeo.setAttribute('color',new T.Float32BufferAttribute(aCol,3))
  aGeo.setAttribute('lane',new T.Float32BufferAttribute(aLane,4))
  aGeo.setAttribute('marks',new T.Float32BufferAttribute(aMarks,4))
  aGeo.setIndex(aIdx);aGeo.computeVertexNormals()
  const aMesh=new T.Mesh(aGeo,sideAsphalt)
  aMesh.receiveShadow=true;scene.add(aMesh)

  const gGeo=new T.BufferGeometry()
  gGeo.setAttribute('position',new T.Float32BufferAttribute(gPos,3))
  gGeo.setAttribute('uv',new T.Float32BufferAttribute(gUv,2))
  gGeo.setAttribute('color',new T.Float32BufferAttribute(gCol,3))
  gGeo.setIndex(gIdx);gGeo.computeVertexNormals()
  const gMesh=new T.Mesh(gGeo,lawn)
  gMesh.receiveShadow=true;scene.add(gMesh)

  const wGeo=new T.BufferGeometry()
  wGeo.setAttribute('position',new T.Float32BufferAttribute(wPos,3))
  wGeo.setIndex(wIdx);wGeo.computeVertexNormals()
  const wMesh=new T.Mesh(wGeo,new T.MeshStandardMaterial({color:concreteLight,roughness:.86}))
  wMesh.receiveShadow=true;wMesh.castShadow=true;scene.add(wMesh)
}
