import * as T from 'three/webgpu'
import {Fn,Loop,float,int,ivec2,max,mix,outputStruct,property,smoothstep,texture,uniform,uniformArray,uv,vec2,vec4} from 'three/tsl'
import type {Ride} from '../rides/rides.js'

// Depth of field: what lies far off and what is right in front of the lens goes out of focus. look.ts sends the scene through
// `soften` when the player has it on, and main.ts tells `focusOn` before each drawing what the player looks at.

type Float=T.Node<'float'>;type Vec2=T.Node<'vec2'>;type Vec4=T.Node<'vec4'>
// The largest blur of what is far and of what is near, as radii in shares of the picture's shorter side, how many times that they
// are in a posed picture, and how many points of the widest disc are looked at.
const FAR=.0055,NEAR=.009,POSED=1.8,TAPS=40

// All between `from` and `to` metres is sharp. `depths` turns a depth into 1/distance.
const from=uniform(1),to=uniform(60),open=uniform(1),depths=uniform(new T.Vector2(0,1)),spot=uniform(new T.Vector2())
// 1/distance of what the picture shows at `spot` and in its middle, read back while `probing`.
let probing=false,met:ArrayLike<number>|undefined

const plain=()=>Object.assign(new T.NodeMaterial(),{depthTest:false,depthWrite:false,blending:T.NoBlending})
const whole=(fragmentNode:T.Node)=>Object.assign(plain(),{fragmentNode})
const target=(options?:T.RenderTargetOptions)=>new T.RenderTarget(1,1,{type:T.HalfFloatType,depthBuffer:false,...options})
/** How far from sharp something is by its 1/distance, as a radius: above 0 behind what is sharp and below 0 in front of it. */
const blur=(k:Float)=>to.mul(k).oneMinus().max(0).mul(FAR).sub(from.mul(k).sub(1).clamp(0,1).mul(NEAR)).mul(open)
const nearness=(depth:Float)=>depth.add(depths.x).div(depths.y)

class Lens extends T.Node<'vec4'>{
  constructor(private picture:Vec4,private draw:(renderer:T.Renderer)=>void,private free:()=>void){super('vec4');this.updateBeforeType=T.NodeUpdateType.FRAME}
  setup(){return this.picture}
  updateBefore({renderer}:T.NodeFrame){
    if(!renderer)return false
    const target=renderer.getRenderTarget(),mrt=renderer.getMRT()
    renderer.setMRT(null);this.draw(renderer)
    renderer.setRenderTarget(target);renderer.setMRT(mrt)
    return true
  }
  dispose(){super.dispose();this.free()}
}

