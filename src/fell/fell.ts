// Stabben in Gråtådalen, Beiarn in Norway, the second place one can go to: 5.12 km square, in winter only. Its land is real: Kartverket's laser
// models of the ground and of what stands on it, of 1 m near by and of 10 m to the horizon (see public/credits.txt). public/fell.bin has it, and
// public/fell-fine.bin what a computer adds to that, and they load when one goes there. In the game x = E - 474800 and z = 7434900 - N in
// EPSG:25833, and y is 400 m less than the real height.

import {CELL,CLIFF,EDGE,EVEN,PACKED,PLOUGHED,RIM,SHELTER,fell,spline,type Land} from './fellData.js'
import {phone} from '../page/phone.js'
export * from './fellData.js'

let land:Land|undefined,loading:Promise<Land>|undefined
/** Loads the fell's data, which takes a second or so and none of it on the page's thread. Until then the fell is closed. */
export const loadFell=()=>loading??=import('./fellPlaces.js').then(({fellPlay:play,fellTracks,fellPistes,fellYardsTrodden})=>new Promise<Land>((resolve,reject)=>{
  const worker=new Worker(new URL('./fellWorker.ts',import.meta.url),{type:'module'})
  worker.onmessage=({data}:MessageEvent<Omit<Land,'play'>>)=>{worker.terminate();resolve(land={...data,play})}
  worker.onerror=error=>{worker.terminate();reject(error)}
  worker.postMessage({fine:!phone,base:location.pathname.replace(/[^/]*$/,''),tracks:fellTracks,pistes:fellPistes,yards:fellYardsTrodden})
})).catch(error=>{loading=undefined;throw error})
/** Whether a place is on the fell, `edge` metres or more from where it ends. */
export const onFell=(x:number,z:number,edge=0)=>x>=fell.x+edge&&x<fell.x+fell.w-edge&&z>=fell.z+edge&&z<fell.z+fell.h-edge
/** Whether a map shows the fell and not the town, by how far south its middle is. */
export const upland=(z:number)=>z>14000
/** Places one knows by name, for the map and the sign under the radar. */
export const fellNames=[['Indre Stabben',6184,19800],['Stabben',7247,19435],['Snybrufjellet',7984,19828],['Svartokslia',8003,20537],['Leirdalen',9165,19670],['Gråtådalen',5760,21900],['Monsfjellet',9324,21611]] as const
/** Whether its data has loaded. */
export const fellReady=()=>!!land
const ramp=(x:number,a:number,b:number)=>{const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t)}
// The land as it was surveyed.
function surveyed(x:number,z:number){
  const {near,cell,side}=land!,u=(x-fell.x+CELL*RIM)/cell,v=(z-fell.z+CELL*RIM)/cell,i=Math.min(side-3,Math.max(1,Math.floor(u))),j=Math.min(side-3,Math.max(1,Math.floor(v)))
  const s=u-i,t=v-j,s1=1-s,t1=1-t,a=s1*s1*s1/6,d=s*s*s/6,b=2/3-s*s*(2-s)/2,c=1-a-b-d
  const row=(k:number)=>near[k-1]*a+near[k]*b+near[k+1]*c+near[k+2]*d,k=j*side+i
  const e=t1*t1*t1/6,h=t*t*t/6,f=2/3-t*t*(2-t)/2
  return row(k-side)*e+row(k)*f+row(k+side)*(1-e-f-h)+row(k+2*side)*h
}
/** What is shaped out of snow to play on, over the land: the kickers and the bowl of fellPlaces.ts. */
function shaped(x:number,z:number){
  let y=0
  for(const {kind,x:px,z:pz,angle,long,wide,high} of land!.play){
    const dx=x-px,dz=z-pz,d=Math.hypot(dx,dz)
    if(d>long+wide)continue
    if(kind==='bowl'){const t=2*d/wide;y+=high*(.25*ramp(t,.6,1)*(1-ramp(t,1,1.4))-Math.max(0,1-t*t)**2)}
    else{
      const u=dx*Math.cos(angle)+dz*Math.sin(angle),v=Math.abs(dz*Math.cos(angle)-dx*Math.sin(angle))
      y+=high*Math.min(1,Math.max(0,1+u/long))**1.7*(1-ramp(u,0,1))*(1-ramp(v,wide/2-.4,wide/2+1.6))
    }
  }
  return y
}
/** The bare ground's height on the fell, without its snow. fellLand.ts draws the same. */
export const fellHeight=(x:number,z:number)=>land?surveyed(x,z)+shaped(x,z):0
// Splines through the posts 16 m apart too, or one would see their squares where the wind bares the ground.
const cell=(from:ArrayLike<number>,x:number,z:number)=>{
  const u=Math.min(EDGE-2.001,Math.max(1,((x-fell.x)/CELL+RIM)/4)),v=Math.min(EDGE-2.001,Math.max(1,((z-fell.z)/CELL+RIM)/4)),i=Math.floor(u),j=Math.floor(v),[a,b,c,d]=spline(u-i)
  return spline(v-j).reduce((sum,w,n)=>{const k=(j+n-1)*EDGE+i;return sum+w*(from[k-1]*a+from[k]*b+from[k+1]*c+from[k+2]*d)},0)
}
/** How bare the wind blows a place on the fell: 0 in the woods and gullies, about .5 on the open walls and 1 on the tops, where the snow is thin and hard. */
export const fellWind=(x:number,z:number)=>land?cell(land.wind,x,z):0
/** How much of the ground trees cover there, 0 to 1, as the laser saw it. */
export const fellWoods=(x:number,z:number)=>land?cell(land.woods,x,z)*.04:0
/** How steep the ground is there: metres up for each metre along. */
export const fellSlope=(x:number,z:number)=>Math.hypot(fellHeight(x+2,z)-fellHeight(x-2,z),fellHeight(x,z+2)-fellHeight(x,z-2))/4

