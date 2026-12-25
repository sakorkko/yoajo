import * as T from 'three/webgpu'
import {Fn,If,cameraPosition,cameraViewMatrix,cos,dFdx,dFdy,float,floor,fract,int,ivec2,mix,normalize,positionLocal,positionWorld,renderGroup,sin,smoothstep,texture,textureLoad,uniform,vec2,vec3,vec4} from 'three/tsl'
import {CELL,DEEP,FLAT,GRAIN,PITCH,SIDE,changed,lay,pressedAt,scale,smoothOver,survey,thaw,tileKey,untouched} from './snowpack.js'
import {upland} from '../fell/fell.js'
import {daylight,night} from '../weather/daytime.js'
import {glint} from './glints.js'
import {heaped,heaping,snow,white} from '../weather/season.js'
import {EDGE,TOP,across,legAt,photoAt} from '../map/strips.js'
import {noiseAt} from '../weather/weather.js'
import type {ground} from '../render/stage.js'

// Draws the snow of snowpack.ts round the camera: squares of triangles within each other, each twice as wide and coarse as the one
// inside it, whose corners the GPU lifts to the snow's top. Where one ends its corners have moved over to where the next has them, so no
// edge shows, and farther off the snow sinks into the land, which is as white. Tracks are true trenches in the inner squares, shaded
// by every cell, and farther off, on the land too, a shade from a coarser map of them.
//
// LEVELS squares of QUADS quads a side, the first GRAIN metres each. `heights` has a layer for each of the coarser ones, from CELL metres a
// post on: the ground, how deep it snowed and the place in the strips' photo, or in the town how much more lies on the river's ice when there is much. All maps wrap round: what comes in on one side of them takes the
// place of what went out on the other.
const QUADS=128,LEVELS=6,FINE=2,LAYERS=LEVELS-FINE,POSTS=QUADS+32
// Layers a side of the two maps of tracks, cells a layer in the coarse one, and how many tiles of tracks go into one of its layers.
const WIDE=16,COARSE=128,TILES=8
const spacing=(level:number)=>GRAIN*2**level

