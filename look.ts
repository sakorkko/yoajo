import * as T from 'three/webgpu'
import {Fn,agxToneMapping,clamp,convertToTexture,dot,float,fract,length,luminance,max,min,mix,mrt,neutralToneMapping,output,pass,perspectiveDepthToViewZ,positionWorld,rand,sRGBTransferOETF,saturation,screenSize,smoothstep,time,uniform,uv,vec2,vec3,vec4,velocity} from 'three/tsl'
import {ao} from 'three/addons/tsl/display/GTAONode.js'
import {bloom} from 'three/addons/tsl/display/BloomNode.js'
import {dof} from 'three/addons/tsl/display/DepthOfFieldNode.js'
import {motionBlur} from 'three/addons/tsl/display/MotionBlur.js'
import {traa} from 'three/addons/tsl/display/TRAANode.js'
import {daylight,moonlight} from './daytime.js'
import {snow} from './season.js'

// Prototype: looks laid over the finished picture, to choose one from. ?look=<name> opens the game in one; L shows the list and
// 0 to 6 switch. Without either this module is never loaded, and the game draws as before.

type RGB=readonly [r:number,g:number,b:number]
/** A value for each light the game is seen in: a summer day, a winter day, a night and kaamos. */
type ByLight=readonly [summer:number,winter:number,night:number,kaamos:number]
type Look={
  label:string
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
  temporal?:boolean;motion?:boolean;focus?:boolean
}
const natural:Look={
  label:'Natural photo',tone:agxToneMapping,exposure:[1.5,1.3,1.7,2.1],tint:[1.03,1,.95],saturation:[1.06,1.05,1.02,1.05],olive:.4,contrast:[.4,.6,.2,.12],
  shadows:[-.004,0,.008],lights:[.012,.004,-.012],black:[0,0,0],ao:.85,bloom:[.05,.05,.16,.2],grain:.018,vignette:.16,
}
/** Every look by its name in ?look=, in the order of the number keys, with the label to show. */
export const looks:Record<string,Look>={
  natural,
  cinema:{...natural,label:'Cinema',exposure:[1.4,1.2,1.65,2],tint:[1.07,1,.9],saturation:[1.02,1.05,1.02,1.05],olive:.6,contrast:[.65,.75,.35,.2],
    shadows:[-.065,.016,.032],lights:[.055,.012,-.06],bloom:[.1,.08,.26,.3],grain:.03,vignette:.32},
  film:{...natural,label:'35 mm film',exposure:[1.7,1.4,1.8,2.2],tint:[1.15,1.01,.8],saturation:[1.12,1.08,1.15,1.15],olive:.45,contrast:[.35,.5,.2,.1],
    shadows:[.014,.006,-.008],lights:[.03,.012,-.03],black:[.075,.058,.05],bloom:[.14,.12,.42,.5],halation:true,grain:.065,vignette:.25},
  noir:{...natural,label:'Nordic noir',exposure:[1.2,1,1.6,2.1],tint:[.95,1,1.06],saturation:[.5,.5,.62,.7],olive:.3,contrast:[.8,.95,.45,.25],
    shadows:[-.02,.002,.022],lights:[-.008,0,.012],bloom:[.06,.06,.22,.24],grain:.03,vignette:.38},
  camcorder:{...natural,label:'90s camcorder',tone:neutralToneMapping,exposure:[2,1.6,1.8,2.4],tint:[1.06,1.03,.88],saturation:[.88,.85,.95,.95],olive:.15,contrast:[.15,.1,.05,0],
    shadows:[0,.008,.008],lights:[0,0,0],black:[.05,.05,.055],ao:0,bloom:[.2,.2,.55,.6],grain:.1,vignette:.12,tape:true},
  full:{...natural,label:'Full quality',temporal:true,motion:true,focus:true},
}

const byLight=([summer,winter,night,kaamos]:ByLight)=>mix(mix(kaamos,night,moonlight),mix(summer,winter,snow),daylight)
const colour=(c:RGB)=>vec3(...c)

