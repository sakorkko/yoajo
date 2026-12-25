import * as T from 'three/webgpu'
import {Fn,If,agxToneMapping,clamp,convertToTexture,dot,float,fract,length,luminance,max,min,mix,mrt,neutralToneMapping,output,pass,perspectiveDepthToViewZ,positionWorld,rand,reference,sRGBTransferOETF,saturation,screenSize,smoothstep,time,uniform,uv,vec2,vec3,vec4,velocity} from 'three/tsl'
import {ao} from 'three/addons/tsl/display/GTAONode.js'
import {bloom as spreading} from 'three/addons/tsl/display/BloomNode.js'
import {motionBlur} from 'three/addons/tsl/display/MotionBlur.js'
import TRAANode from 'three/addons/tsl/display/TRAANode.js'
import type {Style} from './graphics.js'
import {daylight,night} from '../weather/daytime.js'
import {soften} from './focus.js'
import {snow} from '../weather/season.js'

// The picture styles: how each one develops the light of the scene into a picture, and what its lens and film add. picture.ts
// draws them; `styles` in graphics.ts names them for the player.

type RGB=readonly [r:number,g:number,b:number]
/** A value for each light the game is seen in: a summer day, a winter day, a night and an evening. */
type ByLight=readonly [summer:number,winter:number,night:number,evening:number]
type Look={
  tone:(color:T.Node<'vec3'>,exposure:T.Node<'float'>)=>T.Node
  exposure:ByLight
  /** The light's colour, which white balance would take out. */
  tint:RGB
  saturation:ByLight
  /** How far leaves and grass go from the game's green to olive, 0 to 1. */
  olive:number
  /** Steepness of the curve after the tone mapping: 0 leaves it, 1 is a full S. */
  contrast:ByLight
  /** Colours laid into the dark and the light half of the picture, and the lightest black. */
  shadows:RGB;lights:RGB;black:RGB
  ao:number
  bloom:ByLight|null
  /** Red light that spreads in the film around lamps. */
  halation?:boolean
  grain:number;vignette:number
  /** The camcorder's lens and tape: a bulging picture with coarse pixels and smeared colour. */
  tape?:boolean
  /** What only the best computers can draw. */
  temporal?:boolean;motion?:boolean
}
const natural:Look={
  tone:agxToneMapping,exposure:[1.5,1.3,1.7,1.55],tint:[1.03,1,.95],saturation:[1.06,1.05,1.02,1.16],olive:.4,contrast:[.4,.6,.2,.35],
  shadows:[-.004,0,.008],lights:[.012,.004,-.012],black:[0,0,0],ao:.85,bloom:[.05,.05,.16,.1],grain:.018,vignette:.16,
}
export const looks:Record<Exclude<Style,'own'>,Look>={
  natural,
  cinema:{...natural,exposure:[1.4,1.2,1.65,1.45],tint:[1.07,1,.9],saturation:[1.02,1.05,1.02,1.03],olive:.6,contrast:[.65,.75,.35,.55],
    shadows:[-.065,.016,.032],lights:[.055,.012,-.06],bloom:[.1,.08,.26,.18],grain:.03,vignette:.32},
  film:{...natural,exposure:[1.7,1.4,1.8,1.7],tint:[1.15,1.01,.8],saturation:[1.12,1.08,1.15,1.15],olive:.45,contrast:[.35,.5,.2,.3],
    shadows:[.014,.006,-.008],lights:[.03,.012,-.03],black:[.075,.058,.05],bloom:[.14,.12,.42,.28],halation:true,grain:.065,vignette:.25},
  noir:{...natural,exposure:[1.2,1,1.6,1.3],tint:[.95,1,1.06],saturation:[.5,.5,.62,.55],olive:.3,contrast:[.8,.95,.45,.7],
    shadows:[-.02,.002,.022],lights:[-.008,0,.012],bloom:[.06,.06,.22,.14],grain:.03,vignette:.38},
  camcorder:{...natural,tone:neutralToneMapping,exposure:[2,1.6,1.8,1.9],tint:[1.06,1.03,.88],saturation:[.88,.85,.95,.95],olive:.15,contrast:[.15,.1,.05,.1],
    shadows:[0,.008,.008],lights:[0,0,0],black:[.05,.05,.055],ao:0,bloom:[.2,.2,.55,.38],grain:.1,vignette:.12,tape:true},
  all:{...natural,temporal:true,motion:true},
}

