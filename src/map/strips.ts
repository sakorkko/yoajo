import data from './strips.json' with {type:'json'}
import {grid} from '../render/cells.js'
import {shoreOf} from './shore.js'
import {detail} from './detail.js'
import {smooth} from './smooth.js'
import {lines} from './roads.js'
import type {Tree,TreeKind} from '../nature/trees.js'

// The land along the roads out of the town, in strips: east along Lehmikummuntie and then south along Kivalontie, and the
// loop from the town over the dam at Ossauskoski and back: Nelostie, Itäpuolentie, its way up to the dam, and the road over
// the dam; the rest of Kivalontie, whose Tikantie leads to a quarry; Kuurnantie in Loue; and Löylyvaarantie, north from the town to Varejoki and then west, with Forssellintie south from
// it to a farm. Each leg is measured along its road: `u` metres east (south, where `axis` is 1) and `v` metres from the road to
// the south (east). So the road runs straight down the middle of all its data; only Kuurnantie's runs west of it, to leave room
// for the island in the river. Where legs meet, their land lies on each other.
//
// NLS Finland Elevation model 10 m, sheets S4243, S4244, S4421, S4422 and T4311, which detail.ts refines, and the Finnish Forest Centre's canopy height model
// and forest grid, CC BY 4.0; see public/credits.txt.
export const HALF=320
// How far from the road one can go, and where the town's own ground gives way to the strips.
const OPEN=240,WEST=2690,NORTH=-2690
export const EDGE=2805,TOP=-2795
// Where each leg lies in strips.avif: the column its `from` is at, at 2 m a pixel, and its row of 2*HALF metres; and which
// of its ends close, as another leg or the town goes on from the rest.
const sheet=[[0,2],[4120,2],[0,0],[0,1],[0,3],[1010,3],[2620,3],[3100,3],[3760,3],[4890,3],[6480,2],[5150,3]],shut=[[0,0],[1,0],[0,1],[0,1],[1,1],[1,1],[1,1],[0,0],[1,1],[0,1],[1,0],[1,1]]
// Where a line of [u, place across] points runs, every metre from `from`-400.
function places(from:number,to:number,points:number[][]){
  const line=new Float64Array(to-from+900)
  for(let i=0,k=1;i<line.length;i++){
    const u=from-400+i
    while(k<points.length-1&&points[k][0]<u)k++
    const [a,b]=points[k-1],[c,d]=points[k]
    line[i]=b+(d-b)*Math.min(1,Math.max(0,(u-a)/(c-a)))
  }
  return line
}
/** The strips' legs: where each starts and ends along `u`, and where its middle (`line`) and its road (`way`) run across it. `run` is how far the road itself goes. */
export const legs=data.legs.map(({axis,from,to,run,base,road,land,first,woods},n)=>{
  const line=places(from,to,base),way='line' in road&&road.line?places(from,to,road.line):line
  // A row across the strip every 10 m, with a post every 20 m; each letter is the step from the one before, .1 m, plus 80.
  const posts=2*HALF/20+1,ground=new Float32Array(first.length*posts)
  for(const [j,start] of first.entries())for(let i=0,h=start;i<posts;i++)ground[j*posts+i]=(h+=land.charCodeAt(j*posts+i)-80)/10
  return {turned:axis===1,from,to,run,line,way,road,ground,posts,woods,column:sheet[n][0],row:sheet[n][1],shut:shut[n]}
})
export type Leg=typeof legs[number]
const clamp=(n:number,low:number,high:number)=>n<low?low:n>high?high:n
const smoothstep=(a:number,b:number,x:number)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t)}
export function across({from,line:middle}:Leg,u:number,line=middle){
  const f=clamp(u-from+400,0,line.length-1.001),i=Math.floor(f)
  return line[i]+(line[i+1]-line[i])*(f-i)
}
/** A point on the ground from its place along and across a leg, and back. */
export const spot=(leg:Leg,u:number,v:number):[x:number,z:number]=>leg.turned?[across(leg,u)+v,u]:[u,across(leg,u)+v]
const onRoad=(leg:Leg,x:number,z:number,room=12)=>{const u=leg.turned?z:x;return u>leg.run[0]-room&&u<leg.run[1]+room&&Math.abs((leg.turned?x:z)-across(leg,u,leg.way))<room}
/** Where a place along and across a leg is in strips.avif, as texture coordinates. */
export const photoAt=(leg:Leg,u:number,v:number):[s:number,t:number]=>[(leg.column+(u-leg.from)/2)/7050,1-(leg.row+Math.min(.998,Math.max(.002,(v+HALF)/2/HALF)))/4]
const beside=(leg:Leg,x:number,z:number)=>leg.turned?Math.abs(x-across(leg,z)):Math.abs(z-across(leg,x))
/** The leg whose middle is nearest, where legs lie on each other. */
export function legAt(x:number,z:number){
  let best=legs[0],least=Infinity
  for(const leg of legs){
    const u=leg.turned?z:x,d=beside(leg,x,z)+8*Math.max(0,leg.from-u,u-leg.to)
    if(d<least){least=d;best=leg}
  }
  return best
}
// Where a leg's open land starts and ends along it, or `edge` metres inside that.
const reach=({from,to,run,shut:[a,b]}:Leg,edge=0)=>[from+a*(40+edge),b?to-40-edge:Math.max(to,run[1]+30)] as const
/** Whether one can go there on the strips, `edge` metres or more from where their open land ends. */
export const onStrip=(x:number,z:number,edge=0)=>(x>=WEST||z<=NORTH)&&legs.some(leg=>{
  const u=leg.turned?z:x,[a,b]=reach(leg,edge)
  return u>=a&&u<b&&beside(leg,x,z)<OPEN-edge
})
/** The outlines of the legs' open land. */
export const openings=legs.map(leg=>{
  const [a,b]=reach(leg),us=Array.from({length:Math.ceil((b-a)/10)+1},(_,i)=>Math.min(b,a+i*10))
  return [...us.map(u=>spot(leg,u,-OPEN)),...us.reverse().map(u=>spot(leg,u,OPEN))]
})

