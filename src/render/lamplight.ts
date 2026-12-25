import * as T from 'three/webgpu'
import {If,Loop,getDistanceAttenuation,positionView,renderGroup,smoothstep,uniform,uniformArray,vec3} from 'three/tsl'

// Every point light and spotlight in one loop. three.js writes each light out in every shader and works all of them out for every pixel, even one that
// is off, behind the camera or too far away. Here the shaders are half as long and only the lamps that reach the picture count.
// Give it to the renderer as `lighting`.

/** How many lamps can reach the picture at once. */
const MOST=16
type Lamp=T.PointLight|T.SpotLight
const isLamp=(light:T.Light):light is Lamp=>light instanceof T.PointLight||light instanceof T.SpotLight
const reach=new T.Sphere(),frustum=new T.Frustum(),seen=new T.Matrix4(),way=new T.Vector3(),target=new T.Vector3()

class LampsNode extends T.LightingNode{
  lamps:Lamp[]=[]
  // Of each lamp: where it is and how far it reaches, its light and decay, the way it shines from, and the cosines of its cone and of its full light.
  // All as the camera sees it.
  data=Array.from({length:MOST*4},()=>new T.Vector4)
  rows=uniformArray<'vec4'>(this.data,'vec4').setGroup(renderGroup)
  count=uniform(0,'int').setGroup(renderGroup)
  constructor(){super();this.updateType=T.NodeUpdateType.RENDER}
  isCacheable(){return false}
  update({camera}:T.NodeFrame):undefined{
    if(!camera)return
    frustum.setFromProjectionMatrix(seen.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse),camera.coordinateSystem,camera.reversedDepth)
    let n=0
    for(const lamp of this.lamps){
      const {color,intensity,distance,decay}=lamp,far=distance||1e4
      reach.center.setFromMatrixPosition(lamp.matrixWorld);reach.radius=far
      if(!intensity||n===MOST||!frustum.intersectsSphere(reach))continue
      const spot=lamp instanceof T.SpotLight
      if(spot)way.copy(reach.center).sub(target.setFromMatrixPosition(lamp.target.matrixWorld)).transformDirection(camera.matrixWorldInverse)
      const {x,y,z}=reach.center.applyMatrix4(camera.matrixWorldInverse)
      const [place,light,from,cone]=this.data.slice(n*4,++n*4)
      place.set(x,y,z,far);light.set(color.r*intensity,color.g*intensity,color.b*intensity,decay);from.set(way.x,way.y,way.z,0)
      // A lamp that shines all round has a cone that everything is in.
      cone.set(spot?Math.cos(lamp.angle):-3,spot?Math.cos(lamp.angle*(1-lamp.penumbra)):-2,0,0)
    }
    this.count.value=n
  }
  setup(builder:T.NodeBuilder){
    const {lightingModel,reflectedLight}=builder.context as {lightingModel:T.LightingModel,reflectedLight:T.LightingModelReflectedLight&Record<'directDiffuse'|'directSpecular',T.Node<'vec3'>>},directDiffuse=vec3(0).toVar(),directSpecular=vec3(0).toVar()
    Loop(this.count,({i})=>{
      const row=(k:number)=>this.rows.element(i.mul(4).add(k)),place=row(0),light=row(1),cone=row(3)
      const to=place.xyz.sub(positionView).toVar(),far=to.length().toVar()
      If(far.lessThan(place.w),()=>{
        const lightDirection=to.div(far.max(1e-6)).toVar(),lit=smoothstep(cone.x,cone.y,lightDirection.dot(row(2).xyz)).toVar()
        If(lit.greaterThan(0),()=>{
          const lightColor=light.rgb.mul(lit).mul(getDistanceAttenuation({lightDistance:far,cutoffDistance:place.w,decayExponent:light.w})).toVar()
          lightingModel.direct({lightDirection,lightColor,lightNode:this,reflectedLight:{...reflectedLight,directDiffuse,directSpecular}},builder)
        })
      })
    })
    reflectedLight.directDiffuse.addAssign(directDiffuse);reflectedLight.directSpecular.addAssign(directSpecular)
    return null
  }
}

class Lights extends T.LightsNode{
  lamps=new LampsNode()
  others:T.Light[]=[]
  setLights(lights:T.Light[]){
    this.lamps.lamps=lights.filter(isLamp);this.others=lights.filter(light=>!isLamp(light))
    return super.setLights(lights)
  }
  getBuiltinLights(){return this.others}
  setupLightsNode(builder:T.NodeBuilder){return [...super.setupLightsNode(builder),this.lamps]}
}

export class Lamplight extends T.Lighting{
  createNode(lights:T.Light[]=[]){return new Lights().setLights(lights)}
}