// In the evening both the sky and the lamps are lit, the lamps at three quarters.
const dusk=daylight.mul(night).div(.75)
const byLight=([summer,winter,dark,evening]:ByLight)=>mix(mix(dark,mix(summer,winter,snow),daylight),evening,dusk)
const colour=(c:RGB)=>vec3(...c)
/** The effects with pictures of their own on the graphics card. */
const made:{dispose():void}[]=[]
export const keep=<N extends {dispose():void}>(node:N)=>{made.push(node);return node}
/** Frees what was made for the style before. */
export const discard=()=>{for(const node of made.splice(0))node.dispose()}

/** Has a node of three.js's draw its pictures only while `on` is not 0. What it drew last must count for nothing then. */
function spared<N extends {updateBefore(frame:T.NodeFrame):unknown}>(node:N,on:{value:number}){
  const draw=node.updateBefore.bind(node)
  node.updateBefore=frame=>{if(on.value)draw(frame)}
  return node
}
/** How much there is of the shade where things meet and of bloom, 0 to 1. At 0 they take no time, and need no new shaders for that. */
export const contacts=uniform(1),glow=uniform(1)

/** Dark where things meet, 1 in the open, fading out by 80 m. Drawn at half size, then smoothed with 16 samples that keep to the surface they lie on. */
function contact(scene:T.PassNode,camera:T.PerspectiveCamera){
  const depth=scene.getTextureNode('depth'),far=(at:T.Node<'vec2'>)=>perspectiveDepthToViewZ(depth.sample(at).r,reference('near','float',camera),reference('far','float',camera)).negate()
  const raw=spared(keep(ao(depth,null as unknown as T.Node,camera)),contacts)
  raw.resolutionScale=.5;raw.radius.value=1.1;raw.thickness.value=1.5;raw.samples.value=12
  const map=raw.getTextureNode()
  return Fn(()=>{
    const shade=float(1).toVar()
    If(contacts.greaterThan(0),()=>{
      const at=uv(),here=far(at).toVar(),sum=float(0).toVar(),weight=float(1e-4).toVar(),texel=vec2(2.5).div(screenSize)
      for(const x of [-1.5,-.5,.5,1.5])for(const y of [-1.5,-.5,.5,1.5]){
        const p=at.add(texel.mul(vec2(x,y))),w=max(0,far(p).sub(here).abs().div(here.mul(.04).add(.05)).oneMinus()).toVar()
        sum.addAssign(map.sample(p).r.mul(w));weight.addAssign(w)
      }
      shade.assign(mix(1,mix(mix(1,sum.div(weight),weight.min(1)),1,smoothstep(25,80,here)),contacts))
    })
    return shade
  })()
}

/** three.js's smoothing over time, which jitters the view, made to keep the shift that the garage and the graphics screen give it. */
function steadied(...[frame,depth,moved,camera]:ConstructorParameters<typeof TRAANode>){
  const node=new TRAANode(frame,depth,moved,camera) as TRAANode&{setViewOffset(width:number,height:number):void,clearViewOffset():void},view=camera as T.PerspectiveCamera
  const jitter=node.setViewOffset.bind(node),clear=node.clearViewOffset.bind(node)
  let shift:T.PerspectiveCamera['view']=null
  const put=(x:number,y:number)=>{if(shift)view.setViewOffset(shift.fullWidth,shift.fullHeight,shift.offsetX+x*shift.width,shift.offsetY+y*shift.height,shift.width,shift.height)}
  node.setViewOffset=(width,height)=>{shift=view.view?.enabled?{...view.view}:null;jitter(width,height);put((view.view?.offsetX??0)/width,(view.view?.offsetY??0)/height)}
  node.clearViewOffset=()=>{clear();put(0,0)}
  // Its test for what has just come into view takes the player's car, which moves with the camera, for something new every frame.
  node.depthThreshold=1
  return node
}

