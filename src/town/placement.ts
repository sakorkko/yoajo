// Everything that stands in the town besides what surfaces.ts reads off the map: where it is, and what of it is solid.
// Importing this completes the collision world, without a scene, a texture or a model; main.ts hands the lists to the
// drawing code. Import it in every test that drives or walks through town.
//
// The order counts: all keep clear of the houses' porches, the lamps keep clear of the trees, the rails of the lamps and the yard clutter of all the rest.
// Each batch of obstacles makes surfaces.ts read its raster back on the next query, so queries and batches alternate
// as rarely as they can. It takes seconds, so it breathes now and then for the bar's sake.
import {outworks,walks} from './buildings.js'
import {churchSolids} from './churches.js'
import {planted,woodOf} from '../map/collide.js'
import {crossingSolids} from '../map/crossings.js'
import {nearest} from '../rides/driving.js'
import {farmCars,farmSolids,farmTrees,inYard,lynxAt,tractorAt} from './farm.js'
import {lock} from '../rides/garage.js'
import {kmarketBackSolids} from './kmarketBack.js'
import {inBelts,islandCar,kuurnaSolids,kuurnaTrees} from './kuurna.js'
import {mastSolid} from './mast.js'
import {barn,discoSolids} from '../secrets/disco.js'
import {graveSolids,placeGraves,walks as graveWalks} from './graves.js'
import {hedgeSolids} from '../nature/hedges.js'
import {campSolids,camps,crowds,middleOf} from '../secrets/laavut.js'
import {landmarks,modelAt} from './landmarks.js'
import {paljuSled,paljuSolids} from './palju.js'
import {parked,type Spot} from '../rides/parked.js'
import {parkCars} from './scenery.js'
import {parkingLampSolids} from './sports.js'
import {onRailway,railwaySolids} from '../map/railway.js'
import {groom,onPiste} from '../map/pistes.js'
import {breathe} from '../page/pace.js'
import {duckAt,duckSolid,fishermanSolids,seat} from '../secrets/river.js'
import {inQuarry,quarrySolids,quarryTrees} from '../map/quarry.js'
import {onPlot,plotCars,plotTrees,plotWalks} from './seitasaari.js'
import {shovelled} from '../snow/snowpack.js'
import {at,outlines} from '../map/sideroads.js'
import {cover,inside,obstacle,onWay,winterObstacle} from '../map/surfaces.js'
import {placeLamps,placeMailboxes,placePower,placeRails,shelterSolids,styles,underPowerLine} from './townProps.js'
import town from '../map/town.js'
import {crossingPosts} from '../traffic/train.js'
import {addTrailer,trailers} from '../rides/trailers.js'
import {loadTrees,type Tree} from '../nature/trees.js'
import {speedCameraSolids} from '../traffic/speedCameras.js'
import {policeVan,vanSolid} from '../traffic/policeVan.js'
import {stripTrees} from '../map/strips.js'
import {placeYardProps} from './yards.js'

for(const building of town.buildings){
  for(const solid of outworks(building))obstacle(...solid)
  await breathe()
}
// A tree by the railway keeps its branches off the trains.
const overTrack=({x,z,r}:{x:number,z:number,r:number})=>[[0,0],[.7,.7],[.7,-.7],[-.7,.7],[-.7,-.7]].some(([a,b])=>onRailway(x+a*r,z+b*r))
// The strips begin inside the town's ground, whose trees know nothing of their roads, and their own know nothing of the yards.
// Past where one can go all counts as solid, and the trees there hide the edge of the land.
/** main.ts empties it once all is drawn that comes from it. */
export const trees:Tree[]=[]
// No trunk stands on a road, nor so near a forest track that a car would graze it.
const onRoad=(x:number,z:number)=>[[0,0],[.7,0],[-.7,0],[0,.7],[0,-.7]].some(([a,b])=>onWay(x+a,z+b))
for(const tree of [...loadTrees().filter(({x,z})=>!onPlot(x,z)),...plotTrees,...stripTrees().filter(({x,z})=>!inYard(x,z)&&!inBelts(x,z)&&!inQuarry(x,z)),...quarryTrees(),...farmTrees,...kuurnaTrees()]){
  const {x,z,h}=tree
  if((h<3||!underPowerLine(x,z))&&!onPiste(x,z)&&!(inside(x,z,-35)&&onRoad(x,z))&&(!inside(x,z)||cover(x,z)!=='solid')&&!overTrack(tree)&&!crowds(x,z,tree.r))trees.push(tree)
  await breathe()
}
// Trunks block; bushes stay drivable.
{
  const woods=new Map<number,Tree[]>()
  for(const tree of trees)if(tree.kind!=='bush'&&inside(tree.x,tree.z)){
    const key=woodOf(tree.x,tree.z),list=woods.get(key)
    if(list)list.push(tree);else woods.set(key,[tree])
  }
  // A place and a height for each, as the trees themselves go once they are drawn.
  for(const wood of woods.values()){
    const trunks=Float64Array.from(wood.flatMap(({x,z,h})=>[x,z,h]))
    planted(wood[0].x,wood[0].z,()=>{for(let i=0;i<trunks.length;i+=3)obstacle(trunks[i],trunks[i+1],.46,.46,trunks[i+2])})
  }
}
for(const solid of [...hedgeSolids,...churchSolids])obstacle(...solid)

await breathe()
export const streetLamps=placeLamps()
await breathe()
for(const {foot,style} of streetLamps)obstacle(foot.x,foot.z,.21,.21,styles[style].top)
await breathe()
export const guardRails=placeRails()
await breathe()
export const power=placePower(),mailboxes=placeMailboxes()
for(const {foot,yaw,kv} of power)for(const o of kv>100?[-4,4]:[0])obstacle(foot.x+Math.cos(yaw)*o,foot.z-Math.sin(yaw)*o,.4,.4,kv>100?21:9.6)
for(const {solid} of mailboxes)obstacle(...solid)
await breathe()
export const bays=[...parkCars(nearest),islandCar,...plotCars]

