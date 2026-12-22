import {put,type Key} from './i18n.js'
import {chime} from './eggSounds.js'

// Which of the town's secrets the player has found, kept for good. Each lives in a module of its own that eggs.ts runs.
const all=['santa','bath','fisher','ufo','monster','sled','gnomes'] as const
export const GNOMES=10
export type Secret=typeof all[number]|`gnome${number}`
const found=new Set((localStorage.getItem('yoajo.secrets')??'').split(',').filter(Boolean))
const waiting:[Secret,()=>void][]=[]
export const has=(secret:Secret)=>found.has(secret)
export const gnomesFound=()=>Array.from({length:GNOMES},(_,i)=>+has(`gnome${i}`)).reduce((a,b)=>a+b)
/** Runs `then` once a secret is found: at once if it was found before. */
export function whenFound(secret:Secret,then:()=>void){has(secret)?then():waiting.push([secret,then])}
// placement.ts leads here from the solid ones among the secrets, so tests import this without the page.
function tally(){
  const line=document.getElementById('secrets')
  if(line)put(line,'secrets',all.filter(has).length,all.length,gnomesFound(),GNOMES)
}
/** Marks a secret found. Only the first time counts. */
export function find(secret:Secret){
  if(has(secret))return
  found.add(secret)
  localStorage.setItem('yoajo.secrets',[...found].join())
  chime()
  tally()
  for(const [name,then] of waiting)if(name===secret)then()
}
let timer=0
/** Shows a line over the game for a few seconds, whatever overlay is open. */
export function say(key:Key,...params:(string|number)[]){
  const e=document.getElementById('say')!
  put(e,key,...params);e.classList.add('on')
  clearTimeout(timer);timer=window.setTimeout(()=>e.classList.remove('on'),6000)
}
tally()