/** Dark where things meet, 1 in the open, fading out by 80 m. Drawn at half size, then smoothed with 16 samples that keep to the surface they lie on. */
function contact(scene:T.PassNode,camera:T.PerspectiveCamera){
  const depth=scene.getTextureNode('depth'),far=(at:T.Node<'vec2'>)=>perspectiveDepthToViewZ(depth.sample(at).r,float(camera.near),float(camera.far)).negate()
  const raw=ao(depth,null as unknown as T.Node,camera)
  raw.resolutionScale=.5;raw.radius.value=1.1;raw.thickness.value=1.5;raw.samples.value=12
  const map=raw.getTextureNode()
  return Fn(()=>{
    const at=uv(),here=far(at).toVar(),sum=float(0).toVar(),weight=float(1e-4).toVar(),texel=vec2(2.5).div(screenSize)
    for(const x of [-1.5,-.5,.5,1.5])for(const y of [-1.5,-.5,.5,1.5]){
      const p=at.add(texel.mul(vec2(x,y))),w=max(0,far(p).sub(here).abs().div(here.mul(.04).add(.05)).oneMinus()).toVar()
      sum.addAssign(map.sample(p).r.mul(w));weight.addAssign(w)
    }
    return mix(mix(1,sum.div(weight),weight.min(1)),1,smoothstep(25,80,here))
  })()
}

const bars=uniform(0)
/** Photo mode's exposure. */
const shutter=uniform(1)
function paint(look:Look,scene:T.PassNode,camera:T.PerspectiveCamera){
  const seen=scene.getTextureNode(),depth=scene.getTextureNode('depth'),moved=scene.getMRT()?scene.getTextureNode('moved'):null
  // The picture as it was drawn. A pass that adds to it, such as reflections, goes in here, before the shade and the lens.
  let light:T.Node<'vec3'>=clamp(seen.rgb,0,60)
  if(look.ao){
    // Lamps and what glows keep their light.
    const glow=smoothstep(.7,1.6,luminance(light)).mul(daylight.oneMinus())
    const shade=mix(1,contact(scene,camera),float(look.ao).mul(glow.oneMinus()))
    light=light.mul(mix(vec3(.09,.1,.14),vec3(1),shade))
  }
  let frame:T.Node<'vec4'>=vec4(light,1)
  if(look.temporal&&moved){
    const steady=traa(frame,depth,moved,camera)
    // Its test for what has just come into view takes the player's car, which moves with the camera, for something new every frame.
    steady.depthThreshold=1
    frame=steady
  }
  if(look.motion&&moved)frame=motionBlur(convertToTexture(frame),moved.xy.mul(vec2(.25,-.25)),float(9))
  if(look.focus)frame=dof(frame,scene.getViewZNode(),float(9),float(300),float(1.3)) as unknown as T.Node<'vec4'>
  let picture:T.Node<'vec3'>=frame.rgb
  if(look.bloom){
    const spread=bloom(seen,1,.55,look.tape?.9:1)
    spread.smoothWidth.value=.6
    if(look.halation)spread.bloomTintColors=[[1.5,.45,.18],[1.4,.55,.25],[1.1,.8,.6],[1,.9,.8],[1,.95,.9]].map(c=>new T.Vector3(...c))
    picture=picture.add(spread.rgb.min(40).mul(byLight(look.bloom)))
  }
  const out=uv().sub(.5)
  if(look.tape){
    const whole=convertToTexture(vec4(picture,1)),r2=dot(out,out),at=out.mul(r2.mul(.16).add(.92)).add(.5).toVar()
    const read=(x:number)=>whole.sample(at.add(vec2(x,0))).rgb
    // Tape keeps the brightness sharp and smears the colour to the right.
    const sharp=read(0),blurred=read(-.003).add(read(-.006)).add(read(-.01)).add(sharp).div(4)
    picture=blurred.add(luminance(sharp).sub(luminance(blurred))).max(0)
  }
  return Fn(()=>{
    const c=picture.mul(colour(look.tint)).toVar()
    const green=clamp(c.g.sub(max(c.r,c.b)).div(max(c.g,1e-4)).mul(2.2),0,1)
    c.assign(mix(c,luminance(c).mul(vec3(1.08,1.02,.6)),green.mul(look.olive)))
    c.mulAssign(smoothstep(.25,.95,length(out.mul(vec2(1.25,1)))).mul(look.vignette).oneMinus())
    // AgX bleaches strong colours as film does, but tail lamps, neon and northern lights must keep theirs.
    const top=max(c.r,c.g,c.b),strong=top.sub(min(c.r,c.g,c.b)).div(max(top,1e-4)).smoothstep(.6,.95).mul(.65).toVar(),exposure=byLight(look.exposure).mul(shutter)
    c.assign(sRGBTransferOETF(mix(vec3(look.tone(c,exposure) as T.Node<'vec3'>),vec3(neutralToneMapping(c,exposure) as T.Node<'vec3'>),strong)))
    c.assign(mix(c,c.mul(c).mul(c.mul(-2).add(3)),byLight(look.contrast)))
    // The sky's blue lies too thick in the shade by day; a camera sees it greyer.
    c.assign(saturation(c,byLight(look.saturation).mul(mix(1,mix(.3,1,smoothstep(.05,.55,luminance(c))),daylight))))
    const l=luminance(c).toVar(),dark=l.oneMinus().mul(l.oneMinus()).mul(smoothstep(0,.25,l))
    c.addAssign(colour(look.shadows).mul(dark).mul(2).add(colour(look.lights).mul(l.mul(l)).mul(1.4)))
    c.assign(mix(colour(look.black),vec3(1),c))
    // Grain sits in the middle tones, in clumps of a pixel and a half.
    const cell=uv().mul(screenSize).div(look.tape?2.5:1.5).floor(),speck=rand(fract(cell.mul(.00731).add(fract(time.mul(7.13))))).sub(.5)
    c.addAssign(speck.mul(look.grain).mul(l.oneMinus().mul(.8).add(.35)))
    const half=screenSize.x.div(screenSize.y).div(2.39).mul(.5)
    return vec4(c.mul(mix(1,out.y.abs().lessThan(half).select(1,0),bars)),1)
  })()
}

