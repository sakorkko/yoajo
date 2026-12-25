import type * as T from 'three/webgpu'
import {fail,rest,trouble} from '../loading.js'
import {phone,safari} from '../page/phone.js'

// The pipelines that three.js has made in the background, a few at a time, so that a phone's browser can still draw meanwhile. A browser
// that never says whether one is ready must not hold the game up: after `PATIENCE` ms without any of them ready the rest are made on the spot.

const PATIENCE=20000
/** How many are made at the same time while the game loads and while it runs. A phone's browser may end its graphics process over more. */
const LOADING=phone?4:16,RUNNING=2

type Stage={module:object}
type Description={multisample?:object,vertex:Stage,fragment?:Stage}
/** The part of a GPUDevice that this needs, which TypeScript doesn't know yet. */
type Mapped={getMappedRange():ArrayBuffer,unmap():void}
type Device={createBuffer(of:{size:number,usage:number,mappedAtCreation?:boolean}):Mapped,createShaderModule(of:{code:string}):object,createRenderPipeline(of:Description):object,createRenderPipelineAsync(of:Description):Promise<object>,queue:{onSubmittedWorkDone():Promise<void>,writeBuffer(to:object,at:number,data:ArrayBuffer):void}}

// Safari's graphics process keeps every shader taken apart, a quarter of a GB in all, for as long as three.js has it, which is for good. So here
// three.js gets a stand-in, and the shader goes once a pipeline is made of it. Another pipeline of the same one has it made anew.
function lend(device:Device){
  const shaders=new WeakMap<object,{code:string,made?:object}>(),shader=device.createShaderModule.bind(device)
  device.createShaderModule=({code})=>{const standIn={getCompilationInfo:async()=>({messages:[]})};shaders.set(standIn,{code,made:shader({code})});return standIn}
  const real=(stage:Stage)=>{const own=shaders.get(stage.module)!,module=own.made??shader(own);own.made=undefined;return {...stage,module}}
  const whole=(of:Description)=>({...of,vertex:real(of.vertex),fragment:of.fragment&&real(of.fragment)})
  const {createRenderPipeline:now,createRenderPipelineAsync:later}=device
  device.createRenderPipeline=of=>now.call(device,whole(of))
  device.createRenderPipelineAsync=of=>later.call(device,whole(of))
}

const COPY_DST=8
// three.js fills each new buffer by mapping it, for which Safari stops the page until its graphics process has done all it was asked before, a second
// for every pipeline that is being made. What is written goes there without a wait.
function fill(device:Device){
  const {queue}=device,create=device.createBuffer.bind(device),write=queue.writeBuffer.bind(queue)
  device.createBuffer=of=>{
    if(!of.mappedAtCreation)return create(of)
    const buffer=create({size:of.size,usage:of.usage|COPY_DST}),data=new ArrayBuffer(of.size)
    buffer.getMappedRange=()=>data
    buffer.unmap=()=>{write(buffer,0,data);data.transfer(0)}
    return buffer
  }
}

export function tendPipelines(renderer:T.WebGPURenderer){
  const {device}=renderer.backend as typeof renderer.backend&{device?:Device}
  const queue:(()=>void)[]=[],making=new Set<()=>void>()
  let asked=0,made=0,atOnce=LOADING,quiet=0,given=false
  const tended={
    get asked(){return asked},get made(){return made},
    /** Waits until the graphics card has done what it was sent. */
    drawn:()=>device?.queue.onSubmittedWorkDone()??Promise.resolve(),
    /** From here on the game runs, and what is still to be made must not stop it. */
    run(){atOnce=RUNNING},
  }
  // While it builds shaders three.js waits for the next picture after every 8 ms, unless the browser has this, which Safari hasn't.
  if(!(globalThis as {scheduler?:{yield?:unknown}}).scheduler?.yield){
    const {port1,port2}=new MessageChannel(),waiting:(()=>void)[]=[]
    let rested=0
    port1.onmessage=()=>waiting.shift()?.()
    Object.defineProperty(globalThis,'scheduler',{configurable:true,value:{yield:()=>{
      // The shaders' text is hundreds of MB in all, which an iPhone must get to throw away on the way. That takes up to a second, so it goes by their number.
      if(safari&&asked-rested>=25){rested=asked;return rest()}
      return new Promise<void>(resolve=>{waiting.push(resolve);port2.postMessage(0)})
    }}})
  }
  // Without WebGPU three.js draws with WebGL, and has its own way.
  if(!device)return tended
  if(safari){lend(device);fill(device)}
  const make=device.createRenderPipelineAsync.bind(device),next=()=>{while(making.size<atOnce&&queue.length)queue.shift()!()}
  device.createRenderPipelineAsync=shared=>new Promise((resolve,reject)=>{
    asked++
    // three.js empties its description at once and uses it for the next one.
    const pipeline={...shared,multisample:{...shared.multisample}}
    queue.push(()=>{
      const settled=()=>{if(making.delete(byHand)){made++;quiet=0;next()}}
      const byHand=()=>{try{resolve(device.createRenderPipeline(pipeline))}catch(error){reject(error)}settled()}
      making.add(byHand)
      if(given)byHand();else make(pipeline).then(resolve,error=>{
        trouble(`pipeline ${asked}: ${error}`.slice(0,150))
        // An iPhone does not say that iOS has ended its graphics process, but nothing can be made any more.
        if(safari&&error.reason==='internal')fail(`GPUDevice gone: ${error}`)
        reject(error)
      }).finally(settled)
    })
    next()
  })
  // Counted in ticks, since the clock also runs while the page sleeps or is busy.
  setInterval(()=>{
    if(!making.size||document.visibilityState!=='visible'){quiet=0;return}
    if((quiet+=500)<PATIENCE)return
    given=true;trouble(`pipelines ${made}/${asked}`)
    for(const byHand of [...making])byHand()
  },500)
  return tended
}
