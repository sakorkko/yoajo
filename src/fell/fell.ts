// Pallastunturi, the second place one can go to: 5.12 km square, in winter only. Its land is real: NLS Finland's elevation models of 2 m near
// by and of 10 m to the horizon, and the forest inventory's tree cover, all in public/fell.bin (see public/credits.txt), which loads when
// one goes there. In the game x = E - 370000 and z = 7572460 - N in ETRS-TM35FIN, and y is 400 m less than the real height.

import {CELL,EDGE,NEAR,PACKED,PLOUGHED,RIM,fell,type Land} from './fellData.js'
export * from './fellData.js'

let land:Land|undefined,loading:Promise<Land>|undefined
/** Loads the fell's data, which takes a second or so and none of it on the page's thread. Until then the fell is closed. */
export const loadFell=()=>loading??=import('./fellPlaces.js').then(({fellPlay:play,fellTracks,fellPistes,fellYardsTrodden})=>new Promise<Land>((resolve,reject)=>{
  const worker=new Worker(new URL('./fellWorker.ts',import.meta.url),{type:'module'})
  worker.onmessage=({data}:MessageEvent<Omit<Land,'play'>>)=>{worker.terminate();resolve(land={...data,play})}
  worker.onerror=error=>{worker.terminate();reject(error)}
  worker.postMessage({base:location.pathname.replace(/[^/]*$/,''),tracks:fellTracks,pistes:fellPistes,yards:fellYardsTrodden})
})).catch(error=>{loading=undefined;throw error})
/** Whether a place is on the fell, `edge` metres or more from where it ends. */
export const onFell=(x:number,z:number,edge=0)=>x>=fell.x+edge&&x<fell.x+fell.w-edge&&z>=fell.z+edge&&z<fell.z+fell.h-edge
/** Whether a map shows the fell and not the town, by how far south its middle is. */
export const upland=(z:number)=>z>14000
/** Places one knows by name, for the map and the sign under the radar. */
export const fellNames=[['Taivaskero',7260,18340.6],['Laukukero',6363.2,19499.3],['Palkaskero',8922.4,20781.6],['Pyhäkero',8045.7,18845.5],['Orotuskero',5732.5,17800.6],['Pallaskero',9209.2,22408.8],['Vatikuru',7271.8,20173.8],['Pallastunturi',7480,21530],['Pallaskota',8171,21989],['Porokämppä',7446,20571],['Romanssikahvila',7233,20086]] as const
/** Whether its data has loaded. */
export const fellReady=()=>!!land
const ramp=(x:number,a:number,b:number)=>{const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t)}
// The land as it was surveyed.
function surveyed(x:number,z:number){
  const {near}=land!,u=(x-fell.x)/CELL+RIM,v=(z-fell.z)/CELL+RIM,i=Math.min(NEAR-3,Math.max(1,Math.floor(u))),j=Math.min(NEAR-3,Math.max(1,Math.floor(v)))
  const s=u-i,t=v-j,s1=1-s,t1=1-t,a=s1*s1*s1/6,d=s*s*s/6,b=2/3-s*s*(2-s)/2,c=1-a-b-d
  const row=(k:number)=>near[k-1]*a+near[k]*b+near[k+1]*c+near[k+2]*d,k=j*NEAR+i
  const e=t1*t1*t1/6,h=t*t*t/6,f=2/3-t*t*(2-t)/2
  return row(k-NEAR)*e+row(k)*f+row(k+NEAR)*(1-e-f-h)+row(k+2*NEAR)*h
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
const cell=(from:ArrayLike<number>,x:number,z:number)=>{
  const u=Math.min(EDGE-1.001,Math.max(0,((x-fell.x)/CELL+RIM)/4)),v=Math.min(EDGE-1.001,Math.max(0,((z-fell.z)/CELL+RIM)/4)),i=Math.floor(u),j=Math.floor(v),k=j*EDGE+i
  return (from[k]*(1-u+i)+from[k+1]*(u-i))*(1-v+j)+(from[k+EDGE]*(1-u+i)+from[k+EDGE+1]*(u-i))*(v-j)
}
/** How bare the wind blows a place on the fell: 0 in the woods and hollows, 1 on the tops, where the snow is thin and hard. */
export const fellWind=(x:number,z:number)=>land?cell(land.wind,x,z):0
/** How much of the ground trees cover there, 0 to 1, by the forest inventory. */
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
/** How deep the snow lies there, in metres: over a metre in the woods and hollows, a thin crust on the windy tops and where it is groomed or trodden, and none where the wind sweeps the tops clean, on steep rock and on ploughed ground. fellLand.ts draws the same. */
export function fellSnow(x:number,z:number){
  const steep=Math.hypot(surveyed(x+2,z)-surveyed(x-2,z),surveyed(x,z+2)-surveyed(x,z-2))/4,loose=ramp(fellPacked(x,z),0,3)
  return (Math.max(0,1.2-1.3*fellWind(x,z))*loose+.15*(1-loose))*(1-ramp(steep,.65,1.1))*ramp(fellRoad(x,z),0,1.6)
}
