import * as T from 'three/webgpu'
import {Fn,If,cameraPosition,cameraWorldMatrix,exp,float,instanceIndex,mix,output,positionView,reference,renderGroup,sin,smoothstep,texture,uniform,uniformArray,uv,varying,vec2,vec3,vec4} from 'three/tsl'
import {DIM,daylight,night,share} from './daytime.js'
import {altitude} from '../map/elevation.js'
import {fell,onFell} from '../fell/fell.js'
import {drop} from '../map/levels.js'
import {murk} from '../render/lights.js'
import {release} from '../page/phone.js'
import {roads} from '../map/roads.js'
import {snow} from './season.js'
import {bounds} from '../render/stage.js'
import {HALF,across,legs,waters} from '../map/strips.js'
import {cover,onGravel,world} from '../map/surfaces.js'
import town from '../map/town.js'
import type {Tree} from '../nature/trees.js'
import vegetation from '../nature/vegetation.json' with {type:'json'}
import {mist,rain,sea,wet,wind} from './weather.js'

// The fog of the whole scene: the even haze of atmosphere.ts and, on top of it, the mist that lies on the land. The mist is no
// object but a term in every material's fog, so it has no edges where it meets the ground, a car or a tree.

// A map of the land with a cell every CELL metres: how high the cold air stands there and how readily mist gathers, 0 to 1.
const CELL=40,cols=Math.ceil(world.w/CELL),rows=Math.ceil((fell.z+fell.h-world.z)/CELL)
// The height of the bottom of the clouds in the fell's valleys.
const SEA=-240
// What gathers mist, for the kinds of vegetation.json. Unlisted land is rough grass.
const damp:Record<string,number>={crop:.95,meadow:1,wet:1,scrub:.75,lawn:.45,bare:.35},ROUGH=.65
function lie(trees:Tree[]){
  const canvas=document.createElement('canvas')
  canvas.width=cols;canvas.height=rows
  const c=canvas.getContext('2d',{willReadFrequently:true})!
  const tone=(v:number)=>c.fillStyle=c.strokeStyle=`rgb(${v*255},0,0)`
  const trace=(coords:readonly (readonly number[])[])=>{c.beginPath();for(const [x,z] of coords)c.lineTo(x,z)}
  tone(ROUGH);c.fillRect(0,0,cols,rows)
  c.setTransform(1/CELL,0,0,1/CELL,-world.x/CELL,-world.z/CELL)
  for(const [kind,...flat] of vegetation as [string,...number[]][]){
    tone(damp[kind]??ROUGH);trace(Array.from({length:flat.length/2},(_,i)=>[flat[2*i],flat[2*i+1]]));c.fill()
  }
  // Houses and warm asphalt keep it thin.
  tone(.22)
  for(const [,,[[x,z]]] of town.buildings){c.beginPath();c.arc(x,z,30,0,7);c.fill()}
  for(const {coords,profile:{half,rank}} of roads)if(rank>1){trace(coords);c.lineWidth=2*half+8;c.stroke()}
  tone(1)
  for(const water of [town.river,town.stream,...waters.map(w=>w.coords)]){trace(water);c.fill();c.lineWidth=16;c.stroke()}
  const {data}=c.getImageData(0,0,cols,rows),wood=new Float32Array(cols*rows)
  for(const {x,z,r} of trees)wood[Math.floor((z-world.z)/CELL)*cols+Math.floor((x-world.x)/CELL)]+=r*r*3/CELL**2
  let height=new Float32Array(cols*rows),gathers=new Float32Array(cols*rows),land:number[]=[]
  for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
    const x=world.x+(i+.5)*CELL,z=world.z+(j+.5)*CELL,k=j*cols+i
    if(!(x>bounds.x&&x<bounds.x+bounds.w&&z>bounds.z&&z<bounds.z+bounds.h||legs.some(l=>{const [u,w]=l.turned?[z,x]:[x,z];return u>l.from&&u<l.to&&Math.abs(w-across(l,u))<HALF})))continue
    land.push(k);height[k]=altitude(x,z)-drop.land
    gathers[k]=data[4*k]/255*(1-.65*Math.min(1,wood[k]))
  }
  // Cold air runs together: it lies level over hollows and leaves the tops of the rises bare. The blur also carries both out past the edge of the land.
  for(let pass=0;pass<2;pass++){
    const [h,g,from]=[height,gathers,land],sum=new Float32Array(cols*rows)
    height=new Float32Array(cols*rows);land=[]
    if(!pass)gathers=new Float32Array(cols*rows)
    for(const k of from)for(let b=-cols;b<=cols;b+=cols)for(let a=-1;a<=1;a++){
      const to=k+a+b,w=(a?1:2)*(b?1:2)
      if(!sum[to])land.push(to)
      sum[to]+=w;height[to]+=w*h[k]
      if(!pass)gathers[to]+=w*g[k]
    }
    for(const k of land){height[k]/=sum[k];if(!pass)gathers[k]/=sum[k]}
  }
  // On the fell the clouds of a foggy day lie level in all the valleys.
  const upland=Math.ceil((world.h+2000)/CELL)*cols
  height.fill(SEA,upland);gathers.fill(1,upland)
  const half=new Uint16Array(2*cols*rows)
  for(let k=0;k<cols*rows;k++){half[2*k]=T.DataUtils.toHalfFloat(height[k]);half[2*k+1]=T.DataUtils.toHalfFloat(gathers[k])}
  const map=new T.DataTexture(half,cols,rows,T.RGFormat,T.HalfFloatType)
  map.magFilter=map.minFilter=T.LinearFilter;map.needsUpdate=true;map.onUpdate=()=>release(half)
  // Reads it in between the cells, as the GPU does: how high, or how readily.
  const at=(x:number,z:number,grid:Float32Array)=>{
    const u=T.MathUtils.clamp((x-world.x)/CELL-.5,0,cols-1.001),v=T.MathUtils.clamp((z-world.z)/CELL-.5,0,rows-1.001),i=Math.floor(u),j=Math.floor(v)
    const row=(k:number)=>T.MathUtils.lerp(grid[k],grid[k+1],u-i)
    return T.MathUtils.lerp(row(j*cols+i),row(j*cols+cols+i),v-j)
  }
  return {map,high:(x:number,z:number)=>at(x,z,height),moist:(x:number,z:number)=>at(x,z,gathers)}
}
// Soft banks some 50 to 150 m across, about 0 to 1, for the shader and again for the script.
const bankAt=({x,y}:T.Node<'vec2'>)=>{
  const a=sin(x.mul(.047).add(y.mul(.019)).add(sin(x.mul(.021).add(sin(y.mul(.013)).mul(1.7))).mul(1.3))),b=sin(y.mul(.053).sub(x.mul(.023)).add(a.mul(1.1)).add(2))
  return a.mul(.22).add(b.mul(.2)).add(sin(x.mul(.13).add(b.mul(1.5))).mul(sin(y.mul(.11).add(a.mul(1.4)))).mul(.12)).add(.5)
}
function bankHere(x:number,y:number){
  const {sin}=Math,a=sin(x*.047+y*.019+sin(x*.021+sin(y*.013)*1.7)*1.3),b=sin(y*.053-x*.023+a*1.1+2)
  return a*.22+b*.2+sin(x*.13+b*1.5)*sin(y*.11+a*1.4)*.12+.5
}

