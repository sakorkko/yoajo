import * as T from 'three/webgpu'
import {Fn,If,attribute,cameraPosition,diffuseColor,float,fract,instancedBufferAttribute,mix,sin,smoothstep,step,time,uv,varying,vec2,vec3,vec4} from 'three/tsl'
import {night} from '../weather/daytime.js'
import {ear} from '../sound/eggSounds.js'
import type {Egg,Models} from './eggs.js'
import {camps,FIRE,inCampAt,rackAt} from './laavut.js'
import {airlight,buildingLights,murk} from '../render/lights.js'
import {mergedLater,SURFACED,type Part} from '../render/merge.js'
import {seamless} from '../sound/samples.js'
import {frost,lying,only,upturned,white} from '../weather/season.js'
import {groundHeight} from '../map/surfaces.js'
import {gust,noiseAt,rain,wind} from '../weather/weather.js'
import {surfaced} from '../render/walls.js'

// Draws the lean-tos of laavut.ts and their fires, which burn day and night in every season. What the models hold is one mesh a camp, made when the
// camera comes near, and the flames, sparks, smoke and glow of all fires are the sprites of one draw. Each fire's light is one of `buildingLights`.

/** The ground at a camp's fire, which is lower than its lean-to where the land slopes. */
const hearths=camps.map(camp=>{const [x,z]=inCampAt(camp,0,FIRE);return {x,y:groundHeight(x,z),z}})

export function addLaavut(scene:T.Scene,models:Models){
  const [{material}]=models.tulipaikka
  // What has a roughness of 1 is under the roof or by the fire, where no snow lies, and the coals glow by day too.
  const look=(material as T.MeshStandardNodeMaterial).clone(),{x:rough}=attribute<'vec4'>('pbr','vec4')
  look.userData.fades=true
  frost(look);Object.assign(look,{frostNode:mix(surfaced(diffuseColor.rgb),white,upturned.mul(step(rough,.97)).mul(lying))})
  const put=(name:'laavu-hirsi'|'laavu-lauta'|'laavu-monttu'|'laavu-lumi'|'tulipaikka'|'tulipaikka-monttu'|'firewood-rack',[x,z]:readonly [number,number],yaw:number):Part[]=>
    models[name].map(({geometry})=>({geometry,matrix:new T.Matrix4().makeRotationY(yaw).setPosition(x,groundHeight(x,z),z)}))
  const dress=(mesh:T.Mesh)=>{mesh.castShadow=mesh.receiveShadow=true;mesh.matrixAutoUpdate=false}
  mergedLater(scene,camps.map(camp=>({material:look,parts:[
    ...put(camp.model,[camp.x,camp.z],camp.yaw),...put(camp.model==='laavu-monttu'?'tulipaikka-monttu':'tulipaikka',inCampAt(camp,0,FIRE),camp.yaw),
    ...camp.rack?put('firewood-rack',rackAt(camp,camp.rack),camp.yaw):[],
  ]})),dress,SURFACED)
  mergedLater(scene,camps.filter(c=>c.model!=='laavu-monttu').map(({x,z,yaw})=>({material,parts:put('laavu-lumi',[x,z],yaw)})),mesh=>{dress(mesh);only(mesh,true,.6)},SURFACED)
}

const SMOKE=0,GLOW=1,FLAME=2,SPARK=3
// How many of each a fire has, the farthest back first.
const kinds=[[SMOKE,9],[GLOW,1],[FLAME,6],[SPARK,12]] as const
/** From how far the fires are drawn, and heard. */
const SEEN=1400,HEARD=42

