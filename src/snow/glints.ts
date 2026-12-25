import * as T from 'three/webgpu'
import {If,cameraViewMatrix,dFdx,dFdy,float,floor,fract,hash,int,ivec2,mix,normalView,positionViewDirection,positionWorld,renderGroup,smoothstep,uint,uniform,vec2,vec3,vec4} from 'three/tsl'
import {graphics} from '../render/graphics.js'
import {murk} from '../render/lights.js'
import {snow} from '../weather/season.js'
import {gloom,snowing} from '../weather/weather.js'

// Fresh snow glitters: its crystals lie as tiny mirrors at all angles, and each flashes only from where it throws a lamp, the moon or the sun at the eye.
// The crystals stand in a grid over the land, one to each square, and a pixel looks at the one in its own square. A crystal is always a dot about
// two pixels wide, and the squares double in size as pixels cover more ground, so that there is nothing smaller than a pixel to flicker.

/** Metres between the crystals close by, how closely the angles that a crystal flashes at follow each other, and how far off one it still does. */
const GAP=.02,TURNS=6,WIDTH=.13
type Node=T.Node<'float'>
/** How much snow glitters now: only while it lies fresh under a clear sky, and not with the plainest weather effects. */
const glitter=uniform(0).setGroup(renderGroup).onRenderUpdate(()=>graphics.weather==='light'?0:snow.value**3*Math.max(0,1-1.6*snowing.value)*(1-murk.value)*(1-gloom.value))

// It joins in where each light is worked out anyway, so it has their colour, reach and shadows.
class Glinting extends T.PhysicalLightingModel{
  constructor(private fresh:Node){super()}
  private dot!:Node
  private crystal!:T.Node<'vec4'>
  start(builder:T.NodeBuilder){
    const p=positionWorld.xz,across=dFdx(p).toVar(),down=dFdy(p).toVar(),long=across.length().max(down.length()).max(1e-5).toVar()
    const turned=across.x.mul(down.y).sub(across.y.mul(down.x)).toVar(),flat=turned.abs().max(1e-9).mul(turned.lessThan(0).select(-1,1)).toVar()
    const shown=glitter.mul(this.fresh).mul(smoothstep(.6,.08,long)).toVar(),octave=long.mul(4/GAP).log2().max(0).toVar(),level=floor(octave).toVar(),over=octave.sub(level)
    // How bright the brighter one of the two sizes' crystals is here, and its numbers.
    const dot=this.dot=float(0).toVar(),crystal=this.crystal=vec4(0).toVar()
    If(shown.greaterThan(.01),()=>{
      for(const n of [0,1]){
        const size=float(2).pow(level.add(n)).mul(GAP).toVar(),at=p.div(size).toVar(),square=ivec2(floor(at)).toVar()
        const seed=uint(square.x).mul(uint(73856093)).bitXor(uint(square.y).mul(uint(19349663))).add(uint(int(level).add(n)).mul(uint(83492791)))
        const one=hash(seed).toVar(),two=hash(seed.add(uint(7919))).toVar(),own=vec4(one,fract(one.mul(4096)),two,fract(two.mul(4096))).toVar()
        const off=fract(at).sub(own.xy.mul(.5).add(.25)).mul(size).toVar()
        const pixels=vec2(off.x.mul(down.y).sub(off.y.mul(down.x)),across.x.mul(off.y).sub(across.y.mul(off.x))).div(flat).length()
        const bright=smoothstep(1.3,.2,pixels).mul(n?over:over.oneMinus()).mul(shown).mul(fract(own.y.add(own.w)).pow(5)).toVar()
        If(bright.greaterThan(dot),()=>{dot.assign(bright);crystal.assign(own)})
      }
    })
    // This goes through the lights.
    super.start(builder)
  }
  direct(data:T.LightingModelDirectInput,builder:T.NodeBuilder){
    super.direct(data,builder)
    const {dot,crystal}=this,toLight=data.lightDirection as T.Node<'vec3'>,light=data.lightColor as T.Node<'vec3'>,shine=data.reflectedLight.directSpecular as T.Node<'vec3'>
    If(dot.greaterThan(.02),()=>{
      const half=toLight.add(positionViewDirection).normalize().toVar(),turn=vec2(half.dot(cameraViewMatrix.mul(vec4(1,0,0,0)).xyz),half.dot(cameraViewMatrix.mul(vec4(0,0,1,0)).xyz)).mul(TURNS)
      const hue=fract(crystal.x.add(crystal.z)),flash=smoothstep(WIDTH,WIDTH*.4,fract(turn.add(crystal.zw)).sub(.5).length()).mul(dot)
      // Most crystals lie flat, and ice mirrors best at a slant, so it glitters most towards the light.
      const often=half.dot(normalView).max(0).pow(6).mul(.8).add(.2),slant=half.dot(positionViewDirection).oneMinus().clamp().pow(2).mul(2.4).add(.9)
      shine.addAssign(mix(vec3(.82,1,1.21),vec3(1.17,.97,.86),hue).mul(flash).mul(light.min(6)).mul(often).mul(slant).mul(smoothstep(0,.12,normalView.dot(toLight))).mul(7))
    })
  }
}
/** Lets the snow of a material glitter where it is `fresh`, 0 to 1. */
export function glint(material:T.MeshStandardNodeMaterial,fresh:Node){
  // The node sits in an own property, where it keys the shader cache.
  Object.assign(material,{freshNode:fresh,setupLightingModel:()=>new Glinting(fresh)})
}
