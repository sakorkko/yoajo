import * as T from 'three/webgpu'
import {atan,attribute,float,floor,fract,fwidth,hash,length,mix,positionGeometry,select,smoothstep,uniform,uv,vec2,vec3} from 'three/tsl'
import {counts,suffer,SLED_WRECK,WRECK,type Blow,type Part} from './damage.js'
import type {Vehicle} from './driving.js'
import {batchTree,rideMaterial} from '../render/models.js'
import type {Loose} from './loose.js'
import {airlight} from '../render/lights.js'
import {puffs} from '../render/puffs.js'
import {groundHeight} from '../map/surfaces.js'
import {noiseAt,wind} from '../weather/weather.js'

// What one sees of a crash on a car or a snowmobile whose model is in parts. Bodywork is pushed in by moving its vertices, glass cracks
// and falls out, and lamps go dark. damage.ts says which parts give way. To add a ride, name its groups there and say in `Hull` how it crumples.

/** A part of the car that a crash can move, with its meshes in the space of the car and its pivot in the model. A wheel's or a ski's are in that of its hub, which moves on without it. `home` is what it is on. */
export type Piece=Part&{name:string,group:T.Group,pivot:T.Vector3,home:T.Object3D}
type Skin=T.Mesh<T.BufferGeometry,T.Material>
/** Takes the groups that `parts` names out of a car's model. Those without a group in it get an empty one. */
export function pieces(car:T.Group,parts:Record<string,Part>,swaps:Record<string,T.Material>){
  const all=new Map(Object.entries(parts).map(([name,part]):[string,Piece]=>{
    const group=car.getObjectByName(name) as T.Group|undefined??new T.Group(),pivot=group.position.clone()
    batchTree(group,swaps)
    if(part.kind==='wheel'){
      const wheel=new T.Group();wheel.name=name
      wheel.add(...group.children);group.add(wheel)
      return [name,{...part,name,group:wheel,pivot,home:group}]
    }
    for(const mesh of group.children as Skin[])mesh.geometry.translate(...pivot.toArray())
    group.name=name;group.position.set(0,0,0)
    return [name,{...part,name,group,pivot,home:car}]
  }))
  for(const part of all.values()){if(part.on&&part.kind!=='wheel')part.home=all.get(part.on)!.group;part.home.add(part.group)}
  return all
}

// Scratches: `wear`, 0 to 1 at each vertex, says how much of the surface is off, in streaks along the car.
const wear=attribute<'float'>('wear','float'),p=positionGeometry,flat=vec2(p.z.add(p.x.mul(.7)),p.y.add(p.x.mul(.35)))
const streaks=noiseAt(flat.mul(vec2(7,95))).mul(.6).add(noiseAt(flat.mul(vec2(31,43))).mul(.4)),bare=smoothstep(.0,.16,wear.sub(streaks))
const primed=(color:T.Color)=>mix(uniform(color),mix(vec3(.42,.42,.41),vec3(.1,.095,.09),smoothstep(.35,.9,wear)),bare)
/** A copy of the cars' paint that scratches down to the primer. */
export function scratched(paint:T.MeshPhysicalNodeMaterial){
  const worn=paint.clone()
  worn.colorNode=primed(worn.color)
  worn.roughnessNode=mix(paint.roughness,.62,bare)
  worn.clearcoatNode=mix(paint.clearcoat,0,bare)
  worn.emissiveNode=(paint.emissiveNode as T.Node<'vec3'>).mul(bare.mul(-.9).add(1))
  worn.userData.fades=true
  return worn
}
/** The same of a paint out of a model. */
export function chipped({name,color,roughness,metalness}:T.MeshStandardMaterial){
  const worn=new T.MeshStandardNodeMaterial({name,color,roughness,metalness})
  worn.colorNode=primed(worn.color)
  return worn
}
/** Makes a material with colours in its vertices, as `rideMaterial`, go pale where it is scuffed, as plastic does. */
export function scuff(material:T.MeshStandardNodeMaterial){
  material.colorNode=mix(vec3(1),vec3(2),bare)
  return material
}
const scuffed=scuff(rideMaterial.clone())