// How far a place is from the edge that a raster counts, whose posts are `step` metres apart.
function metres(from:Uint8Array|undefined,{x:west,z:north,w,h}:typeof PACKED,step:number,x:number,z:number){
  const u=(x-west)/step,v=(z-north)/step,i=Math.floor(u),j=Math.floor(v),k=j*w+i
  if(!from||i<0||j<0||i>=w-1||j>=h-1)return 8
  const d=(k:number)=>from[k]*(1-u+i)+from[k+1]*(u-i)
  return (d(k)*(1-v+j)+d(k+w)*(v-j)-128)/16
}
/** Metres from the edge of the ploughed ground, negative on it. It counts to 8 m. */
export const fellRoad=(x:number,z:number)=>metres(land?.roads,PLOUGHED,1,x,z)
/** The same for the groomed trails and pistes and the trodden yards. */
export const fellPacked=(x:number,z:number)=>metres(land?.packed,PACKED,2,x,z)
/** How deep the snow lies there, in metres: over two and a half in the woods and gullies, about one and a half on the open walls, also high up where the wind takes less of it than off the level tops, a crust on those and where it is groomed or trodden, and none on cliffs, from some 55 degrees on, and on ploughed ground. It evens out what is smaller than EVEN metres: up to four or five lie in a hollow or below a ledge, and less on a hump. fellLand.ts shows the same cliffs. */
export function fellSnow(x:number,z:number){
  const e=surveyed(x+EVEN,z),w=surveyed(x-EVEN,z),n=surveyed(x,z-EVEN),s=surveyed(x,z+EVEN),r=EVEN/2,steep=Math.hypot(e-w,s-n)/(2*EVEN),wind=fellWind(x,z)*(1-SHELTER[2]*ramp(steep,SHELTER[0],SHELTER[1])),packed=ramp(fellPacked(x,z),0,6)
  const lies=1-ramp(steep,...CLIFF),all=2.6-2.3*wind,hollow=(e+w+n+s+surveyed(x+r,z+r)+surveyed(x-r,z+r)+surveyed(x+r,z-r)+surveyed(x-r,z-r))/8-surveyed(x,z)
  return Math.max(0,(all+Math.min(2.5,Math.max(-.45*all,hollow))*(1-wind/2))*lies*packed+.15*(1-packed))*ramp(fellRoad(x,z),0,1.6)
}
