// The two ways to play and what each keeps for itself. In free play every ride and paint is open and there are no errands; the story is a
// save of its own, where they are won. Only this module asks the storage which one it is. startMap.ts needs it before the main bundle is
// there, so it imports nothing.

export type Mode='free'|'story'
const MODE='yoajo.mode',STORY='yoajo.story.'
/** What each mode has its own of: the secrets found with the errands won, the ride and where it was left, the bus's livery, what is on the roof and the paints. */
type Own='secrets'|'ride'|'place'|'green'|'roof'|'paint'|`paint.${string}`
const OWN=/^yoajo\.(secrets|ride|place|green|roof|paint(\..+)?)$/

/** Which one is played: undefined until a new player has picked, while all is as at the start of the story. */
export let mode:Mode|undefined
/** Reads the mode, and gives whoever played before there were two the one that suits them, with all they had. */
export function settle(){
  const saved=localStorage.getItem(MODE)
  if(saved==='free'||saved==='story'){mode=saved;return}
  const rides=localStorage.getItem('yoajo.rides')
  mode=undefined
  if(rides==='won'){
    for(const name of Object.keys(localStorage))if(OWN.test(name)){
      localStorage.setItem(name.replace('yoajo.',STORY),localStorage.getItem(name)!)
      localStorage.removeItem(name)
    }
    pick('story')
  }else if(rides||localStorage.getItem('yoajo.ride')){
    const found=(localStorage.getItem('yoajo.secrets')??'').split(','),won=(name:string)=>name.startsWith('errand')
    if(found.some(won)){
      localStorage.setItem(STORY+'secrets',found.filter(won).join())
      localStorage.setItem('yoajo.secrets',found.filter(name=>!won(name)).join())
    }
    pick('free')
  }
  localStorage.removeItem('yoajo.rides')
}
const waiting:(()=>void)[]=[]
/** Runs `then` once the mode is known: at once, but for a new player. */
export function whenPicked(then:()=>void){mode?then():waiting.push(then)}
export function pick(to:Mode){
  mode=to
  localStorage.setItem(MODE,to)
  for(const then of waiting.splice(0))then()
}
settle()

const key=(name:Own)=>(mode==='story'?STORY:'yoajo.')+name
/** Reads and writes what the mode has its own of. Nothing is kept before a new player has picked. */
export const kept=(name:Own)=>localStorage.getItem(key(name))
export function keep(name:Own,value:string){if(mode)localStorage.setItem(key(name),value)}
/** Goes on in the other mode, on a new page. This one still saves its place as it goes, in its own mode. */
export function change(to:Mode){
  localStorage.setItem(MODE,to)
  location.reload()
}
/** The page keeps nothing from here on, so load it anew. */
export function letGo(){mode=undefined}
/** Empties the story's save. The page keeps nothing from then on, so load it anew. */
export function emptyStory(){
  mode=undefined
  for(const name of Object.keys(localStorage))if(name.startsWith(STORY))localStorage.removeItem(name)
}