const lens=(scene:T.PassNode,frame=scene.getTextureNode())=>keep(soften(frame,scene.getTextureNode('depth'),scene.renderTarget.samples))

/** Photo mode's exposure. */
export const shutter=uniform(1)
/** How far the picture has turned from the game's own colours to the style's, 0 to 1. The dive's pictures are in the game's own. */
export const developed=uniform(1)
/** The scene in the look's colours, ready for the screen but without its grain. `focus` says whether to spend time on a lens that blurs. */
export function develop(look:Look,scene:T.PassNode,camera:T.PerspectiveCamera,focus:boolean):T.Node<'vec4'>{
  const seen=scene.getTextureNode(),depth=scene.getTextureNode('depth'),moved=scene.getMRT()?scene.getTextureNode('moved'):null
  let light:T.Node<'vec3'>=clamp(focus&&!look.temporal?lens(scene).rgb:seen.rgb,0,60)
  if(look.ao){
    // Lamps and what glows keep their light.
    const lit=smoothstep(.7,1.6,luminance(light)).mul(daylight.oneMinus())
    const shade=mix(1,contact(scene,camera),float(look.ao).mul(lit.oneMinus()))
    light=light.mul(mix(vec3(.09,.1,.14),vec3(1),shade))
  }
  let frame:T.Node<'vec4'>=vec4(light,1)
  if(look.temporal&&moved)frame=keep(steadied(keep(convertToTexture(frame)),depth,moved,camera)) as unknown as T.Node<'vec4'>
  if(look.motion&&moved)frame=motionBlur(keep(convertToTexture(frame)),moved.xy.mul(vec2(.25,-.25)),float(9))
  // After the smoothing over time, which would take a blurred picture for one that moved.
  if(look.temporal&&focus)frame=lens(scene,keep(convertToTexture(frame)))
  let picture:T.Node<'vec3'>=frame.rgb
  if(look.bloom){
    const spread=spared(keep(spreading(seen,1,.55,look.tape?.9:1)),glow)
    spread.smoothWidth.value=.6
    if(look.halation)spread.bloomTintColors=[[1.5,.45,.18],[1.4,.55,.25],[1.1,.8,.6],[1,.9,.8],[1,.95,.9]].map(c=>new T.Vector3(...c))
    picture=picture.add(spread.rgb.min(40).mul(byLight(look.bloom)).mul(glow))
  }
  const out=uv().sub(.5)
  if(look.tape){
    const whole=keep(convertToTexture(vec4(picture,1))),r2=dot(out,out),at=out.mul(mix(1,r2.mul(.16).add(.92),developed)).add(.5).toVar()
    const read=(x:number)=>whole.sample(at.add(vec2(x,0))).rgb
    // Tape keeps the brightness sharp and smears the colour to the right.
    const sharp=read(0),blurred=read(-.003).add(read(-.006)).add(read(-.01)).add(sharp).div(4)
    picture=blurred.add(luminance(sharp).sub(luminance(blurred))).max(0)
  }
  return Fn(()=>{
    const plain=sRGBTransferOETF(clamp((look.temporal?frame.rgb:seen.rgb).mul(shutter),0,1)) as T.Node<'vec3'>
    // Film bleaches strong colours and turns bright green to yellow, but northern lights, tail lamps and neon signs
    // must keep their hue: these are only dimmed towards white's brightness, and take no other colour from the look. By day only the strongest.
    const c=picture.toVar(),top=max(c.r,c.g,c.b,1e-4).toVar(),strong=top.sub(min(c.r,c.g,c.b)).div(top).smoothstep(mix(.35,.6,daylight),mix(.7,.95,daylight)).mul(mix(.92,.65,daylight)).toVar()
    const exposure=byLight(look.exposure).mul(shutter),lamp=c.mul(top.mul(exposure).negate().exp().oneMinus().div(top)).toVar()
    c.mulAssign(colour(look.tint))
    const green=clamp(c.g.sub(max(c.r,c.b)).div(max(c.g,1e-4)).mul(2.2),0,1)
    c.assign(mix(c,luminance(c).mul(vec3(1.08,1.02,.6)),green.mul(look.olive)))
    const edge=smoothstep(.25,.95,length(out.mul(vec2(1.25,1)))).mul(look.vignette).oneMinus()
    c.assign(sRGBTransferOETF(mix(vec3(look.tone(c.mul(edge),exposure) as T.Node<'vec3'>),lamp.mul(edge),strong)))
    c.assign(mix(c,c.mul(c).mul(c.mul(-2).add(3)),byLight(look.contrast)))
    // The sky's blue lies too thick in the shade by day; a camera sees it greyer.
    c.assign(saturation(c,byLight(look.saturation).mul(mix(1,mix(.12,1,smoothstep(.05,.55,luminance(c))),daylight))))
    const l=luminance(c).toVar(),dark=l.oneMinus().mul(l.oneMinus()).mul(smoothstep(0,.25,l))
    c.addAssign(colour(look.shadows).mul(dark).mul(2).add(colour(look.lights).mul(l.mul(l)).mul(strong.oneMinus()).mul(1.4)))
    c.assign(mix(colour(look.black),vec3(1),c))
    return vec4(mix(plain,c,developed),1)
  })()
}

