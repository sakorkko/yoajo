import * as T from 'three/webgpu'
import {abs,asin,atan,attribute,diffuseColor,dot,exp,floor,fract,hash,length,mix,normalView,normalWorld,normalize,positionGeometry,positionView,positionWorld,smoothstep,step,uniform,uv,vec2,vec3} from 'three/tsl'
import type {Solid} from '../map/collide.js'
import {night} from '../weather/daytime.js'
import type {Egg,Models} from './eggs.js'
import {ear,loop} from '../sound/eggSounds.js'
import {buildingLights} from '../render/lights.js'
import {frost,lying,upturned,white} from '../weather/season.js'
import {find} from './secrets.js'
import {groundHeight} from '../map/surfaces.js'
import {surfaced} from '../render/walls.js'

// The reindeer hold a disco in an old hay barn in the field off Viiantie, day and night. One hears it across the field, and at night
// its lights come out between the logs. Whoever looks in stops the music for a moment. Its doorway looks towards the road.
export const barn={x:1875,z:-475,yaw:2.83}
/** A point of models/disco-lato.sculta on the map. */
export const inBarn=(a:number,b:number)=>[barn.x+a*Math.cos(barn.yaw)-b*Math.sin(barn.yaw),barn.z-a*Math.sin(barn.yaw)-b*Math.cos(barn.yaw)] as const
// Three walls, the gable on both sides of the doorway, and the bales under the stereo.
export const discoSolids=([[-3.4,0,.2,7.2,3],[3.4,0,.2,7.2,3],[0,-3.6,6.8,.2,4.6],[-2.5,3.6,1.8,.2,3.8],[2.5,3.6,1.8,.2,3.8],[0,-2.05,2.4,.6,1.4]] as const).map(([a,b,w,d,height]):Solid=>[...inBarn(a,b),w,d,height,-barn.yaw])
type Sound={level:AudioParam,dull:BiquadFilterNode,source?:AudioBufferSourceNode,from:number}
const BALL=2.75,BEATS=32,HEARD=170,STARE=2.6
// Where they dance, in the barn's frame: right, forward and which way they look. The first plays the records.
const dancers=[[0,-2.95,0],[-1.9,.5,-1.9],[1.75,.1,1.5],[-1.25,2.1,2.9],[1.5,2.3,-2.6]] as const

/** A reindeer on its hind legs. It bends at the hips and lifts its head back level, so that it looks ahead, towards -z, over its own feet. */
function upright(from:T.BufferGeometry){
  const geometry=from.clone(),{position:p,normal:n}=geometry.attributes,{smoothstep:ease}=T.MathUtils
  const at=new T.Vector3(),way=new T.Vector3(),right=new T.Vector3(1,0,0),hip=new T.Vector3(0,.95,.42),neck=new T.Vector3(0,1.08,-.5)
  for(let i=0;i<p.count;i++){
    at.fromBufferAttribute(p,i);way.fromBufferAttribute(n,i)
    const nod=-.85*ease(-at.z,.45,.85)*ease(at.y,.9,1.1),rise=1.12*Math.max(ease(-at.z,-.3,0),ease(at.y,.5,.95))
    at.sub(neck).applyAxisAngle(right,nod).add(neck).sub(hip).applyAxisAngle(right,rise).add(hip)
    way.applyAxisAngle(right,nod+rise)
    p.setXYZ(i,at.x,at.y,at.z-hip.z);n.setXYZ(i,way.x,way.y,way.z)
  }
  return geometry
}

