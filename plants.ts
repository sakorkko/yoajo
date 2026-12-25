import * as T from 'three/webgpu'
import {attribute,cameraPosition,cos,dFdx,dFdy,float,interleavedGradientNoise,mix,positionGeometry,positionViewDirection,renderGroup,screenCoordinate,sin,smoothstep,texture,transformNormalToView,uniform,varying,vec2,vec3} from 'three/tsl'
import {barn} from './disco.js'
import {altitude} from './elevation.js'
import {ditch} from './ditches.js'
import {inHedge} from './hedges.js'
import {drop} from './levels.js'
import {onRailway} from './railway.js'
import {grid} from './cells.js'
import {at,outlines} from './sideroads.js'
import {autumn,dyed,frosted,snow,turning,white} from './season.js'
import {cutout} from './stage.js'
import {onPiste} from './pistes.js'
import {groundHeight,onGrass,onVerge} from './surfaces.js'
import town from './town.js'
import type {Tree} from './trees.js'
import {gust,lean,wet,wind} from './weather.js'
import {REACH as TURF,addTurf} from './turf.js'
import type {ground} from './stage.js'
import vegetation from './vegetation.json' with {type:'json'}

// The grass, flowers and bushes of all the land: the roadsides, what vegetation.json says grows in the open, and the
// floor of the woods. There would be millions of plants, so only those near the camera exist: they are sown a square of land
// at a time, the same way each time, and fewer of them stand the farther off the square is. Beyond them, out to where the
// haze takes over, rows of them SPAN metres wide stand in for the lot, as one looks at those from the side. The short grass between
// them is turf.ts's.

// Cells of plants.webp, four a row: what grows in summer, and what is left standing of it in winter (undefined under the snow).
const GRASS=0,SEDGE=1,FIREWEED=2,YELLOW=3,UMBEL=4,WILLOW=5,BIRCH=6,LOW=7
const size=23,REACH=115,FAR=420,SPAN=5
const key=(i:number,j:number)=>i*65536+j
const hash=(a:number,b:number)=>{const s=Math.sin(a*127.1+b*311.7)*43758.5453;return s-Math.floor(s)}
// Smooth noise, 0 to 1, for where a kind grows in a patch.
function patch(x:number,z:number,n:number){
  const i=Math.floor(x),j=Math.floor(z),u=x-i,v=z-j,s=u*u*(3-2*u),t=v*v*(3-2*v),h=(a:number,b:number)=>hash(i+a+n*57,j+b)
  return (h(0,0)*(1-s)+h(1,0)*s)*(1-t)+(h(0,1)*(1-s)+h(1,1)*s)*t
}

// What grows where, outlined on the orthophoto; a later area lies on top of an earlier one, so each square knows the ones that touch it from the last on.
const areas=vegetation as [kind:string,...coords:number[]][],areasAt=grid(size)
for(let n=areas.length;n--;){
  let west=Infinity,east=-Infinity,north=Infinity,south=-Infinity
  for(let i=1;i<areas[n].length;i+=2){
    const x=areas[n][i] as number,z=areas[n][i+1] as number
    west=Math.min(west,x);east=Math.max(east,x);north=Math.min(north,z);south=Math.max(south,z)
  }
  areasAt.add(n,west,north,east,south)
}
function within(c:readonly (string|number)[],x:number,z:number){
  let odd=false
  for(let i=1,j=c.length-2;i<c.length;j=i,i+=2){
    const a=c[i] as number,b=c[i+1] as number,u=c[j] as number,v=c[j+1] as number
    if(b>z!==v>z&&x<a+(z-b)/(v-b)*(u-a))odd=!odd
  }
  return odd
}
function outlined(x:number,z:number){
  for(let end=areasAt.at(x,z),k=areasAt.next(0,end);k;k=areasAt.next(k,end))if(within(areas[areasAt.id(k)],x,z))return areas[areasAt.id(k)][0]
}
// The lawns that somebody is paid to mow, within 25 m of a building of the municipality or the parish. The churchyard and the pitch are `kept` in vegetation.json.
const tended=[...town.buildings.filter(([type])=>['school','public','hospital','sports_hall'].includes(type)).map(b=>b[2]),...town.churches].map(c=>{
  const xs=c.map(p=>p[0]),zs=c.map(p=>p[1])
  return {x0:Math.min(...xs)-25,x1:Math.max(...xs)+25,z0:Math.min(...zs)-25,z1:Math.max(...zs)+25}
})
const grows=(x:number,z:number)=>onGrass(x,z)&&!onRailway(x,z)&&!inHedge(x,z)&&Math.hypot(x-barn.x,z-barn.z)>5
// Plants a square metre. Where nobody has outlined anything it is a `yard` near a house, the `floor` of a wood by trees, or else `rough`.
const thick:Record<string,number>={kept:.01,lawn:.045,yard:.045,meadow:1.4,crop:1.5,wet:1.5,scrub:.9,rough:1.2,floor:.6,bare:0},STEP=.8
// How much of a square's plants stand, by its least distance from the camera in squares.
const FULL=1.21,FEWER=.21,share=(d:number)=>Math.min(1,FULL-FEWER*d)