// Cracks run out from the middle of a pane and round it.
const heart=uniform(new T.Vector3()).onObjectUpdate(({object})=>object!.userData.heart as T.Vector3)
const cracks=new T.MeshStandardNodeMaterial({name:'cracks',color:0xdfe8ea,roughness:.7,transparent:true,depthWrite:false,side:T.DoubleSide})
{
  // Along the pane is across the car for a screen and along it for a door.
  const d=p.sub(heart),at=vec2(select(heart.x.abs().lessThan(.3),d.x,d.z),d.y.mul(1.4)),r=length(at),spoke=atan(at.y,at.x).div(2*Math.PI).mul(23).add(noiseAt(at.mul(4)).mul(.9))
  // A line is `width` wide in its own measure and never thinner than a pixel, but fainter instead.
  const line=(v:T.Node<'float'>,width:T.Node<'float'>)=>{const pixel=fwidth(v).min(.25),half=width.max(pixel);return smoothstep(0,half,fract(v).sub(.5).abs()).oneMinus().mul(width.div(half).mul(.7).add(.3))}
  const rays=line(spoke,r.add(.02).reciprocal().mul(.007).min(.2)),rings=line(r.mul(8).add(hash(floor(spoke.add(.5)).add(40)).mul(1.4)),float(.02)).mul(smoothstep(.15,.6,r).oneMinus())
  cracks.positionNode=p.add(attribute<'vec3'>('normal','vec3').mul(.002))
  cracks.opacityNode=rays.max(rings).mul(smoothstep(.2,1,r).mul(-.75).add(1)).mul(.75).max(smoothstep(.01,.13,r).oneMinus().mul(.7))
}

const {clamp,smoothstep:ease}=T.MathUtils
const DEEPEST=.52,CHIPS=140

/** The smoke of a wreck, whose last number says how dark it is. The wind takes it. */
function fumes(car:T.Group){
  const made=puffs(car,130,({spawn,velocity,meta,age,t})=>{
    const at=spawn.add(velocity.mul(age)).add(vec3(.55,0,.2).mul(wind.mul(2.2).add(.35)).mul(age).mul(t.add(.4))),q=uv().sub(.5)
    return {
      position:at,scale:meta.x.mul(t.mul(2.6).add(.6)),
      color:mix(vec3(.8,.82,.85),vec3(.085,.08,.078),meta.w).mul(airlight(at)),
      opacity:smoothstep(.5,.04,length(q)).mul(noiseAt(q.mul(2.2).add(meta.y.mul(9))).mul(.7).add(.55)).mul(smoothstep(0,.12,t)).mul(smoothstep(.3,1,t).oneMinus()).mul(meta.z),
    }
  })
  made.mesh.visible=false
  return made
}

// The physics engine is large, so it comes once a car is driven. Until then a crash only dents, cracks and puts out lamps.
let makeLoose:(()=>Loose)|undefined,asked=false
function ask(){
  asked=true
  import('./loose.js').then(({loadLoose})=>loadLoose()).then(made=>makeLoose=made,console.error)
}
/**
 * How a ride crumples. `gives` is how far its bodywork gives way at a place, up to 1, to a blow from ahead or behind or from `beside`. A blow reaches it no farther ahead than its `nose`,
 * `wreck` is the speed that wrecks it, and `drop` how far it comes down on a corner that has lost its wheel.
 */
