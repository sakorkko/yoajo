import {contact} from './collide.js'
import {altitude,shore as stream} from './elevation.js'
import {upland} from './fell.js'
import {drop} from './levels.js'
import {bed,cover,groundHeight,iceAt,inside,onDeck,onRiver,ploughed} from './surfaces.js'
import {shoreOf} from './shore.js'
import {snow,thick} from './season.js'
import {ring} from './stage.js'
import town from './town.js'

// The loose snow of the winter, free of the scene and the page. Its top lies `depthAt` metres above the ground that
// `groundHeight` gives, and whatever goes in it presses it down. snowfield.ts draws it from the same numbers.
// How deep it fell is worked out where somebody asks, on posts CELL metres apart, a tile at a time, for the usual
// amount: `scale` makes more of it, tracks and all. What is pressed is kept
// in cells of GRAIN metres, in tiles that exist only where something has gone, for as long as the season lasts.
export const CELL=.4,GRAIN=.1,SIDE=64
const N=32,ROOM=3,EDGE=1.3,TILES=2500,TRACKS=3000

/** Lands with a snow of their own: each says how many metres lie at a place, or undefined where it isn't theirs. Roads, ice, walls and trunks thin it all the same. */
export const lands:((x:number,z:number)=>number|undefined)[]=[]
/** Where somebody shovels, `r` metres round a place or to each side of a walk from there to (u, w): placement.ts lists the yards and doorsteps, and whoever places signs, benches and people adds theirs before any snow is asked for. `left` is the share of the snow that stays, and what is `even` has straight edges, as wheels or a machine leave them. */
export const shovelled:[x:number,z:number,r:number,u?:number,w?:number,left?:number,even?:boolean][]=[]
// They by squares of BED metres, up to where the last of their slopes ends.
const BED=16,SLOPE=1.4,ROUGH=1.2,beds=new Map<number,typeof shovelled>()
let bedded=0
/** What share of the snow they leave at a place. From posts `coarse` metres apart they look so wide that they hit one. */
function left(x:number,z:number,coarse=0){
  for(;bedded<shovelled.length;bedded++){
    const spot=shovelled[bedded],[a,b,r,u=a,w=b]=spot,far=r+SLOPE+ROUGH+2
    for(let i=Math.floor((Math.min(a,u)-far)/BED);i<=(Math.max(a,u)+far)/BED;i++)for(let j=Math.floor((Math.min(b,w)-far)/BED);j<=(Math.max(b,w)+far)/BED;j++){
      const k=key(i,j),bed=beds.get(k)
      if(bed)bed.push(spot);else beds.set(k,[spot])
    }
  }
  const bed=beds.get(key(Math.floor(x/BED),Math.floor(z/BED)))
  if(!bed)return 1
  let share=1
  const rough=.9*wave(x/1.7,z/1.7)+.3*wave(x*1.7,z*1.7)
  for(const [a,b,own,u=a,w=b,left=.12,even] of bed){
    const dx=u-a,dz=w-b,t=Math.max(0,Math.min(1,((x-a)*dx+(z-b)*dz)/(dx*dx+dz*dz||1))),r=Math.max(own,coarse*.7),d=Math.hypot(x-a-t*dx,z-b-t*dz)
    share=Math.min(share,left+(1-left)*(even?smoothstep(r-.2,r+.5,d):smoothstep(r*.7,r+SLOPE,d+rough*Math.min(1,own/1.6))))
  }
  return share
}

