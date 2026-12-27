import data from './quarry.json' with {type:'json'}
import {altitude} from './elevation.js'
import {drop} from './levels.js'
import {fromBeach,quarry} from './strips.js'
import type {Solid} from './collide.js'
import type {Tree,TreeKind} from '../nature/trees.js'

// Tikanmonttu, the old quartzite quarry at the end of Tikantie, as plain data: its pond, the pier, and what stands and lies round it. Its water and its sides
// are part of the land in strips.ts, and quarryModel.ts draws the rock. The photographs of visitors show the rock, the pier, the lean-to (laavut.ts) and the benches;
// the hut is where OpenStreetMap has it, and where the toilet, the woodshed and the bin stand is a guess.
/** How high the water's surface is drawn, and the winter's ice: the land around it lies as much under the survey. */
export const WATERLINE=quarry.level-drop.land
export const onPond=(x:number,z:number)=>quarry.depth(x,z)>0
/** Where the quarry's own ground, trees and stones are. */
export const inQuarry=(x:number,z:number)=>x>11790&&x<12060&&z>11450&&z<11690

/** Where the pier leaves the beach, and which way it runs, as three.js turns it. */
export const pier={x:11911.2,z:11508.2,yaw:1.67}
const s=Math.sin(pier.yaw),c=Math.cos(pier.yaw),off=(a:number,b:number):[number,number]=>[pier.x+a*c-b*s,pier.z-a*s-b*c]
/** The top of its deck, on it. */
export function pierTop(x:number,z:number){
  const dx=x-pier.x,dz=z-pier.z,a=dx*c-dz*s,b=-dx*s-dz*c
  if(b>-1.1&&b<11.1&&Math.abs(a)<Math.min(1.35,Math.max(.75,.75+(b-8.1)*.55)))return WATERLINE+.3+.12*Math.min(1,Math.max(0,b+1)/4)
}
/** Its handrail, and its sides, which stop only whoever is down on the ice. */
export const pierRail=[off(-.72,3.35),off(-.72,7.9)],pierSides=[off(-.6,1),off(-.6,8.1),off(-1.2,9.3),off(-1.2,10.9),off(1.2,10.9),off(1.2,9.3),off(.6,8.1),off(.6,1)]

const hash=(a:number,b:number)=>{const s=Math.sin(a*127.1+b*311.7)*43758.5453;return s-Math.floor(s)}
/** The waterline every `gap` metres or so, with the way in over the water. */
export const shoreline=(gap:number)=>quarry.coords.flatMap(([x,z],i)=>{
  const [u,w]=quarry.coords[(i+1)%quarry.coords.length],l=Math.hypot(u-x,w-z),n=Math.max(1,Math.round(l/gap))
  let nx=(z-w)/l,nz=(u-x)/l
  if(quarry.depth((x+u)/2+nx*.3,(z+w)/2+nz*.3)<0){nx=-nx;nz=-nz}
  return l<.01?[]:Array.from({length:n},(_,k)=>({x:x+(u-x)*k/n,z:z+(w-z)*k/n,nx,nz}))
})
/** The rock face all round but for the beach, for whoever is down on the ice: those on the land above it pass over and fall. */
export const faces=(()=>{
  const line=shoreline(3)
  return line.flatMap((a,i)=>{
    const b=line[(i+1)%line.length],top=Math.min(...[a,b].map(({x,z,nx,nz})=>altitude(x-nx*1.5,z-nz*1.5)))-drop.land-.25
    return fromBeach(a.x,a.z)<5||fromBeach(b.x,b.z)<5||top<WATERLINE+.4?[]:[{line:[a,b].map(({x,z,nx,nz})=>[x+nx*.8,z+nz*.8]),top}]
  })
})()

type Prop={prop:'monttu-koppi'|'monttu-vessa'|'monttu-vaja'|'monttu-penkki'|'litter-bin',x:number,z:number,yaw:number}
export const quarryProps:Prop[]=[
  {prop:'monttu-koppi',x:11934.7,z:11505.4,yaw:1.5},
  {prop:'monttu-vessa',x:11941.5,z:11493.5,yaw:.9},
  {prop:'monttu-vaja',x:11932.4,z:11491.6,yaw:2.2},
  {prop:'litter-bin',x:11938.4,z:11513,yaw:.4},
  {prop:'monttu-penkki',x:11917,z:11499.6,yaw:.1},
  {prop:'monttu-penkki',x:11919.4,z:11493.4,yaw:-.1},
]
const sizes={'monttu-koppi':[2.9,2.5,2.4],'monttu-vessa':[1.3,1.5,2.2],'monttu-vaja':[3,1.3,2.1],'monttu-penkki':[2.9,.3,.45],'litter-bin':[.5,.5,.95]}

