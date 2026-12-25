// Keeps a page that dies while it loads from doing so for ever: a phone's browser loads a page anew by itself when it has taken too much
// memory. Each step of the loading is noted down before it begins and the note goes once the game runs, so one that is still there says
// that the last loading died, and where. A page that is closed, loaded anew or left for another app takes its note away first.

const KEY='yoajo.loading'
/** How many loadings may die before the page stops. Each makes the next one lighter. */
const MOST=3
/** Which build of the game this is. What died in another one says nothing of this one. */
const BUILD=import.meta.url
type Note={deaths:number,step?:string,died?:string,build?:string}

/** How many loadings have died, and where the last one did. */
export let deaths=0,diedAt:string|undefined
let step:string|undefined,seen=true
const note=(now?:string)=>localStorage.setItem(KEY,JSON.stringify({deaths,step:now,died:diedAt,build:BUILD} satisfies Note))

/** Reads what the last loading left. */
export function recall(){
  const kept=JSON.parse(localStorage.getItem(KEY)??'{"deaths":0}') as Note,last:Note=kept.build===BUILD?kept:{deaths:0}
  step=undefined;diedAt=last.step??last.died;deaths=last.deaths+(last.step?1:0)
  note()
}
recall()
/** Whether to load at all. */
export const mayLoad=()=>deaths<MOST
/** Says that the loading has come to a step. */
export function reach(next:string){step=next;if(seen)note(step)}
/** The page is out of sight or going away, where its end tells nothing, or back again. */
export function watch(visible:boolean){seen=visible;if(step)note(seen?step:undefined)}
/** The game runs. With `keep` it stays as light as it had to be. */
export function survived(keep:boolean){step=undefined;if(keep&&deaths)note();else forgive()}
/** Forgets what died, for a player who chooses the graphics anew. */
export function forgive(){localStorage.removeItem(KEY)}
/** Notes that the graphics card was lost, which the page itself outlives. Says whether to load anew at once: only while loading, and not for ever. */
export function lost(why:string){
  if(!step)return false
  diedAt=step+' · '+why;step=undefined;deaths++;note()
  return mayLoad()
}
/** Lets the page try once more, lighter than the last time. */
export function retry(){deaths=Math.min(deaths+1,MOST-1);note()}