/** The picture `sharp` as a lens draws it, blurred at half its size. `depth` is that of the scene, with so many `samples` to a pixel. */
export function soften(sharp:T.TextureNode,depth:T.TextureNode,samples:number){
  const half=target(),blurred=target({count:2}),probe=target({type:T.FloatType})
  // What turns shares of the picture's shorter side into shares of its sides, and how many pixels that side has.
  const unit=uniform(new T.Vector2(1,1)),pixels=uniform(1)
  const at=(p:Vec2)=>nearness(depth.sample(p).r)

  // Half the size, with the blur in the alpha. Of four pixels the most blurred one counts, so that sharp edges don't colour what is behind them.
  const shrink=whole(Fn(()=>{
    const sum=vec4(0).toVar(),low=float(0).toVar(),high=float(0).toVar()
    for(const x of [-.5,.5])for(const y of [-.5,.5]){
      const p=uv().add(unit.mul(vec2(x,y)).div(pixels)),c=blur(at(p)).toVar()
      sum.addAssign(vec4(sharp.sample(p).level(float(0)).rgb.clamp(0,40),1).mul(c.abs().add(1e-6)))
      low.assign(low.min(c));high.assign(high.max(c))
    }
    return vec4(sum.rgb.div(sum.a),low.negate().greaterThan(high).select(low,high))
  })())

  // Two pictures: what is far, spread behind what is sharp as well, and what is near, with how much it covers in the alpha.
  const disc=uniformArray<'vec3'>(Array.from({length:TAPS},(_,i)=>{const r=Math.sqrt((i+.5)/TAPS),a=i*2.39996;return new T.Vector3(r*Math.cos(a),r*Math.sin(a),r)}),'vec3')
  const behind=property('vec4'),before=property('vec4'),gather=plain(),small=texture(half.texture),widest=open.mul(NEAR).max(1e-6)
  gather.colorNode=Fn(()=>{
    const middle=small.sample(uv()).level(float(0)).toVar(),margin=float(2).div(pixels).toVar(),own=middle.a.div(margin).clamp(0,1).toVar(),far=vec4(middle.rgb,1).mul(1e-4).toVar(),near=vec4(0).toVar()
    Loop({start:int(0),end:int(TAPS),type:'int',condition:'<'},({i})=>{
      const p=disc.element(i).mul(widest).toVar(),tap=small.sample(uv().add(p.xy.mul(unit))).level(float(0)).toVar(),c=tap.a
      // A point spreads its light as far as its own blur goes, and light from behind doesn't spread over what is less blurred.
      const f=mix(c,c.min(middle.a),own).sub(p.z).div(margin).add(1).clamp(0,1).mul(c.div(margin).clamp(0,1))
      far.addAssign(vec4(tap.rgb,1).mul(f))
      const wide=c.negate(),n=wide.sub(p.z).div(margin).add(1).clamp(0,1).mul(smoothstep(margin.mul(.5),margin.mul(1.5),wide))
      near.addAssign(vec4(tap.rgb,1).mul(n.div(max(wide.div(widest).pow(2),1/TAPS))))
    })
    behind.assign(vec4(far.rgb.div(far.a),1));before.assign(vec4(near.rgb.div(near.a.max(1e-4)),near.a.div(TAPS).clamp(0,1)))
    return behind
  })()
  gather.outputNode=outputStruct(behind,before) as T.Node
  const ask=whole(vec4(at(spot),at(vec2(.5)),0,1))

  // Four points between the small pictures' pixels smooth them as they are enlarged.
  const smooth=(t:T.Texture)=>[[-1,-1],[1,-1],[-1,1],[1,1]].map(([x,y])=>texture(t,uv().add(unit.mul(vec2(x,y)).div(pixels))).level(float(0)) as unknown as Vec4).reduce((a,b)=>a.add(b)).div(4)
  const picture=Fn(()=>{
    // Each sample of a pixel on an edge has its own say.
    const here=ivec2(uv().mul(pixels).div(unit)),hazy=samples>1?Array.from({length:samples},(_,i)=>soft(nearness(depth.load(here).level(int(i)).r))).reduce((a,b)=>a.add(b)).div(samples):soft(at(uv()))
    const near=smooth(blurred.textures[1]).toVar()
    return vec4(mix(mix(sharp.sample(uv()).rgb,smooth(blurred.textures[0]).rgb,hazy),near.rgb,near.a),1)
  })()
  // Less than a pixel's blur isn't worth half the size.
  function soft(k:Float){return smoothstep(.5,2,blur(k).mul(pixels))}

  let asked=false
  const quad=new T.QuadMesh(shrink)
  return new Lens(picture,renderer=>{
    const put=(m:T.Material)=>{quad.material=m;quad.render(renderer)}
    const {width,height}=sharp.value.image as {width:number,height:number},short=Math.min(width,height)
    pixels.value=short;unit.value.set(short/width,short/height)
    half.setSize(Math.ceil(width/2),Math.ceil(height/2));blurred.setSize(half.width,half.height)
    renderer.setRenderTarget(half);put(shrink)
    renderer.setRenderTarget(blurred);put(gather)
    if(!probing||asked)return
    asked=true
    renderer.setRenderTarget(probe);put(ask)
    renderer.readRenderTargetPixelsAsync(probe,0,0,1,1).then(seen=>{met=seen as Float32Array}).catch(()=>{}).finally(()=>{asked=false})
  },()=>{for(const made of [half,blurred,probe,shrink,gather,ask])made.dispose()})
}

/** What the player looks at: where it stands, which way it faces and its size. */
export type Subject={pos:T.Vector3,angle:number,box:Ride['box']}
const corner=new T.Vector3()
let last=0,wide=1
/** Focuses `camera` on the subject: on the road all as far as the next bends stays sharp as well, but in the garage and photo mode
 *  only the subject, or in a photo without it whatever is in the middle. `landed` is how far a dive has come, which starts without blur. */
export function focusOn(camera:T.PerspectiveCamera,{pos,angle,box:{w,nose,tail,tall}}:Subject,mode:'road'|'garage'|'photo',landed:number){
  const now=performance.now(),dt=Math.min(.1,(now-last)/1000),ease=(a:number,b:number)=>T.MathUtils.damp(a,b,6,dt)
  last=now
  camera.updateMatrixWorld()
  const e=camera.projectionMatrix.elements
  depths.value.set(e[10],e[14])
  let near=Infinity,far=0
  for(const x of [-w,w])for(const y of [0,tall])for(const z of [-tail,nose]){
    corner.set(pos.x+x*Math.cos(angle)+z*Math.sin(angle),pos.y+y,pos.z+x*Math.sin(angle)-z*Math.cos(angle)).applyMatrix4(camera.matrixWorldInverse)
    near=Math.min(near,-corner.z);far=Math.max(far,-corner.z)
  }
  let sharpFrom=near*.85,sharpTo=mode==='road'?far+50:far*1.1
  probing=mode==='photo'
  if(probing){
    corner.set(pos.x,pos.y+tall/2,pos.z).project(camera)
    const seen=far>0&&Math.max(Math.abs(corner.x),Math.abs(corner.y))<1
    spot.value.set(corner.x/2+.5,.5-corner.y/2)
    // Not in the picture, or hidden behind something.
    if(met&&(!seen||met[0]*near>1.25)){const middle=1/Math.max(met[1],1/200);sharpFrom=Math.min(12,middle*.8);sharpTo=middle*1.25}
  }else met=undefined
  // Distances ease by their ratio, as the eye sees them.
  const go=(u:typeof from,d:number)=>{u.value=Math.exp(ease(Math.log(u.value),Math.log(Math.max(.15,d))))}
  go(from,sharpFrom);go(to,sharpTo)
  wide=ease(wide,mode==='road'?1:POSED);open.value=wide*landed
}