/** The flat-topped heaps of crushed quartzite beyond the yard, and other places as white, from the orthophoto. */
export const heaps:number[][][]=[[[12021.3,11536.7],[12028.0,11532.0],[12036.7,11534.0],[12036.0,11540.7],[12021.3,11543.3]],
  [[12023.3,11548.7],[12038.7,11545.3],[12047.3,11557.3],[12040.0,11556.7],[12024.0,11559.6]],
  [[12024.0,11563.3],[12039.3,11560.7],[12050.7,11562.0],[12042.0,11572.7],[12025.3,11572.7]],
  [[12029.3,11578.0],[12044.0,11576.0],[12053.3,11583.3],[12046.7,11585.3],[12030.0,11588.7]],
  [[12033.3,11593.3],[12044.0,11592.0],[12053.3,11596.0],[12052.0,11600.0],[12031.3,11603.3]],
  [[11987.3,11570.0],[12000.0,11566.7],[12014.7,11569.3],[12014.7,11575.3],[11988.0,11579.3]],
  [[11989.3,11583.3],[12004.0,11581.3],[12018.0,11582.7],[12020.0,11586.0],[12000.0,11596.0],[11989.3,11596.0]],
  [[11995.3,11601.3],[12005.3,11598.0],[12020.7,11598.7],[12020.7,11603.3],[11995.3,11607.3]],
  [[11970.7,11586.0],[11972.0,11583.3],[11984.0,11584.7],[11984.0,11594.0],[11970.7,11594.7]],
  [[11962.0,11601.3],[11978.0,11600.7],[11986.0,11610.0],[11962.7,11611.6]],
  [[11961.3,11618.7],[11972.0,11616.0],[11986.7,11617.3],[11985.3,11622.7],[11961.3,11628.0]],
  [[11996.7,11618.0],[12000.0,11614.7],[12010.7,11615.3],[12017.3,11622.7],[11996.0,11626.3]],
  [[11916.0,11608.7],[11924.0,11605.3],[11933.3,11608.0],[11946.7,11607.3],[11952.7,11611.3],[11944.0,11622.0],[11917.3,11624.0]],
  [[11918.7,11626.7],[11937.3,11625.3],[11945.3,11634.0],[11938.7,11639.3],[11918.7,11640.0]],
  [[11911.3,11646.0],[11918.7,11644.0],[11939.3,11652.0],[11930.7,11654.7],[11912.0,11655.3]],
  [[11910.7,11478.0],[11932.0,11476.0],[11934.0,11487.3],[11924.0,11495.3],[11912.0,11487.3]],
  [[11910.7,11595.3],[11933.3,11600.7],[11954.7,11603.3],[11952.7,11610.0],[11933.3,11604.7],[11920.0,11604.7]],
  [[11993.3,11534.0],[12000.7,11538.7],[11997.3,11542.0],[11981.3,11535.3]]]
/** Loose blocks of rock on the land, `r` metres to each side: the rubble north of the beach and the field of it in the west. */
export const boulders=([[11921,11481.5,12,6,56,.85],[11915.5,11492.5,5.5,4.5,26,.7],[11803,11508,14,22,95,.6],[11897,11524,5,4,9,1]] as const).flatMap(([x,z,wide,long,count,size],n)=>Array.from({length:count},(_,k)=>{
  const a=6.283*hash(k,n+1),d=Math.sqrt(hash(k,n+11))
  return {x:x+wide*d*Math.cos(a),z:z+long*d*Math.sin(a),r:size*(.35+.9*hash(k,n+21)**2),pale:n!==2}
})).filter(({x,z,r})=>quarry.depth(x,z)<-.5-r)

export const quarrySolids:Solid[]=[
  ...quarryProps.map(({prop,x,z,yaw}):Solid=>[x,z,...sizes[prop] as [number,number,number],-yaw]),
  ...boulders.filter(b=>b.r>.5).map(({x,z,r}):Solid=>[x,z,1.5*r,1.5*r,.8*r]),
]
const kinds:TreeKind[]=['birch','pine','birch','birch','spruce','pine','birch','pine','birch','spruce','birch','pine']
/** The trees there, each where the canopy model has a crown, a letter for a square of 2 m that says how tall. */
export const quarryTrees=():Tree[]=>[...[...data.crowns].flatMap((letter,n)=>{
  const x=11791+2*(n%135)+hash(n,1)-.5,z=11451+2*Math.floor(n/135)+hash(n,2)-.5,h=letter.charCodeAt(0)-48,kind=h<2.4?'bush':Math.hypot(x-11914,z-11514)<20?'birch':kinds[Math.floor(hash(n,3)*kinds.length)]
  // The way down to the beach is open.
  return letter===' '||Math.hypot(x-11921,1.7*(z-11506.5))<13?[]:[{x,z,h,r:h*(kind==='spruce'?.18:.2+.05*hash(n,4)),kind}]
}),
// Bushes grow out of the cracks along the edge of the rock.
...shoreline(3).flatMap(({x,z,nx,nz},n):Tree[]=>{
  const back=.25+.8*hash(n,8),h=.7+1.3*hash(n,7)
  return hash(n,6)<.5||fromBeach(x,z)<7?[]:[{x:x-nx*back,z:z-nz*back,h,r:.45*h,kind:'bush'}]
})]
