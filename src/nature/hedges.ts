import * as T from 'three/webgpu'
import {attribute,cameraPosition,float,hash,mix,normalize,positionGeometry,positionViewDirection,positionWorld,sin,smoothstep,texture,time,transformNormalToView,uniform,varying,vec2,vec3} from 'three/tsl'
import {boxAlong} from '../map/collide.js'
import {altitude} from '../map/elevation.js'
import {drop} from '../map/levels.js'
import {dyed,snow,turning,white} from '../weather/season.js'
import {centreSpan,cutout,kerbOffset,outer,paint,point} from '../render/stage.js'
import {hedges} from './trees.js'
import {gust,noiseAt,wet,wind} from '../weather/weather.js'

// The clipped hedges, spruce (0) and leafy (1). A hedge is a row of pieces a metre long, each an instance of the same two
// shapes, which the shader lays along the hedge: a core with the soil at its foot, painted with sprigs, and the SPRIGS
// that stand out of it near the camera. As in turf.ts the sprigs thin out with the distance, each shrinking to nothing at
// its own, until the core is left.
const SPRIGS=460,REACH=130,LAST=40,ROUND=6.4,SHELL=.09
const left=(d:number)=>LAST*(REACH/d-1)

const segments=hedges.flatMap(([kind,height,width,c])=>Array.from({length:c.length/2-1},(_,k)=>({kind,height,width,a:{x:c[2*k],z:c[2*k+1]},b:{x:c[2*k+2],z:c[2*k+3]},first:!k,last:k===c.length/2-2,length:Math.hypot(c[2*k+2]-c[2*k],c[2*k+3]-c[2*k+1])})))

/** Clipped spruce hedges block, segment by segment; leafy ones stay drivable. */
export const hedgeSolids=segments.filter(s=>!s.kind).map(({a,b,width,length,height})=>boxAlong(a,b,width,length,height))

// The half-metre squares that the hedges and the bare soil at their feet cover.
const beds=new Set<number>(),square=(x:number,z:number)=>Math.floor(x*2)*65536+Math.floor(z*2)
for(const {a,b,width,length} of segments)for(let u=-.4;u<=length+.4;u+=.2)for(let v=-width/2-.4;v<=width/2+.4;v+=.2){
  const nx=(b.x-a.x)/length,nz=(b.z-a.z)/length
  beds.add(square(a.x+nx*u-nz*v,a.z+nz*u+nx*v))
}
/** Whether a hedge or its bare foot is here, where no grass grows. */
export const inHedge=(x:number,z:number)=>beds.has(square(x,z))

