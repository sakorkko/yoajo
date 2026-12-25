import type {CarName} from '../rides/rides.js'
import type {Bay} from './scenery.js'
import type {Tree} from '../nature/trees.js'

// The yard of Seitasaarentie 1 as photographs of December 2026 show it: what is neither in its two models, seitasaarentie-talo
// and seitasaarentie-piha, nor among the hedges of trees.ts. Places are metres from the garage's south-west corner, x along its
// long wall and y towards its door's far side, as in seitasaarentie-piha.
const at=(x:number,y:number)=>({x:1073.5+.9398*x+.3418*y,z:41.8+.3418*x-.9398*y})
/** A heading for whoever faces the garage's door from the street. */
const IN=1.92

const car=(name:CarName,x:number,y:number,angle:number,paint:number):Bay=>({...at(x,y),angle,section:101,unmarked:true,car:{name,...at(x,y),angle,scale:1,paint,drawn:[]}})
export const plotCars=[
  car('car-model3',-5.2,2.5,IN-Math.PI,0x0d0e11),
  car('car-bora',-6,-.1,IN,0xe6e8ea),
  car('car-jimny',-2.9,6.2,IN,0x15181a),
]
/** Two snowmobiles in the passage behind the garage, out in winter only. */
export const plotSleds=[{...at(1.4,7.9),yaw:-IN},{...at(6.8,7.95),yaw:-IN}]

/** Where the trees below stand instead of those of the canopy model, which took the hedges for trees. */
export const onPlot=(x:number,z:number)=>{
  const u=x-1073.5,v=z-41.8,a=.9398*u+.3418*v,b=.3418*u-.9398*v
  return a>-18&&a<11.4&&b>-26&&b<12
}
export const plotTrees:Tree[]=[
  {...at(-9.1,6.8),h:9,r:4.6,kind:'round'},
  {...at(9.9,-3.9),h:6.8,r:2.5,kind:'rowan'},
  {...at(9.5,-7.7),h:7.4,r:2.7,kind:'rowan'},
  {...at(9.1,-8.7),h:7,r:2.6,kind:'rowan'},
  {...at(9.4,-16.2),h:4.6,r:1.3,kind:'birch'},
]
/** The yard before the garage and the paths to the doors, cleared or trodden, as `shovelled` takes them: from, to and how far to each side. */
export const plotWalks=([[-12,2,-2,2.4,4],[-10,5.6,-2,6,1.9],[-1,-1.5,7.2,-1.4,1.4],[7,-1.4,7.2,2.4,1],[3.4,-1.5,3.6,-9,1],[3.6,-9,6.4,-16.4,.8]] as const).map(([a,b,c,d,r]):[number,number,number,number,number]=>{
  const p=at(a,b),q=at(c,d)
  return [p.x,p.z,r,q.x,q.z]
})
