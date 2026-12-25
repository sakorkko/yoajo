import type * as T from 'three/webgpu'
import {trouble} from '../loading.js'
import {phone} from '../page/phone.js'

// The pipelines that three.js has made in the background, a few at a time, so that a phone's browser can still draw meanwhile. A browser
// that never says whether one is ready must not hold the game up: after `PATIENCE` ms without any of them ready the rest are made on the spot.

const PATIENCE=20000
/** How many are made at the same time while the game loads and while it runs. A phone's browser may end its graphics process over more. */
const LOADING=phone?4:16,RUNNING=2

type Description={multisample?:object}
/** The part of a GPUDevice that this needs, which TypeScript doesn't know yet. */
type Device={createRenderPipeline(of:Description):object,createRenderPipelineAsync(of:Description):Promise<object>,queue:{onSubmittedWorkDone():Promise<void>}}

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
    port1.onmessage=()=>waiting.shift()?.()
    Object.defineProperty(globalThis,'scheduler',{configurable:true,value:{yield:()=>new Promise<void>(resolve=>{waiting.push(resolve);port2.postMessage(0)})}})
  }
  // Without WebGPU three.js draws with WebGL, and has its own way.
  if(!device)return tended
  const make=device.createRenderPipelineAsync.bind(device),next=()=>{while(making.size<atOnce&&queue.length)queue.shift()!()}
  device.createRenderPipelineAsync=shared=>new Promise((resolve,reject)=>{
    asked++
    // three.js empties its description at once and uses it for the next one.
    const pipeline={...shared,multisample:{...shared.multisample}}
    queue.push(()=>{
      const settled=()=>{if(making.delete(byHand)){made++;quiet=0;next()}}
      const byHand=()=>{try{resolve(device.createRenderPipeline(pipeline))}catch(error){reject(error)}settled()}
      making.add(byHand)
      if(given)byHand();else make(pipeline).then(resolve,error=>{trouble(`pipeline ${asked}: ${error}`.slice(0,150));reject(error)}).finally(settled)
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
