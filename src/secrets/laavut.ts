import type {Solid} from '../map/collide.js'
import {frayed} from '../town/kuurna.js'

// The lean-tos with a campfire, as plain data: where OpenStreetMap and LIPAS have them. How they look is a guess, since no photographs were found, and
// so is which way they face: the river if one is near, or else the road. Each has its fire in front, with benches and a chopping block, and most have a
// rack of firewood; at Paakonniemi one brings one's own, says the municipality. campfires.ts draws them and campers.ts who sits there.
type Camp={
  /** The middle of the lean-to, whose open side looks towards (-sin yaw, -cos yaw). */
  x:number,z:number,yaw:number
  model:'laavu-hirsi'|'laavu-lauta'|'laavu-monttu'
  /** On which side the firewood is. */
  rack?:-1|1
  /** Where the way in begins that is kept open through the snow, if there is a road or a path near. */
  way?:[x:number,z:number]
}
export const camps:Camp[]=[
  {x:194,z:1178,yaw:-1.5,model:'laavu-hirsi',rack:-1}, // Kaissaari, an island in the Kemijoki
  {x:626.5,z:-1358.5,yaw:-.85,model:'laavu-hirsi'}, // Paakonniemi
  {x:1474.2,z:252.1,yaw:-.715,model:'laavu-hirsi',rack:-1,way:[1459.5,255]}, // Kirkonkylä, by the running track
  {x:8280,z:-4462,yaw:1.79,model:'laavu-lauta',rack:1,way:[8284.5,-4457]}, // Mattinen, by the beach
  {x:16636,z:-8277,yaw:.85,model:'laavu-hirsi',rack:-1,way:[16664,-8262]}, // Ossaus
  {x:11293,z:4844,yaw:1.18,model:'laavu-lauta',rack:-1,way:[11243.5,4824]}, // the end of Lehmikummuntie
  {x:11926,z:11497,yaw:2.21,model:'laavu-monttu',way:[11930,11509]}, // Tikanmonttu, as photographed: low and black, its fire in a ring of concrete
]
/** How far the fire is in front of the middle of the lean-to. */
export const FIRE=4.4
/** A point of a camp on the map: `a` metres to the right of the lean-to's middle as its models have it, and `b` in front of it. */
export const inCampAt=({x,z,yaw}:Camp,a:number,b:number)=>[x+a*Math.cos(yaw)-b*Math.sin(yaw),z-a*Math.sin(yaw)-b*Math.cos(yaw)] as const
/** Where the firewood stands. */
export const rackAt=(camp:Camp,side:number)=>inCampAt(camp,3.9*side,-.3)
// The walls, the sleeping floor, the fire with its stones, the benches, the chopping block and the firewood.
const boxes=[[0,-1.35,4.3,.24,1.2],[-1.95,0,.24,2.8,2.2],[1.95,0,.24,2.8,2.2],[0,-.3,3.7,2,.42],[0,FIRE,1.6,1.6,.5],[-1.95,FIRE+.1,.36,1.9,.44],[1.95,FIRE+.1,.36,1.9,.44],[2.75,FIRE-1.55,.45,.45,.45]] as const,low=[[0,-.6,3.6,1.6,1.1],[0,FIRE,1.2,1.2,.45],[-1.75,FIRE+.15,.36,2.5,.47],[1.75,FIRE+.15,.36,2.5,.47]] as const
export const campSolids=camps.flatMap(camp=>[...(camp.model==='laavu-monttu'?low:boxes).map(([a,b,w,d,height]):Solid=>[...inCampAt(camp,a,b),w,d,height,-camp.yaw]),...camp.rack?[[...rackAt(camp,camp.rack),2.1,.8,1.7,-camp.yaw] satisfies Solid]:[]])

/** The middle of the ground between the lean-to and the far side of the fire. */
export const middleOf=(camp:Camp)=>inCampAt(camp,0,2.6)
/** That ground, which feet have worn bare; quarryModel.ts colours it by its lean-to. */
export const trodden=camps.filter(c=>c.model!=='laavu-monttu').map(camp=>{
  const [x,z]=middleOf(camp)
  return frayed(Array.from({length:20},(_,i):[number,number]=>{const t=i*Math.PI/10,r=4.7+.5*Math.sin(3*t+x)+.35*Math.sin(5*t+z);return [x+r*Math.cos(t),z+r*Math.sin(t)]}))
})
/** Whether a place is on it, where nothing grows. */
export const worn=(x:number,z:number)=>camps.some(camp=>{const [u,w]=middleOf(camp);return Math.hypot(x-u,z-w)<4.9})
/** Whether a tree with a crown `r` metres wide would stand in a camp or in the way of what one sees from the lean-to. */
export const crowds=(x:number,z:number,r:number)=>camps.some(camp=>{
  const dx=x-camp.x,dz=z-camp.z,s=Math.sin(camp.yaw),c=Math.cos(camp.yaw),a=dx*c-dz*s,b=-dx*s-dz*c
  return Math.hypot(a,b-2.2)<6+.5*r||b>0&&b<24&&Math.abs(a)<2+.12*b
})
