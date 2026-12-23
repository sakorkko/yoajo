import data from './strips.json' with {type:'json'}
import {shoreOf} from './shore.js'
import type {Tree,TreeKind} from './trees.js'

// The land along the roads out of the town, in strips: 12 km east along Lehmikummuntie and then south along Kivalontie, and
// 9 km north-east along Nelostie to Loue. Each of the three legs is measured along its road: `u` metres east (south on the
// second) and `v` metres from the road to the south (east). So the road runs straight down the middle of all its data.
//
// NLS Finland Elevation model 10 m, sheets S4243, S4244, S4421, S4422 and T4311, and the Finnish Forest Centre's canopy height model
// and forest grid, CC BY 4.0; see public/credits.txt.
export const HALF=320
// How far from the road one can go, and where the town's own ground gives way to the strip.
const OPEN=240,WEST=2690,NORTH=-2690
export const EDGE=2805,TOP=-2795
/** The strip's legs: where each starts and ends along `u`, and the road's place across it, every metre from `from`-400. */
export const legs=data.legs.map(({from,to,base,road,land,first,woods})=>{
  const line=new Float64Array(to-from+900)
  for(let i=0,k=1;i<line.length;i++){
    const u=from-400+i
    while(k<base.length-1&&base[k][0]<u)k++
    const [a,b]=base[k-1],[c,d]=base[k]
    line[i]=b+(d-b)*Math.min(1,Math.max(0,(u-a)/(c-a)))
  }
  // A row across the strip every 10 m, with a post every 20 m; each letter is the step from the one before, .1 m, plus 80.
  const posts=2*HALF/20+1,ground=new Float32Array(first.length*posts)
  for(const [j,start] of first.entries())for(let i=0,h=start;i<posts;i++)ground[j*posts+i]=(h+=land.charCodeAt(j*posts+i)-80)/10
  return {from,to,line,road,ground,posts,woods}
})
type Leg=typeof legs[number]
// Where Lehmikummuntie runs into Kivalontie.
const corner:[x:number,z:number]=[11245.9,4815.1]
const [east,south,loue]=legs
const clamp=(n:number,low:number,high:number)=>n<low?low:n>high?high:n
const smoothstep=(a:number,b:number,x:number)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t)}
export function across({from,line}:Leg,u:number){
  const f=clamp(u-from+400,0,line.length-1.001),i=Math.floor(f)
  return line[i]+(line[i+1]-line[i])*(f-i)
}
/** Whether one can go there on the strip, `edge` metres or more from where its open land ends. */
export const onStrip=(x:number,z:number,edge=0)=>z<=NORTH&&x<loue.to-40-edge&&Math.abs(z-across(loue,x))<OPEN-edge||x>=WEST&&z>0&&(
  x<corner[0]+30&&Math.abs(z-across(east,x))<OPEN-edge||
  z>=south.from+40+edge&&z<south.to-40-edge&&Math.abs(x-across(south,z))<OPEN-edge)

function survey({from,ground,posts}:Leg,u:number,v:number){
  const f=clamp((u-from)/10,0,ground.length/posts-1.001),g=clamp((v+HALF)/20,0,posts-1.001),j=Math.floor(f),i=Math.floor(g),k=j*posts+i,s=f-j,t=g-i
  return (ground[k]*(1-t)+ground[k+1]*t)*(1-s)+(ground[k+posts]*(1-t)+ground[k+posts+1]*t)*s
}
function level({road:{from,heights}}:Leg,u:number){
  const f=clamp((u-from)/10,1,heights.length-2.001),i=Math.floor(f),t=f-i,[a,b,c,d]=heights.slice(i-1,i+3)
  return b+t*((c-a)/2+t*(a-2.5*b+2*c-d/2+t*(1.5*(b-c)+(d-a)/2)))
}
// How far the point is from a leg's road, which starts and ends at `a` and `b`.
function reach(leg:Leg,u:number,v:number,a:number,b:number){
  const slope=across(leg,u+2)-across(leg,u-2)
  return Math.hypot(v/Math.hypot(1,slope/4),Math.max(0,a-u,u-b))
}
/** The rivers and the pond by Nelostie: their outlines and how high above the datum the survey has their water. */
export const waters=data.water.map(({level,coords})=>({level,coords,depth:shoreOf(coords)}))
/** The ends of Nelostie's bridges over them. */
export const spans=data.bridges.map(([[x,z],[u,w]])=>{
  const length=Math.hypot(u-x,w-z)
  return {x:(x+u)/2,z:(z+w)/2,ux:(u-x)/length,uz:(w-z)/length,half:length/2}
})
function nelostie(x:number,z:number){
  const v=z-across(loue,x)
  let h=survey(loue,x,v)
  for(const {level,depth} of waters){
    const d=depth(x,z)
    // The shore stands clear of the water and slopes on down under it.
    if(d>-4)h=d>0?Math.min(h,level+.3-.6*Math.min(d,3)):Math.max(h,level-.5+.8*smoothstep(-4,-1,d))
  }
  const d=reach(loue,x,v,0,1e5)
  let graded=smoothstep(18,7,d)
  // An embankment ends at a bridge, level up to its deck and rounded beside it.
  if(graded)for(const {x:cx,z:cz,ux,uz,half} of spans){
    const along=Math.abs((x-cx)*ux+(z-cz)*uz)-half+1
    if(along<25)graded*=smoothstep(0,1+Math.max(0,d-5)*1.2,along)
  }
  return h+(level(loue,x)-h)*graded
}
/** How far the strips' ground has taken over from the town's, 0 to 1. The two overlap along the town's edges. */
export const handover=(x:number,z:number)=>z<0
  ?smoothstep(-2720,-2790,z)*(z<-2801?1:smoothstep(320,260,Math.abs(z-across(loue,x))))
  :smoothstep(2720,2790,x)*(x>2817?1:smoothstep(320,260,Math.abs(z-across(east,x))))