function sprites(){
  const at:number[]=[],what:number[]=[]
  hearths.forEach(({x,y,z},i)=>{for(const [kind,count] of kinds)for(let n=0;n<count;n++){
    // The tongues stand round the middle, which has the tallest.
    const a=n*2.4,r=kind===FLAME&&n?.2:0
    at.push(x+r*Math.cos(a),y+.12,z+r*Math.sin(a),n/count+i*.137);what.push(kind,(n*.618+i*.29)%1,kind===FLAME?n?.62+.2*(n*.618%1):1:1,0)
  }})
  const [root,own]=[at,what].map(list=>instancedBufferAttribute<'vec4'>(new T.InstancedBufferAttribute(new Float32Array(list),4),'vec4'))
  const kind=varying(own.x),seed=varying(own.y),is=(k:number)=>own.x.equal(k)
  // Rain keeps the fire low and makes it smoke, and the wind lays it over.
  const burn=rain.mul(-.35).add(1),blow=wind.mul(gust(root.xyz).mul(.8).add(.35)).toVar(),far=root.xyz.distance(cameraPosition)
  const flicker=varying(sin(time.mul(9.1).add(own.y.mul(40))).mul(.05).add(sin(time.mul(15.7).add(own.y.mul(17))).mul(.045)).add(1))
  const drift=fract(time.mul(.09).add(root.w)),fly=fract(time.mul(own.y.mul(.25).add(.32)).add(root.w.mul(7.3)))
  const life=varying(is(SMOKE).select(drift,fly))
  const swirl=(quick:number)=>sin(time.mul(quick).add(own.y.mul(60)))

  const tall=own.z.mul(1.25).mul(burn).mul(flicker)
  const smoke=vec3(blow.mul(drift.pow(1.4)).mul(13).add(sin(drift.mul(7).add(own.y.mul(20))).mul(drift).mul(.35)),drift.mul(6.5).div(blow.mul(blow).mul(5).add(1)).add(.9),sin(drift.mul(5).add(time.mul(.3)).add(own.y.mul(9))).mul(drift).mul(.5))
  const spark=vec3(blow.mul(fly.pow(1.5)).mul(5).add(swirl(2.3).mul(.28).mul(fly)).add(own.y.sub(.5).mul(.35)),fly.mul(own.y.mul(1.6).add(1.3)).mul(burn),swirl(3.1).mul(.3).mul(fly))
  const place=root.xyz.add(is(SMOKE).select(smoke,is(FLAME).select(vec3(blow.mul(.22),tall.mul(.47),0),is(SPARK).select(spark,vec3(0,.75,0))))).toVar()
  // The glow lies before the stones and the ground, and shrinks less with the distance than what it shines from.
  const wide=far.mul(.03).add(3.6).min(30).mul(murk.mul(.7).add(1))
  const material=new T.SpriteNodeMaterial({name:'flames',transparent:true,depthWrite:false,fog:false,blending:T.CustomBlending,blendSrc:T.OneFactor,blendDst:T.OneMinusSrcAlphaFactor})
  material.positionNode=is(GLOW).select(place.add(cameraPosition.sub(place).normalize().mul(far.mul(.4).min(1.6))),place)
  material.scaleNode=is(SMOKE).select(vec2(drift.mul(2.3).add(.45)),is(FLAME).select(vec2(own.z.mul(.8),tall),is(SPARK).select(vec2(fly.oneMinus().mul(.022).add(.012)),vec2(wide))))
  const light=airlight(place),clear=varying(far.mul(murk).mul(-.006).exp())
  material.colorNode=Fn(()=>{
    const p=uv(),out=vec4(0).toVar(),d=p.sub(.5).length().mul(2)
    If(kind.lessThan(.5),()=>{
      const lump=noiseAt(p.mul(3.2).add(vec2(seed.mul(91),seed.mul(47).sub(time.mul(.25)))))
      const thick=smoothstep(1,.1,d.add(lump.sub(.5).mul(.7))).mul(smoothstep(0,.12,life)).mul(life.oneMinus().pow(1.4)).mul(rain.mul(.9).add(1)).mul(.2)
      out.assign(vec4(light.mul(.4).add(vec3(.5,.17,.045).mul(night).mul(life.mul(-9).exp())).mul(thick),thick))
    }).ElseIf(kind.lessThan(1.5),()=>{
      const near=d.oneMinus().max(0)
      out.assign(vec4(vec3(1,.4,.09).mul(near.pow(4).mul(.2).add(near.pow(10).mul(.4))).mul(varying(smoothstep(40,260,far)).mul(1.6).add(1)).mul(night).mul(flicker).mul(burn),0))
    }).ElseIf(kind.lessThan(2.5),()=>{
      const h=p.y,slow=noiseAt(vec2(p.x.mul(2.4).add(seed.mul(83)),h.mul(2).sub(time.mul(2.1)))),quick=noiseAt(vec2(p.x.mul(6).add(seed.mul(37)),h.mul(4.6).sub(time.mul(4.2))))
      // A tongue is widest low down, and what the noise bites off its tip flies away.
      const half=smoothstep(-.12,.2,h).mul(h.oneMinus().max(0).pow(.8)).mul(.4),off=p.x.sub(.5).add(slow.sub(.5).mul(h).mul(.75)).add(quick.sub(.5).mul(h).mul(.3)).abs()
      const body=smoothstep(1.05,.3,off.div(half.max(.01))).mul(smoothstep(.95,.5,h.add(quick.sub(.5).mul(.75)))).mul(smoothstep(0,.07,h)),heat=body.mul(h.mul(-.72).add(1))
      const color=mix(mix(vec3(1.3,.13,.01),vec3(2,.62,.07),smoothstep(.12,.5,heat)),vec3(2.6,1.45,.42),smoothstep(.45,.9,heat))
      out.assign(vec4(color.mul(body).mul(.62),body.mul(.4)))
    }).Else(()=>{
      const on=smoothstep(1,.3,d).mul(life.oneMinus()).mul(smoothstep(0,.05,life)).mul(step(rain.mul(.8),seed))
      out.assign(vec4(vec3(3.4,1.15,.2).mul(on),on.mul(.5)))
    })
    return out.mul(kind.lessThan(.5).or(kind.greaterThan(1.5)).select(clear,float(1)))
  })()
  const mesh=new T.Sprite(material)
  mesh.count=at.length/4;mesh.frustumCulled=false;mesh.renderOrder=1;mesh.name='Campfires'
  return mesh
}

