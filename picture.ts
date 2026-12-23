import * as T from 'three/webgpu'
import {texture} from 'three/tsl'
import {Upscale} from './fsr.js'
import {graphics,look as chosen,scale} from './graphics.js'
import {createPasses,develop,developed,discard,film,keep,looks,shutter} from './look.js'

// How the scene becomes the picture on the screen: drawn, as large as FSR wants it; developed into the picture style; enlarged and
// sharpened by FSR; and last the film's grain, at the screen's own size. A step that is off isn't there, and in the game's own style
// without FSR nothing is but the renderer's own drawing. A pass that adds to the scene's light goes into `develop` in look.ts.

/** Draws the scene as graphics.ts says at that moment, so nobody needs to tell it of a change. */
export function createPicture(renderer:T.WebGPURenderer,scene:T.Scene,camera:T.PerspectiveCamera){
  // The small picture, in the screen's colours, which FSR is made for.
  const small=new T.RenderTarget(1,1,{depthBuffer:false}),size=new T.Vector2(),passes=createPasses(scene,camera),full=renderer.getDrawingBufferSize.bind(renderer)
  const pipeline=(node:T.Node)=>Object.assign(new T.RenderPipeline(renderer,node),{outputColorTransform:false})
  let built='',from:T.PassNode|undefined,first:T.RenderPipeline|undefined,last:T.RenderPipeline|undefined
  const look=()=>chosen.style==='own'?undefined:looks[chosen.style]
  // The camcorder's picture is smaller than any that FSR starts from.
  const part=()=>look()?.tape?1:scale()
  function build(){
    const style=look(),enlarge=part()<1,contacts=graphics.shadows!=='off',glow=graphics.glow==='on',key=[chosen.style,enlarge,contacts,glow].join()
    if(key===built)return
    built=key;first?.dispose();last?.dispose();first=last=undefined;discard()
    const drawn=style&&passes.from(style)
    if(from!==drawn)from?.renderTarget.dispose()
    from=drawn
    const print=style&&drawn&&develop(style,drawn,camera,contacts,glow),sharp=enlarge?keep(new Upscale(texture(small.texture))) as unknown as T.Node<'vec4'>:print
    if(enlarge&&print)first=pipeline(print)
    if(sharp)last=pipeline(style?film(style,sharp):sharp)
  }
  // Runs with the passes and every effect in them told that the screen is as small as the scene is to be drawn.
  function shrunk(draw:()=>void){
    const by=part()
    renderer.getDrawingBufferSize=to=>full(to).multiplyScalar(by).floor()
    try{draw()}finally{renderer.getDrawingBufferSize=full}
  }
  const fit=()=>shrunk(()=>{const {x,y}=renderer.getDrawingBufferSize(size);small.setSize(x,y)})
  return {
    /** `landed` is how far a dive has come, 0 to 1: the style sets in on the way down. */
    draw(landed=1){
      build();shutter.value=renderer.toneMappingExposure;developed.value=landed
      if(look())passes.follow()
      if(!last){renderer.render(scene,camera);return}
      if(part()<1){
        fit()
        if(first){const {render}=first;renderer.setRenderTarget(small);shrunk(render.bind(first));renderer.setRenderTarget(null)}
        else{renderer.setOutputRenderTarget(small);renderer.render(scene,camera);renderer.setOutputRenderTarget(null)}
      }
      last.render()
    },
    /** Gets the pipelines of all that stands in the scene ready. */
    async compile(){
      const style=look()
      if(style)await passes.from(style).compileAsync(renderer)
      else await renderer.compileAsync(scene,camera)
    },
  }
}
