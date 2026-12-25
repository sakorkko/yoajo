import type {WebGPURenderer} from 'three/webgpu'

// The browser hands every call on the graphics card's queue to another process, one after the other, and each costs both a few microseconds. three.js
// writes each uniform that changed by itself, hundreds in a frame, and sends the commands of each of the fifteen pictures that make up a frame alone.
// Here the uniforms of a buffer are written together, and the commands wait until the page's script is through, or until something is written that
// commands still waiting read: whatever is written is there for all commands sent after it.

type Range={start:number,count:number}
type Binding={updateRanges:Range[]}
type Queue=Record<'submit'|'writeBuffer'|'writeTexture'|'copyExternalImageToTexture'|'onSubmittedWorkDone',(...of:unknown[])=>unknown>
type Context={fullscreenPass:boolean,textures:object[]|null}
type Drawn={context:Context,getBindings():{bindings:Binding[]}[]}
type Backend={
  device?:{queue:Queue}
  draw(of:Drawn,info:object):void,finishRender(context:Context):void,updateBinding(binding:Binding):void
}&Record<'destroyTexture'|'destroyAttribute'|'destroyUniformBuffer',(...of:unknown[])=>void>

/** Has the renderer's calls gathered. Give it the renderer once. */
export function gather(renderer:WebGPURenderer){
  const backend=renderer.backend as unknown as Backend,{draw,finishRender,updateBinding}=backend,queue=backend.device?.queue
  // Without WebGPU three.js draws with WebGL.
  if(!queue)return
  const submit=queue.submit.bind(queue),waiting:unknown[]=[],rendered=new WeakMap<Context|Binding,number>()
  let finishing=false,checked=false,turn=0
  function send(){
    if(!waiting.length)return
    turn++;submit(waiting.splice(0))
  }
  queue.submit=commands=>{
    if(finishing&&!waiting.length)queueMicrotask(send)
    waiting.push(...commands as unknown[])
    if(!finishing)send()
  }
  const first=<K extends string>(of:Record<K,(...a:unknown[])=>unknown>,name:K)=>{const own=of[name];of[name]=(...a)=>{if(!checked)send();return own.apply(of,a)}}
  for(const name of ['writeBuffer','writeTexture','copyExternalImageToTexture','onSubmittedWorkDone'] as const)first(queue,name)
  for(const name of ['destroyTexture','destroyAttribute','destroyUniformBuffer'] as const)first(backend,name)
  backend.finishRender=context=>{
    finishing=true
    finishRender.call(backend,context)
    finishing=false
    if(!context.fullscreenPass)rendered.set(context,turn)
    // Photo mode and the finish of a trial read the screen's picture before the script ends.
    if(!context.textures)send()
  }
  // Pictures that fill the screen with one square share a context, so what they read is noted one by one.
  backend.draw=(of,info)=>{
    if(of.context.fullscreenPass)for(const {bindings} of of.getBindings())for(const b of bindings)rendered.set(b,turn)
    draw.call(backend,of,info)
  }
  backend.updateBinding=binding=>{
    const {updateRanges:ranges}=binding,{_currentRenderContext:context}=renderer as unknown as {_currentRenderContext:Context}
    if(ranges.length>1){const [{start}]=ranges,end=ranges.at(-1)!;ranges.splice(0,ranges.length,{start,count:end.start+end.count-start})}
    if(waiting.length&&(!context||rendered.get(context)===turn||rendered.get(binding)===turn))send()
    checked=true
    updateBinding.call(backend,binding)
    checked=false
  }
}