export function addPlants(scene:T.Scene,trees:Tree[],picture:HTMLImageElement,under:Awaited<ReturnType<typeof ground>>['under'],whole:(p:T.Node<'vec2'>)=>T.Node<'float'>){
  const map=new T.Texture(picture)
  map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;map.needsUpdate=true
  const rows=grid(size),ROWS=32768
  outlines.forEach(({line:{profile:{ditch,surface,rank}},rows:stations},l)=>{
    if(ditch||surface==='gravel'&&rank>=3)stations.forEach(({x,z,double},r)=>{if(!double)rows.add(l*ROWS+r,x,z)})
  })
  const wood=new Set(trees.filter(t=>t.kind!=='bush').map(t=>key(Math.floor(t.x/size),Math.floor(t.z/size))))
  const homes=new Set(town.buildings.flatMap(([,,[[x,z]]])=>[-1,0,1].flatMap(a=>[-1,0,1].map(b=>key(Math.floor(x/size)+a,Math.floor(z/size)+b)))))

  function kindAt(x:number,z:number){
    const k=key(Math.floor(x/size),Math.floor(z/size)),kind=outlined(x,z)??(homes.has(k)?'yard':wood.has(k)?'floor':'rough')
    return (kind==='lawn'||kind==='yard')&&tended.some(b=>x>b.x0&&x<b.x1&&z>b.z0&&z<b.z1)?'kept':kind
  }
  // Tall grass with flowers in patches among it.
  function wild(x:number,z:number,h:(m:number)=>number):[kind:number,height:number]{
    if(h(7)<.45&&patch(x*.035,z*.035,2)>.78)return [FIREWEED,.8+.55*h(6)]
    if(h(7)<.3&&patch(x*.05,z*.05,3)>.62)return [UMBEL,.6+.45*h(6)]
    if(h(7)<.3&&patch(x*.06,z*.06,4)>.62)return [YELLOW,.5+.35*h(6)]
    return [patch(x*.09,z*.09,1)>.55?SEDGE:GRASS,.45+.55*h(6)]
  }
  // A plant of a kind of land. A negative sign is for what lies under the snow in winter, mown or harvested.
  function pick(land:string,x:number,z:number,h:(m:number)=>number):[kind:number,height:number,sign?:number]{
    if(land==='kept'||land==='lawn'||land==='yard')return [YELLOW,.2+.1*h(6),-1]
    if(land==='crop')return [GRASS,.5+.15*h(6),-1]
    if(land==='wet')return [SEDGE,.8+.6*h(6)]
    if(land==='scrub'&&h(8)<.2)return [h(9)<.6?WILLOW:BIRCH,1+2*h(6)**2]
    if(land==='floor')return h(7)<.5?[LOW,.6+.6*h(6)]:h(7)<.9?[h(7)<.7?GRASS:SEDGE,.3+.35*h(6)]:[h(7)<.96?WILLOW:BIRCH,.9+1.8*h(6)**2]
    return wild(x,z,h)
  }
  function sow(i:number,j:number){
    const plants:number[][]=[]
    const plant=(x:number,z:number,seed:number,[kind,height,sign=1]:ReturnType<typeof pick>)=>plants.push([x,groundHeight(x,z)-.04,z,height,seed*40,kind,sign*(.8+.4*hash(seed,3)),hash(seed,4)])
    for(let end=rows.at(i*size,j*size),k=rows.next(0,end);k;k=rows.next(k,end)){
      const l=Math.floor(rows.id(k)/ROWS),r=rows.id(k)%ROWS,{line:{profile:{shoulder,half,ditch:deep,walk=0}},rows:stations}=outlines[l],row=stations[r]
      for(const side of [-1,1])for(let n=0;n<(deep?64:18);n++){
        const seed=l*31.7+r*2.39+n*.0713+side*.31,h=(m:number)=>hash(seed,m)
        // Thicker towards the road, where the camera is.
        const o=deep?.15+6.6*h(1)**1.25:.1+2.4*h(1),along=(h(2)-.5)*3
        const [px,pz]=at(row,side*(Math.max(row.w,half)+shoulder+(side>0&&walk?.2+walk:0)+o)),x=px-row.nz*along,z=pz+row.nx*along
        // Where nothing is dug the verge is mown, in front of houses and at junctions, and beside a gravel road where it crosses a lawn.
        if(deep&&!ditch(x,z)&&o<5.3||!grows(x,z)||!deep&&['kept','lawn'].includes(kindAt(x,z)))continue
        if(o<.9||!deep)plant(x,z,seed,[patch(x*.09,z*.09,1)>.55?SEDGE:GRASS,.16+.2*h(6)])
        else if(o>4.6&&h(8)<.05&&patch(x*.05,z*.05,5)>.48)plant(x,z,seed,[h(9)<.6?WILLOW:BIRCH,1+1.5*h(6)])
        else plant(x,z,seed,wild(x,z,h))
      }
    }
    for(let a=0;a<size;a+=STEP)for(let b=0;b<size;b+=STEP){
      const seed=i*17.3+j*5.77+a*3.19+b*.0837,h=(m:number)=>hash(seed,m),x=i*size+a+STEP*h(1),z=j*size+b+STEP*h(2)
      const land=grows(x,z)?kindAt(x,z):onVerge(x,z)?'lawn':'bare'
      if(h(5)<thick[land]*STEP*STEP)plant(x,z,seed,onPiste(x,z)?[GRASS,.3+.2*h(6),-1]:pick(land,x,z,h))
    }
    // The ones that also stand from afar come first. Luck becomes the rank, so that the shader has shrunk just those that a square leaves out.
    plants.sort((a,b)=>a[7]-b[7]).forEach((p,n)=>p[7]=n/plants.length)
    return new Float32Array(plants.flat())
  }
  function sowRows(i:number,j:number){
    const plants:number[]=[],side=2*size,gap=side/8
    for(let a=0;a<side;a+=gap)for(let b=0;b<side;b+=gap){
      const seed=i*17.3+j*5.77+a*3.19+b*.0837,h=(m:number)=>hash(seed,m),x=i*side+a+gap*h(1),z=j*side+b+gap*h(2),turn=seed*40,c=Math.cos(turn)*SPAN/2,s=Math.sin(turn)*SPAN/2
      // Neither row of the cross may reach out over a road.
      if(![[0,0],[c,s],[-c,-s],[-s,c],[s,-c]].every(([u,w])=>grows(x+u,z+w))||onPiste(x,z))continue
      const land=kindAt(x,z),[kind,height,sign=1]=pick(land,x,z,h)
      if(thick[land]>.1)plants.push(x,altitude(x,z)-drop.land-.04,z,height,turn,kind,sign*(.8+.4*hash(seed,3)),hash(seed,4))
    }
    return new Float32Array(plants)
  }

  const group=new T.Group(),nearEnd=uniform(REACH).setGroup(renderGroup),turfEnd=uniform(TURF).setGroup(renderGroup),rowsThere=uniform(1).setGroup(renderGroup)
  // How far they are to stand and how far they are sown, in which they grow and wither before one's eyes: so little at a time that nobody sees it.
  const goal={near:REACH,turf:TURF,rows:1},nearSown={value:REACH},rowsSown={value:FAR}
  function ease(pace:number){
    const by=pace<Infinity?1:.006,step=(u:{value:number},to:number,all:number)=>{u.value+=T.MathUtils.clamp(to-u.value,-by*all,by*all)}
    step(nearEnd,goal.near,REACH);step(turfEnd,goal.turf,TURF);step(rowsThere,goal.rows,1)
    nearSown.value=Math.max(goal.near,nearEnd.value>goal.near?REACH:0);rowsSown.value=goal.rows||rowsThere.value?FAR:0
  }
  scene.add(group)
  /** Draws a layer of plants, sown by the square, and returns what keeps those within `now` of the camera sown, `reach` at most. */
  function layer(side:number,reach:number,now:{value:number},most:number,rows:boolean,sow:(i:number,j:number)=>Float32Array,stands:(d:number)=>number){
    const quad=new T.InstancedBufferGeometry()
    quad.setAttribute('position',new T.Float32BufferAttribute([-.5,0,0,.5,0,0,-.5,1,0,.5,1,0, 0,0,-.5,0,0,.5,0,1,-.5,0,1,.5],3))
    quad.setAttribute('uv',new T.Float32BufferAttribute([0,0,1,0,0,1,1,1,0,0,1,0,0,1,1,1],2))
    quad.setIndex([0,1,2,1,3,2,4,5,6,5,7,6])
    // No DynamicDrawUsage: three.js would send the whole buffer every frame.
    const data=new T.InstancedInterleavedBuffer(new Float32Array(most*8),8)
    quad.setAttribute('spot',new T.InterleavedBufferAttribute(data,4,0));quad.setAttribute('look',new T.InterleavedBufferAttribute(data,4,4))
    quad.instanceCount=0
    const spot=attribute<'vec4'>('spot','vec4'),look=attribute<'vec4'>('look','vec4'),{x:turn,y:kind,z:signed,w:luck}=look,shade=signed.abs()
    const leafy=kind.greaterThan(WILLOW-.5),low=kind.greaterThan(LOW-.5),flower=kind.greaterThan(SEDGE+.5)
    // In winter half of the stalks stand out of the snow, dry, and the bushes are bare.
    // Each shrinks into the ground as the season turns and comes up as what it is in the other, in its own time.
    const own=snow.mul(1.6).sub(luck.mul(13).fract().mul(.6)).clamp(),frozen=own.greaterThan(.5)
    const cell=frozen.select(leafy.select(kind.add(5),flower.select(float(9),float(8))),kind)
    const left=low.select(float(0),leafy.select(float(1),luck.lessThan(.55).and(signed.greaterThan(0)).select(flower.select(float(.85),float(.65)),float(0))))
    // In autumn what grows on a field is stubble, and a lawn has no flowers.
    const mown=signed.lessThan(0).select(flower.select(float(0),float(.22)),float(1))
    // Grass turns to straw, fireweed to crimson, and bushes to what the trees do. Of the dwarf shrubs bilberry is red, and lingonberry stays green.
    const tint=(from:number[],to:number[],by:T.Node<'float'>)=>mix(vec3(from[0],from[1],from[2]),vec3(to[0],to[1],to[2]),by),hue=luck.mul(29).fract()
    const dye=varying(low.select(tint([4.2,.6,.22],[3.4,1.3,.25],hue),leafy.select(tint([1.45,1.45,.12],[3.1,.95,.08],hue.mul(hue)),kind.equal(FIREWEED).select(tint([2.3,.6,.28],[1.8,1.1,.6],hue),tint([1.75,1.35,.62],[1.9,1.2,.42],hue)))))
    const share=varying(turning.mul(low.select(hue.lessThan(.62).select(float(.92),float(.2)),flower.and(leafy.not()).select(float(1),luck.mul(17).fract().mul(.4).add(.6)))))
    // They dissolve with the distance, one by one, before their square leaves them out, while the rows take over. They keep
    // their height, or they would seem to grow out of the ground ahead of the car.
    const far=spot.xz.sub(cameraPosition.xz).length(),end=float(FULL).sub(luck).mul(size/FEWER).min(nearEnd)
    const there=rows?smoothstep(35,90,far).mul(smoothstep(FAR,FAR*.8,far)).mul(rowsThere):smoothstep(end,end.mul(.6),far)
    const height=spot.w.mul(frozen.select(left,float(1))).mul(own.mul(2).sub(1).abs()).mul(mix(float(1),mown,autumn)).mul(there.greaterThan(0).select(float(1),float(0))).mul(rows?float(1):whole(spot.xz))
    const natural=height.mul(leafy.select(float(1.1),flower.select(float(1.5),float(2.1)))),wide=rows?float(SPAN):natural
    const p=positionGeometry,x=p.x.mul(cos(turn)).sub(p.z.mul(sin(turn))),z=p.x.mul(sin(turn)).add(p.z.mul(cos(turn)))
    // Grass bows in waves, flowers nod and bushes only sway.
    const root=spot.xyz.add(vec3(luck.mul(4),0,0)),tall=p.y.mul(height),supple=low.select(float(.16),leafy.select(float(.24),flower.select(float(.5),float(.72))))
    const sway=lean(root,tall,tall.mul(p.y).mul(supple),2.6)
    const material=new T.MeshLambertNodeMaterial({side:T.DoubleSide,alphaTest:.35,...cutout})
    material.positionNode=spot.xyz.add(vec3(x.mul(wide),p.y.mul(height),z.mul(wide)).add(sway))
    // A row repeats its plant.
    const uv=attribute<'vec2'>('uv','vec2'),across=varying(rows?uv.x.mul(float(SPAN).div(natural.max(.8)).round().max(1)):uv.x),up=varying(uv.y),place=varying(vec2(cell.mod(4),cell.div(4).floor()))
    const inCell=(u:T.Node<'float'>)=>vec2(place.x.add(u.mul(.98).add(.01)).div(4),float(1).sub(place.y.add(1).sub(up.mul(.98).add(.01)).div(3)))
    // The steps are taken before the repeat, whose jumps would blur the seams.
    const smooth=inCell(across),drawn=rows?texture(map,inCell(across.fract())).grad(dFdx(smooth),dFdy(smooth)):texture(map,smooth)
    // Darker towards the ground, and a dust of snow on top of what stands in winter.
    const height01=varying(p.y),tone=varying(shade)
    // Bowed over, grass turns its pale side up, so that one sees a gust run through a field. Wet, it is darker with glistening tips.
    const bowed=varying(gust(root).mul(wind).mul(wind).mul(leafy.select(float(.2),float(.55))).mul(p.y)),soaked=mix(float(1),height01.mul(height01).mul(.35).add(.72),wet)
    material.colorNode=mix(frosted(dyed(drawn.rgb,dye,share).mul(height01.mul(.75).add(.5)).mul(tone).mul(mix(vec3(1),vec3(1.75,1.7,1.9),bowed)).mul(soaked),height01.mul(.75)),white,snow.mul(.22))
    material.opacityNode=drawn.a.mul(varying(there).greaterThan(interleavedGradientNoise(screenCoordinate.xy).add(varying(luck).mul(7)).fract()).select(float(1),float(0)))
    // Lit like the ground they stand on, and a little from where one looks, so that headlights catch them.
    material.normalNode=transformNormalToView(vec3(0,1,0)).add(positionViewDirection.mul(.55)).normalize()
    const mesh=new T.Mesh(quad,material)
    mesh.frustumCulled=false;mesh.matrixAutoUpdate=false;mesh.receiveShadow=!rows
    group.add(mesh)

    // The squares about the camera's own, nearest first, with the least distance to each. The ones past `reach` come next.
    const span=Math.ceil(reach/side)+1,steps=Array.from({length:2*span+1},(_,n)=>n-span)
    const around=steps.flatMap(a=>steps.map(b=>({a,b,gap:Math.hypot(Math.max(0,Math.abs(a)-1),Math.max(0,Math.abs(b)-1))}))).filter(s=>s.gap*side<reach+side).sort((s,t)=>s.gap-t.gap)
    let sown=new Map<number,Float32Array>(),ci=Infinity,cj=0,next=0,was=now.value
    return (eye:T.Vector3,pace:number)=>{
      const i=Math.floor(eye.x/side),j=Math.floor(eye.z/side),wider=now.value>was
      // A whole new place takes hundreds of milliseconds, so it is sown for 4 ms a frame, times `pace`, before any of it is drawn. So is what is new when they grow farther off.
      if(wider||pace<Infinity&&(i!==ci||j!==cj)){
        const t=performance.now()
        for(const {a,b,gap} of around){
          const k=key(i+a,j+b)
          if(gap*side>=now.value||sown.has(k))continue
          if(performance.now()-t>4*(pace<Infinity?pace:.5))return
          sown.set(k,sow(i+a,j+b))
        }
      }
      if(now.value!==was){was=now.value;ci=Infinity}
      if(i===ci&&j===cj){
        // Sown ahead, for 2 ms a frame, so that crossing into the next square finds them there.
        for(const t=performance.now();next<around.length&&around[next].gap*side<was+side&&performance.now()-t<2;next++){
          const {a,b}=around[next],k=key(i+a,j+b)
          if(!sown.has(k))sown.set(k,sow(i+a,j+b))
        }
        return
      }
      const before=sown
      sown=new Map();ci=i;cj=j;next=0
      let count=0
      for(const {a,b,gap} of around){
        const k=key(i+a,j+b),inReach=gap*side<was,part=before.get(k)??(inReach?sow(i+a,j+b):undefined)
        if(!part)continue
        sown.set(k,part)
        if(!inReach)continue
        const stand=part.subarray(0,8*Math.min(most-count/8,Math.ceil(part.length/8*stands(gap))))
        data.array.set(stand,count);count+=stand.length
      }
      quad.instanceCount=count/8
      data.clearUpdateRanges();data.addUpdateRange(0,count);data.needsUpdate=true
    }
  }
  // The buffers hold the most that any place needs: about 60,000 plants and 21,000 rows. A full one would cut off the outermost squares.
  const near=layer(size,REACH,nearSown,66000,false,sow,share),far=layer(2*size,FAR,rowsSown,24000,true,sowRows,()=>1)
  const turf=addTurf(group,{grows,onVerge:(x,z)=>onVerge(x,z)&&!inHedge(x,z),kindAt,noise:patch},under,turfEnd)
  /** Keeps the plants round the camera sown. Hiding `group` stops that. `patient` spreads a new place over many frames. */
  return {group,
    /** Has them grow all the way, or only close to the camera. */
    grow(far:boolean){Object.assign(goal,far?{near:REACH,turf:TURF,rows:1}:{near:REACH*.45,turf:TURF/2,rows:0})},
    tall:(x:number,z:number)=>thick[kindAt(x,z)]>.5,
    sowNear(eye:T.Vector3,pace:number){if(group.visible){ease(pace);near(eye,pace);far(eye,pace);turf(eye,pace<Infinity?4*pace:2)}},
  }
}