export type Hull={gives(beside:boolean,x:number,y:number,z:number):number,nose:number,wreck:number,drop:number}
/** A car's, whose driver sits `driver` metres to the right. The cabin between the screens holds, so that nobody in it is hurt. A flank is thin: it caves in as far as the seats, less on the driver's side. */
export const cabin=({screen_f,screen_r}:Record<string,Part>,driver:number):Hull=>({
  gives:(beside,x,y,z)=>beside?(x*driver>0?.55:1)*(y>1?.6:1):Math.max(ease(screen_f.at[2]-z,.15,.9),ease(z-screen_r.at[2],-.15,.4),y>1?.16:.34),
  nose:Infinity,wreck:WRECK,drop:.19,
})
/** A sled's, which holds from the tank to the end of the seat, where its rider is. Its skis reach out ahead of the bodywork. */
export const saddle:Hull={
  gives:(beside,_x,y,z)=>beside?z<-.4?.5:.25:Math.max(.75*ease(-.45-z,.1,.65),.8*ease(z-1.05,0,.35),y>.95?.04:.12),
  nose:1.3,wreck:SLED_WRECK,drop:.13,
}
/** Makes the `car` whose `parts` were taken out breakable, all but the wheels and whatever `spare` holds. `paint` is the material that scratches, besides those of vertex colours that are scuffed. */
export function createWreck(car:T.Group,parts:Map<string,Piece>,wheels:T.Object3D[],spare:T.Object3D[],paint:{color:T.Color},hull:Hull){
  const worn=new Map<string,number>(),table=Object.fromEntries(parts),skins:{attributes:Record<'position'|'normal',T.BufferAttribute>&{wear?:T.BufferAttribute},index:T.BufferAttribute,mesh:T.Object3D,place:Float32Array,facing:Float32Array}[]=[]
  const kept=new Set([...wheels,...spare]),seen=new Set<T.BufferGeometry>()
  const take=(o:T.Object3D)=>{
    if(kept.has(o))return
    // The wipers have no normals and lie on the glass by themselves.
    if(o instanceof T.Mesh&&o.geometry.attributes.normal&&!seen.has(o.geometry)){
      const geometry=o.geometry as T.BufferGeometry,{position,normal}=geometry.attributes
      seen.add(geometry)
      if(o.material===rideMaterial)o.material=scuffed
      if(o.material===paint||o.material.colorNode){
        geometry.setAttribute('wear',new T.BufferAttribute(new Float32Array(position.count),1))
      }
      skins.push({attributes:geometry.attributes as typeof skins[number]['attributes'],index:geometry.index!,mesh:o,place:position.array.slice() as Float32Array,facing:normal.array.slice() as Float32Array})
    }
    o.children.forEach(take)
  }
  car.children.forEach(take)
  const panes=[...parts.values()].filter(part=>part.kind==='glass').map(part=>{
    const pane=part.group.children[0] as Skin,web=new T.Mesh(pane.geometry,cracks)
    pane.geometry.computeBoundingBox();pane.geometry.boundingBox!.getCenter(web.userData.heart=new T.Vector3())
    web.visible=false;part.group.add(web)
    return {...part,web}
  })
  const chips=new T.InstancedMesh(new T.TetrahedronGeometry(.022).scale(1,.45,1.3),new T.MeshStandardMaterial({roughness:.25,metalness:.3}),CHIPS)
  chips.frustumCulled=false;chips.visible=false
  for(let i=0;i<CHIPS;i++)chips.setColorAt(i,new T.Color())
  car.add(chips)
  const flying=Array.from({length:CHIPS},()=>({at:new T.Vector3(),way:new T.Vector3(),turn:new T.Vector3(),floor:0,left:0})),shard=new T.Object3D()
  const {bonnet}=table,{gives}=hull
  const out=new T.Vector3(),spin=new T.Vector3(),hinge=new T.Vector3()
  let next=0,shake=0,shaking=0,crushed=0,wreck=0,puffed=0,broken=false,loose:Loose|undefined,blows:Blow[]=[]
  const smoke=fumes(car),steam=new T.Vector3(),sunk=new T.Vector3()

  /** Whether something is still on the car. */
  const on=(o:T.Object3D|null):boolean=>!!o&&(o===car||on(o.parent))
  /** Lets what is bolted to a wheel or a ski go with it. */
  const carry=(name:string,to:T.Object3D)=>{for(const {on,kind,group} of parts.values())if(on===name&&kind==='wheel')to.attach(group)}
  /** Tears a part off a car that moves at `way` m/s, throwing it up and out. */
  function tear({name,group,mass=1,at:[x]}:Piece,way:T.Vector3){
    const some=()=>Math.random()-.5
    // To its own side, or to either from the middle, so that it does not land on the car again.
    out.set((Math.sign(Math.abs(x)>.1?x:some()))*(2.4+Math.random()*1.8),0,0).applyQuaternion(car.quaternion).add(way);out.y+=2.2+Math.random()+Math.min(3,way.length()*.4)
    worn.set(name,Infinity)
    loose!.free(car,group,mass,out,spin.set(some()*9,some()*7,some()*9))
    carry(name,group)
  }
  /** Pushes the vertices round a hit in, away from what was hit, and lets only what changed go to the GPU. */
  function dent({at:[x,,z],push:[px,pz],lost,tall,pole}:Blow){
    // What is broad spreads the blow. A wreck is pushed in as far as its engine and beyond.
    const beside=Math.abs(px)>.7,over=Math.max(0,lost-hull.wreck),deepest=beside?Math.min(.62,.4+over*.03):Math.min(1.05,DEEPEST+(over&&.28+over*.04))
    const deep=Math.min(deepest,Math.max(0,lost-1)*(over?.03:.022))*(pole?1:.62),wide=pole?.2+deep*.6:.85,far=deep*2.2+.35,rough=.12+Math.min(.5,lost*.05)
    // All of a wreck is out of true, in waves too long to part what belongs together.
    const buckle=over&&Math.min(.055,.03+over*.002)
    crushed=Math.max(crushed,deepest)
    for(const {attributes:{position,normal,wear:scratch},index,mesh,place} of skins){
      if(!on(mesh))continue
      const a=position.array as Float32Array,n=position.count
      let lo=n,hi=-1
      const moved=new Uint8Array(n)
      for(let i=0,k=0;i<n;i++,k+=3){
        const dx=a[k]-x,dz=a[k+2]-z,s=dx*px+dz*pz,side=dz*px-dx*pz
        if(!over&&(s>far||s<-.8||Math.abs(side)>2.2*wide))continue
        const u=place[k],h=place[k+1],w=place[k+2],spread=Math.exp(-((side/wide)**2))*(1-ease(h,tall,tall+.25)),near=1-clamp(s/far,0,1),soft=gives(beside,x,h,w),push=deep*spread*near*near*soft
        if(scratch){
          const mark=clamp(spread*(1-ease(s,0,.3))*rough*2.2,0,1),e=scratch.array as Float32Array
          if(mark>e[i]){e[i]=mark;if(i<lo)lo=i;if(i>hi)hi=i}
        }
        if(push<.002&&!over)continue
        // Sheet metal folds: it bulges between the folds and most in the middle of the crushed length.
        const before=Math.hypot(a[k]-u,a[k+1]-h,a[k+2]-w)
        const fold=Math.sin(w*15+Math.sin(u*7)*1.3)*Math.cos(u*5+h*6),fine=Math.sin(u*23-h*19+w*11),bulge=Math.sin(Math.PI*clamp(s/far,0,1))*deep*spread*soft
        const along=push*(1+.12*fold)
        a[k]+=px*along-pz*push*.08*fine+buckle*Math.sin(w*4.3+h*3.1)*Math.sin(h*3)
        a[k+1]+=ease(h,.67,.77)*bulge*(.34+.22*fold)+push*.05*fine+buckle*Math.sin(u*4.1+w*3.3)*ease(h,.5,1.2)
        a[k+2]+=pz*along+px*push*.08*fine
        const ox=a[k]-u,oy=a[k+1]-h,oz=a[k+2]-w,moves=Math.hypot(ox,oy,oz),most=Math.max(before,crushed*soft)
        if(moves>most){const f=most/moves;a[k]=u+ox*f;a[k+1]=h+oy*f;a[k+2]=w+oz*f}
        moved[i]=1
        if(i<lo)lo=i
        if(i>hi)hi=i
      }
      if(hi<0)continue
      shade(index.array,position.array,normal.array,moved)
      for(const attribute of [position,normal,scratch])if(attribute){
        attribute.addUpdateRange(lo*attribute.itemSize,(hi-lo+1)*attribute.itemSize);attribute.needsUpdate=true
      }
    }
  }
  /** Turns the vertices that moved as the faces round them now lie. */
  function shade(at:T.TypedArray,a:T.TypedArray,m:T.TypedArray,moved:Uint8Array){
    for(let i=0;i<moved.length;i++)if(moved[i])m[i*3]=m[i*3+1]=m[i*3+2]=0
    for(let t=0;t<at.length;t+=3){
      const i=at[t],j=at[t+1],k=at[t+2]
      if(!moved[i]&&!moved[j]&&!moved[k])continue
      const x=a[i*3],y=a[i*3+1],z=a[i*3+2],bx=a[j*3]-x,by=a[j*3+1]-y,bz=a[j*3+2]-z,cx=a[k*3]-x,cy=a[k*3+1]-y,cz=a[k*3+2]-z
      const nx=by*cz-bz*cy,ny=bz*cx-bx*cz,nz=bx*cy-by*cx
      for(const v of [i,j,k])if(moved[v]){m[v*3]+=nx;m[v*3+1]+=ny;m[v*3+2]+=nz}
    }
    for(let i=0;i<moved.length;i++)if(moved[i]){
      const l=Math.hypot(m[i*3],m[i*3+1],m[i*3+2])||1
      m[i*3]/=l;m[i*3+1]/=l;m[i*3+2]/=l
    }
  }
  /** Shows what flies by itself, in the world instead of on the car. */
  function release(o:T.Object3D){
    if(o.parent===car){let root:T.Object3D=car;while(root.parent)root=root.parent;root.add(o)}
    o.visible=true
  }
  /** Throws `count` chips off a place on the car, in one of `colors`. */
  function burst([x,y,z]:Blow['at'],count:number,colors:T.Color[],v:Vehicle,push:T.Vector3){
    release(chips)
    const floor=groundHeight(v.pos.x,v.pos.z,v.pos.y)+.012,around=()=>Math.random()-.5
    for(let i=0;i<count;i++){
      const c=flying[next]
      c.at.set(x+around()*.7,y+around()*.3,z+around()*.4);car.localToWorld(c.at)
      c.way.set(around()*5,1+Math.random()*3.5,around()*5).addScaledVector(push,-1.5-Math.random()*3.5);c.turn.set(around()*20,around()*20,around()*20)
      c.floor=floor;c.left=7+Math.random()*3
      chips.setColorAt(next,colors[i%colors.length]);next=(next+1)%CHIPS
    }
    chips.instanceColor!.needsUpdate=true
  }
  function fly(dt:number){
    if(!chips.visible)return
    let any=false
    flying.forEach((c,i)=>{
      c.left-=dt
      if(c.left>0){
        any=true
        if(c.way.lengthSq()){
          c.way.y-=9.81*dt;c.at.addScaledVector(c.way,dt)
          shard.rotation.set(c.turn.x*c.left,c.turn.y*c.left,c.turn.z*c.left)
          if(c.at.y<c.floor){c.at.y=c.floor;c.way.y*=-.3;c.way.x*=.55;c.way.z*=.55;if(c.way.lengthSq()<.3)c.way.set(0,0,0)}
        }else shard.rotation.set(0,c.turn.y,0)
      }
      shard.position.copy(c.at);shard.scale.setScalar(clamp(c.left,0,1));shard.updateMatrix();chips.setMatrixAt(i,shard.matrix)
    })
    chips.instanceMatrix.needsUpdate=true
    if(!any)chips.visible=false
  }
  const wheeled=[...parts.values()].filter(({kind,on})=>kind==='wheel'&&!on),[,right,,rear={at:[0,0,.75]}]=wheeled,gone=({group,home}:Piece)=>group.parent!==home
  /** Lets the car down on the corners that have lost their wheel. A sled has only its track behind. */
  function sink(dt:number){
    const drop=wheeled.map(part=>gone(part)?hull.drop:0),[fl=0,fr=0,rl=0,rr=0]=drop
    for(const [axis,to] of [['x',(fl+fr-rl-rr)/2],['y',(fl+fr+rl+rr)/4],['z',(fl+rl-fr-rr)/2]] as const)sunk[axis]=T.MathUtils.damp(sunk[axis],to,7,dt)
    if(!sunk.lengthSq())return
    car.rotation.x-=sunk.x/(rear.at[2]-right.at[2]);car.rotation.z+=sunk.z/(2*right.at[0]);car.position.y-=sunk.y
  }
  /** Steam and smoke from the engine of a wreck: thick at first, then a thin dark trail. */
  function fume(dt:number){
    if(!wreck)return
    release(smoke.mesh)
    wreck+=dt;puffed+=dt*(wreck<12?26:11);smoke.tick(dt)
    for(;puffed>1;puffed--){
      const {rand}=smoke;car.localToWorld(steam.set((rand()-.5)*.8,bonnet.at[1],bonnet.at[2]+(rand()-.5)*.5))
      smoke.emit(steam.x,steam.y,steam.z,(rand()-.5)*.5,.9+rand()*.7,(rand()-.5)*.5,2.4+rand()*1.6,.5+rand()*.4,wreck<12?.34:.26,T.MathUtils.smoothstep(wreck,5,16))
    }
    smoke.flush()
  }
  const burns=(end:'f'|'r',side:number)=>+parts.get(`lamp_${end}${side<0?'l':'r'}`)!.group.visible
  /** Shines the lights on the road and their glow by the lamps that still burn. One in the middle, as a sled's, is both lamps'. */
  function lamps(){
    for(const o of car.children){
      const end=o.position.z<0?'f':'r',{x}=o.position,share=x?burns(end,x):(burns(end,-1)+burns(end,1))/2
      if(o instanceof T.SpotLight)o.intensity=(o.userData.full??=o.intensity)*(share||.3)
      else if(o instanceof T.Sprite&&o!==smoke.mesh){o.userData.wide??=o.scale.x;o.scale.x=share*o.userData.wide||1e-4}
    }
  }
  const glass=new T.Color(.75,.85,.85),amber=new T.Color(.9,.4,.05),red=new T.Color(.7,.03,.04),black=new T.Color(.03,.03,.035),way=new T.Vector3(),going=new T.Vector3()
  const wreckage={
    /** Takes what `v` ran into. */
    hit(v:Vehicle){
      const crash=v.crash!,{w,nose,tail}=v.ride.box,cos=Math.cos(v.angle),sin=Math.sin(v.angle),dx=crash.x-v.pos.x,dz=crash.z-v.pos.z
      const {lost,tall,pole}=crash,scrape=lost<1.2
      // Sliding along something only scratches.
      if(scrape&&Math.abs(v.speed)<3)return
      const blow:Blow={at:[clamp(dx*cos+dz*sin,-w,w),Math.min(1.1,tall)*.5,clamp(dz*cos-dx*sin,-Math.min(nose,hull.nose),tail)],push:[crash.dx*cos+crash.dz*sin,crash.dz*cos-crash.dx*sin],lost,tall,pole}
      if(scrape){dent(blow);return}
      if(counts(blow,blows.length))blows.push(blow)
      wreckage.take(blow,v)
    },
    /** Shows a blow to `v`. After an `old` one nothing flies: what came off is just gone. */
    take(blow:Blow,v:Vehicle,old=false){
      const {lost}=blow,cos=Math.cos(v.angle),sin=Math.sin(v.angle),[px,pz]=blow.push
      dent(blow)
      loose??=makeLoose?.()
      if(lost>=hull.wreck){wreck||=1e-6;broken=true}
      loose?.fit(v.ride.box)
      way.set(px*cos-pz*sin,0,px*sin+pz*cos)
      if(!old)shake=Math.min(1,shake+lost/22)
      if(lost>3&&!old)burst(blow.at,Math.min(40,lost*2),[paint.color,black],v,way)
      for(const {name,off} of suffer(worn,table,blow,!loose&&!old,hull.wreck)){
        const part=parts.get(name)!,{kind,at,group}=part
        broken=true
        if(kind==='lamp'){group.visible=false;lamps();if(!old)burst(at,14,name.includes('_f')?[glass,glass,amber]:[red],v,way)}
        else if(kind==='glass'){
          const {web}=panes.find(pane=>pane.name===name)!
          web.visible=true
          if(off){group.visible=false;if(!old)burst(at,34,[glass],v,way)}
        }else{
          // What comes off keeps some of the speed that the car lost.
          going.set(Math.sin(v.angle)*v.speed,0,-Math.cos(v.angle)*v.speed).addScaledVector(way,-lost*(off?.25:0))
          if(off&&old){carry(name,group);group.removeFromParent()}
          else if(off&&loose)tear(part,going)
          else if(part.hinge&&loose){
            hinge.copy(part.pivot)
            if(part.hinge.far&&hinge.x*blow.at[0]>0)hinge.x*=-1
            loose.hang(car,group,part.mass!,hinge,part.hinge,going)
          }
        }
      }
      // A wheel near the hit runs crooked from then on, which one only sees.
      if(lost>7)for(const wheel of wheels)if(Math.hypot(wheel.position.x-blow.at[0],wheel.position.z-blow.at[2])<1.3)wheel.rotation.z=Math.min(.09,wheel.rotation.z+lost*.003)
    },
    /** Moves on what is loose. Returns whether the car is a wreck, which can only limp on. Comes after whatever else tilts the car. */
    update(v:Vehicle,dt:number){
      if(!asked&&Math.abs(v.speed)>3)ask()
      for(const group of loose?.step(dt)??[])tear(parts.get(group.name)!,going.set(Math.sin(v.angle)*v.speed*.7,1,-Math.cos(v.angle)*v.speed*.7))
      sink(dt);fume(dt);fly(dt);shake=Math.max(0,shake-dt*2.2);shaking+=dt
      return !!wreck||wheeled.some(gone)
    },
    /** The blows it has had since it was whole, but for the lightest. A repair begins a new list. */
    blows:():readonly Blow[]=>blows,
    /** Whether a lamp still burns at the front or the rear. */
    lit:(end:'f'|'r')=>!!(burns(end,-1)||burns(end,1)),
    /** Whether anything hangs, is gone or has cracked, or the car is a wreck. Dents do not count. */
    broken:()=>broken,
    /** Shakes the camera for a moment after a hit. */
    jolt(camera:T.Camera){
      if(!shake)return
      const by=shake*shake*.035
      camera.rotateX(by*Math.sin(shaking*71));camera.rotateZ(by*Math.sin(shaking*53+1));camera.rotateY(by*.6*Math.sin(shaking*61+2))
    },
    /** Makes the car whole again. */
    repair(){
      for(const {attributes:{position,normal,wear},place,facing} of skins){
        position.array.set(place);normal.array.set(facing);wear?.array.fill(0)
        for(const attribute of [position,normal,wear])if(attribute){attribute.clearUpdateRanges();attribute.needsUpdate=true}
      }
      loose?.clear()
      if(blows.length)blows=[]
      worn.clear();shake=crushed=wreck=0;broken=false;sunk.set(0,0,0);car.rotation.z=0;chips.visible=smoke.mesh.visible=false
      for(const {web} of panes)web.visible=false
      for(const {group,home} of parts.values()){
        home.add(group);group.position.set(0,0,0);group.quaternion.identity();group.visible=true
      }
      lamps()
      for(const wheel of wheels)wheel.rotation.z=0
    },
  }
  return wreckage
}
