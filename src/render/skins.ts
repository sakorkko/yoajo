import type {BufferGeometry} from 'three/webgpu'

// What the surfaces of the modelled buildings and props are made of, chosen by the start of the Sculta material's name:
//   boards upright boards with battens   planks lying boards     logs              brick        plaster   sheet profiled metal
//   seam standing-seam roof              tiles roof tiles        felt bitumen roof concrete     stone     steel
//   timber bare wood                     glass a dark pane       curtain a pane with a curtain behind it  lit a pane with a light on
// A suffix tells two of a kind apart (`boards_yellow`). The colour stays the model's. Any other name is plain.
export const kinds=['plain','boards','planks','logs','brick','plaster','sheet','seam','tiles','felt','concrete','stone','steel','timber','glass','curtain','lit'] as const
export type Kind=typeof kinds[number]
const starts=new RegExp(`^(${kinds.slice(1).join('|')})(_|$)`)
// Names from before that table, for the models that still have them.
const older:[names:RegExp,kind:Kind][]=[
  [/^(lit_dim|lit_curtains|warm_window|shop_window|porch_glass)$/,'lit'],
  [/^(curtains|blinds)$/,'curtain'],
  [/^(dim_glass|windows|brown_glass|green_glass)$/,'glass'],
  [/^(siding|white_siding|svc_siding)$/,'planks'],
  [/^(boarding|\w+_boards)$/,'boards'],
  [/^\w+_brick$/,'brick'],
  [/^(render|\w+_render|\w+_plaster)$/,'plaster'],
  [/^(cladding|\w+_sheet)$/,'sheet'],
  [/^(metal_roof|roof_metal|roof_steel|roof_black|svc_roof|slate)$/,'seam'],
  [/^roof_tiles$/,'tiles'],
  [/^(membrane|roofing|shingles?|\w+_felt|roof_(dark|grey|top))$/,'felt'],
  [/^plinth$/,'concrete'],
  [/^(stones|granite|sandstone)$/,'stone'],
  [/^(galvanized|galv|steel_\w+)$/,'steel'],
  [/^(wood|\w+_wood|wood_\w+|deck|decking|log|beams|weathered|driftwood|yellow_timber)$/,'timber'],
]
// Relief that a model has as shapes of its own must not be drawn on it a second time, so what lies under it takes the quieter kind.
const relief:[names:RegExp,over:Kind[],quiet:Kind][]=[
  [/^(board|plank|panel|pine|raw)_(gaps|joints|seams|grooves)$|battens$|^seams$/,['boards','planks'],'timber'],
  [/^log_(gaps|seam)$/,['logs'],'timber'],
  [/^(mortar|brick_course)$/,['brick'],'plaster'],
  [/^(tin_ribs|roof_(ribs?|seams?))$/,['seam','sheet'],'steel'],
  [/^(tile_edges|roof_courses)$/,['tiles'],'felt'],
]
/** The kinds of a model's materials, by name. `metal` says which of them are metallic, and `bright` which shine by themselves. */
export function kindsOf(names:string[],metal:(name:string)=>boolean,bright:(name:string)=>boolean){
  const shaped=relief.filter(([own])=>names.some(name=>own.test(name)))
  return new Map(names.map(name=>{
    let kind:Kind='plain'
    if(!relief.some(([own])=>own.test(name)))
      kind=kinds.find(k=>k===starts.exec(name)?.[1])??older.find(([old])=>old.test(name))?.[1]??(/(^|_)roof$/.test(name)?metal(name)?'seam':'felt':'plain')
    if(kind==='glass'&&bright(name))kind='lit'
    return [name,shaped.find(([,over])=>over.includes(kind))?.[2]??kind]
  }))
}

// Sizes are kept in steps of 8 cm, up to 10 m.
const STEP=.08,MOST=127,PANES=kinds.indexOf('glass'),BARE=kinds.indexOf('timber')
const steps=(metres:number)=>Math.min(MOST,Math.max(0,Math.round(metres/STEP)))
/** Fills in, for every corner, its place on its face in metres, across and up, in `pbr.zw`, and in `glow.w` the kind, `seed` (0 to 31) and the face's size
 *  as whole bits: 5, 5, 7 and 7. A pane has its place as parts of its width and height, and a wall has the height of its top for a size. */
export function lay(geometry:BufferGeometry,kind:Kind,seed:number){
  const {position:p,normal:n,pbr,glow}=geometry.attributes,{count}=p,index=geometry.index,own=kinds.indexOf(kind)
  // Corners joined by triangles are one face, since faces that meet at an edge have corners of their own there.
  const face=Uint32Array.from({length:count},(_,i)=>i)
  const root=(i:number)=>{while(face[i]!==i)i=face[i]=face[face[i]];return i}
  for(let i=0,ends=(index??p).count;i<ends;i+=3){
    const [a,b,c]=[0,1,2].map(k=>root(index?index.getX(i+k):i+k))
    face[b]=a;face[root(c)]=a
  }
  const boxes=new Map<number,[left:number,low:number,right:number,top:number,tilt:number]>()
  for(let i=0;i<count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i),b=n.getY(i),steep=Math.abs(b)<.985,l=steep?Math.hypot(n.getX(i),n.getZ(i)):1
    // Across is level and up is up the slope; on what lies flat they are east and north.
    const a=steep?n.getX(i)/l:0,c=steep?n.getZ(i)/l:1,u=x*c-z*a,v=steep?y*l-(x*a+z*c)*b:-z
    pbr.setZ(i,u);pbr.setW(i,v)
    const k=root(i),box=boxes.get(k)
    if(!box)boxes.set(k,[u,v,u,v,Math.abs(b)])
    else{box[0]=Math.min(box[0],u);box[1]=Math.min(box[1],v);box[2]=Math.max(box[2],u);box[3]=Math.max(box[3],v)}
  }
  for(let i=0;i<count;i++){
    const k=root(i),[left,low,right,top,tilt]=boxes.get(k)!,w=right-left,h=top-low,u=pbr.getZ(i),v=pbr.getW(i)
    if(own>=PANES){
      // The edges of a pane, and panes in a roof, stay plain.
      const real=tilt<.3&&w>.1&&h>.1
      pbr.setZ(i,real?(u-left)/w:0);pbr.setW(i,real?(v-low)/h:0)
      glow.setW(i,real?own|(k*7+seed&31)<<5|steps(w)<<10|steps(h)<<17:0)
    }else{
      // A face no wider than a board or a log is one, modelled by itself, and only gets its grain.
      const one=kind==='boards'&&w<.3||(kind==='planks'||kind==='logs')&&h<.3,at=one?BARE:own
      // The grain runs along the longer side of bare wood, but up a wall, and so do the boards of a floor.
      if(at===BARE?w>h&&(h<1||tilt>.985):tilt>.985&&(kind==='boards'?w>h:kind==='planks'&&h>w)){pbr.setZ(i,v);pbr.setW(i,u)}
      glow.setW(i,at|seed<<5|steps(top)<<17)
    }
  }
}