const smoothstep=(a:number,b:number,x:number)=>{const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t)}
const hash=(i:number,j:number)=>{let h=Math.imul(i,374761393)+Math.imul(j,668265263);h=Math.imul(h^h>>>13,1274126177);return ((h^h>>>16)>>>0)/2147483648-1}
function wave(x:number,z:number){
  const i=Math.floor(x),j=Math.floor(z),u=x-i,v=z-j,s=u*u*(3-2*u),t=v*v*(3-2*v)
  return (hash(i,j)*(1-s)+hash(i+1,j)*s)*(1-t)+(hash(i,j+1)*(1-s)+hash(i+1,j+1)*s)*t
}
// Drifts lie across the wind, in long swells with smaller ones on them.
const drifted=(x:number,z:number)=>{
  for(const land of lands){const own=land(x,z);if(own!==undefined)return own*(1+.12*wave(x/9+z/23,z/31)+.05*wave(x/2.7,z/4.1))}
  return .56+.1*wave(x/11+z/29,z/37)+.035*wave(x/3.1,z/5.3)+.02*wave(x/1.1+40,z/1.3)
}
// PACKED is ploughed too, but not paved: the end of a road, or a railway.
const OPEN=0,SHUT=1,WALL=2,PACKED=3
/** How many times the usual amount lies there now. The fell keeps its own. */
export const scale=(z:number)=>snow.value*(upland(z)?1:thick)
// What a place is, given how far from the ploughed edge.
function kindOf(x:number,z:number,edge:number){
  const kind=cover(x,z)
  return kind==='solid'&&!onRiver(x,z)?inside(x,z)?WALL:OPEN:onDeck(x,z)?SHUT:edge>0?OPEN:(kind==='snow'||kind==='grass')&&!onRiver(x,z)&&!upland(z)?PACKED:SHUT
}
// How far from the edge a post is, less than 0 on what is ploughed or frozen. Snow hangs a little way out over the ice, or lies as far as a bank stands clear of it.
const river=shoreOf(town.river)
function edgeAt(x:number,z:number,land:number){
  const ice=iceAt(x,z),shore=1.2-Math.max(river(x,z),stream(x,z))
  return Math.min(ploughed(x,z),ice===undefined?shore:Math.max(shore,2*(land-ice)))
}
// The ground under it: the main street's verges, the islands and the roundabout lie higher than other land.
const bare=(x:number,z:number,high:number)=>Math.hypot(x-ring.x,z-ring.z)<23?groundHeight(x,z):high-bed(x,z,false)
// The snow's edge is where its slope meets the ploughed surface, so it goes on down below that, evenly, on the first posts past it: so
// the edge runs straight between posts of any spacing.
const dip=(edge:number,wide:number)=>Math.max(edge/wide,-1)*.5*Math.min(1,wide)
const HIDDEN=.14

