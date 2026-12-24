import type {GarageName,RideName} from './rides.js'

// The errands, the game's story: what each asks and the rules they are won and lost by, without the page.
// errandPlaces.ts says where they are.
export type ErrandId='errand1'|'errand2'|'errand3'|'errand4'|'errand5'|'errand6'|'errand7'
/** A point on the way. One without `halt` before the last only guides the arrow. */
export type Stop=[x:number,z:number,halt?:true]
export type Errand={
  id:ErrandId
  /** Where the ring lies, beside the road, and which way one starts from it: clockwise from north. */
  start:[x:number,z:number,angle:number]
  /** The one ride it is driven in, lent to whoever comes with another. */
  ride?:RideName
  /** Lent to whoever comes with a ride that `suits` turns down. */
  lends:GarageName
  season?:'winter'
  stops:Stop[]
  /** The clock in summer; winter gives a quarter more. */
  seconds?:number
  /** What it is about, besides getting there in time. `photo` is the speed in km/h to be pictured at, `points` what to drift. */
  eggs?:true,tail?:true,photo?:{easy:number,pro:number},points?:number
  gives:GarageName|'Makkara'
}