function survey({from,ground,posts}:Leg,u:number,v:number){
  const f=clamp((u-from)/10,0,ground.length/posts-1.001),g=clamp((v+HALF)/20,0,posts-1.001),j=Math.floor(f),i=Math.floor(g),k=j*posts+i,s=f-j,t=g-i
  return (ground[k]*(1-t)+ground[k+1]*t)*(1-s)+(ground[k+posts]*(1-t)+ground[k+posts+1]*t)*s
}
function level({road:{from,heights}}:Leg,u:number){
  const f=clamp((u-from)/10,1,heights.length-2.001),i=Math.floor(f),t=f-i,a=heights[i-1],b=heights[i],c=heights[i+1],d=heights[i+2]
  return b+t*((c-a)/2+t*(a-2.5*b+2*c-d/2+t*(1.5*(b-c)+(d-a)/2)))
}
/** The waters by the roads: their outlines, their islands and how high above the datum the survey has their water. One with a `beach`, from end to end, is a quarry, whose sides are sheer but for there. */
export const waters=(data.water as {level:number,coords:number[][],holes?:number[][][],beach?:number[][]}[]).map(({level,coords,holes,beach})=>({level,coords,beach,depth:shoreOf(coords,holes)}))
/** The quarry of Tikanmonttu, now a pond. */
export const quarry=waters.find(w=>w.beach)!
/** How far a place is from the quarry's beach, in metres. */
export function fromBeach(x:number,z:number){
  const [[a,b],[c,d]]=quarry.beach!,u=c-a,w=d-b,t=clamp(((x-a)*u+(z-b)*w)/(u*u+w*w),0,1)
  return Math.hypot(x-a-u*t,z-b-w*t)
}
/** How deep the quarry's water is so far from its beach. */
export const sounding=(off:number)=>.1*Math.min(off,12)+4.5*smoothstep(4,26,off)
/** The ends of the roads' bridges. */
export const spans=data.bridges.map(([[x,z],[u,w]])=>{
  const length=Math.hypot(u-x,w-z)
  return {x:(x+u)/2,z:(z+w)/2,ux:(u-x)/length,uz:(w-z)/length,half:length/2}
})
/** How far the strips' ground has taken over from the town's, 0 to 1. The two overlap along the town's edges. */
export const handover=(x:number,z:number)=>z>=-2720&&x<=2720?0:Math.max(smoothstep(-2720,-2790,z),smoothstep(2720,2790,x))*(z<-2801||x>2817?1:Math.max(...legs.map(leg=>smoothstep(320,260,beside(leg,x,z)))))
// The strips' ground with the legs' own roads graded into it, and how far it is theirs there.
function alongLegs(x:number,z:number){
  // The legs' surveys agree but for the spacing of their posts, so one eases into the next.
  let h=0,sum=0
  for(const leg of legs){
    const u=leg.turned?z:x,past=Math.max(leg.from-u,u-leg.to)
    if(past>400&&sum)continue
    const v=(leg.turned?x:z)-across(leg,u),out=Math.max(past,Math.abs(v)-HALF)
    if(out>400&&sum)continue
    const w=out<0?Math.min(1,-out/40)+1e-6:1e-9/(1+out*out)
    h+=w*survey(leg,u,v);sum+=w
  }
  h=h/sum+detail(x,z)
  for(const {level,depth,beach} of waters){
    const d=depth(x,z)
    if(beach&&d>-8){
      const off=fromBeach(x,z)
      h=d>0?level-sounding(off):Math.max(h,level-.6+smoothstep(-8,-3.5,d)*(.6+(z<11500?2.4:1.1)*smoothstep(3,14,off)))
      continue
    }
    // The shore stands clear of the water and slopes on down under it.
    if(d>-4)h=d>0?Math.min(h,level+.3-.6*Math.min(d,3)):Math.max(h,level-.5+.8*smoothstep(-4,-1,d))
  }
  let held=0
  for(const leg of legs){
    const u=leg.turned?z:x,[a,b]=leg.run
    if(u<a-18||u>b+18)continue
    const v=(leg.turned?x:z)-across(leg,u,leg.way)
    if(Math.abs(v)>90)continue
    const slope=across(leg,u+2,leg.way)-across(leg,u-2,leg.way),d=Math.hypot(v/Math.hypot(1,slope/4),Math.max(0,a-u,u-b))
    let graded=smoothstep(9,5.5,d)
    // An embankment ends at a bridge, level up to its deck and rounded beside it.
    if(graded)for(const {x:cx,z:cz,ux,uz,half} of spans)if(Math.abs(x-cx)+Math.abs(z-cz)<2*half+60){
      const along=Math.abs((x-cx)*ux+(z-cz)*uz)-half+1
      if(along<25)graded*=smoothstep(0,1+Math.max(0,d-5)*1.2,along)
    }
    h+=(level(leg,clamp(u,a,b))-h)*graded
    if(graded>held)held=graded
  }
  return [h,held]
}