/** The scene in the game's own colours, as three.js draws it to the screen. */
export const bare=(scene:T.PassNode,focus:boolean)=>vec4(sRGBTransferOETF(clamp((focus?lens(scene):scene.getTextureNode()).rgb.mul(shutter),0,1)) as T.Node<'vec3'>,1)

/** What the film lays over a finished picture, a grain to a pixel and a half of the screen. */
export const film=(look:Look,picture:T.Node<'vec4'>)=>Fn(()=>{
  const c=picture.toVar(),cell=uv().mul(screenSize).div(look.tape?2.5:1.5).floor(),speck=rand(fract(cell.mul(.00731).add(fract(time.mul(7.13))))).sub(.5)
  // Most of it sits in the middle tones.
  return vec4(c.rgb.add(speck.mul(look.grain).mul(luminance(c.rgb).oneMinus().mul(.8).add(.35)).mul(developed)),1)
})()

/** The passes that draw the scene for the looks, and `now`, to be told of the camera before each frame. */
export function createPasses(scene:T.Scene,camera:T.PerspectiveCamera){
  const plain=pass(scene,camera),tape=pass(scene,camera).setResolutionScale(.36)
  // The best look has no multisampling, since it smooths over time, and also notes how each surface moved.
  const rich=pass(scene,camera,{samples:0})
  // three.js sets this only at the first drawing, too late for `compile`.
  for(const {renderTarget:{depthTexture}} of [plain,tape,rich])if(depthTexture)depthTexture.type=T.FloatType
  // three.js's own velocity forgets where instances stand, so theirs is measured as if they stood still.
  const now=uniform(new T.Matrix4()),before=uniform(new T.Matrix4())
  const motion=Fn((_:unknown,builder:T.NodeBuilder)=>{
    const {object,material}=builder as unknown as {object:T.Mesh,material:T.NodeMaterial}
    if(!(object instanceof T.InstancedMesh||object.geometry instanceof T.InstancedBufferGeometry||material.positionNode))return velocity as unknown as T.Node<'vec2'>
    const a=now.mul(vec4(positionWorld,1)),b=before.mul(vec4(positionWorld,1))
    return a.xy.div(a.w).sub(b.xy.div(b.w))
  })()
  const solid=Fn((_:unknown,builder:T.NodeBuilder)=>float(builder.material.transparent?0:1))(),blend=new T.BlendMode(T.MaterialBlending)
  rich.setMRT(mrt({output,moved:vec4(motion,0,solid)}).setBlendMode('moved',blend))
  return {
    from:(look?:Look)=>look?.temporal||look?.motion?rich:look?.tape?tape:plain,
    follow(){camera.updateMatrixWorld();before.value.copy(now.value);now.value.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)},
  }
}