/** The strips' ground with the road graded into it: level across the carriageway and easing into the land beside it. */
export function stripAltitude(x:number,z:number){
  if(z<0)return nelostie(x,z)
  const second=x>=east.to,h=second?survey(south,z,x-across(south,z)):survey(east,x,z-across(east,x))
  const d=reach(east,x,z-across(east,x),0,corner[0]),e=second?reach(south,z,x-across(south,z),corner[1],1e5):99
  const low=d<18?h+(level(east,x)-h)*smoothstep(18,6,d):h
  return e<18?low+(level(south,z)-low)*smoothstep(18,6,e):low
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
const isWet=(x:number,z:number)=>waters.some(w=>w.depth(x,z)>-2)
const heights=[0,2.2,4.2,7,10,13,16.2,19.5],mixes:TreeKind[][]=[['pine','pine','pine','spruce','birch'],['spruce','spruce','spruce','pine','birch'],['birch','birch','birch','spruce','leafy'],['spruce','pine','birch']]
const hash=(a:number,b:number)=>{const s=Math.sin(a*127.1+b*311.7)*43758.5453;return s-Math.floor(s)}
/** The strips' woods. Its survey says how tall, thick and mixed they are in each 10 m square within 220 m of the road; the trees in it are invented, fewer the farther off they stand. */
export function stripTrees(){
  const out:Tree[]=farmTrees.map(([x,z,h,kind])=>({x,z,h,r:h*(kind==='spruce'?.2:.23),kind,near:true}))
  for(const [n,leg] of legs.entries())for(let j=0;j<leg.woods.length/44;j++)for(let i=0;i<44;i++){
    const code=leg.woods.charCodeAt(j*44+i)-40
    if(code<0)continue
    const tall=heights[1+(code>>3)],thick=code&1,kinds=mixes[code>>1&3],off=Math.abs(i-21.5)*10
    const count=(off<35?3.4:off<65?1.9:off<110?.9:.45)*(thick?1:.45)*(tall<3?.7:1)
    for(let k=0;k<count;k++){
      const seed=j*44+i+n*1e5+k*.37,r=(m:number)=>hash(seed,m)
      if(r(1)>count-k)continue
      const u=leg.from+(j+r(2))*10,v=(i-22+r(3))*10
      // The verges are kept clear.
      if(Math.abs(v)<9.5+r(4)*3)continue
      const b=across(leg,u),[x,z]=leg===south?[b+v,u]:[u,b+v],h=tall*(.75+.45*r(5)),kind=h<2.4?'bush':kinds[Math.floor(r(6)*kinds.length)]
      // On the second leg the first one's road and the rest of Kivalontie come in from the sides.
      if(leg===south&&(x<corner[0]&&Math.abs(z-across(east,x))<12||onFarm(x,z)))continue
      if(leg===loue?z>-2801||isWet(x,z):x<EDGE)continue
      out.push({x,z,h,r:h*(.2+.06*r(7)),kind,near:Math.abs(v)<24})
    }
  }
  // A belt of tall ones all round, just past where one can go, hides the edge of the land.
  const belt=(leg:Leg,u:number,v:number)=>{
    const b=across(leg,u),[x,z]=leg===south?[b+v,u]:[u,b+v],r=(m:number)=>hash(u+v*3.1,m)
    if(onStrip(x,z,-8)||(leg===loue?z>-2801||isWet(x,z):x<EDGE))return
    const h=11+r(1)*7,kind=mixes[0][Math.floor(r(2)*4)]
    out.push({x,z,h,r:h*(.2+.06*r(3)),kind,near:false})
  }
  for(const leg of legs)for(let u=leg.from,i=0;u<leg.to;u+=4.5,i++)for(const side of [-1,1])belt(leg,u+hash(i,side)*4,side*(OPEN+10+hash(side,i)*45))
  for(const [leg,end] of [[south,south.from],[south,south.to-34],[loue,loue.to-34]] as const)for(let v=-OPEN;v<OPEN;v+=3.5)if(Math.abs(v)>9)belt(leg,end+hash(v,end)*32,v)
  return out
}