// The other roads out there, in stretches that end short of the legs' roads, with a point every 2 m. Their levels are
// worked out when someone first asks, since most are far away.
// A lane's points are all in `track`, x and z by turns, from its `from` to its `to`, and `laneOf` says whose each is.
type Lane={from:number,to:number,edge:number,heights?:Float64Array}
const FADE=3,lanes:Lane[]=[],near=grid(16),track:number[]=[],laneOf:number[]=[]
for(const {coords,profile:{half,shoulder}} of lines){
  const edge=half+shoulder+1,reach=edge+FADE
  let from=laneOf.length,l=0
  const end=()=>{
    const to=track.length/2
    if(to-from>3){
      for(let i=from;i<to;i++){laneOf.push(lanes.length);near.add(i,track[2*i]-reach,track[2*i+1]-reach,track[2*i]+reach,track[2*i+1]+reach)}
      lanes.push({from,to,edge})
    }else track.length=2*from
    from=laneOf.length
  }
  for(let i=1;i<coords.length;i++){
    const [x0,z0]=coords[i-1],[x1,z1]=coords[i],d=Math.hypot(x1-x0,z1-z0)
    for(;l<=d;l+=2){
      const x=x0+(x1-x0)*l/d,z=z0+(z1-z0)*l/d
      if(x<2700&&z>-2700||legs.some(leg=>onRoad(leg,x,z,3)))end()
      else track.push(x,z)
    }
    l-=d
  }
  end()
}
function levels({from,to}:Lane){
  const ground=Array.from({length:to-from},(_,i)=>alongLegs(track[2*(from+i)],track[2*(from+i)+1])),ys=ground.map(g=>g[0]),weights=ground.map(g=>g[1]>.97?1e4:1),even=smooth(ys,weights,600)
  // Where a brook runs through in a culvert, the survey dips.
  return smooth(ys,weights.map((w,i)=>ys[i]<even[i]-.3?1e-3:w),600)
}
/** The strips' ground with the roads graded into it: level across the carriageway, and beside it as surveyed. */
export function stripAltitude(x:number,z:number){
  const [h,held]=alongLegs(x,z),end=held<1?near.at(x,z):0
  if(!end)return h
  let sum=0,all=0,graded=0
  for(let k=near.next(0,end);k;k=near.next(k,end)){
    const i=near.id(k),lane=lanes[laneOf[i]],d2=(x-track[2*i])**2+(z-track[2*i+1])**2
    if(d2>(lane.edge+FADE)**2)continue
    const w=Math.exp(-d2/8)+1e-9
    all+=w;sum+=w*(lane.heights??=levels(lane))[i-lane.from];graded=Math.max(graded,smoothstep(lane.edge+FADE,lane.edge,Math.sqrt(d2)))
  }
  return all?h+(sum/all-h)*graded*(1-held):h
}

