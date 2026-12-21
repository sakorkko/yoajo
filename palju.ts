import * as T from 'three/webgpu'
import {float,fract,instancedBufferAttribute,mix,mx_noise_float,positionLocal,positionWorld,sin,smoothstep,time,transformNormalToView,uv,vec2,vec3,vec4} from 'three/tsl'
import {windSpeed} from './atmosphere.js'
import type {Solid} from './collide.js'
import {altitude} from './elevation.js'
import {drop} from './levels.js'
import type {models as loaded} from './models.js'
import {snow} from './season.js'

// The yard of Riiheläntie's yellow house: models/palju.sculta in the corner by the porch with its stove towards the
// drive, firewood against the wall and a snowmobile left by the drive. Square to the house, but for the sled.
const YAW=-.3174,X=2042.6,Z=-2125.2
const TUB_Y=altitude(X,Z)-drop.land+.05
/** A point of the palju model on the map. */
const at=(a:number,b:number)=>[X+a*Math.cos(YAW)-b*Math.sin(YAW),Z-a*Math.sin(YAW)-b*Math.cos(YAW)] as const
const rack=[2044.83,-2124.66,1.2534] as const,sled=[2042,-2131.1,-.93] as const

export const paljuSolids:Solid[]=[
  // The round tub as three boxes, then its steps and stove.
  ...([[0,0,1.9,.8],[0,0,.8,1.9],[0,0,1.4,1.4],[-1.33,.1,.7,.75],[0,1.55,.42,.7]] as const).map(([a,b,w,d]):Solid=>[...at(a,b),w,d,-YAW,true]),
  [rack[0],rack[1],2.1,.78,-rack[2],true],
  [sled[0],sled[1],1.1,2.65,-sled[2],true],
]
/** Where the stove's smoke leaves its flue. */
export const paljuFlue:[number,number,number]=[at(0,1.7)[0],TUB_Y+2.86,at(0,1.7)[1]]

export function addPalju(scene:T.Scene,models:typeof loaded){
  // In the glTF frame the stove's door is at z -1.9 and the fire behind its glass at y .43 to .57.
  const p=positionLocal,flicker=sin(time.mul(9)).mul(.5).add(sin(time.mul(13.7))).mul(.09).add(1)
  const look=(settings:T.MeshStandardNodeMaterialParameters)=>new T.MeshStandardNodeMaterial(settings)
  const looks:Record<string,T.Material>={
    paint:look({color:0x8d2424,metalness:.3,roughness:.36}),
    // Fine scratches along the sheet, stretched round the tub and across the flue.
    // It mirrors the night sky brighter than the sky is, or steel would read as black.
    inox:look({color:0xd2d3d3,metalness:1,envMap:scene.environment,envMapIntensity:1.7,roughnessNode:mx_noise_float(vec3(p.x.mul(5),p.y.mul(210),p.z.mul(5))).mul(.13).add(mx_noise_float(p.mul(4)).mul(.05)).add(.3)}),
    bathwater:look({
      color:0x01050a,roughness:.05,
      normalNode:transformNormalToView(vec3(sin(p.x.mul(19).add(time.mul(1.7))).add(sin(p.z.mul(31).sub(time.mul(2.3)))).mul(.022),1,sin(p.z.mul(17).sub(time.mul(1.3))).add(sin(p.x.mul(27).add(time.mul(2)))).mul(.022)).normalize()),
      emissiveNode:vec3(.022,.012,.005).mul(smoothstep(1,.1,p.xz.length())),
    }),
    slabs:look({color:0x7f7f7d,roughness:.92,emissiveNode:vec3(.24,.066,.011).mul(smoothstep(1.5,0,vec2(p.x,p.z.add(2.15)).length()).pow(2)).mul(smoothstep(-1.75,-2,p.z)).mul(flicker)}),
    flames:look({
      color:0,
      positionNode:p.add(vec3(sin(time.mul(7).add(p.x.mul(60)).sub(p.y.mul(40))).mul(p.y.sub(.43)).mul(.12),0,0)),
      emissiveNode:mix(vec3(1.6,.95,.28),vec3(1,.2,.015),smoothstep(.435,.53,p.y)).mul(flicker),
    }),
  }
  /** Stand a model at a point, in the looks above where they name its material. */
  function stand(name:'palju'|'firewood-rack'|'parked-snowmobile',x:number,y:number,z:number,yaw:number){
    for(const {geometry,material} of models[name]){
      const mesh=new T.Mesh(geometry,looks[material.name]??material)
      mesh.position.set(x,y,z);mesh.rotation.y=yaw
      mesh.castShadow=mesh.receiveShadow=true
      scene.add(mesh)
    }
  }
  stand('palju',X,TUB_Y,Z,YAW)
  stand('firewood-rack',rack[0],altitude(rack[0],rack[1])-.74,rack[1],rack[2])
  stand('parked-snowmobile',sled[0],altitude(sled[0],sled[1])-.75,sled[1],sled[2])

  // Steam: soft puffs that swell and thin out as they rise off the water, stronger in the frost.
  const puffs=instancedBufferAttribute<'vec4'>(new T.InstancedBufferAttribute(new Float32Array(Array.from({length:14},(_,i)=>{
    const r=.75*Math.sqrt((i+.5)/14),a=i*2.4
    return [X+r*Math.cos(a),TUB_Y+.95,Z+r*Math.sin(a),i*.618%1]
  }).flat()),4))
  const life=fract(time.mul(.16).add(puffs.w)),steam=new T.SpriteNodeMaterial({transparent:true,depthWrite:false})
  steam.positionNode=puffs.xyz.add(vec3(windSpeed.mul(life).mul(.8).add(sin(time.add(puffs.w.mul(40))).mul(life).mul(.12)),life.mul(1.25),0))
  steam.scaleNode=life.mul(.95).add(.45)
  const wisp=mx_noise_float(vec3(positionWorld.xy.mul(3.2).sub(vec2(0,time.mul(.7))),puffs.w.mul(20))).mul(.5).add(.6)
  steam.colorNode=vec4(.62,.6,.6,smoothstep(.5,.05,uv().sub(.5).length()).mul(wisp).mul(smoothstep(0,.2,life)).mul(float(1).sub(life)).mul(mix(.14,.3,snow)))
  const sprite=new T.Sprite(steam)
  sprite.count=14;sprite.frustumCulled=false
  scene.add(sprite)
}
