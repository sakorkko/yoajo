import type {RideName} from '../rides/rides.js'
import {winter} from '../weather/season.js'
import {rises} from '../../server/boards.js'

// The player's best results for the leaderboards, kept here until the server has them. Whatever scores calls `score`; leaderboards.ts sends them.
const KEY='yoajo.results'
/** `sent` is the nickname under which the server has it. */
export type Best={value:number,ride:RideName,pro:boolean,at:number,sent?:string}
export const results=():Partial<Record<string,Best>>=>JSON.parse(localStorage.getItem(KEY)??'{}')
export const keepResults=(all:ReturnType<typeof results>)=>localStorage.setItem(KEY,JSON.stringify(all))
/** What main.ts and leaderboards.ts give: what the player drives now, and what to do with a new best. */
export const scoring:{riding?():Pick<Best,'ride'|'pro'>,sent?():void}={}

/** Keeps a result if it is the player's best in this season: the seconds of a course or an errand, by its slug or name, the points of a `drift`, or what a climb is worth (`climbed` in server/boards.ts). */
export function score(what:string,value:number){
  const board=`${what}.${winter?'winter':'summer'}`,all=results(),up=rises(board),old=all[board]?.value??(up?0:Infinity),riding=scoring.riding?.()
  if(!riding||(up?value<=old:value>=old))return
  keepResults({...all,[board]:{value,...riding,at:Date.now()}})
  scoring.sent?.()
}
