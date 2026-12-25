import type {Solid} from '../map/collide.js'
import type {Bay} from './scenery.js'
import type {Tree,TreeKind} from '../nature/trees.js'

// What stands loose round the yard at the end of Kuurnantie, on its beach and on the island; the buildings are in landmarks.ts.
// The tables, the boats and the car are where the orthophoto shows something of their size. The culvert under the
// bank that carries the track to the island is a guess: the photo and the survey show the bank between the two waters.
type Prop={prop:'picnic-table'|'rowing-boat'|'culvert',x:number,z:number,yaw:number,y?:number}
const WATER=28.17
export const kuurnaProps:Prop[]=[
  {prop:'picnic-table',x:8559.9,z:-6532.5,yaw:.5},
  {prop:'picnic-table',x:8594.5,z:-6529.7,yaw:-1.4},
  {prop:'rowing-boat',x:8529.5,z:-6429.4,yaw:1.05},
  {prop:'rowing-boat',x:8635.6,z:-6418,yaw:-.71,y:WATER-.12},
  {prop:'culvert',x:8622.4,z:-6499.3,yaw:Math.PI,y:WATER},
  {prop:'culvert',x:8622.4,z:-6476.7,yaw:0,y:WATER},
]
const sizes={'picnic-table':[1.8,1.6,.76],'rowing-boat':[1.5,4.6,.53]}
export const kuurnaSolids=kuurnaProps.flatMap(({prop,x,z,yaw}):Solid[]=>prop==='culvert'?[]:[[x,z,sizes[prop][0],sizes[prop][1],sizes[prop][2],-yaw]])
/** The dark car beside the hut on the island. */
export const islandCar:Bay={x:8649,z:-6456.6,angle:2.4,section:100,unmarked:true,car:{name:'car-estate',x:8649,z:-6456.6,angle:2.4,scale:1,paint:0x22262c,drawn:[]}}

type Line=[x:number,z:number][]
const hash=(n:number)=>{const s=Math.sin(n*127.1)*43758.5453;return s-Math.floor(s)}
// Frays an outline, as grass eats into bare ground.
export const frayed=(line:Line)=>line.flatMap(([x,z],i):Line=>{
  const [u,w]=line[(i+1)%line.length],n=Math.ceil(Math.hypot(u-x,w-z)/.7)
  return Array.from({length:n},(_,k)=>[x+(u-x)*k/n+.5*hash(x+k)-.25,z+(w-z)*k/n+.5*hash(z+k)-.25])
})
/** Bare ground as the orthophoto has it: the beach's sand, and the worn grass round it, by the hut and on the path to the porch. */
export const beachSand=frayed([[8585,-6529],[8590,-6532],[8598,-6533.5],[8604,-6534],[8606,-6535],[8611,-6535],[8613,-6531],[8614.5,-6522],[8611,-6520.6],[8592,-6520.8],[8588,-6523]])
export const wornGround=([
  [[8584,-6528],[8585.5,-6538],[8589,-6540],[8597,-6538],[8602,-6534],[8590,-6531.5],[8590,-6521],[8591,-6516.5],[8583,-6519.5]],
  [[8551.5,-6530],[8554.5,-6538],[8559,-6538.3],[8570,-6531],[8569.5,-6523.5]],
  [[8570,-6531.6],[8577,-6529.6],[8584.5,-6528.8],[8584.5,-6527],[8577,-6527.6],[8570,-6529.6]],
  [[8559.6,-6481.8],[8561.2,-6483.2],[8567.6,-6478.4],[8566.4,-6476.9]],
] satisfies Line[]).map(frayed)
// The woods round the yard and the beach: lines through them, how far they reach to each side, and how close and tall the trees stand.
// Crowns and shadows in the orthophoto give the lines and the heights; the kinds are a guess.
const belts:{line:Line,wide:number,gap:number,tall:number}[]=[
  {line:[[8564,-6503],[8548,-6492],[8532,-6480],[8516,-6463],[8513,-6455]],wide:4,gap:2.1,tall:14},
  {line:[[8524,-6448],[8530,-6440],[8541,-6439]],wide:4,gap:2.4,tall:13},
  {line:[[8486,-6414],[8502,-6429],[8516,-6434],[8540,-6434]],wide:4,gap:2.4,tall:12},
  {line:[[8545,-6434],[8556,-6428],[8570,-6433],[8586,-6426]],wide:3.5,gap:2.6,tall:12},
  {line:[[8587,-6432],[8583,-6447],[8586,-6466],[8596,-6484],[8614,-6483.5]],wide:4,gap:2,tall:14},
  {line:[[8590,-6500.5],[8586,-6484],[8584,-6480]],wide:1.5,gap:4,tall:12},
  {line:[[8546,-6528.5],[8562,-6519.5],[8577,-6512.5],[8593,-6508],[8604,-6511]],wide:2,gap:2.2,tall:12},
  {line:[[8563,-6546],[8570,-6540],[8574,-6544]],wide:2,gap:2.5,tall:9},
  {line:[[8562,-6553],[8580,-6552],[8604,-6550]],wide:3,gap:2.2,tall:13},
  {line:[[8612,-6500],[8623,-6497],[8636,-6497]],wide:1.5,gap:3,tall:8},
  {line:[[8618,-6480],[8634,-6480]],wide:2,gap:3,tall:8},
]
const kinds:TreeKind[]=['birch','birch','spruce','birch','leafy','pine']
/** Where the belts replace the woods that strips.ts invents. */
export const inBelts=(x:number,z:number)=>x>8500&&x<8638&&z>-6556&&z<-6408
export const kuurnaTrees=():Tree[]=>belts.flatMap(({line,wide,gap,tall},n)=>line.slice(1).flatMap(([u,w],i)=>{
  const [x,z]=line[i],length=Math.hypot(u-x,w-z),dx=(u-x)/length,dz=(w-z)/length
  return Array.from({length:Math.floor(length/gap)},(_,k)=>{
    const seed=n*31+i*7+k*.37,s=(k+hash(seed+.1))*gap,o=(2*hash(seed+.2)-1)*wide,h=tall*(.7+.5*hash(seed+.3)),kind=kinds[Math.floor(hash(seed+.4)*kinds.length)]
    return {x:x+dx*s-dz*o,z:z+dz*s+dx*o,h,r:h*(kind==='spruce'?.2:.23),kind}
  })
}))
