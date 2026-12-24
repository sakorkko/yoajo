// Everything that stands in the town besides what surfaces.ts reads off the map: where it is, and what of it is solid.
// Importing this completes the collision world, without a scene, a texture or a model; main.ts hands the lists to the
// drawing code. Import it in every test that drives or walks through town.
//
// The order counts: the lamps keep clear of the trees, the rails of the lamps and the yard clutter of all the rest.
// Each batch of obstacles makes surfaces.ts read its raster back on the next query, so queries and batches alternate
// as rarely as they can.
import {churchSolids} from './churches.js'
import {crossingSolids} from './crossings.js'
import {nearest} from './driving.js'
import {farmCars,farmSolids,farmTrees,inYard,tractorAt} from './farm.js'
import {kmarketBackSolids} from './kmarketBack.js'
import {inBelts,islandCar,kuurnaSolids,kuurnaTrees} from './kuurna.js'
import {mastSolid} from './mast.js'
import {graveSolids,placeGraves} from './graves.js'
import {hedgeSolids} from './hedges.js'
import {paljuSled,paljuSolids} from './palju.js'
import {parked,type Spot} from './parked.js'
import {parkCars} from './scenery.js'
import {parkingLampSolids} from './sports.js'
import {onRailway,railwaySolids} from './railway.js'
import {fishermanSolids} from './river.js'
import {shovelled} from './snowpack.js'
import {cover,inside,obstacle,winterObstacle} from './surfaces.js'
import {placeLamps,placeMailboxes,placePower,placeRails,shelterSolids,styles,underPowerLine} from './townProps.js'
import {crossingPosts} from './train.js'
import {loadTrees} from './trees.js'
import {speedCameraSolids} from './speedCameras.js'
import {policeVan,vanSolid} from './policeVan.js'
import {stripTrees} from './strips.js'
import {placeYardProps} from './yards.js'

// A tree by the railway keeps its branches off the trains.
const overTrack=({x,z,r}:{x:number,z:number,r:number})=>[[0,0],[.7,.7],[.7,-.7],[-.7,.7],[-.7,-.7]].some(([a,b])=>onRailway(x+a*r,z+b*r))
// The strips begin inside the town's ground, whose trees know nothing of their roads, and their own know nothing of the yards.
// Past where one can go all counts as solid, and the trees there hide the edge of the land.
export const trees=[...loadTrees(),...stripTrees().filter(({x,z})=>!inYard(x,z)&&!inBelts(x,z)),...farmTrees,...kuurnaTrees()].filter(tree=>{const {x,z,h}=tree;return (h<3||!underPowerLine(x,z))&&(!inside(x,z)||(x<2690&&z>-2690?cover(x,z)!=='solid':!['solid','road'].includes(cover(x,z))))&&!overTrack(tree)})
// Trunks block; bushes stay drivable.
for(const {x,z,h,kind} of trees)if(kind!=='bush'&&inside(x,z))obstacle(x,z,.46,.46,h)
for(const solid of [...hedgeSolids,...churchSolids])obstacle(...solid)

export const streetLamps=placeLamps()
for(const {foot,style} of streetLamps)obstacle(foot.x,foot.z,.21,.21,styles[style].top)
export const guardRails=placeRails()
export const power=placePower(),mailboxes=placeMailboxes()
for(const {foot,yaw,kv} of power)for(const o of kv>100?[-4,4]:[0])obstacle(foot.x+Math.cos(yaw)*o,foot.z-Math.sin(yaw)*o,.4,.4,kv>100?21:9.6)
for(const {solid} of mailboxes)obstacle(...solid)
export const bays=[...parkCars(nearest),islandCar]

for(const {solid} of guardRails)if(solid)obstacle(...solid)
for(const solid of [...kmarketBackSolids,mastSolid,...crossingSolids,...railwaySolids,...crossingPosts,...farmSolids,...kuurnaSolids])obstacle(...solid)
for(const solid of [...parkingLampSolids,...paljuSolids,...fishermanSolids,...speedCameraSolids,vanSolid(policeVan),...shelterSolids])obstacle(...solid)

/** Every vehicle that stands in the town for the player to take. */
export const vehicles=[...bays.flatMap(({car})=>car??[]),...farmCars,paljuSled].map(found)
export const tractor=found(tractorAt)
function found(spot:Spot){
  const p=parked(spot.name,spot)
  p.putBack()
  return p
}

export const graves=placeGraves()
for(const solid of graveSolids(graves))obstacle(...solid)

export const yardProps=placeYardProps()
for(const {solid,winter} of yardProps)if(solid)winter?winterObstacle(...solid):obstacle(...solid)
vehicles.push(tractor,...yardProps.flatMap(({sled})=>sled?found(sled):[]))

// People keep the snow off what they use: vehicles, the graves, and the doorsteps with what stands by them.
shovelled.push(...vehicles.map(({pos}):[number,number,number]=>[pos.x,pos.z,2.4]),...paljuSolids.map(([x,z]):[number,number,number]=>[x,z,2]),...graves.filter(({lantern})=>lantern).map(({x,z}):[number,number,number]=>[x,z,.8]),...yardProps.map(({matrix:{elements:e}}):[number,number,number]=>[e[12],e[14],1.3]))