function randomSource(seed:number){return ()=>(seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296}

// Four sprigs in a row, growing up from the middle of the cell's foot: spruce, leaves (the last in flower) and bare twigs.
const CELL=256
function paintSprigs(){
  const map=paint(4*CELL,3*CELL,c=>{
    const random=randomSource(3197),{cos,sin,PI}=Math
    c.lineCap='round'
    const line=(x:number,y:number,u:number,v:number,w:number,color:string)=>{c.strokeStyle=color;c.lineWidth=w;c.beginPath();c.moveTo(x,y);c.lineTo(u,v);c.stroke()}
    // A shoot of spruce, dark at its root and lighter in this summer's growth.
    const shoot=(x:number,y:number,a:number,long:number)=>{
      line(x,y,x+cos(a)*long,y+sin(a)*long,3,'#4a3a22')
      for(let d=0;d<long;d+=1.7)for(const side of [-1,1]){
        const f=d/long,b=a+side*(random()*1.15*(1-.45*f)),n=(9+random()*7)*(1-.3*f),px=x+cos(a)*d,py=y+sin(a)*d
        line(px,py,px+cos(b)*n,py+sin(b)*n,1.9,`hsl(${92-10*f+random()*18},${26+random()*14}%,${14+12*f+random()*13}%)`)
      }
    }
    const leaf=(x:number,y:number,a:number,n:number)=>{
      const light=22+random()*16,wide=n*.36
      c.save();c.translate(x,y);c.rotate(a)
      c.fillStyle=`hsl(${84+random()*24},${36+random()*14}%,${light}%)`
      c.beginPath();c.moveTo(0,0);c.quadraticCurveTo(n*.4,-wide*1.5,n,0);c.quadraticCurveTo(n*.4,wide*1.5,0,0);c.fill()
      // One half lies in shade.
      c.fillStyle='rgba(10,40,5,.22)';c.beginPath();c.moveTo(0,0);c.quadraticCurveTo(n*.4,wide*1.5,n,0);c.fill()
      line(0,0,n*.8,0,1,`hsl(80,40%,${light+14}%)`)
      c.restore()
    }
    const fork=(x:number,y:number,a:number,long:number,w:number)=>{
      for(let k=0;k<4;k++){
        a+=(random()-.5)*.4
        const u=x+cos(a)*long/4,v=y+sin(a)*long/4
        line(x,y,u,v,w,`hsl(${18+random()*16},${6+random()*9}%,${30+random()*24}%)`)
        if(w>1.6)fork(u,v,a+(k%2?1:-1)*(.4+random()*.5),long*(.35+random()*.3),w*.66)
        x=u;y=v
      }
    }
    for(let n=0;n<4;n++){
      const x=(n+.5)*CELL,foot=CELL-2
      c.save();c.beginPath();c.rect(n*CELL+2,2,CELL-4,3*CELL);c.clip()
      // Twigs off both sides, each with shorter ones of its own.
      const branch=(x:number,y:number,a:number,long:number,more:number)=>{
        for(let k=0;more&&k<long/19;k++){const d=long*(.12+.7*random());branch(x+cos(a)*d,y+sin(a)*d,a+(random()<.5?-1:1)*(.45+random()*.6),(long-d*.7)*(.35+random()*.35),more-1)}
        shoot(x,y,a,long)
      }
      for(let k=0;k<3;k++)branch(x+(k-1)*14,foot,-PI/2+(k-1)*(.3+random()*.25),CELL*(.6+random()*.2),2)
      for(let k=0;k<8;k++){
        const y=foot+CELL-20-k*20,a=-PI/2+(k%2?1:-1)*(.8+random()*.3),long=(105-k*6)*(.8+random()*.3)
        line(x,y,x+cos(a)*long,y+sin(a)*long,2,'#5c4a2c')
        for(let d=14;d<long+12;d+=9)leaf(x+cos(a)*d,y+sin(a)*d,a+(random()-.5)*2.6,30+random()*17)
      }
      line(x,foot+CELL,x,foot+CELL*.2,3,'#5c4a2c')
      for(let k=0;k<16;k++)leaf(x+(random()-.5)*40,foot+CELL*(.16+.045*k),-PI/2+(random()-.5)*2.4,32+random()*16)
      if(n===3)for(let k=0;k<4;k++){
        const u=x+(random()-.5)*150,v=foot+CELL*(.2+.35*random())
        for(let m=0;m<60;m++){const r=20*Math.sqrt(random()),a=random()*7;c.fillStyle=`hsl(${326+random()*14},${45+random()*20}%,${60+random()*20}%)`;c.beginPath();c.arc(u+cos(a)*r,v+sin(a)*r*.7,2.6,0,7);c.fill()}
      }
      for(let k=0;k<5;k++)fork(x+(k-2)*9,foot+2*CELL,-PI/2+(k-2)*.24,CELL*(.72+random()*.2),4.2)
      c.restore()
    }
  })
  map.premultiplyAlpha=true
  return map
}
// A wall of the sprigs of one row, which repeats. The deep ones are dark, and where it is not `full` one sees through it.
function wall(sprigs:HTMLCanvasElement,row:number,layers:number,full:boolean){
  const map=paint(512,512,(c,w)=>{
    const random=randomSource(row+71)
    if(full){c.fillStyle='#0a1206';c.fillRect(0,0,w,w)}
    for(let layer=0;layer<layers;layer++){
      c.globalCompositeOperation='source-atop';c.fillStyle='rgba(6,10,4,.34)';c.fillRect(0,0,w,w)
      c.globalCompositeOperation='source-over'
      for(let n=0;n<70;n++){
        const x=random()*w,y=random()*w,n4=Math.floor(random()*3),turn=(random()-.5)*2.6,size=105+random()*30
        for(const u of [x-w,x,x+w])for(const v of [y-w,y,y+w])if(u>-size&&u<w+size&&v>-size&&v<w+size){
          c.setTransform(Math.cos(turn),Math.sin(turn),-Math.sin(turn),Math.cos(turn),u,v)
          c.drawImage(sprigs,n4*CELL,row*CELL,CELL,CELL,-size/2,-size/2,size,size)
        }
      }
      c.resetTransform()
    }
  })
  map.premultiplyAlpha=true
  return map
}

// Hedges stand on the raised kerbed verge of Keskustie where they line it, and on the land elsewhere.
function makeHedgeGround(){
  const stations:{s:number,x:number,z:number,rx:number,rz:number}[]=[]
  for(let s=centreSpan[0];s<=centreSpan[1];s+=2){
    const c=point(s,0),r=point(s,1)
    stations.push({s,x:c.x,z:c.z,rx:r.x-c.x,rz:r.z-c.z})
  }
  return (x:number,z:number)=>{
    let best:(typeof stations)[number]|undefined,least=12
    for(const st of stations){
      const d=Math.hypot(x-st.x,z-st.z)
      if(d<least){least=d;best=st}
    }
    if(best){
      const o=(x-best.x)*best.rx+(z-best.z)*best.rz,r=Math.abs(o),side=Math.sign(o)||1
      if(r>=kerbOffset(best.s,side)-.25&&r<=outer(best.s,side)+.25)return point(best.s,o).y
    }
    return altitude(x,z)-drop.land
  }
}

// Where a piece starts and ends; beside them how far along the hedge it is, and its luck. `size` is its height and half its width.
const start=attribute<'vec4'>('start','vec4'),finish=attribute<'vec4'>('finish','vec4'),{x:height,y:half}=attribute<'vec2'>('size','vec2')
const way=normalize(finish.xz.sub(start.xz)),round=height.add(half).mul(2)
// The point `q` metres round the hedge from the middle of its top, `inset` under its surface, with the direction out of it and the one up along it.
function surface(along:T.Node<'float'>,q:T.Node<'float'>,inset:number){
  const side=q.sign(),over=q.abs().sub(half),corner=smoothstep(.3,0,over.abs()).mul(.07),s=start.w.add(along.mul(start.xz.distance(finish.xz)))
  const flat=smoothstep(.2,-.2,over),out=normalize(vec2(side.mul(flat.oneMinus()),flat.add(.12)))
  // Nobody clips quite straight.
  const uneven=sin(s.mul(2.1).add(side)).add(sin(s.mul(5.3).add(q.mul(2.7)))).mul(.018)
  const y=height.sub(over.max(0)).sub(corner).add(uneven.mul(flat)),x=q.abs().min(half).sub(corner).add(uneven.mul(flat.oneMinus())).mul(side).mul(y.div(height).mul(-.1).add(1))
  const world=(v:T.Node<'vec2'>)=>vec3(way.y.mul(v.x).negate(),v.y,way.x.mul(v.x)),at=vec2(x,y).sub(out.mul(inset))
  return {at:mix(start.xyz,finish.xyz,along).add(world(at)),out:world(out),up:world(vec2(side.mul(flat).negate(),flat.oneMinus())),y,flat,s}
}
// Wind only stirs a clipped hedge on its surface.
const stir=(p:T.Node<'vec3'>,by:T.Node<'float'>)=>{
  const s=sin(time.mul(5.3).sub(p.x.mul(1.9)).add(p.y.mul(3)).add(p.z.mul(1.3)))
  return p.add(vec3(s,s.mul(.6),s.mul(-.7)).mul(wind.mul(wind).mul(gust(p)).mul(by)))
}

/** Adds the hedges to `parent`. `sunward` always points to the sun or the moon. */
export function addHedges(parent:T.Group,sunward:T.Vector3){
  const art=paintSprigs(),sheet=art.image as HTMLCanvasElement
  // The core: rows round the hedge from soil to soil. The soil, rows 1.5 and 2, starts inside the foot, apart from the wall, and is gone in winter.
  const rows=[-2,-1.5,...Array.from({length:17},(_,i)=>i/8-1),1.5,2],grid:number[]=[],cells:number[]=[],STEPS=3
  for(let i=0;i<=STEPS;i++)for(const [j,f] of rows.entries()){
    const v=grid.length/3
    grid.push(i/STEPS,f,0)
    if(i&&j&&Math.abs(f+rows[j-1])!==2.5)cells.push(v-rows.length-1,v-rows.length,v-1,v-rows.length,v,v-1)
  }
  const corners:number[]=[],quads:number[]=[]
  for(let n=0;n<SPRIGS;n++){corners.push(-1,0,n,1,0,n,-1,1,n,1,1,n);quads.push(4*n,4*n+1,4*n+2,4*n+1,4*n+3,4*n+2)}
  const shapes=[[grid,cells],[corners,quads]].map(([p,i])=>({position:new T.Float32BufferAttribute(p,3),index:new T.Uint16BufferAttribute(i,1)}))

  const ray=uniform(sunward).normalize()
  const materials=([0,1] as const).map(kind=>{
    const walls=kind?[wall(sheet,1,2,false),wall(sheet,2,1,false)]:[wall(sheet,0,4,true)]
    const material=()=>new T.MeshLambertNodeMaterial({side:T.DoubleSide,alphaTest:.4,...cutout})
    // Wet leaves are darker, but for those that lie flat and shine.
    const soaked=(flat:T.Node<'float'>)=>mix(float(1),flat.mul(.3).add(.7),wet)
    // Snow lies on the top, with gaps, and here and there on the sides.
    const lying=(s:T.Node<'float'>,q:T.Node<'float'>,flat:T.Node<'float'>)=>smoothstep(.66,.76,noiseAt(vec2(s,q.mul(1.6)).mul(3.7)).mul(.55).add(noiseAt(vec2(s,q).mul(23)).mul(.45)).add(flat.mul(kind?.38:.45)).sub(kind?.03:0).sub(snow.oneMinus().mul(.85)))
    // A hedge casts no shadow on itself, which would flicker: its own shade is in its colours. So its shadows are looked up where the light passes over it.
    const lit=(m:T.MeshLambertNodeMaterial,y:T.Node<'float'>)=>{m.receivedShadowPositionNode=positionWorld.add(varying(ray.mul(height.sub(y).add(.2).div(ray.y.max(.12)))))}
    // Leaves let light through, so that those on the shady side get some too.
    const facing=(out:T.Node<'vec3'>)=>transformNormalToView(normalize(out.add(vec3(0,kind?.8:.35,0)))).add(positionViewDirection.mul(.4)).normalize()

    // A leafy hedge turns yellow and orange, in parts.
    const turned=(leaf:T.Node<'vec3'>,s:T.Node<'float'>)=>{const at=noiseAt(vec2(s.div(3),7));return kind?dyed(leaf,mix(vec3(1.7,1.3,.15),vec3(2.9,.85,.08),at),turning.mul(.95)):leaf}

    const core=material()
    {
      const f=positionGeometry.y,q=f.clamp(-1,1).mul(round).div(2),{at,out,y,flat,s}=surface(positionGeometry.x,q,SHELL),soil=f.abs().greaterThan(1.2)
      const foot=mix(start.xyz,finish.xyz,positionGeometry.x),across=f.abs().sub(1.5).mul(.9).add(half).sub(.12).mul(f.sign()).mul(snow.oneMinus())
      core.positionNode=soil.select(foot.add(vec3(way.y.mul(across).negate(),f.abs().sub(1.75).mul(-.18).sub(snow),way.x.mul(across))),stir(at,flat.mul(.01)))
      const place=varying(vec2(s,q)),rim=varying(f.abs()),earth=rim.greaterThan(1.45),spread=place.div(1.15)
      const seen=walls.map(map=>texture(map,spread)),drawn=kind?mix(seen[0],seen[1],snow):seen[0]
      const low=varying(smoothstep(0,.7,y).mul(.5).add(.5)),top=varying(flat),ground=vec3(.072,.054,.034).mul(noiseAt(vec2(place.x.mul(31),rim.mul(23))).mul(.9).add(noiseAt(vec2(place.x.mul(7),rim.mul(5))).mul(.5)).add(.25)).mul(soaked(float(0)))
      core.colorNode=earth.select(ground,mix(turned(drawn.rgb.div(drawn.a.max(.05)),place.x).mul(low).mul(kind?.75:.85).mul(soaked(top)),white,lying(place.x,place.y,top)))
      core.opacityNode=earth.select(noiseAt(vec2(place.x.mul(9),place.y.sign().mul(7))).mul(.5).add(noiseAt(vec2(place.x.mul(38),rim.mul(30))).mul(.35)).add(1.38).sub(rim).mul(2.5).add(.2),drawn.a)
      core.normalNode=facing(varying(soil.select(vec3(0,1,0),out)))
      lit(core,soil.select(height.add(.2),y))
    }
    const sprig=material()
    {
      const {x:edge,y:up,z:n}=positionGeometry,luck=finish.w,r=(m:number)=>hash(luck.mul(9000).add(n.mul(7)).add(m*1013)),even=(k:number,m:number)=>n.mul(k).add(luck.mul(m)).fract()
      const q=even(.7548777,1).sub(.5).mul(round),along=even(.5698403,17),{at,out,up:rise,y,flat,s}=surface(along,q,.13)
      // A low hedge has fewer sprigs, for as many to each square metre.
      const rank=n.mul(float(ROUND).div(round)),far=at.distance(cameraPosition),end=float(LAST*REACH).div(rank.add(LAST))
      const there=smoothstep(end,end.mul(.65),far).mul(rank.lessThan(SPRIGS).select(1,0)).mul(far.mul(.008).add(1)).mul(r(1).mul(.45).add(.75))
      const axis=normalize(out.mul(r(2).mul(.7).add(.35)).add(rise.mul(r(3).mul(.5).add(.5))).add(vec3(way.x,0,way.y).mul(r(4).sub(.5).mul(1.3))))
      const broad=normalize(axis.cross(out.add(vec3(way.x,0,way.y).mul(r(5).sub(.5).mul(1.2)))))
      sprig.positionNode=stir(at.add(broad.mul(edge.mul(.13).mul(there))).add(axis.mul(up.mul(.25).mul(there))),up.mul(kind?.05:.015))
      const u=varying(edge.mul(.5).add(.5)),v=varying(up),column=kind?height.lessThan(1.15).select(n.mod(4),n.mod(3)):n.mod(4),row=kind?snow.greaterThan(r(11).mul(.8).add(.1)).select(float(2),float(1)):float(0)
      const drawn=texture(art,vec2(varying(column).add(u),float(3).sub(varying(row)).sub(1).add(v)).div(vec2(4,3)))
      const low=varying(smoothstep(0,.7,y).mul(.5).add(.5).mul(r(6).mul(.5).add(.75))),top=varying(flat),place=varying(vec2(s,q))
      // Some shoots are this summer's, light and yellowish.
      const young=varying(smoothstep(.62,.9,r(7)).mul(.6)).mul(v)
      const lean=turned(drawn.rgb.div(drawn.a.max(.05)),place.x).mul(mix(.45,1.25,v)).mul(low).mul(mix(vec3(1),vec3(1.7,1.55,1.1),young.mul(snow.oneMinus())))
      sprig.colorNode=mix(lean.mul(soaked(top)),white,lying(place.x,place.y,top).mul(smoothstep(.05,.3,v)))
      sprig.opacityNode=drawn.a
      sprig.normalNode=facing(varying(out.add(vec3(r(8),r(9),r(10)).sub(.5).mul(.7))))
      lit(sprig,y)
    }
    return [core,sprig]
  })

  const ground=makeHedgeGround(),random=randomSource(81413)
  let s=0
  for(const {kind,height,width,a,b,first,last,length} of segments){
    const tx=(b.x-a.x)/length,tz=(b.z-a.z)/length,half=width/2,spot=(u:number,v=0)=>{const x=a.x+tx*u,z=a.z+tz*u;return [x-tz*v,ground(x,z),z+tx*v] as const}
    // At a bend both segments run on into each other. A thin piece across it closes an end.
    const from=first?.15:-half*.5,to=length-(last?.15:-half*.5),parts=Math.max(1,Math.ceil((to-from)/28))
    for(let part=0;part<parts;part++){
      const u0=from+(to-from)*part/parts,u1=from+(to-from)*(part+1)/parts,n=Math.max(1,Math.round(u1-u0)),data:number[]=[]
      const piece=(p:readonly number[],q:readonly number[],at:number,half:number)=>data.push(...p,at,...q,random(),height,half)
      for(let i=0;i<n;i++)piece(spot(u0+(u1-u0)*i/n),spot(u0+(u1-u0)*(i+1)/n),s+u0+(u1-u0)*i/n,half)
      if(first&&!part)piece(spot(.15,-half*.85),spot(.15,half*.85),s,.15)
      if(last&&part===parts-1)piece(spot(length-.15,-half*.85),spot(length-.15,half*.85),s,.15)
      const buffer=new T.InstancedInterleavedBuffer(new Float32Array(data),10),[x,y,z]=spot((u0+u1)/2),reach=(u1-u0)/2+width
      for(const [k,{position,index}] of shapes.entries()){
        const geometry=new T.InstancedBufferGeometry()
        geometry.setAttribute('position',position);geometry.setIndex(index)
        for(const [name,size,offset] of [['start',4,0],['finish',4,4],['size',2,8]] as const)geometry.setAttribute(name,new T.InterleavedBufferAttribute(buffer,size,offset))
        geometry.instanceCount=data.length/10
        geometry.boundingSphere=new T.Sphere(new T.Vector3(x,y+height/2,z),Math.hypot(reach,height/2+.5))
        const mesh=new T.Mesh(geometry,materials[kind][k])
        mesh.matrixAutoUpdate=false;mesh.receiveShadow=true;mesh.castShadow=!k
        if(k)mesh.onBeforeRender=(_renderer,_scene,{position:eye})=>geometry.setDrawRange(0,6*Math.min(SPRIGS,Math.max(0,Math.ceil(left(Math.max(1,eye.distanceTo(geometry.boundingSphere!.center)-reach))*2*(height+half)/ROUND))))
        parent.add(mesh)
      }
    }
    s+=length
  }
}
