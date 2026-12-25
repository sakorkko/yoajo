import * as T from 'three/webgpu'
import {floor,interleavedGradientNoise,texture,uniform,uv,vec4} from 'three/tsl'
import {sharpen,Upscale} from './fsr.js'
import {automatic,graphics,look as chosen,scale,square,toward} from './graphics.js'
import {bare,contacts,createPasses,develop,developed,discard,film,glow,keep,looks,shutter} from './look.js'
import type {createMirror} from './mirror.js'

// `?plain` in the address leaves only the renderer's own drawing, to tell whether a device fails over the rest.
const plain=/[?&]plain\b/.test(location.search)

// How the scene becomes the picture on the screen: drawn, as large as FSR wants it; developed into the picture style; enlarged and
// sharpened by FSR; and last the film's grain, at the screen's own size. Between two drawings mirror.ts searches the last one for what
// wet ground mirrors. A step that is off isn't there, and in the game's own style without FSR, on dry ground, nothing is but the
// renderer's own drawing.

/** Draws the scene as graphics.ts says at that moment, so nobody needs to tell it of a change. */
export function createPicture(renderer:T.WebGPURenderer,scene:T.Scene,camera:T.PerspectiveCamera,mirror:ReturnType<typeof createMirror>){
  // The small picture, in the screen's colours, which FSR is made for.
  const small=new T.RenderTarget(1,1,{depthBuffer:false}),size=new T.Vector2(),passes=createPasses(scene,camera),full=renderer.getDrawingBufferSize.bind(renderer)
  const pipeline=(node:T.Node)=>Object.assign(new T.RenderPipeline(renderer,node),{outputColorTransform:false})
  // By width, so that the live mirror and the speed cameras keep their own.
  const asides=new Map<number,T.RenderTarget>()
  let built='',from:T.PassNode|undefined,first:T.RenderPipeline|undefined,last:T.RenderPipeline|undefined
  const look=()=>chosen.style==='own'?undefined:looks[chosen.style]
  // The camcorder's picture is smaller than any that FSR starts from.
  const part=()=>look()?.tape&&graphics.fsr!=='potato'?1:scale()
  // The small picture in even squares of fewer colours. The last ones may reach past the edge of the canvas.
  const many=uniform(new T.Vector2()),fit=uniform(new T.Vector2()),STEPS=24
  function squares(){
    const cell=floor(uv().mul(fit))
    return vec4(floor(texture(small.texture,cell.add(.5).div(many)).rgb.mul(STEPS).add(interleavedGradientNoise(cell))).div(STEPS),1)
  }
  function build(mirrors:boolean){
    if(plain)return
    // The automatic quality changes the size as one drives, so there FSR stands ready though the picture is whole.
    const potato=graphics.fsr==='potato',style=look(),enlarge=part()<1||automatic&&!style?.tape,key=[chosen.style,enlarge,potato,chosen.focus,!style&&!enlarge&&mirrors].join()
    if(key===built)return
    built=key;for(const aside of asides.values())aside.dispose();asides.clear();first?.dispose();last?.dispose();first=last=undefined;discard()
    const drawn=style||enlarge||mirrors||chosen.focus?passes.from(style):undefined
    if(from!==drawn)from?.renderTarget.dispose()
    from=drawn
    if(!drawn)return
    const print=style?develop(style,drawn,camera,chosen.focus):bare(drawn,chosen.focus),sharp=potato?squares():enlarge?keep(new Upscale(texture(small.texture))) as unknown as T.Node<'vec4'>:print
    if(enlarge)first=pipeline(print)
    last=pipeline(style&&!potato?film(style,sharp):sharp)
  }
  // Runs with the passes and every effect in them told that the screen is as small as the scene is to be drawn.
  function shrunk<R>(draw:()=>R){
    const by=part()
    renderer.getDrawingBufferSize=to=>graphics.fsr==='potato'?full(to).divideScalar(square()).ceil():full(to).multiplyScalar(by).floor()
    try{return draw()}finally{renderer.getDrawingBufferSize=full}
  }
  return {
    /** `landed` is how far a dive has come, 0 to 1: the style sets in on the way down. */
    draw(landed=1){
      // `compile` leaves these set while it works.
      const target=renderer.getRenderTarget(),mrt=renderer.getMRT()
      renderer.setRenderTarget(null);renderer.setMRT(null)
      const mirrors=!plain&&shrunk(()=>mirror.before())
      build(mirrors);shutter.value=renderer.toneMappingExposure;sharpen(part());developed.value=landed;contacts.value=toward(contacts.value,+(graphics.contacts==='on'),.02);glow.value=toward(glow.value,+(graphics.glow==='on'),.02)
      if(last&&from){
        passes.follow()
        if(first)shrunk(()=>{const {x,y}=renderer.getDrawingBufferSize(size);small.setSize(x,y);many.value.set(x,y);renderer.setRenderTarget(small);first!.render();renderer.setRenderTarget(null)})
        full(fit.value).divideScalar(square())
        last.render()
        if(mirrors)shrunk(()=>mirror.after(from!.renderTarget))
      }else renderer.render(scene,camera)
      renderer.setRenderTarget(target);renderer.setMRT(mrt)
    },
    /** Draws the scene for another camera, into a target like the one it was last drawn into so that nothing has to compile. */
    beside(camera:T.PerspectiveCamera,width:number,height:number){
      let aside=asides.get(width)
      if(!aside){
        aside=from?.renderTarget.clone()??new T.RenderTarget(1,1,{type:T.HalfFloatType,samples:renderer.samples})
        aside.setSize(width,height);asides.set(width,aside)
      }
      renderer.setRenderTarget(aside);renderer.setMRT(from?.getMRT()??null)
      mirror.without(()=>renderer.render(scene,camera))
      renderer.setRenderTarget(null);renderer.setMRT(null)
      return aside.texture
    },
    /** Of the target that the scene is drawn into. */
    samples:()=>from?.renderTarget.samples??renderer.samples,
    /** Gets the pipelines of all that stands in the scene ready, and says how far that is. What is to be drawn is settled when this returns, and the game may go on meanwhile. */
    compile(progress?:(share:number)=>void){
      build(false)
      const {compileAsync}=renderer,told=(scene:T.Object3D,camera:T.Camera)=>compileAsync.call(renderer,scene,camera,null,(e:ProgressEvent)=>progress?.(e.loaded/e.total))
      if(!from)return told(scene,camera)
      // The pass has no word for the progress.
      renderer.compileAsync=told
      try{return from.compileAsync(renderer)}finally{renderer.compileAsync=compileAsync}
    },
  }
}