// The trees around the farmhouse by the end of the road, from the orthophoto and the street: [x, z, height, kind].
const farmTrees:[x:number,z:number,h:number,kind:TreeKind][]=[
  // the grove between the green house and the road, spruces on its edge
  [10243.6,8498,12,'spruce'],[10244.4,8503.5,13.5,'spruce'],[10243.2,8509,11,'spruce'],[10244.2,8514,12.5,'spruce'],[10241.5,8517.5,14,'pine'],[10243.5,8520.5,9,'spruce'],
  [10240.6,8523.5,15.5,'pine'],[10243.4,8526,14.5,'pine'],[10238.8,8527.4,13.5,'birch'],[10241.8,8530.2,15,'pine'],[10237.4,8520.6,13,'birch'],[10236.2,8514.5,14,'pine'],[10238.4,8508,13,'birch'],[10236.6,8502,14.5,'pine'],
  [10239.6,8534,14.5,'pine'],[10243,8534.6,11,'birch'],[10241.2,8538.4,4.5,'spruce'],[10243.6,8541.6,6.5,'spruce'],[10242,8543.4,8,'birch'],
  // two rows of spruces beside the old house
  [10243.2,8556.5,8.5,'spruce'],[10243.6,8559.6,9.5,'spruce'],[10243.4,8562.7,9,'spruce'],[10243.7,8565.8,10,'spruce'],[10243.3,8568.8,11,'spruce'],
  [10237.6,8557.5,8,'spruce'],[10238,8561.5,9,'spruce'],[10237.6,8565.4,8.5,'spruce'],[10238.2,8568.8,9.5,'spruce'],
  // south of the drive
  [10235.4,8577.6,13,'spruce'],[10239,8579,12,'spruce'],[10242.6,8580.6,10,'birch'],[10216.6,8577.6,13,'spruce'],[10220.4,8578.8,14,'pine'],[10223.6,8579.4,12,'spruce'],[10211.4,8581.4,11,'birch'],
]
// Where only those stand.
const onFarm=(x:number,z:number)=>x>10172&&x<10250&&z>8495&&z<8583
// In the town or the water.
const outside=(x:number,z:number)=>x<EDGE&&z>-2801||waters.some(w=>w.depth(x,z)>-2)
const heights=[0,2.2,4.2,7,10,13,16.2,19.5],mixes:TreeKind[][]=[['pine','pine','pine','spruce','birch'],['spruce','spruce','spruce','pine','birch'],['birch','birch','birch','spruce','leafy'],['spruce','pine','birch']]
const hash=(a:number,b:number)=>{const s=Math.sin(a*127.1+b*311.7)*43758.5453;return s-Math.floor(s)}
/** The strips' woods. Its survey says how tall, thick and mixed they are in each 10 m square within 220 m of the road; the trees in it are invented, fewer the farther off they stand, but for Kuurnantie's, among which its lanes and the island's track go. */
export function stripTrees(){
  const out:Tree[]=farmTrees.map(([x,z,h,kind])=>({x,z,h,r:h*(kind==='spruce'?.2:.23),kind}))
  for(const [n,leg] of legs.entries())for(let j=0;j<leg.woods.length/44;j++)for(let i=0;i<44;i++){
    const code=leg.woods.charCodeAt(j*44+i)-40
    if(code<0)continue
    const tall=heights[1+(code>>3)],thick=code&1,kinds=mixes[code>>1&3],aside=across(leg,leg.from+j*10+5)-across(leg,leg.from+j*10+5,leg.way),off=Math.min(leg.way===leg.line?999:60,Math.abs((i-21.5)*10+aside))
    const count=(off<35?3.4:off<65?1.9:off<110?.9:.45)*(thick?1:.45)*(tall<3?.7:1)
    for(let k=0;k<count;k++){
      const seed=j*44+i+n*1e5+k*.37,r=(m:number)=>hash(seed,m)
      if(r(1)>count-k)continue
      const u=leg.from+(j+r(2))*10,v=(i-22+r(3))*10
      // The verges are kept clear.
      if(Math.abs(v+aside)<9.5+r(4)*3)continue
      const [x,z]=spot(leg,u,v),h=tall*(.75+.45*r(5)),kind=h<2.4?'bush':kinds[Math.floor(r(6)*kinds.length)]
      if(outside(x,z)||onFarm(x,z)||legs.some(other=>other!==leg&&onRoad(other,x,z)))continue
      out.push({x,z,h,r:h*(.2+.06*r(7)),kind})
    }
  }
  // A belt of tall ones all round, just past where one can go, hides the edge of the land.
  const belt=(leg:Leg,u:number,v:number)=>{
    const [x,z]=spot(leg,u,v),r=(m:number)=>hash(u+v*3.1,m)
    if(onStrip(x,z,-8)||outside(x,z))return
    const h=11+r(1)*7,kind=mixes[0][Math.floor(r(2)*4)]
    out.push({x,z,h,r:h*(.2+.06*r(3)),kind})
  }
  // It is closer by Kuurnantie, whose lanes run right up to it.
  for(const leg of legs)for(let u=leg.from,i=0;u<leg.to;u+=leg.way===leg.line?4.5:2,i++)for(const side of [-1,1])belt(leg,u+hash(i,side)*4,side*(OPEN+10+hash(side,i)*45))
  for(const leg of legs)for(const end of [leg.from,leg.to-34])for(let v=-OPEN;v<OPEN;v+=3.5)if(Math.abs(v)>9)belt(leg,end+hash(v,end)*32,v)
  return out
}