await breathe()
for(const {solid} of guardRails)if(solid)obstacle(...solid)
for(const solid of [...kmarketBackSolids,mastSolid,...crossingSolids,...railwaySolids,...crossingPosts,...farmSolids,...kuurnaSolids,...quarrySolids,...campSolids])obstacle(...solid)
for(const solid of [...parkingLampSolids,...paljuSolids,...fishermanSolids,duckSolid,...discoSolids,...speedCameraSolids,vanSolid(policeVan),...shelterSolids])obstacle(...solid)

await breathe()
/** Every vehicle that stands in the town for the player to take. */
export const vehicles=[...bays.flatMap(({car})=>car??[]),...farmCars,paljuSled].map(found)
export const tractor=found(tractorAt)
/** Out in the world until the player finds it. */
export const lynx=lock('lynx')?found(lynxAt):parked('lynx')
function found(spot:Spot){
  const p=parked(spot.name,spot)
  p.putBack()
  return p
}

await breathe()
export const graves=placeGraves()
for(const solid of graveSolids(graves))obstacle(...solid)

await breathe()
// From the doors to the streets, for the snow and against clutter.
const ways=town.buildings.flatMap(building=>[...walks(building)])
export const yardProps=await placeYardProps(ways)
await breathe()
for(const {solid,winter,model} of yardProps)if(solid&&model!=='trailer')winter?winterObstacle(...solid):obstacle(...solid)
vehicles.push(tractor,...yardProps.flatMap(({sled})=>sled?found(sled):[]))

// The trailers that one can hook up, by the middle of their axles, which in models/trailer.sculta is .33 m behind the origin.
for(const {model,matrix:{elements:e}} of yardProps)if(model==='trailer'){const yaw=Math.atan2(e[8],e[10]);addTrailer('plain',{x:e[12]+.33*Math.sin(yaw),z:e[14]+.33*Math.cos(yaw),angle:-yaw})}
// Firewood and a snowmobile at car parks, a boat by the harbour, and at the farms on Kaasilantie and by Varejoki one for the tractor.
for(const [name,x,z,angle] of [['wood',1208.5,-601.5,0],['boat',1084.5,-216,1.18],['sled',1364,168.5,-1.57],['farm',2005.4,-1967.8,0],['farm',-1017.25,-4487.65,-.15]] as const)addTrailer(name,{x,z,angle})

await breathe()
// People keep the snow off what they use: vehicles, the graves with a candle, what stands by the houses, and the ways to doors.
shovelled.push([barn.x,barn.z,4.6],[seat.x,seat.z,3.5],[duckAt.x,duckAt.z,3.5])
for(const {pos:{x,z}} of [...vehicles,...lynx.spot?[lynx]:[]])shovelled.push([x,z,2.4])
for(const {pos:{x,z},angle,pole} of trailers)shovelled.push([x,z,2,x+pole*Math.sin(angle),z-pole*Math.cos(angle)])
// The cars in the farms' yards can also get out of them.
for(const {x,z} of [...farmCars,tractorAt]){const road=nearest(x,z);shovelled.push([x,z,1.8,road.x,road.z])}
// Round a campfire the snow is trodden down, and so is the way in.
for(const camp of camps){
  const [x,z]=middleOf(camp)
  shovelled.push([x,z,4.4])
  if(camp.way)shovelled.push([x,z,.9,...camp.way])
}
for(const {x,z,lantern} of graves)if(lantern)shovelled.push([x,z,.8])
for(const {matrix:{elements:e}} of yardProps)shovelled.push([e[12],e[14],1.3])
for(const {foot} of mailboxes)shovelled.push([foot.x,foot.z,1.8])
for(const [x,z,w,d] of [...paljuSolids,...churchSolids,...shelterSolids,...speedCameraSolids,vanSolid(policeVan)])shovelled.push([x,z,Math.max(w,d)/2+1])
for(const line of graveWalks)line.slice(1).forEach(([u,w],i)=>shovelled.push([line[i][0],line[i][1],1,u,w]))
shovelled.push(...ways,...plotWalks)
groom()
// What no plough clears is driven, trodden or groomed: a track has two ruts in its snow.
for(const {line:{profile:{half,snow,surface,rank}},rows} of outlines)if(snow!==undefined)for(let i=0;i+1<rows.length;i+=3){
  const [a,b]=[rows[i],rows[Math.min(i+3,rows.length-1)]]
  shovelled.push([a.x,a.z,half,b.x,b.z,snow,surface==='chips'||rank>1])
  if(rank===2.5)for(const o of [-.78,.78])shovelled.push([...at(a,o),.32,...at(b,o),snow*.4,true])
}
for(const building of town.buildings){
  const [,name,[[x,z],[u,v]]]=building,model=modelAt.get(name),l=Math.hypot(u-x,v-z),sin=(x-u)/l,cos=(z-v)/l
  if(!model)continue
  const {lights=[],solids=[]}=landmarks[model],near=(a:number,b:number,r:number)=>shovelled.push([x+a*cos-b*sin,z-a*sin-b*cos,r])
  for(const {at:[a,b,c]} of lights)if(c<5)near(a,b,2)
  // Pumps, bins, steps and boards, but neither posts nor what is as big as a house.
  for(const [a,b,w,d] of solids)if(Math.max(w,d)>.5&&Math.max(w,d)<8)near(a,b,Math.max(w,d)/2+.8)
}
