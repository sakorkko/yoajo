import type * as T from 'three/webgpu'
import type {Vehicle} from '../rides/driving.js'
import type {models as loaded} from '../render/models.js'
import type {Walker} from '../people/walking.js'
import {addCampers} from './campers.js'
import {addCampfires} from './campfires.js'
import {addDisco} from './disco.js'
import {addDuck} from './duck.js'
import {addFisherman} from './fisherman.js'
import {addGnomes} from './gnomes.js'
import {addMonster} from './monster.js'
import {hideSled} from '../rides/potkuri.js'
import {addSanta} from './santa.js'
import {addUfo} from './ufo.js'

// The town's secrets, or easter eggs. main.ts adds them once, after the still scenery and before fadeAll, and calls the
// result every frame, also in photo mode, but not in the garage or on the map. secrets.ts keeps which are found. The fires
// of the lean-tos are no secret, but run along with the gnomes who keep them. The tub is in palju.ts and the kick-sled among the rides.
export type Moment={
  dt:number
  // The player: on foot if `walker.active`, else in the vehicle.
  p:T.Vector3,v:Vehicle,walker:Walker
  camera:T.PerspectiveCamera,photo:boolean,honking:boolean
  // A time trial is on: nothing may get in its way.
  racing:boolean
}
export type Egg=(now:Moment)=>void
export type Models=typeof loaded
/** `move` puts the player, back in the vehicle, on the nearest road. */
export function addEggs(scene:T.Scene,models:Models,move:(x:number,z:number)=>void):Egg{
  const eggs=[addSanta(scene,models),addFisherman(scene,models),addUfo(scene,models,move),addMonster(scene,models),addDuck(scene,models),addDisco(scene,models),addGnomes(scene,models),addCampfires(scene),addCampers(scene,models),hideSled(scene,models)]
  return now=>{for(const egg of eggs)egg(now)}
}