type Lamp={position:T.Vector3,target:T.Object3D,intensity:number}
type Car={mesh:T.Object3D,half:number,bus:boolean}
const BEAMS=14,PUFFS=13,WISPS=60,LIFE=6

/** Sets the scene's fog, before anything is compiled. The returned `update` runs every frame after the weather's, with the lamps of what the player drives and the cars on the road; `spare` leaves the beams out. */
export function addMist(scene:T.Scene,trees:Tree[]){
  const haze=scene.fog as T.FogExp2,land=lie(trees)
  // How thick the mist is per metre at the ground, how deep it lies and how much of the even haze has gathered in it.
  // Every object reads these, so they are sent once a frame and not once for each.
  const thick=uniform(0).setGroup(renderGroup),deep=uniform(3.6).setGroup(renderGroup),gathered=uniform(0).setGroup(renderGroup),drift=uniform(new T.Vector2()).setGroup(renderGroup),tint=uniform(new T.Color()).setGroup(renderGroup)
  const sampled=(p:T.Node<'vec2'>)=>({lies:texture(land.map,p.sub(vec2(world.x,world.z)).div(vec2(cols*CELL,rows*CELL))).level(float(0)),bank:bankAt(p.sub(drift))})
  // The mist over a place: how thick it is at the ground there, how high its foot stands and how deep it is.
  const over=(p:T.Node<'vec2'>)=>{const {lies,bank}=sampled(p);return vec3(lies.g.mul(smoothstep(.2,.75,bank).mul(.85).add(.15)),lies.r,deep.mul(lies.g.mul(.8).add(.35)).mul(bank.mul(1.3).add(.35)))}
  const eye=uniform(new T.Vector3(0,0,1)).setGroup(renderGroup)
  // How much of it is between the camera and what is seen, measured in two stretches. Along each the mist thins with the square of the height, which has an exact mean.
  const between=Fn(()=>{
    const low=float(0).toVar()
    If(thick.greaterThan(0),()=>{
      const ray=cameraWorldMatrix.mul(vec4(positionView,0)).xyz.toVar(),sum=float(0).toVar()
      // How far below the mist's top a height is, 1 at the ground and negative above it.
      const under=(m:T.Node<'vec3'>,y:T.Node<'float'>)=>m.y.add(m.z).sub(y).div(m.z).min(1.6).toVar()
      let rho:T.Node<'float'>=eye.x,u=under(eye,cameraPosition.y),from=0
      for(const to of [.55,1]){
        const p=cameraPosition.add(ray.mul(to)),m=over(p.xz).toVar(),v=under(m,p.y),a=u.max(0),b=v.max(0)
        const mean=a.mul(a).add(a.mul(b)).add(b.mul(b)).div(3).mul(a.sub(b).abs().add(float(.001)).div(u.sub(v).abs().add(float(.001))))
        sum.addAssign(mean.mul(rho.add(m.x)).mul((to-from)/2))
        rho=m.x;u=v;from=to
      }
      low.assign(sum.mul(ray.length()).mul(thick))
    })
    return low
  })
  const color=reference('color','color',haze).setGroup(renderGroup),density=reference('density','float',haze).setGroup(renderGroup)
  scene.fogNode=Fn((_:unknown,builder:T.NodeBuilder)=>{
    const z=positionView.z.mul(density),far=z.mul(z).mul(gathered.oneMinus()).toVar()
    // Trees and plants, the Lambert materials, are many small faces over one another: cheaper at their corners.
    const low=(builder.material.type.startsWith('MeshLambert')?varying(between()):between()).toVar()
    const left=exp(far.add(low).negate())
    // Glows that are added to the picture fade in fog; they must not add its colour.
    if(builder.material.blending===T.AdditiveBlending)return vec4(output.rgb.mul(left),output.a)
    return vec4(mix(mix(color,tint,low.div(far.add(low).add(1e-4))),output.rgb,left),output.a)
  })()

  // Beams: soft puffs of light strung along each lamp's ray, each wider and farther from the last than the one before.
  const lampAt=uniformArray<'vec4'>(Array.from({length:BEAMS},()=>new T.Vector4()),'vec4'),lampTo=uniformArray<'vec4'>(Array.from({length:BEAMS},()=>new T.Vector4()),'vec4')
  const light=new T.SpriteNodeMaterial({transparent:true,depthWrite:false,blending:T.AdditiveBlending})
  const n=instanceIndex.div(PUFFS),pose=lampAt.element(n),aim=lampTo.element(n)
  const out=float(instanceIndex.mod(PUFFS)).mul(.33).exp().mul(.45),size=out.mul(.36).add(.5),on=pose.xyz.add(aim.xyz.mul(out))
  const here=sampled(on.xz),shown=murk.mul(here.lies.g.mul(here.bank).mul(mist).add(murk.mul(.45)).add(.12)).mul(pose.w)
  light.positionNode=on
  light.scaleNode=shown.greaterThan(.004).select(size.mul(2),float(0))
  const away=uv().sub(.5).length().mul(2),soft=away.oneMinus().max(0)
  // The road cuts through the puffs, so they fade towards it. `aim.w` is the lamp's height over it.
  const above=varying(aim.w.add(out.mul(aim.y.sub(aim.y.min(0).mul(.6))))).add(uv().y.sub(.5).mul(varying(size.mul(2))))
  light.colorNode=vec3(.72,.86,1)
  light.opacityNode=soft.mul(soft).mul(smoothstep(0,.7,above)).mul(varying(shown.mul(exp(out.mul(-.075))).div(out.mul(.16).add(1)).mul(smoothstep(1.5,9,on.sub(cameraPosition).length())))).mul(night).mul(.42)
  const beams=new T.Sprite(light)
  beams.count=BEAMS*PUFFS;beams.frustumCulled=false
  scene.add(beams)

  // Wisps that rise off the wet asphalt once the rain is over. Each lives LIFE seconds and starts again elsewhere.
  const spots=Array.from({length:WISPS},(_,i)=>new T.Vector4(0,-99,0,-i/WISPS*LIFE)),clock=uniform(0),steam=uniform(0)
  const vapour=new T.SpriteNodeMaterial({transparent:true,depthWrite:false})
  const spot=uniformArray<'vec4'>(spots,'vec4').element(instanceIndex),age=clock.sub(spot.w).div(LIFE).clamp(0,1),span=vec2(age.mul(2.6).add(1.8),age.mul(1.3).add(.6))
  const lift=age.mul(1.1).add(.25)
  vapour.positionNode=spot.xyz.add(vec3(age.mul(wind.add(.15)).mul(3),lift,0));vapour.scaleNode=span
  const curl=bankAt(uv().mul(vec2(70,40)).add(varying(vec2(spot.x.mul(9),spot.z.mul(7).sub(age.mul(40))))))
  vapour.colorNode=tint
  vapour.opacityNode=soft.mul(smoothstep(.2,.8,curl)).mul(smoothstep(0,.4,varying(lift).add(uv().y.sub(.5).mul(varying(span.y))))).mul(varying(smoothstep(0,.25,age).mul(smoothstep(1,.4,age)))).mul(steam)
  const wisps=new T.Sprite(vapour)
  wisps.count=WISPS;wisps.frustumCulled=false
  scene.add(wisps)

  const white=new T.Color(1,1,1),moonlit=new T.Color(.72,.86,1.1),lit=new T.Color(),to=new T.Vector3()
  let used=0
  function shine({x,y,z}:T.Vector3,height:number,strength:number){
    (lampAt.array[used] as T.Vector4).set(x,y,z,strength);(lampTo.array[used++] as T.Vector4).set(to.x,to.y,to.z,height)
  }
  return (dt:number,at:T.Vector3,ground:number,lamps:readonly Lamp[],cars:readonly Car[],spare:boolean)=>{
    // A blizzard is as thick as winter fog, but it blows.
    const cold=snow.value*T.MathUtils.smoothstep(haze.density,.0085,.011)*(1-T.MathUtils.smoothstep(wind.value,.3,.6)),low=Math.max(mist.value,cold)
    murk.value=Math.max(mist.value,snow.value*T.MathUtils.smoothstep(haze.density,.007,.0125),.65*rain.value)
    // Winter fog is deeper and more even.
    thick.value=low<.002?0:mist.value*.055+cold*.05
    deep.value=3.6+3*mist.value+cold*6
    gathered.value=cold*.2
    // The tops stand over the clouds and the valley's floor lies in them.
    if(onFell(at.x,at.z)){thick.value=sea.value*.03;deep.value=330;gathered.value=0}
    drift.value.x+=dt*(.5+3*wind.value**2);drift.value.y+=dt*.15
    tint.value.copy(haze.color).lerp(lit.lerpColors(moonlit,white,daylight.value),T.MathUtils.lerp(.12*DIM,.14-.12*share.evening,daylight.value))
    const bank=bankHere(at.x-drift.value.x,at.z-drift.value.y),moist=land.moist(at.x,at.z)
    eye.value.set(moist*(.15+.85*T.MathUtils.smoothstep(bank,.2,.75)),land.high(at.x,at.z),deep.value*(.35+.8*moist)*(.35+1.3*bank))
    beams.visible=!spare&&murk.value>.01&&night.value>0
    if(beams.visible){
      used=0
      for(const {position,target,intensity} of lamps)if(intensity>0){
        to.subVectors(target.position,position).normalize()
        shine(position,Math.max(.2,position.y-ground),.8)
      }
      for(const {mesh,half,bus} of cars)if(used<BEAMS&&mesh.visible){
        to.set(0,-.03,-1).applyQuaternion(mesh.quaternion)
        const height=bus?.94:.72,p=mesh.position
        lens.set(p.x+to.x*half,p.y+height,p.z+to.z*half)
        shine(lens,height,1)
      }
      while(used<BEAMS)(lampAt.array[used++] as T.Vector4).w=0
    }
    steam.value=(1-snow.value)*.36*daylight.value*T.MathUtils.smoothstep(wet.value,.15,.6)*(1-T.MathUtils.smoothstep(rain.value,.02,.2))
    wisps.visible=steam.value>.003
    if(!wisps.visible)return
    clock.value+=dt
    for(const s of spots)if(clock.value-s.w>LIFE){
      // Where there is no asphalt nearby, it waits underground.
      s.y=-99;s.w+=LIFE
      for(let tries=0;tries<4&&s.y<-90;tries++){
        const a=Math.random()*7,r=5+30*Math.random(),x=at.x+Math.cos(a)*r,z=at.z+Math.sin(a)*r
        if(cover(x,z)==='road'&&!onGravel(x,z))s.set(x,altitude(x,z)-drop.street,z,s.w)
      }
    }
  }
}
const lens=new T.Vector3()
