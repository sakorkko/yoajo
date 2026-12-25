// Drives the loading screen's bar. index.html loads this directly without pulling in three.js,
// so the loading screen paints and animates before the main bundle finishes downloading.
// main.ts reports each step through `loaded` and how far it is through `reached`, and pace.ts makes of
// them the share of the time that has passed. Whatever ends the loading early is told on the screen.

import {deaths,diedAt,lost,mayLoad,reach,retry,watch} from './page/guard.js'
import {put,type Key} from './page/i18n.js'
import {createPace,trySpeed,type Times} from './page/pace.js'
import {large,phone,safari} from './page/phone.js'
import {mode,pick,whenPicked} from './page/saves.js'
import {openMap} from './ui/startMap.js'

const COMPUTER={downloading:6000,surveying:5500,planting:1800,paving:100,placing:2500,adding:600,warming:5500,drawing:3000}
const PHONE:typeof COMPUTER={downloading:7000,surveying:8000,planting:2800,paving:100,placing:4000,adding:800,warming:9000,drawing:4500}
const screen=document.getElementById('loading')!,box=screen.firstElementChild!,bar=document.getElementById('bar')!,[step,percent]=document.getElementById('status')!.children as HTMLCollectionOf<HTMLElement>
/** The steps, with the ms each takes on a first visit. A later visit goes by what this machine took the last time. */
const USUAL=phone?PHONE:COMPUTER
type Step=keyof typeof COMPUTER&Key
const TIMES='yoajo.times',last=JSON.parse(localStorage.getItem(TIMES)??'{}') as Times
const pace=createPace(Object.fromEntries(Object.entries(USUAL).map(([name,ms])=>[name,last[name]??ms])),'warming' in last?1:Math.max(1,Math.min(trySpeed(),5)))
let at:Step='downloading',still=0,ended=false,asking=false,waited=0
const troubles:string[]=[]
/** Notes down what went wrong without ending the game, for the small print of the stop screen and the graphics screen. */
export function trouble(what:string){if(troubles.length<6){troubles.push(what);console.warn(what)}}
/** How the loading went, for whoever has to find out why it is slow or fails. */
let summary=''
export const story=()=>[summary,...troubles,...deaths?[`${deaths}× ${diedAt}`]:[]].join(' · ')
// The bar glides on to where it should be in a second, off the main thread, so that a step that blocks the page doesn't stop it.
const AHEAD=1000,STUCK=60000
const ticking=setInterval(()=>{
  const share=pace.share(performance.now()),shown=Math.min(99,Math.floor(share*100))+'%'
  bar.style.setProperty('--p',Math.min(99,pace.soon(AHEAD)*100)+'%')
  if(shown!==percent.textContent){percent.textContent=shown;reach(at+' '+shown)}
  // Counted in ticks, since the clock also runs while the page sleeps or is busy. A poor connection gets longer.
  if(!asking&&document.visibilityState==='visible'&&(still+=100)>(at==='downloading'?3:1)*STUCK)fail('stuck')
},100)
/** Says how far the step at hand is, 0 to 1. */
export function reached(share:number){still=0;pace.reached(share)}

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

// The first step goes by the bytes of the models. GitHub Pages gzips glb files,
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
  reached(got/(sum(known,d=>d.size)+(all.length-known.length)*sizes[sizes.length>>1]))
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

const paint=()=>new Promise<void>(resolve=>{requestAnimationFrame(()=>setTimeout(resolve));setTimeout(resolve,100)})
const swept=new FinalizationRegistry<()=>void>(tell=>tell()),old:object[]=[{},{}]
let resting:Promise<void>|undefined
/** Has an iPhone's Safari clear away all that is thrown away, which it would leave until twice as much is in use. It starts a round when much memory
 *  is asked for, even if nobody writes in it and it takes no room. Most rounds go through what is new only. A thorough one comes once something
 *  large has outlived such a round, and shows by the end of an `old` object, which has outlived one itself. */
export const rest=()=>resting??=(async()=>{
  if(!safari)return
  let done=false
  swept.register(old.shift()!,()=>{done=true})
  for(let n=0;n<8&&!done;n++){
    const held:object[]=[]
    try{const large=new WebAssembly.Memory({initial:45000});if(n%2)held.push(large)}catch{}
    await new Promise<void>(resolve=>{swept.register({},resolve);setTimeout(resolve,150)})
    held.length=0
  }
  old.push({})
})().finally(()=>{resting=undefined})
// Begins a step and waits for the next paint, or a moment on a page that nobody sees, so the bar moves before main.ts goes on.
export function loaded(next:Step){
  performance.mark('yoajo:'+next)
  reach(at=next);still=0
  pace.enter(next,performance.now())
  put(step,next)
  // The first step has nothing to clear away yet.
  return next!=='surveying'?paint().then(rest):paint()
}
/** Waits for `promise`, but for `ms` at most: then `name` is noted down and the game goes on without it. An error in it stays one. */
export async function within<R>(ms:number,name:string,promise:Promise<R>){
  let timer=0
  const late=new Promise<undefined>(resolve=>{timer=window.setTimeout(()=>{trouble(name+' late');resolve(undefined)},ms)})
  try{return await Promise.race([promise,late])}finally{clearTimeout(timer)}
}

