import {put} from '../page/i18n.js'
import {chime} from '../sound/eggSounds.js'
import type {ErrandId} from '../missions/errands.js'
import {keep,kept} from '../page/saves.js'

// Which of the town's secrets the player has found, kept for good and for each mode apart. Each lives in a module of its own that eggs.ts runs.
const all=['santa','bath','fisher','ufo','monster','duck','disco','sled','tractor','gnomes','campers'] as const
export const GNOMES=10
/** The gnomes at the lean-tos, who are not among those. */
export const CAMPERS=6
/** One that counts, and has a hint in i18n.ts. */
export type Hinted=typeof all[number]
/** What opens a ride or a paint. Errands won and the Lynx and the work sled found are kept here too, but not counted among the secrets. */
export type Opener=Hinted|ErrandId|'lynx'|'worksled'
export type Secret=Opener|`gnome${number}`|`camper${number}`
const found=new Set<string>()
/** Reads what the mode's save has. */
export function recall(){
  found.clear()
  for(const secret of (kept('secrets')??'').split(','))if(secret)found.add(secret)
}
recall()
const waiting:[Secret,()=>void][]=[],always:(()=>void)[]=[]
export const has=(secret:Secret)=>found.has(secret)
const count=(of:'gnome'|'camper',all:number)=>Array.from({length:all},(_,i)=>+has(`${of}${i}`)).reduce((a,b)=>a+b)
export const gnomesFound=()=>count('gnome',GNOMES),campersFound=()=>count('camper',CAMPERS)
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
  if(!/^(gnome|camper)\d/.test(secret))for(const then of always)then()
}
tally()