type Tile={ground:Float32Array,deep:Float32Array}
const tiles=new Map<number,Tile>(),P=N+1,R=P+2*ROOM,BESIDE=[-1,1,-R,R,-R-1,R+1,-R+1,R-1,-2,2,-2*R,2*R]
const key=(i:number,j:number)=>(i+32768)*65536+j+32768
const size=CELL*N
/** Works out the snow of the tile a place lies on, unless that is done. Says whether it had to: it takes a few milliseconds. */
export function lay(x:number,z:number){
  const i=Math.floor(x/size),j=Math.floor(z/size),k=key(i,j)
  if(tiles.has(k))return false
  if(tiles.size>=TILES)tiles.delete(tiles.keys().next().value!)
  tiles.set(k,settle(i*size,j*size))
  return true
}
function settle(x0:number,z0:number):Tile{
  const kinds=new Uint8Array(R*R),far=new Float32Array(R*R),land=new Float32Array(R*R),low=new Float32Array(R*R)
  for(let a=0;a<R;a++)for(let b=0;b<R;b++){
    const x=x0+(a-ROOM)*CELL,z=z0+(b-ROOM)*CELL,k=a*R+b,high=altitude(x,z)
    far[k]=edgeAt(x,z,high-drop.land);kinds[k]=kindOf(x,z,far[k])
    land[k]=kinds[k]===SHUT||kinds[k]===PACKED?high-drop.land:bare(x,z,high)
    low[k]=kinds[k]===SHUT&&far[k]<=0&&!upland(z)?high-bed(x,z,true):-Infinity
  }
  const all=new Float32Array(R*R),tile={ground:new Float32Array(P*P),deep:new Float32Array(P*P)}
  for(let a=2;a<R-2;a++)for(let b=2;b<R-2;b++){
    const k=a*R+b
    // It lies right up to a wall, so the first posts within have as much as those before it, and a rail or a trunk makes no gap.
    if(far[k]<=0||kinds[k]===SHUT||kinds[k]===WALL&&!BESIDE.some(n=>kinds[k+n]===OPEN))continue
    const x=x0+(a-ROOM)*CELL,z=z0+(b-ROOM)*CELL,wall=contact(x,z,1.3)
    // It gathers in hollows, blows off edges, and lies thinner by walls and round trunks.
    const hollow=(land[k-2]+land[k+2]+land[k-2*R]+land[k+2*R])/4-land[k]
    let d=(drifted(x,z)+Math.max(-.12,Math.min(.3,hollow*.8)))*smoothstep(0,EDGE,far[k])
    // The plough cuts it off at the edge and heaps it up along that.
    if(!upland(z))d+=smoothstep(2.4,1.1,far[k])*(.1*Math.min(1,far[k]/CELL)+smoothstep(.1,1,far[k])*(.2+.09*wave(x/2.3,z/2.3)+.05*wave(x*1.3,z*1.3)))
    if(wall)d*=1-.45*Math.min(1,wall.depth/1.3)**2
    all[k]=d*left(x,z)
  }
  for(let a=0;a<P;a++)for(let b=0;b<P;b++){
    const k=(a+ROOM)*R+b+ROOM
    const d=all[k]
    let y=land[k],by=-Infinity,packed=false
    for(let v=-1;v<2;v++)for(let u=-1;u<2;u++){by=Math.max(by,low[k+v*R+u]);packed||=kinds[k+v*R+u]===PACKED}
    // The way it lies on a road's shoulder, whose gravel is higher than the land.
    if(by===-Infinity)y-=packed?0:smoothstep(.06,0,d)*HIDDEN
    else if(kinds[k]!==PACKED)y=far[k]>0?Math.max(y,by+(y-by)*Math.min(1,far[k]/.6)):by+dip(far[k],CELL)
    tile.deep[a*P+b]=d;tile.ground[a*P+b]=y
  }
  return tile
}
const tileAt=(x:number,z:number)=>{lay(x,z);return tiles.get(key(Math.floor(x/size),Math.floor(z/size)))!}
/** Writes the ground, and how deep snow lies on it in the middle of a winter, at a place into `to`. A post takes the numbers of one; `coarse` metres between them, they are told from the map alone. */
export function survey(x:number,z:number,coarse:number,to:Float32Array,at:number){
  if(!coarse){
    const {ground,deep}=tileAt(x,z),a=Math.floor(x/size),b=Math.floor(z/size),k=Math.round((x-a*size)/CELL)*P+Math.round((z-b*size)/CELL)
    to[at]=ground[k];to[at+1]=deep[k]
    return
  }
  const high=altitude(x,z),edge=edgeAt(x,z,high-drop.land)
  let kind=kindOf(x,z,edge)
  // What is narrower than a trunk or a wall makes no hole.
  if(kind===WALL&&kindOf(x+1,z,edge)===OPEN)kind=edge>0?OPEN:SHUT
  to[at]=kind===OPEN?bare(x,z,high):kind===PACKED?high-drop.land:edge>0||kind===WALL?high-drop.land-HIDDEN:high-bed(x,z,true)+dip(edge,coarse)
  to[at+1]=kind===OPEN?drifted(x,z)*left(x,z,coarse)*Math.min(1,edge/coarse):0
}
function deepAt(x:number,z:number){
  const {deep}=tileAt(x,z),u=(x/size-Math.floor(x/size))*N,v=(z/size-Math.floor(z/size))*N,a=Math.floor(u),b=Math.floor(v),k=a*P+b,s=u-a,t=v-b
  return (deep[k]*(1-t)+deep[k+1]*t)*(1-s)+(deep[k+P]*(1-t)+deep[k+P+1]*t)*s
}
/** Forgets how the snow lies, for when the map changes under it. */
export const thaw=()=>tiles.clear()

/** How deep the snow has fallen at a place, in metres: 0 on roads, ice, decks and floors, and all summer. It comes and goes with what is seen of it. */
export const fallen=(x:number,z:number,y?:number)=>snow.value&&!(y!==undefined&&onDeck(x,z,y))?deepAt(x,z)*scale(z):0

// Four bytes a cell: how far the snow is pressed down, in 1/DEEP metres of the usual amount and FLAT more, or less than FLAT where it was pushed up beside a track;
// the way it was pressed, how far along its tread was then, and the tread.
export const DEEP=135,FLAT=40
export const untouched=()=>{const cells=new Uint8Array(SIDE*SIDE*4);for(let k=0;k<cells.length;k+=4)cells[k]=FLAT;return cells}
// How wide the walls of a deep track are, and how far beside them the snow is pushed up.
const WALLS=.36,RIM=.38
export const SMOOTH=0,LUGS=1,TREAD=2
/** The length of a track's or a tyre's pattern, in metres. */
export const PITCH=.0762
export type Pressed={i:number,j:number,cells:Uint8Array}
const pressed=new Map<number,Pressed>()
/** The tiles that have changed since snowfield.ts drew them. */
export const changed=new Set<number>()
export const pressedAt=(i:number,j:number)=>pressed.get(key(i,j))
export const tileKey=key
let last:Pressed|undefined
function cells(i:number,j:number){
  if(last?.i===i&&last.j===j)return last
  const k=key(i,j),tile=pressed.get(k)??{i,j,cells:untouched()}
  // The ones used longest ago go first.
  pressed.delete(k);pressed.set(k,tile)
  if(pressed.size>TRACKS){const [old]=pressed.keys();pressed.delete(old);changed.add(old)}
  return last=tile
}
/** How much of it lies there now, under the tracks too. */
export function depthAt(x:number,z:number,y?:number){
  const all=fallen(x,z,y)
  if(!all||!pressed.size)return all
  const a=Math.round(x/GRAIN),b=Math.round(z/GRAIN),tile=pressed.get(key(a>>6,b>>6))
  return tile?Math.max(0,all-Math.max(0,tile.cells[((b&63)*SIDE+(a&63))*4]-FLAT)/DEEP*scale(z)):all
}
/** Presses a strip `width` metres wide from one point to another down to `left` metres of snow, evenly from the `before` metres
 * at its start. It never raises any. `tread` is the pattern it leaves in the bottom, and `along` how many metres of that have gone before. */
