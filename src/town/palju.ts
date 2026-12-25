import * as T from 'three/webgpu'
import {exp,float,fract,instancedBufferAttribute,mix,mx_noise_float,positionLocal,positionWorld,reflectVector,sin,smoothstep,time,transformNormalToView,uniform,uv,vec2,vec3,vec4} from 'three/tsl'
import {windSpeed} from '../weather/atmosphere.js'
import type {Solid} from '../map/collide.js'
import {altitude} from '../map/elevation.js'
import {drop} from '../map/levels.js'
import type {models as loaded} from '../render/models.js'
import type {Spot} from '../rides/parked.js'
import {snow} from '../weather/season.js'

// The yard of Riiheläntie's yellow house: models/palju.sculta in the corner by the porch with its stove towards the
// drive, firewood against the wall and a snowmobile left by the drive. Square to the house, but for the sled.
const YAW=-.3174,X=2042.6,Z=-2125.2
const TUB_Y=altitude(X,Z)-drop.land+.05
/** A point of the palju model on the map. */
export const at=(a:number,b:number)=>[X+a*Math.cos(YAW)-b*Math.sin(YAW),Z-a*Math.sin(YAW)-b*Math.cos(YAW)] as const
/** For bath.ts: the tub's middle on its slabs, where the bather sits, how far they have settled in (0 to 1), which thickens the steam, and their knees. */
export const tub={x:X,y:TUB_Y,z:Z},seat={x:X-.12,z:Z+.5,yaw:-.1},settled=uniform(0),knees=new T.Group()
const rack=[2044.83,-2124.66,1.2534] as const
/** The snowmobile by the drive, there in summer too. */
export const paljuSled:Spot={name:'parked-snowmobile',x:2042,z:-2131.1,angle:.93,scale:1,paint:0x8d2424,drawn:[]}

export const paljuSolids:Solid[]=[
  // The round tub as three boxes, then its steps and stove.
  ...([[0,0,1.9,.8,1],[0,0,.8,1.9,1],[0,0,1.4,1.4,1],[-1.33,.1,.7,.75,.5],[0,1.55,.42,.7,2.9]] as const).map(([a,b,w,d,height]):Solid=>[...at(a,b),w,d,height,-YAW]),
  [rack[0],rack[1],2.1,.78,1.9,-rack[2]],
]
/** Where the stove's smoke leaves its flue. */
export const paljuFlue:[number,number,number]=[at(0,1.7)[0],TUB_Y+2.86,at(0,1.7)[1]]