/** Draws the scene in the look chosen last, or as the game always has. Settings need only `choose` and `looks`. */
export function createLook(renderer:T.WebGPURenderer,scene:T.Scene,camera:T.PerspectiveCamera){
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
  let name='',pipeline:T.RenderPipeline|undefined
  const from=(look:Look)=>look.temporal||look.motion?rich:look.tape?tape:plain
  /** Switches the look at once; '' gives the game as it was. */
  function choose(next:string){
    pipeline?.dispose()
    name=next in looks?next:'';pipeline=undefined
    if(name){
      pipeline=new T.RenderPipeline(renderer,paint(looks[name],from(looks[name]),camera))
      pipeline.outputColorTransform=false
    }
    const url=new URL(location.href)
    if(name)url.searchParams.set('look',name);else url.searchParams.delete('look')
    history.replaceState(null,'',url);show()
  }

  const panel=document.createElement('div'),names=['',...Object.keys(looks)]
  panel.style.cssText='position:absolute;z-index:3;top:calc(var(--pad) + 22px);left:50%;transform:translateX(-50%);display:flex;gap:4px;padding:6px;border-radius:9px;background:#0b1124e6;border:1px solid #56fff066;font-size:12px;pointer-events:auto'
  const button=(text:string,press:()=>void)=>{
    const b=document.createElement('button');b.type='button';b.textContent=text;b.style.cssText='padding:4px 9px;border-radius:6px;white-space:nowrap'
    b.onclick=()=>{press();b.blur()};panel.append(b);return b
  }
  const buttons=names.map((n,i)=>button(`${i} ${n?looks[n].label:'As now'}`,()=>choose(n)))
  const wide=button('9 Bars',()=>{bars.value=1-bars.value;show()})
  const show=()=>[...buttons,wide].forEach((b,i)=>b.style.background=(i<names.length?names[i]===name:bars.value)?'#56fff055':'transparent')
  document.getElementById('hud')!.append(panel)
  addEventListener('keydown',e=>{
    const digit=e.code.startsWith('Digit')?+e.code[5]:-1
    if(e.repeat)return
    if(e.code==='KeyL')panel.hidden=!panel.hidden,panel.style.display=panel.hidden?'none':'flex'
    else if(digit===9)wide.click()
    else if(digit in names)choose(names[digit])
  })
  return {
    choose,
    draw(){
      if(!pipeline)return renderer.render(scene,camera)
      camera.updateMatrixWorld();shutter.value=renderer.toneMappingExposure
      before.value.copy(now.value);now.value.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
      pipeline.render()
    },
    compile:()=>name?from(looks[name]).compileAsync(renderer):renderer.compileAsync(scene,camera),
  }
}