export function addDisco(scene:T.Scene,models:Models):Egg{
  const group=new T.Group(),y=groundHeight(barn.x,barn.z),turn=uniform(0),pulse=uniform(0),lit=uniform(1),bar=uniform(0)
  group.position.set(barn.x,y,barn.z);group.rotation.y=barn.yaw
  const hue=(n:T.Node<'float'>)=>vec3(0,1/3,2/3).add(n).mul(Math.PI*2).cos().mul(.5).add(.5).pow(1.4)
  // The spots that the ball's mirrors throw on whatever faces it. By day less is left of them.
  const out=positionWorld.sub(vec3(barn.x,y+BALL,barn.z)),ray=out.normalize(),up=asin(ray.y.clamp(-.999,.999)),row=floor(up.mul(4.4)),wide=up.cos().max(.15)
  const across=atan(ray.x,ray.z).add(turn.mul(row.mod(2).mul(.5).add(.75))).mul(14/(Math.PI*2)),cell=vec2(floor(across),row)
  const spot=smoothstep(.36,.2,vec2(fract(across).sub(.5).mul(wide).mul(1.3),fract(up.mul(4.4)).sub(.5)).length())
  const spots=hue(hash(cell.x.add(cell.y.mul(17)).add(200)).add(bar.mul(.13))).mul(spot).mul(dot(normalWorld,ray.negate()).max(0)).mul(exp(length(out).mul(-.16))).mul(pulse.mul(.8).add(1.1)).mul(lit).mul(mix(.3,1,night))
  const under=(material:T.MeshStandardNodeMaterial)=>{material.emissiveNode=material.emissiveNode?(material.emissiveNode as T.Node<'vec3'>).add(spots):spots;return material}
  for(const {geometry,material} of models['disco-lato']){
    // Snow stays on the roof.
    const look=(material as T.MeshStandardNodeMaterial).clone()
    frost(look);Object.assign(look,{frostNode:mix(surfaced(diffuseColor.rgb),white,upturned.mul(step(2.6,positionGeometry.y)).mul(lying))})
    const mesh=new T.Mesh(geometry,under(look))
    mesh.castShadow=mesh.receiveShadow=true
    group.add(mesh)
  }
  const hide=new T.MeshStandardNodeMaterial({vertexColors:true})
  hide.roughnessNode=attribute<'vec2'>('pbr','vec2').x
  const herd=new T.InstancedMesh(upright(models.reindeer[0].geometry),under(hide),dancers.length)
  herd.castShadow=herd.receiveShadow=true;herd.frustumCulled=false
  // The ball: every mirror catches another light as it turns.
  const mirrors=new T.MeshStandardNodeMaterial({color:0xaab2bd,roughness:.25,metalness:.6}),facet=floor(uv().mul(vec2(26,13)))
  mirrors.emissiveNode=hue(hash(facet.x.add(facet.y.mul(31)))).mul(hash(facet.x.mul(7).add(facet.y.mul(13)).add(floor(turn.mul(9)))).pow(3).mul(2.4).add(.12)).mul(lit)
  const ball=new T.Mesh(new T.SphereGeometry(.36,26,13).toNonIndexed(),mirrors)
  ball.geometry.computeVertexNormals();ball.position.y=BALL
  // Beams that turn with the ball and reach out between the logs.
  const glow={transparent:true,depthWrite:false,blending:T.AdditiveBlending,fog:false,side:T.DoubleSide} as const,near=exp(length(positionView).mul(.0052).pow2().negate())
  const beams=new T.InstancedMesh(new T.CylinderGeometry(.03,.3,13,12,1,true).translate(0,-6.5,0),new T.MeshBasicNodeMaterial(glow),14),place=new T.Object3D()
  for(let i=0;i<beams.count;i++){
    place.rotation.set(0,i*2.4,Math.PI/2-.62+.58*((i*.618)%1),'YXZ');place.updateMatrix()
    beams.setMatrixAt(i,place.matrix)
    beams.setColorAt(i,new T.Color().setHSL(i*.618%1,1,.5))
  }
  beams.position.y=BALL;beams.frustumCulled=false
  const along=positionGeometry.y.negate().div(13),beam=beams.material as T.MeshBasicNodeMaterial,through=abs(dot(normalize(normalView),normalize(positionView)))
  beam.colorNode=vec3(through.pow(2).mul(exp(along.mul(-3))).mul(smoothstep(1,.5,along)).mul(.42)).mul(pulse.mul(.7).add(.5)).mul(lit).mul(night).mul(near)
  // A glow over the field by night.
  const haze=new T.SpriteNodeMaterial({...glow,side:T.FrontSide}),halo=new T.Sprite(haze)
  haze.colorNode=hue(bar.mul(.29)).mul(exp(length(uv().sub(.5)).mul(-9)).sub(.011).max(0)).mul(pulse.mul(.3).add(.2)).mul(lit).mul(night)
  haze.scaleNode=vec2(46,24);halo.position.y=3
  const lamp=new T.PointLight(0xffffff,26,13,1.4)
  lamp.position.set(barn.x,y+BALL,barn.z);buildingLights.push(lamp)
  group.add(herd,ball,beams,halo)
  scene.add(group)

  let sound:Sound|undefined,now=0,stare=0,inside=false
  const yaws=dancers.map(([,,yaw])=>yaw),hop=new T.Object3D()
  return ({dt,p,camera})=>{
    const dx=p.x-barn.x,dz=p.z-barn.z,away=Math.hypot(dx,dz)
    if(away>700)return
    now+=dt
    if(away<HEARD&&!sound&&navigator.userActivation?.hasBeenActive){
      const {audio,out}=ear(),dull=audio.createBiquadFilter()
      dull.connect(out)
      const made:Sound={dull,from:0,level:loop('jytke',dull,source=>{made.source=source;made.from=audio.currentTime})}
      sound=made
    }
    // The dancers keep the music's time, and their own until it plays.
    const long=sound?.source?.buffer?.duration,beat=sound&&long?(sound.dull.context.currentTime-sound.from)%long/long*BEATS:now*124/60%BEATS
    if(away<5.2&&Math.abs(p.y-y)<3){if(!inside){inside=true;stare=STARE}}
    else if(away>30)inside=false
    if(stare>0&&(stare-=dt)<=0)find('disco')
    const quiet=stare>0
    if(sound){
      const ears=Math.hypot(camera.position.x-barn.x,camera.position.z-barn.z),open=(1-T.MathUtils.smoothstep(ears,4,26))**2.2,t=sound.dull.context.currentTime
      sound.level.setTargetAtTime(quiet?0:.85*Math.max(0,1-ears/HEARD)**2.4,t,quiet?.02:.12)
      // Log walls let only the bass through.
      sound.dull.frequency.setTargetAtTime(T.MathUtils.lerp(260,15000,open),t,.1)
    }
    if(!quiet)turn.value+=dt*.55
    lit.value=T.MathUtils.damp(lit.value,quiet?.25:1,9,dt)
    pulse.value=quiet?0:Math.exp(-(beat%1)*4);bar.value=Math.floor(beat/2)
    lamp.color.setHSL(bar.value*.29%1,.85,.55).multiplyScalar(lit.value*(.55+.6*pulse.value))
    dancers.forEach(([a,b,yaw],i)=>{
      // All turn to look at whoever came in.
      const look=quiet?Math.atan2(-(dx*Math.cos(barn.yaw)-dz*Math.sin(barn.yaw)-a),-(dx*Math.sin(barn.yaw)+dz*Math.cos(barn.yaw)+b)):yaw+(i?Math.sin(beat*Math.PI/4+i)*.5:0)
      yaws[i]+=Math.atan2(Math.sin(look-yaws[i]),Math.cos(look-yaws[i]))*(1-Math.exp(-9*dt))
      const step=beat*Math.PI+i*Math.PI,swing=quiet?0:1
      hop.position.set(a+.09*Math.sin(step)*swing,.05+.1*Math.abs(Math.sin(step))*swing,-b)
      hop.rotation.set(.07*Math.sin(step*2)*swing,yaws[i],.13*Math.sin(step)*swing,'YXZ')
      hop.scale.setScalar(.95+.03*(i%3));hop.updateMatrix()
      herd.setMatrixAt(i,hop.matrix)
    })
    herd.instanceMatrix.needsUpdate=true
  }
}