export function addPalju(scene:T.Scene,models:typeof loaded){
  // In the glTF frame the stove's door is at z -1.9 and the fire behind its glass at y .43 to .57.
  const p=positionLocal,flicker=sin(time.mul(9)).mul(.5).add(sin(time.mul(13.7))).mul(.09).add(1)
  // The sky is all there is in the scene's reflections, which paints steel blue. This one mirrors what stands round
  // the tub: snow or grass, slabs underfoot, a dark tree line, a faint sky and the lit wall. Fine scratches along the
  // sheet smear it, and heat has tinted the stove straw and blue at the flue.
  const scratch=mx_noise_float(vec3(p.x.mul(5),p.y.mul(210),p.z.mul(5))),r=reflectVector,up=r.y.add(scratch.mul(.09)).add(mx_noise_float(p.mul(3)).mul(.05))
  const ground=mix(vec3(.05,.052,.055),mix(vec3(.05,.058,.045),vec3(.19,.22,.27),snow),smoothstep(-.85,-.25,up))
  const mirror=mix(ground,mix(vec3(.1,.12,.155),vec3(.025,.032,.05),smoothstep(0,.75,up)),smoothstep(-.1,.12,up)).mul(float(1).sub(exp(up.mul(9).pow2().negate()).mul(.8)))
    .add(vec3(.5,.31,.14).mul(smoothstep(.45,1,r.dot(vec3(.72,.25,.64)))))
  const heat=smoothstep(.26,.04,p.sub(vec3(0,.8,-1.7)).mul(vec3(1,.6,1)).length())
  const sheet=mix(vec3(.65,.65,.65),mix(vec3(.66,.5,.3),vec3(.4,.4,.52),smoothstep(.55,1,heat)),heat.mul(.6))
  const look=(settings:T.MeshStandardNodeMaterialParameters)=>new T.MeshStandardNodeMaterial(settings)
  const looks:Record<string,T.Material>={
    paint:look({color:paljuSled.paint,metalness:.3,roughness:.36}),
    inox:look({colorNode:sheet,metalness:1,envMap:scene.environment,envMapIntensity:.25,roughnessNode:scratch.mul(.12).add(.32),emissiveNode:mirror.mul(sheet).mul(1.15)}),
    bathwater:look({
      color:0x01050a,roughness:.05,
      normalNode:transformNormalToView(vec3(sin(p.x.mul(19).add(time.mul(1.7))).add(sin(p.z.mul(31).sub(time.mul(2.3)))).mul(.022),1,sin(p.z.mul(17).sub(time.mul(1.3))).add(sin(p.x.mul(27).add(time.mul(2)))).mul(.022)).normalize()),
      emissiveNode:vec3(.022,.012,.005).mul(smoothstep(1,.1,p.xz.length())),
    }),
    slabs:look({color:0x7f7f7d,roughness:.92,emissiveNode:vec3(.3,.085,.006).mul(smoothstep(1.5,0,vec2(p.x,p.z.add(2.15)).length()).pow(2)).mul(smoothstep(-1.75,-2,p.z)).mul(flicker)}),
    flames:look({
      color:0,
      positionNode:p.add(vec3(sin(time.mul(7).add(p.x.mul(60)).sub(p.y.mul(40))).mul(p.y.sub(.43)).mul(.12),0,0)),
      emissiveNode:mix(vec3(1.6,.95,.28),vec3(1,.2,.015),smoothstep(.435,.53,p.y)).mul(flicker),
    }),
  }
  /** Stand a model at a point, in the looks above where they name its material. */
  function stand(name:'palju'|'firewood-rack'|'parked-snowmobile',x:number,y:number,z:number,yaw:number){
    return models[name].map(({geometry,material})=>{
      const mesh=new T.Mesh(geometry,looks[material.name]??material)
      mesh.position.set(x,y,z);mesh.rotation.y=yaw
      mesh.castShadow=mesh.receiveShadow=true
      scene.add(mesh)
      return mesh
    })
  }
  stand('palju',X,TUB_Y,Z,YAW)
  stand('firewood-rack',rack[0],altitude(rack[0],rack[1])-.74,rack[1],rack[2])
  const {x,z,angle}=paljuSled,sled=stand('parked-snowmobile',x,altitude(x,z)-.75,z,-angle)
  paljuSled.drawn.push(shown=>{for(const mesh of sled)mesh.visible=shown})

  // Steam: soft puffs that swell and thin out as they rise off the water, stronger in the frost.
  const puffs=instancedBufferAttribute<'vec4'>(new T.InstancedBufferAttribute(new Float32Array(Array.from({length:14},(_,i)=>{
    const r=.75*Math.sqrt((i+.5)/14),a=i*2.4
    return [X+r*Math.cos(a),TUB_Y+.95,Z+r*Math.sin(a),i*.618%1]
  }).flat()),4))
  const life=fract(time.mul(.16).add(puffs.w)),steam=new T.SpriteNodeMaterial({transparent:true,depthWrite:false})
  // Wind sweeps it off over the rim before it can rise.
  steam.positionNode=puffs.xyz.add(vec3(windSpeed.mul(life).mul(.8).add(sin(time.add(puffs.w.mul(40))).mul(life).mul(.12)),life.mul(1.25).div(windSpeed.mul(windSpeed).mul(.14).add(1)),sin(time.mul(1.7).add(puffs.w.mul(25))).mul(life).mul(windSpeed).mul(.07)))
  steam.scaleNode=life.mul(.95).add(.45)
  const wisp=mx_noise_float(vec3(positionWorld.xy.mul(3.2).sub(vec2(0,time.mul(.7))),puffs.w.mul(20))).mul(.5).add(.6)
  steam.colorNode=vec4(.62,.6,.6,smoothstep(.5,.05,uv().sub(.5).length()).mul(wisp).mul(smoothstep(0,.2,life)).mul(float(1).sub(life)).mul(mix(.14,.3,snow)).mul(settled.mul(.35).add(1)).div(windSpeed.mul(.15).add(1)))
  const sprite=new T.Sprite(steam)
  sprite.count=14;sprite.frustumCulled=false
  scene.add(sprite)

  // The bather's knees, bent out of the water: thighs from the seat and shins down to the far side.
  const skin=new T.MeshStandardMaterial({color:0xdfae91,roughness:.45,emissive:0x1c120d})
  for(const s of [-1,1])for(const [z,lean] of [[.17,-.95],[-.17,.8]]){
    const bone=new T.Mesh(new T.CapsuleGeometry(.068,.4,6,14).translate(0,-.2,0).rotateX(lean),skin)
    bone.position.set(s*.13,.985,z*.05-.12)
    knees.add(bone)
  }
  knees.position.set(seat.x,TUB_Y,seat.z-.42);knees.rotation.y=-seat.yaw
  knees.visible=false
  scene.add(knees)
}
