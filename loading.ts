// Drives the loading screen's bar. index.html loads this directly without pulling in three.js,
// so the loading screen paints and animates before the main bundle finishes downloading.
// Model downloads fill the first three quarters and main.ts reports each town-building step
// through `loaded`. The bar never moves backwards, and while no real progress arrives it creeps
// up to 8 points ahead, so a slow file never looks like a hang.

import {diedAt,mayLoad,reach,retry,watch} from './guard.js'
import {put,type Key} from './i18n.js'
import {large} from './phone.js'
import {openMap} from './startMap.js'

const bar=document.getElementById('bar')!,[step,percent]=document.getElementById('status')!.children as HTMLCollectionOf<HTMLElement>
let real=0,shown=0,since=performance.now()
function advance(to:number){
  if(to>real){real=to;since=performance.now()}
}
const creep=setInterval(()=>{
  const idle=performance.now()-since
  shown=Math.max(shown,Math.min(1,real+.08*(1-Math.exp(-idle/4000))))
  bar.style.setProperty('--p',shown*100+'%')
  // A load past four seconds pulses, so a long wait still reads as working.
  bar.classList.toggle('slow',performance.now()>4000)
  percent.textContent=Math.round(shown*100)+'%'
},100)

// Called from models.ts once the main bundle has finished downloading so textures overlap with
// model downloads instead of starving the JS bundle over HTTP/2.
export function preloadTextures(){
  const halved=['paakontie.avif','maa.avif','strips.avif','broadleaves.avif','conifers.avif']
  for(const file of ['paakontie.avif','maa.avif','strips.avif','salmela.webp','signs.webp','plants.webp','asphalt.avif','asphalt-n.avif','grass_ground.avif','asphalt-worn.avif','gravel.avif','gravel-packed.avif','gravel-n.avif','woodchips.avif','conifers.avif','broadleaves.avif']){
    const link=Object.assign(document.createElement('link'),{rel:'preload',as:'image',href:halved.includes(file)?large(file):'./'+file})
    // TextureLoader requests in CORS mode; the preload has to match it to be reused.
    if(file.endsWith('.avif')&&file!=='paakontie.avif'&&file!=='maa.avif'&&file!=='strips.avif')link.crossOrigin='anonymous'
    document.head.append(link)
  }
}

// Model downloads fill the first three quarters of the bar, by bytes. GitHub Pages gzips glb files,
// so the unpacked bytes three.js reports outgrow the packed Content-Length; finished files give the
// ratio that scales the ones still loading. Files whose headers have not arrived count at the median
// known size; the mean would let the two large car models inflate the estimate.
type Download={got:number,size:number,done:boolean}
const downloads=new Map<string,Download>()
const sum=(list:Download[],f:(d:Download)=>number)=>list.reduce((total,d)=>total+f(d),0)
function measure(){
  const all=[...downloads.values()],known=all.filter(d=>d.size),finished=known.filter(d=>d.done)
  if(!known.length)return
  const ratio=finished.length?sum(finished,d=>d.got)/sum(finished,d=>d.size):1
  const got=sum(known,d=>d.done?d.size:Math.min(d.got/ratio,d.size))
  const sizes=known.map(d=>d.size).sort((a,b)=>a-b)
  advance(got/(sum(known,d=>d.size)+(all.length-known.length)*sizes[sizes.length>>1])*.75)
}
// Returns the progress callback for a glTF download; models.ts passes it to loadAsync.
export function download(url:string){
  const d={got:0,size:0,done:false}
  downloads.set(url,d)
  return (e:ProgressEvent)=>{d.got=e.loaded;d.size=e.total;measure()}
}
export function done(url:string){
  const d=downloads.get(url)
  if(d){d.done=true;measure()}
}

// Marks a town-building step done, names the next one and waits for the next paint, so the bar
// moves before main.ts starts the next blocking step.
export function loaded(share:number,next:Key){
  performance.mark('yoajo:'+next)
  reach(next)
  advance(share)
  put(step,next)
  return new Promise(resolve=>requestAnimationFrame(()=>setTimeout(resolve)))
}

// Fills the bar and fades it out, off the map behind it.
export function finish(){
  performance.mark('yoajo:ready')
  clearInterval(creep)
  bar.style.setProperty('--p','100%')
  bar.classList.remove('slow')
  const screen=document.getElementById('loading')!
  screen.classList.add('done')
  // The bar's own width transition bubbles up here too; wait for the screen's fade.
  screen.ontransitionend=e=>{if(e.target===screen)screen.remove()}
}

/** Puts `why` in the loading screen's place, with a button to try again. */
function stop(why:Key,small=''){
  clearInterval(creep)
  const box=document.getElementById('loading')!.firstElementChild!,text=document.createElement('p'),again=document.createElement('button'),note=document.createElement('small')
  box.classList.add('stopped');put(text,why);put(again,'tryAgain');note.textContent=small
  again.onclick=()=>{retry();location.reload()}
  box.replaceChildren(box.firstElementChild!,text,again,note)
}
document.addEventListener('visibilitychange',()=>watch(document.visibilityState==='visible'))
addEventListener('pagehide',()=>watch(false));addEventListener('pageshow',()=>watch(true))
void openMap()
if(!mayLoad())stop('gaveUp',diedAt)
else{
  put(step,'downloading');reach('downloading')
  void import('./main.js')
}
