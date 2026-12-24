import {put} from './i18n.js'
import {chime} from './eggSounds.js'
import type {ErrandId} from './errands.js'
import {keep,kept} from './saves.js'

// Which of the town's secrets the player has found, kept for good and for each mode apart. Each lives in a module of its own that eggs.ts runs.
const all=['santa','bath','fisher','ufo','monster','duck','disco','sled','tractor','gnomes'] as const
export const GNOMES=10
/** One that counts, and has a hint in i18n.ts. */
export type Hinted=typeof all[number]
/** What opens a ride or a paint. Errands won and the Lynx and the work sled found are kept here too, but not counted among the secrets. */
export type Opener=Hinted|ErrandId|'lynx'|'worksled'
export type Secret=Opener|`gnome${number}`
const found=new Set<string>()
/** Reads what the mode's save has. */
export function recall(){
  found.clear()
  for(const secret of (kept('secrets')??'').split(','))if(secret)found.add(secret)
}
recall()
const waiting:[Secret,()=>void][]=[],always:(()=>void)[]=[]
export const has=(secret:Secret)=>found.has(secret)
export const gnomesFound=()=>Array.from({length:GNOMES},(_,i)=>+has(`gnome${i}`)).reduce((a,b)=>a+b)
/** Runs `then` once a secret is found: at once if it was found before. */
export function whenFound(secret:Secret,then:()=>void){has(secret)?then():waiting.push([secret,then])}
/** Runs `then` each time one that counts is found. */
export const onFind=(then:()=>void)=>{always.push(then)}
// placement.ts leads here from the solid ones among the secrets, so tests import this without the page.
function tally(){
  const line=document.getElementById('secrets')
  if(line)put(line,'secrets',all.filter(has).length,all.length,gnomesFound(),GNOMES)
}
/** Marks a secret found. Only the first time counts. */
export function find(secret:Secret){
  if(has(secret))return
  found.add(secret)
  keep('secrets',[...found].join())
  chime()
  tally()
  for(const [name,then] of waiting)if(name===secret)then()
  if(!secret.startsWith('gnome')||secret==='gnomes')for(const then of always)then()
}
tally()