export function press(x0:number,z0:number,x1:number,z1:number,width:number,left:number,tread=SMOOTH,along=0,before=left){
  const much=scale(z0)
  if(!much)return
  const r=width/2,wide=Math.max(.05+WALLS,r+WALLS/2)+RIM,dx=x1-x0,dz=z1-z0,l2=dx*dx+dz*dz,l=Math.sqrt(l2),angle=Math.round((Math.atan2(dz,dx)/2/Math.PI+1)*256)&255,turn=angle/128*Math.PI
  for(let b=Math.ceil((Math.min(z0,z1)-wide)/GRAIN);b<=(Math.max(z0,z1)+wide)/GRAIN;b++)for(let a=Math.ceil((Math.min(x0,x1)-wide)/GRAIN);a<=(Math.max(x0,x1)+wide)/GRAIN;a++){
    const x=a*GRAIN,z=b*GRAIN,on=l2?((x-x0)*dx+(z-z0)*dz)/l2:-1,t=Math.max(0,Math.min(1,on))
    const off=Math.hypot(x-x0-t*dx,z-z0-t*dz)
    if(off>wide)continue
    const down=(deepAt(x,z)-(before+(left-before)*t)/much)*DEEP
    if(down<1)continue
    const tile=cells(a>>6,b>>6),k=((b&63)*SIDE+(a&63))*4,was=tile.cells[k]
    // The deeper it is, the wider the walls slope, round at both ends, and the bottom always has a cell in it, or a track aslant to the cells would have teeth.
    const walls=Math.min(WALLS,Math.max(.14,down/DEEP*much*.85)),edge=Math.max(.05,r-walls/2)+walls,share=smoothstep(edge,edge-walls,off)
    if(share<=0){
      // Only beside the strip: what it heaped up ahead of itself would stay too high for where its own edge comes to be.
      if(on>1||on*l<-.06)continue
      // Lumps of it lie along the edge, where nothing has gone.
      const u=Math.min(1,(off-edge)/RIM),up=down*4*(u*(1-u))**2*(.8+.45*wave(x*1.9,z*1.9)+.15*wave(x*3.1,z*3.1))
      if(was<=FLAT&&FLAT-up<was-.5){tile.cells[k]=Math.max(0,FLAT-up);changed.add(key(tile.i,tile.j))}
      continue
    }
    const cut=Math.min(255,Math.round(FLAT+down*share))
    // What runs in an old track leaves its own tread there.
    if(cut<was-(tread&&share===1?3:0))continue
    tile.cells[k]=Math.max(was,cut);tile.cells[k+1]=angle;tile.cells[k+3]=tread*100
    tile.cells[k+2]=Math.floor(((along+(x-x0)*Math.cos(turn)+(z-z0)*Math.sin(turn))/PITCH%1+1)*256)&255
    changed.add(key(tile.i,tile.j))
  }
}
/** Smooths all tracks over. */
export function smoothOver(){
  for(const k of pressed.keys())changed.add(k)
  pressed.clear();last=undefined
}
/** Where the feet of someone on foot are: on the ground, or as deep in the snow as they sink, or on the bottom of a track. */
export const wading=(x:number,z:number,y?:number)=>{
  const all=fallen(x,z,y)
  return groundHeight(x,z,y)+(all&&Math.min(depthAt(x,z,y),Math.max(all*.45,all-.6)))
}
/** The top of the snow, or of the ground where none lies. */
export const snowTop=(x:number,z:number,y?:number)=>groundHeight(x,z,y)+depthAt(x,z,y)