/** Has a new player pick between the two ways to play, while the loading goes on under it. */
function ask(){
  const choice=document.createElement('div')
  choice.id='pick'
  for(const [to,name] of [['free','freePlay'],['story','story']] as const){
    const button=document.createElement('button'),title=document.createElement('b'),note=document.createElement('small')
    put(title,name);put(note,`${name}Note`)
    button.append(title,note);button.onclick=()=>pick(to)
    choice.append(button)
  }
  bar.before(choice)
  whenPicked(()=>choice.remove())
}
/** Waits for that pick once all is loaded, and leaves the wait out of the loading's time. */
export async function picked(){
  if(mode)return
  const since=performance.now()
  asking=true;box.classList.add('asking')
  await new Promise<void>(whenPicked)
  asking=false;box.classList.remove('asking')
  waited=performance.now()-since
}

// Fills the bar and fades it out, off the map behind it.
export function finish(note:string){
  performance.mark('yoajo:ready')
  clearInterval(ticking);ended=true
  const now=performance.now()-waited
  pace.enter('',now)
  localStorage.setItem(TIMES,JSON.stringify(pace.took))
  summary=`${Math.round(now/1000)} s: ${Object.values(pace.took).map(ms=>(ms/1000).toFixed(1)).join(' + ')} · ${note}`
  percent.textContent='100%';bar.style.setProperty('--p','100%')
  screen.classList.add('done')
  // The bar's own transition bubbles up here too; wait for the screen's fade.
  screen.ontransitionend=e=>{if(e.target===screen)screen.remove()}
}

/** Puts `why` in the loading screen's place, with a button to try again, the `lighter` way if this was too much for the device. */
function stop(why:Key,small:string,lighter:boolean){
  clearInterval(ticking);ended=true
  const text=document.createElement('p'),again=document.createElement('button'),note=document.createElement('small')
  box.classList.add('stopped');put(text,why);put(again,'tryAgain');note.textContent=small
  again.onclick=()=>{if(lighter)retry();location.reload()}
  box.replaceChildren(box.firstElementChild!,text,again,note)
  screen.ontransitionend=null;screen.classList.remove('done');document.body.append(screen)
}
const reason=(why:unknown)=>why instanceof Error?`${why.name}: ${why.message}`:String(why)
// Safari tells first by an error of whatever was asked of the card next, such as that a buffer it could not make has no such range.
const gone=(why:string)=>/device lost|GPUDevice|^RangeError: Range consisting|GPUCommandEncoder/.test(why)
let leaving=false,unload=()=>{}
/** Takes what gives the game's memory back before the page loads anew by itself. */
export function onLeave(clear:()=>void){unload=clear}
/** The game cannot go on. Says so on the screen, with the step and the technical reason in small print. Without its graphics card the page loads anew, lighter, by itself. */
export function fail(why:unknown){
  console.error(why)
  if(leaving)return
  const lighter=gone(reason(why))
  if(lighter&&lost(reason(why).slice(0,120))){leaving=true;clearInterval(ticking);try{unload()}finally{location.reload()}return}
  if(!box.classList.contains('stopped'))stop('broke',[`${at} ${percent.textContent}`,reason(why),...troubles].join(' · ').slice(0,400),lighter)
}
// Whatever nobody catches would leave the bar where it is for good. The browser's own notices, and what other sites' scripts do, come without an error.
addEventListener('error',e=>{if(e.error&&(!ended||safari&&gone(reason(e.error))))fail(e.error)})
addEventListener('unhandledrejection',e=>{if(!ended)trouble(reason(e.reason))})
document.addEventListener('visibilitychange',()=>watch(document.visibilityState==='visible'))
addEventListener('pagehide',()=>watch(false));addEventListener('pageshow',()=>watch(true))
// The first visit takes a phone minutes, and it would go to sleep before that. Safari lets one ask for this only from a touch, such as the pick below.
if(phone)addEventListener('touchend',()=>navigator.wakeLock?.request('screen').catch(()=>{}),{once:true})
void openMap()
if(!mayLoad())stop('gaveUp',diedAt??'',true)
else{
  if(!mode)ask()
  // Whoever looks for the reason reads here how the last loading ended.
  if(diedAt){const note=document.createElement('small');note.textContent=`${deaths}× ${diedAt}`;box.append(note)}
  put(step,'downloading');reach('downloading')
  // After a death Safari still has the old page for a moment, and no room for both.
  setTimeout(()=>import('./main.js').catch(fail),deaths?2000:0)
}