/** A few seconds of a wood fire: a low rush, and the resin that cracks. */
function crackle({audio,out}:ReturnType<typeof ear>){
  const {sampleRate:rate}=audio,take=new Float32Array(rate*9)
  let low=0,hush=0
  for(let i=0;i<take.length;i++){
    const hiss=Math.random()*2-1
    low+=(hiss-low)*.02;hush+=(hiss-hush)*.25
    take[i]=low*(.8+.3*Math.sin(i/rate*2.1))+hush*.02
  }
  // Cracks come in bursts, most of them faint.
  for(let burst=0;burst<34;burst++)for(let n=0,from=Math.random()*(take.length-rate*.4);n<1+Math.random()*4;n++,from+=rate*(.01+.09*Math.random())){
    const loud=.12+1.1*Math.random()**5,pitch=900+3200*Math.random(),dull=500+900*Math.random()
    for(let i=0,start=Math.floor(from);i<rate*.02;i++)take[start+i]+=loud*Math.exp(-i/rate*dull)*(Math.sin(i/rate*pitch*2*Math.PI)*.5+(Math.random()-.5))
  }
  const [data]=seamless([take],Math.round(rate*.1)),source=audio.createBufferSource(),gain=audio.createGain()
  source.buffer=audio.createBuffer(1,data.length,rate);source.buffer.copyToChannel(data,0);source.loop=true
  gain.gain.value=0;source.connect(gain).connect(out);source.start()
  return gain.gain
}

export function addCampfires(scene:T.Scene):Egg{
  const fires=sprites(),LIGHT=26
  scene.add(fires)
  const lamps=hearths.map(({x,y,z})=>{
    const lamp=new T.PointLight(0xff7e30,LIGHT,19,1.5)
    lamp.position.set(x,y+1.5,z);buildingLights.push(lamp)
    return lamp
  })
  let now=0,level:AudioParam|undefined
  return ({dt,camera:{position:eye}})=>{
    const away=hearths.map(({x,y,z})=>Math.hypot(eye.x-x,eye.y-y,eye.z-z)),near=Math.min(...away)
    fires.visible=near<SEEN
    if(!fires.visible)return
    now+=dt
    lamps.forEach((lamp,i)=>{if(away[i]<300)lamp.intensity=LIGHT*(1-.35*rain.value)*(1+.09*Math.sin(now*9.1+i)+.08*Math.sin(now*15.7+i*2)+.06*Math.sin(now*23.3))})
    if(near<HEARD&&!level&&navigator.userActivation?.hasBeenActive)level=crackle(ear())
    level?.setTargetAtTime(.9*Math.max(0,1-near/HEARD)**2.2*(1-.3*rain.value),ear().audio.currentTime,.15)
  }
}
