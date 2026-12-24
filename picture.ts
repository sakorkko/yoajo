import * as T from 'three/webgpu'
import {floor,interleavedGradientNoise,texture,uniform,uv,vec4} from 'three/tsl'
import {Upscale} from './fsr.js'
import {graphics,look as chosen,scale} from './graphics.js'
import {bare,createPasses,develop,developed,discard,film,keep,looks,shutter} from './look.js'
import type {createMirror} from './mirror.js'

// How the scene becomes the picture on the screen: drawn, as large as FSR wants it; developed into the picture style; enlarged and
// sharpened by FSR; and last the film's grain, at the screen's own size. Between two drawings mirror.ts searches the last one for what
// wet ground mirrors. A step that is off isn't there, and in the game's own style without FSR, on dry ground, nothing is but the
// renderer's own drawing.

/** Draws the scene as graphics.ts says at that moment, so nobody needs to tell it of a change. */
export function createPicture(renderer:T.WebGPURenderer,scene:T.Scene,camera:T.PerspectiveCamera,mirror:ReturnType<typeof createMirror>){
  // The small picture, in the screen's colours, which FSR is made for.
  const small=new T.RenderTarget(1,1,{depthBuffer:false}),size=new T.Vector2(),passes=createPasses(scene,camera),full=renderer.getDrawingBufferSize.bind(renderer)
  const pipeline=(node:T.Node)=>Object.assign(new T.RenderPipeline(renderer,node),{outputColorTransform:false})
  let built='',aside:T.RenderTarget|undefined,from:T.PassNode|undefined,first:T.RenderPipeline|undefined,last:T.RenderPipeline|undefined
  const look=()=>chosen.style==='own'?undefined:looks[chosen.style]
  // The camcorder's picture is smaller than any that FSR starts from.
  const part=()=>look()?.tape&&graphics.fsr!=='potato'?1:scale()
  // The small picture in squares of a few colours.
  function squares(){
    const many=uniform(size),cell=floor(uv().mul(many))
    return vec4(floor(texture(small.texture,cell.add(.5).div(many)).rgb.mul(5).add(interleavedGradientNoise(cell))).div(5),1)
  }
  function build(mirrors:boolean){
    const potato=graphics.fsr==='potato',style=look(),enlarge=part()<1,contacts=graphics.shadows!=='off',glow=graphics.glow==='on',key=[chosen.style,enlarge,potato,contacts,glow,chosen.focus,!style&&mirrors].join()
    if(key===built)return
    built=key;aside?.dispose();aside=undefined;first?.dispose();last?.dispose();first=last=undefined;discard()
    const drawn=style||enlarge||mirrors||chosen.focus?passes.from(style):undefined
    if(from!==drawn)from?.renderTarget.dispose()
    from=drawn
    if(!drawn)return
    const print=style?develop(style,drawn,camera,contacts,glow,chosen.focus):bare(drawn,chosen.focus),sharp=potato?squares():enlarge?keep(new Upscale(texture(small.texture))) as unknown as T.Node<'vec4'>:print
    if(enlarge)first=pipeline(print)
    last=pipeline(style&&!potato?film(style,sharp):sharp)
  }
  // Runs with the passes and every effect in them told that the screen is as small as the scene is to be drawn.
  function shrunk<R>(draw:()=>R){
    const by=part()
    renderer.getDrawingBufferSize=to=>full(to).multiplyScalar(by).floor()
    try{return draw()}finally{renderer.getDrawingBufferSize=full}
  }
  return {
    /** `landed` is how far a dive has come, 0 to 1: the style sets in on the way down. */
    draw(landed=1){
      // `compile` leaves these set while it works.
      const target=renderer.getRenderTarget(),mrt=renderer.getMRT()
      renderer.setRenderTarget(null);renderer.setMRT(null)
      const mirrors=shrunk(()=>mirror.before())
      build(mirrors);shutter.value=renderer.toneMappingExposure;developed.value=landed
      if(last&&from){
        passes.follow()
        if(first)shrunk(()=>{const {x,y}=renderer.getDrawingBufferSize(size);small.setSize(x,y);renderer.setRenderTarget(small);first!.render();renderer.setRenderTarget(null)})
        last.render()
        if(mirrors)shrunk(()=>mirror.after(from!.renderTarget))
      }else renderer.render(scene,camera)
      renderer.setRenderTarget(target);renderer.setMRT(mrt)
    },
    /** Draws the scene for another camera, into a target like the one it was last drawn into so that nothing has to compile. */
    beside(camera:T.PerspectiveCamera,width:number,height:number){
      aside??=from?.renderTarget.clone()??new T.RenderTarget(1,1,{type:T.HalfFloatType,samples:renderer.samples})
      aside.setSize(width,height)
      renderer.setRenderTarget(aside);renderer.setMRT(from?.getMRT()??null)
      renderer.render(scene,camera)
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
