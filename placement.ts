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
import {farmSolids,tractorSolid} from './farm.js'
import {kmarketBackSolids} from './kmarketBack.js'
import {mastSolid} from './mast.js'
import {graveSolids,placeGraves} from './graves.js'
import {hedgeSolids} from './nature.js'
import {paljuSolids} from './palju.js'
import {parkCars} from './scenery.js'
import {parkingLampSolids} from './sports.js'
import {railwaySolids} from './railway.js'
import {fishermanSolids} from './river.js'
import {cover,inside,movableObstacle,obstacle,winterObstacle} from './surfaces.js'
import {placeLamps,placeRails} from './townProps.js'
import {loadTrees} from './trees.js'
import {EDGE,stripTrees} from './kivalontie.js'
import {placeYardProps} from './yards.js'

// The strip along Kivalontie begins inside the town's ground, whose trees know nothing of its road.
export const trees=[...loadTrees().filter(({x,z})=>x<2690||cover(x,z)!=='road'),...stripTrees().filter(({x})=>x>EDGE)]
// Trunks block; bushes stay drivable.
for(const {x,z,kind} of trees)if(kind!=='bush'&&inside(x,z))obstacle(x,z,.46,.46)
for(const solid of [...hedgeSolids,...churchSolids])obstacle(...solid)

export const streetLamps=placeLamps()
for(const {foot} of streetLamps)obstacle(foot.x,foot.z,.21,.21)
export const guardRails=placeRails()
export const bays=parkCars(nearest)

for(const {solid} of guardRails)if(solid)obstacle(...solid)
for(const solid of [...kmarketBackSolids,mastSolid,...crossingSolids,...railwaySolids,...farmSolids])obstacle(...solid)
for(const {car} of bays)if(car)obstacle(...car.solid)
for(const solid of [...parkingLampSolids,...paljuSolids,...fishermanSolids])obstacle(...solid)

// Takes the farm's tractor out of the way while the player has it.
export const standTractor=movableObstacle(...tractorSolid)
standTractor(true)

export const graves=placeGraves()
for(const solid of graveSolids(graves))obstacle(...solid)

export const yardProps=placeYardProps()
for(const {solid,winter} of yardProps)if(solid)winter?winterObstacle(...solid):obstacle(...solid,true)