type Node=T.Node<'float'>
type Place=T.Node<'vec2'>
/** Adds the snow to the scene. `update` keeps it round `eye`, looking `ahead`; with a `pace` it takes many frames over a new place, and says whether all is there. From `first` on the squares are drawn. */
export function addSnow(scene:T.Scene,{land,strip,brightness}:Awaited<ReturnType<typeof ground>>){
  const array=(data:Uint8Array|Float32Array,side:number,layers:number,format:T.PixelFormat,filter:T.MagnificationTextureFilter=T.NearestFilter)=>{
    const map=new T.DataArrayTexture(data as Uint8Array<ArrayBuffer>,side,side,layers)
    map.format=format;map.type=data instanceof Float32Array?T.FloatType:T.UnsignedByteType
    map.minFilter=map.magFilter=filter;map.needsUpdate=true
    return map
  }
  const posts=new Float32Array(POSTS*POSTS*4*LAYERS),heights=array(posts,POSTS,LAYERS,T.RGBAFormat)
  const fineCells=new Uint8Array(SIDE*SIDE*4*WIDE*WIDE).map((_,k)=>k%4?0:FLAT),fine=array(fineCells,SIDE,WIDE*WIDE,T.RGBAFormat)
  const coarseCells=new Uint8Array(COARSE*COARSE*WIDE*WIDE),coarse=array(coarseCells,COARSE,WIDE*WIDE,T.RedFormat,T.LinearFilter)
  // Where the squares are, for the shaders: their middle, and whether anything has been pressed at all, and how much more than the usual lies there.
  const middle=uniform(new T.Vector2()).setGroup(renderGroup),tracked=uniform(0).setGroup(renderGroup),thick=uniform(1).setGroup(renderGroup),heap=uniform(0).setGroup(renderGroup)
  const level=uniform(0).onObjectUpdate(({object})=>object!.userData.level as number)

  // What the maps have at a place. The big numbers keep all of it above 0 before the remainders.
  const post=(at:T.Node<'ivec2'>,layer:T.Node<'int'>)=>textureLoad(heights,at.add(POSTS*1000).mod(POSTS),int(0)).depth(layer) as unknown as T.Node<'vec4'>
  const surveyed=Fn(([p,layer]:[Place,T.Node<'int'>])=>{
    const q=p.div(float(2).pow(float(layer)).mul(CELL)).toVar(),at=floor(q.add(.002)).toVar(),f=q.sub(at).clamp(0,1).toVar(),i=ivec2(at).toVar()
    return mix(mix(post(i,layer),post(i.add(ivec2(1,0)),layer),f.x),mix(post(i.add(ivec2(0,1)),layer),post(i.add(ivec2(1,1)),layer),f.x),f.y)
  })
  // How much of what fell lies there: all of it in winter, and in patches as it comes and goes.
  const risen=(p:Place,deep:Node)=>deep.mul(snow).sub(noiseAt(p.div(5)).mul(snow.oneMinus()).mul(snow.min(.4))).max(0).mul(thick)
  const cellOf=(at:T.Node<'ivec2'>)=>{
    const wrapped=at.add(WIDE*SIDE*1024).mod(WIDE*SIDE).toVar(),tile=wrapped.div(SIDE)
    return textureLoad(fine,wrapped.mod(SIDE),int(0)).depth(tile.x.add(tile.y.mul(WIDE))) as unknown as T.Node<'vec4'>
  }
  const coarseAt=(at:T.Node<'ivec2'>)=>{
    const wrapped=at.add(WIDE*COARSE*1024).mod(WIDE*COARSE).toVar(),tile=wrapped.div(COARSE)
    return (textureLoad(coarse,wrapped.mod(COARSE),int(0)).depth(tile.x.add(tile.y.mul(WIDE))) as unknown as T.Node<'vec4'>).r
  }
  // A smooth surface through the cells' depths: how far it is pressed down, in metres, and its slope east and south.
  const smooth=(cell:number,read:(at:T.Node<'ivec2'>)=>Node)=>Fn(([p]:[Place])=>{
    const q=p.div(cell).toVar(),at=floor(q.add(.5)).toVar(),f=q.sub(at).toVar(),i=ivec2(at).toVar(),sum=vec3(0).toVar()
    const weights=(f:Node)=>[f.oneMinus().sub(.5).pow(2).mul(.5),float(.75).sub(f.mul(f)),f.add(.5).pow(2).mul(.5)],slopes=(f:Node)=>[f.sub(.5),f.mul(-2),f.add(.5)]
    const [wx,wz,sx,sz]=[weights(f.x),weights(f.y),slopes(f.x),slopes(f.y)].map(ws=>ws.map(w=>w.toVar()))
    for(let a=0;a<3;a++)for(let b=0;b<3;b++)sum.addAssign(vec3(wx[a].mul(wz[b]),sx[a].mul(wz[b]).div(cell),wx[a].mul(sz[b]).div(cell)).mul(read(i.add(ivec2(a-1,b-1)))))
    return sum.mul(255/DEEP)
  })
  const finely=smooth(GRAIN,at=>cellOf(at).r.sub(FLAT/255)),widely=smooth(CELL,coarseAt)
  // What the drifts on the river add to `deep`, and whether a place has such a number at all.
  const heapedAt=(p:Place,h:T.Node<'vec4'>)=>p.x.lessThan(EDGE-4).and(p.y.greaterThan(TOP+4)).select(h.z,float(0)).mul(heap)
  /** The top of the snow at a corner of a square, in w, and the slope of the snow without its tracks in xy. */
  const top=Fn(([p,n]:[Place,Node])=>{
    const layer=int(n.sub(FINE).max(0)).toVar(),wide=float(2).pow(float(layer)).mul(CELL).toVar()
    const here=surveyed(p,layer).toVar(),y=float(0).toVar(),cut=float(0).toVar()
    const at=(dx:number,dz:number)=>{const h=surveyed(p.add(vec2(dx,dz).mul(wide)),layer).toVar();return h.x.add(risen(p,h.y.add(heapedAt(p,h))))}
    const slope=vec2(at(1,0).sub(at(-1,0)),at(0,1).sub(at(0,-1))).div(wide.mul(2))
    const sinks=(from:number,to:number)=>smoothstep(QUADS*spacing(LEVELS-1)*to,QUADS*spacing(LEVELS-1)*from,p.sub(middle).length())
    // The river's sinks farther out, since one sees its drifts from afar.
    const deep=risen(p,here.y.mul(sinks(.27,.46)).add(heapedAt(p,here).mul(sinks(.38,.47)))).toVar()
    If(tracked.greaterThan(0),()=>{
      If(n.lessThan(FINE-.5),()=>{cut.assign(finely(p).x)}).ElseIf(n.lessThan(FINE+.5),()=>{cut.assign(widely(p).x)})
    })
    // Where none lies yet, or any more, it is out of sight under the ground. In winter snowpack.ts sees to that.
    y.assign(here.x.add(deep).sub(cut.mul(snow).mul(thick).min(deep)).sub(smoothstep(.06,0,deep).mul(snow.oneMinus().mul(9).min(1)).mul(.14)))
    return vec4(slope,here.y,y)
  })
  const local=positionLocal.xz,step=float(GRAIN).mul(float(2).pow(level)),place=local.mul(step).add(middleOf()).toVar()
  function middleOf(){return uniform(new T.Vector2()).onObjectUpdate(({object})=>object!.userData.middle as T.Vector2)}
  const last=level.greaterThan(LEVELS-1.5)
  const corner=Fn(()=>{
    const mine=top(place,level).toVar(),edge=local.abs().x.max(local.abs().y).div(QUADS/2),over=smoothstep(.72,.96,edge).toVar()
    If(over.greaterThan(0).and(last.not()),()=>{
      // A corner between two of the next square's goes to the middle of its edge.
      const odd=local.abs().mod(2).mul(step),a=top(place.sub(odd),level.add(1)).toVar(),b=top(place.add(odd),level.add(1)).toVar()
      mine.assign(mix(mine,a.add(b).div(2),over))
    })
    return mine
  })().toVarying() as unknown as T.Node<'vec4'>

  // How dark and how steep tracks are, by place: every cell near the camera, and farther off so much of the coarse map as a pixel covers.
  const far=positionWorld.xz.sub(cameraPosition.xz).length(),near=smoothstep(26,13,far)
  const p=positionWorld.xz
  const spread=Fn(()=>{
    const long=dFdy(p).toVar(),wide=dFdx(p).toVar(),along=long.length().greaterThan(wide.length()).select(long,wide).toVar(),sum=float(0).toVar()
    along.mulAssign(float(6).div(along.length().max(6)))
    for(const k of [-.375,-.125,.125,.375]){
      const q=p.add(along.mul(k)).div(CELL).add(.5),at=floor(q.div(COARSE)).toVar(),tile=ivec2(at).add(WIDE*1024).mod(WIDE)
      sum.addAssign((texture(coarse,q.div(COARSE).sub(at)).depth(tile.x.add(tile.y.mul(WIDE))).level(int(0)) as unknown as T.Node<'vec4'>).r)
    }
    return sum.mul(255/DEEP/4)
  })
  const shadeOf=(cut:Node)=>mix(vec3(1),vec3(.5,.6,.78),cut.mul(2.4).clamp().mul(.85))
  /** What tracks make of the snow's colour far off. */
  const marked=Fn(()=>{
    const seen=vec3(1).toVar()
    If(tracked.greaterThan(0).and(far.lessThan(390)),()=>{seen.assign(shadeOf(spread().mul(4)))})
    return seen
  })

  // The slope of the tracks, how dark it is in them, and how much light their pattern takes.
  const relief=Fn(()=>{
    const out=vec4(0,0,0,1).toVar()
    If(tracked.greaterThan(0).and(near.greaterThan(0)),()=>{
      const d=finely(p).toVar(),q=p.div(GRAIN),at=floor(q.add(.5)).toVar(),cell=cellOf(ivec2(at)).toVar()
      const turn=cell.g.mul(255/128*Math.PI),way=vec2(cos(turn),sin(turn)).toVar(),run=q.sub(at).mul(GRAIN).toVar()
      const ridge=fract(cell.b.mul(255/256).add(run.dot(way).div(PITCH))).toVar(),aside=run.x.mul(way.y).sub(run.y.mul(way.x))
      const lugs=cell.a.greaterThan(.3).and(cell.a.lessThan(.5)),tread=cell.a.greaterThan(.7)
      // The lugs' prints lie across the track, and a tyre's run aslant.
      const print=lugs.select(sin(ridge.mul(Math.PI*2)),tread.select(sin(ridge.add(aside.abs().mul(9)).mul(Math.PI*2)).mul(.5),float(0))).mul(smoothstep(12,5,far)).toVar()
      const face=lugs.select(cos(ridge.mul(Math.PI*2)).mul(.55),float(0)).mul(smoothstep(12,5,far))
      out.assign(vec4(d.yz.mul(thick).negate().add(way.mul(face)),d.x,print.mul(.13).add(1)))
    })
    return out
  })().toVar()
  const inTrack=mix(marked(),shadeOf(relief.z.max(0)).mul(relief.w),near)
  // Small shapes near the camera are drawn steeper than they are, so that they show in flat light.
  const crisp=smoothstep(26,3,far).mul(4).add(1)
  /** A material for the squares: the snow of a land, given its color, its slope without tracks from the slope of the snow's top and how fresh it is, 0 to 1. */
  function clad(color:T.Node<'vec3'>,slope:Place,fresh:Node=float(1)){
    const material=new T.MeshStandardNodeMaterial({roughness:1}),bumpy=slope.add(relief.xy.mul(near).mul(crisp)).toVar()
    material.positionNode=vec3(positionLocal.x,corner.w,positionLocal.z)
    // In the world, not by the squares, whose sizes would bend it.
    material.normalNode=cameraViewMatrix.mul(vec4(normalize(vec3(bumpy.x.negate(),1,bumpy.y.negate())),0)).xyz.normalize()
    material.colorNode=color.mul(inTrack)
    glint(material,fresh.mul(smoothstep(.06,.01,relief.z.abs())))
    return material
  }
  // Wind ripples and grain, which fade before they would flicker. The evening's sun lies so low that it would light one side of each and leave the other blue.
  const gentle=night.add(daylight).sub(1).oneMinus().mul(crisp)
  const ripple=noiseAt(vec2(p.x.mul(1.1).add(p.y.mul(.5)),p.y.mul(3.4))).sub(.5).mul(smoothstep(45,12,far)),grainy=noiseAt(p.mul(31)).sub(.5).mul(smoothstep(9,3,far))
  const bumpy=corner.xy.add(gentle.mul(vec2(ripple.mul(.02).add(grainy.mul(.05)),ripple.mul(.04).add(noiseAt(p.mul(31).add(17)).sub(.5).mul(smoothstep(9,3,far)).mul(.05)))))
  const photo=surveyed(place,int(level.sub(FINE).max(0))).zw,there=surveyed(place,int(level.sub(FINE).max(0))),bright=mix(brightness(vec3(place.x,0,place.y),photo),float(.9),smoothstep(0,.02,heapedAt(place,there))).toVarying()
  const material=clad(white.mul(bright),bumpy)

  // The land lies lower where it is deep under the snow, whose corners are elsewhere, and has the tracks farther off.
  const sunk=(q:Place)=>Fn(()=>{
    const sunk=float(0).toVar(),away=q.sub(middle).length().toVar(),reach=spacing(FINE+1)*QUADS/2
    If(snow.greaterThan(0).and(away.lessThan(reach)),()=>{sunk.assign(smoothstep(.2,.5,risen(q,surveyed(q,int(1)).y)).mul(smoothstep(reach,reach*.8,away)).mul(.35))})
    return sunk
  })()
  // The town's goes well below all snow once it is winter: its triangles are up to 10 m wide and cut across hollows, 2 m over the ground at the foot of a bank.
  const buried=(q:Place)=>smoothstep(.9,1,snow).mul(smoothstep(100,80,q.sub(middle).length())).mul(2.3)
  for(const m of [land,strip]){
    m.positionNode=positionLocal.sub(vec3(0,buried(positionLocal.xz),0))
    m.colorNode=(m.colorNode as T.Node<'vec3'>).mul(mix(vec3(1),marked(),snow))
  }

  // One set of corners for all squares. A square leaves out the middle, where the next finer one is, which may lie a quad off either way.
  const row=QUADS+1,at=new Float32Array(row*row*3),holes=new Map<string,number>()
  const whole=QUADS*QUADS*6,ring=whole*3/4,index=new Uint16Array(whole+9*ring)
  let ends=0
  for(let i=0;i<row;i++)for(let j=0;j<row;j++)at.set([i-QUADS/2,0,j-QUADS/2],(i*row+j)*3)
  const quads=(hole:(i:number,j:number)=>boolean)=>{
    for(let i=0;i<QUADS;i++)for(let j=0;j<QUADS;j++)if(!hole(i,j)){const a=i*row+j;index.set([a,a+1,a+row+1,a,a+row+1,a+row],ends);ends+=6}
  }
  quads(()=>false)
  for(const u of [-1,0,1])for(const v of [-1,0,1]){
    holes.set(u+','+v,ends)
    const inside=(i:number,u:number)=>i>=QUADS/4+u&&i<QUADS*3/4+u
    quads((i,j)=>inside(i,u)&&inside(j,v))
  }
  const corners=new T.BufferAttribute(at,3),order=new T.BufferAttribute(index,1),group=new T.Group()
  const squares=Array.from({length:LEVELS},(_,n)=>{
    const geometry=new T.BufferGeometry().setAttribute('position',corners).setIndex(order),mesh=new T.Mesh(geometry,material),s=spacing(n)
    geometry.setDrawRange(0,whole)
    mesh.frustumCulled=false;mesh.receiveShadow=true;mesh.matrixAutoUpdate=false
    mesh.scale.set(s,1,s);mesh.userData={level:n,middle:new T.Vector2()}
    group.add(mesh)
    return mesh
  })
  group.visible=false
  scene.add(group)

  // The posts of each layer that are filled in: from i0 up to i1 and from j0 up to j1.
  const filled=Array.from({length:LAYERS},()=>({i0:0,i1:0,j0:0,j1:0}))
  const wrap=(i:number,n:number)=>((i%n)+n)%n
  function fill(layer:number,i:number,j:number){
    const s=CELL*2**layer,k=(layer*POSTS*POSTS+wrap(j,POSTS)*POSTS+wrap(i,POSTS))*4
    survey(i*s,j*s,layer>1?s:0,posts,k)
    const x=i*s,z=j*s
    // The fell has no photo.
    if(x<EDGE&&z>TOP||upland(z)){posts[k+3]=0;return}
    const leg=legAt(x,z),[u,v]=leg.turned?photoAt(leg,z,x-across(leg,z)):photoAt(leg,x,z-across(leg,x))
    posts[k+2]=u;posts[k+3]=v
  }
  // One step towards a layer that reaches `half` posts round (ci, cj): the snow of a tile, or a row of posts. False if it is there.
  function extend(layer:number,ci:number,cj:number,half:number){
    const r=filled[layer],s=CELL*2**layer,[a0,a1,b0,b1]=[ci-half,ci+half,cj-half,cj+half]
    if(r.i0<=a0&&r.i1>=a1&&r.j0<=b0&&r.j1>=b1)return false
    // What is too far off to share the map goes.
    r.i0=Math.max(r.i0,ci-POSTS/2);r.i1=Math.min(r.i1,ci+POSTS/2);r.j0=Math.max(r.j0,cj-POSTS/2);r.j1=Math.min(r.j1,cj+POSTS/2)
    if(r.i0>=r.i1||r.j0>=r.j1)Object.assign(r,{i0:a0,i1:a0,j0:b0,j1:b1})
    const column=r.i1<a1?r.i1:r.i0>a0?r.i0-1:undefined,line=column===undefined?r.j1<b1?r.j1:r.j0-1:0
    const cells=column===undefined?Array.from({length:r.i1-r.i0},(_,n)=>[r.i0+n,line]):Array.from({length:r.j1-r.j0},(_,n)=>[column,r.j0+n])
    if(layer<2)for(let n=0;n<cells.length;n+=8)if(lay(cells[n][0]*s,cells[n][1]*s))return true
    for(const [i,j] of cells)fill(layer,i,j)
    if(column===undefined){if(line===r.j1)r.j1++;else r.j0--}else if(column===r.i1)r.i1++;else r.i0--
    heights.addLayerUpdate(layer);heights.needsUpdate=true
    return true
  }

  // Which tile of tracks each layer has, and whether it is blank.
  const kept=[fine,coarse].map(()=>Array.from({length:WIDE*WIDE},()=>({i:NaN,j:NaN,blank:true}))),blank=untouched()
  function thin(k:number,i:number,j:number){
    // A tile of tracks as its share of a layer of the coarse map: the mean of every 4 by 4 cells.
    const cells=pressedAt(i,j)?.cells,n=COARSE/TILES,from=k*COARSE*COARSE+(wrap(j,TILES)*COARSE+wrap(i,TILES))*n
    for(let b=0;b<n;b++)for(let a=0;a<n;a++){
      let sum=0
      if(cells)for(let v=0;v<4;v++)for(let u=0;u<4;u++)sum+=Math.max(0,cells[((b*4+v)*SIDE+a*4+u)*4]-FLAT)
      coarseCells[from+b*COARSE+a]=sum/16
    }
    return !!cells
  }
  function redraw(x:number,z:number){
    for(const [n,map] of [fine,coarse].entries()){
      const wide=SIDE*GRAIN*(n?TILES:1),ci=Math.round(x/wide),cj=Math.round(z/wide)
      for(let i=ci-WIDE/2;i<ci+WIDE/2;i++)for(let j=cj-WIDE/2;j<cj+WIDE/2;j++){
        const k=wrap(j,WIDE)*WIDE+wrap(i,WIDE),was=kept[n][k],here=was.i===i&&was.j===j
        if(!n){
          if(here&&!changed.has(tileKey(i,j)))continue
          const cells=pressedAt(i,j)?.cells
          if(cells||!was.blank){fineCells.set(cells??blank,k*blank.length);map.addLayerUpdate(k);map.needsUpdate=true}
          kept[n][k]={i,j,blank:!cells}
        }else{
          let any=!was.blank&&here,touched=false
          for(let a=0;a<TILES;a++)for(let b=0;b<TILES;b++){
            const u=i*TILES+a,v=j*TILES+b
            if(here&&!changed.has(tileKey(u,v))||was.blank&&!pressedAt(u,v))continue
            any=thin(k,u,v)||any;touched=true
          }
          if(touched){map.addLayerUpdate(k);map.needsUpdate=true}
          kept[n][k]={i,j,blank:!any}
        }
      }
    }
    changed.clear()
  }

  const goal=new T.Vector3()
  let ti=NaN,tj=NaN,cold=false,much=heaping()
  return {material,group,clad,sunk,marked,slope:corner.xy,
    /** Gives the squares the material of a land, that of the town or one from `clad`. */
    dress(worn:T.MeshStandardNodeMaterial){for(const mesh of squares)mesh.material=worn},
    /** 1 where nothing has gone through the snow, down to 0 in a track, near the camera. */
    whole:(p:Place)=>tracked.greaterThan(0).and(p.sub(cameraPosition.xz).length().lessThan(40)).select(smoothstep(.06,.02,widely(p).x),float(1)),
    update(eye:T.Vector3,ahead:T.Vector3,pace:number,first=0){
      if(!snow.value){
        if(cold){cold=false;group.visible=false;smoothOver();tracked.value=0}
        return true
      }
      if(!cold){cold=true;thaw();for(const r of filled)r.i1=r.i0}
      if(much!==heaping()){much=!much;if(much)for(const r of filled)r.i1=r.i0}
      goal.copy(eye).addScaledVector(ahead,pace<Infinity?0:QUADS*GRAIN*.45)
      // The squares lie on corners of the next one, so each moves by two quads at a time.
      const home=(n:number,v:number)=>Math.round(v/spacing(n)/2)*2,most=performance.now()+(pace<Infinity?4*pace:2)
      let ready=true
      for(let layer=LAYERS-1;layer>=0;layer--){
        const n=layer+FINE,ci=home(n,goal.x),cj=home(n,goal.z)
        // The finer squares and slopes reach a post or two past the square itself.
        while(extend(layer,ci,cj,QUADS/2+4))if(pace<Infinity&&performance.now()>most){ready=false;break}
        while(ready&&performance.now()<most&&extend(layer,ci,cj,POSTS/2));
      }
      if(!ready)return false
      middle.value.set(goal.x,goal.z);thick.value=scale(goal.z)/snow.value;heap.value=upland(goal.z)?0:heaped.value
      for(const [n,mesh] of squares.entries()){
        const s=spacing(n),x=home(n,goal.x)*s,z=home(n,goal.z)*s
        mesh.visible=n>=first
        mesh.position.set(x,0,z);mesh.userData.middle.set(x,z);mesh.updateMatrix();mesh.matrixWorldNeedsUpdate=true
        const inner=(v:number)=>Math.round((home(n-1,v)*spacing(n-1)-home(n,v)*s)/s)
        if(n>first)mesh.geometry.setDrawRange(holes.get(inner(goal.x)+','+inner(goal.z))!,ring);else mesh.geometry.setDrawRange(0,whole)
      }
      const wide=SIDE*GRAIN,i=Math.round(goal.x/wide),j=Math.round(goal.z/wide)
      if(changed.size||i!==ti||j!==tj){if(changed.size)tracked.value=1;ti=i;tj=j;redraw(goal.x,goal.z)}
      group.visible=true
      return true
    },
  }
}
