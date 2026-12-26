import {along,hills} from './hills.ts'
import {RIDES} from './protocol.ts'
// What the leaderboards take. The pages and the server share it as they do protocol.ts, so it knows neither. A board is what one did and the
// season, such as `drift.winter`: a course of the time trials by its slug, an errand with a clock by its name, a hill by its slug, or the best drift.

export const SEASONS=['summer','winter'] as const
/** The least metres that a course or an errand can be got through in. boards.test.ts holds them to the game's own and says what is missing. */
export const WAYS:Record<string,number>={
  'kylan-kierros':3023,hankikierros:4606,jaarata:3001,'ossauskosken-lenkki':40781,
  errand1:1250,errand2:1318,errand3:1621,errand6:167,errand7:7623,errand9:230,errand10:390,errand11:2873,errand12:1548,
}
// Metres a second that no ride keeps up, the longest run in seconds, and more points than any drift is worth.
const FASTEST=90,LONGEST=3600,DRIFT=1e6
/** Metres that a goal is wide, on both sides of its middle together. */
export const SLACK=40
/** One's best on a board: seconds, or points for a drift. `at` is when, in milliseconds. */
export type Result={board:string,value:number,ride:typeof RIDES[number],pro:boolean,at:number}
export type Row={rank:number,name:string,ride:string,pro:boolean,value:number,at:number,mine:boolean}

const split=(board:string)=>[board.slice(0,board.lastIndexOf('.')),board.slice(board.lastIndexOf('.')+1)]
const hillOf=(board:string)=>hills.find(({slug})=>slug===split(board)[0])
/** Whether a board's best is its highest number. */
export const rises=(board:string)=>board.startsWith('drift.')||!!hillOf(board)
// A hill's board has one number for both ways to do well: the metres one got up, or for the top this less the seconds it took, which is above any metres and higher the
// quicker one was.
const TOP=1e4
/** What a climb is worth on its board. */
export const climbed=(high:number,seconds?:number)=>seconds?TOP-seconds:high
/** The seconds that a result on a hill's board took to the top, or nothing if it has the metres. */
export const toTop=(value:number)=>value>=TOP-LONGEST?TOP-value:undefined
export function isBoard(board:unknown):board is string{
  if(typeof board!=='string')return false
  const [what,season]=split(board)
  return (what==='drift'||!!hillOf(board)||Object.hasOwn(WAYS,what))&&SEASONS.some(s=>s===season)
}
/** The secret by which a player's results are theirs. */
export const isKey=(key:unknown):key is string=>typeof key==='string'&&/^[a-km-np-z2-9]{20}$/.test(key)
/** The result in `value`, or nothing if no one can have driven it. */
export function readResult(value:unknown,now=Date.now()):Result|undefined{
  if(typeof value!=='object'||!value)return
  const {board,value:got,ride:name,pro,at}=value as Record<string,unknown>,ride=RIDES.find(r=>r===name)
  if(!isBoard(board)||!ride||typeof got!=='number'||typeof pro!=='boolean'||!Number.isSafeInteger(at))return
  const hill=hillOf(board),took=toTop(got)
  const fits=hill?took===undefined?got>0&&got<=hill.rise:took>=along(hill,0,0).long/FASTEST:rises(board)?got>=100&&got<=DRIFT&&got%10===0:got>=Math.max(1,(WAYS[split(board)[0]]-SLACK)/FASTEST)&&got<=LONGEST
  // A clock that is wrong does not matter much, but nothing was driven before there were boards, or tomorrow.
  return fits?{board,value:Math.round(got*1e3)/1e3,ride,pro,at:Math.min(now,Math.max(Date.UTC(2026,11,24),Number(at)))}:undefined
}
