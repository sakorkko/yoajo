// What the pages that play together and the server beside this file say to each other. Both import this file, so it knows neither the page nor three.js.
// Poses are bytes and all else is JSON. Whoever reads a message checks it here first: nothing that comes from another player is trusted.

/** Goes up with every change that an older page or server would read wrong. A page of another version is told to reload. */
export const VERSION=11
/** Players at once, and poses that each sends in a second. */
export const SEATS=8,RATE=10

/** The rides by their number in a pose: add new ones to the end. online.ts holds the list to `RideName`. */
export const RIDES=['coupe','w124','felicia','trike','bus','heli','skidoo','lynx','potkuri','tractor','parked-car','car-estate','car-saloon','car-suv','car-van','car-pickup','parked-snowmobile','worksled','car-model3','car-jimny','car-bora'] as const
export const TIMES=['night','evening','day'] as const
export const WEATHERS=['clear','breeze','rain','storm','mist','snow','blizzard','fog'] as const
export const SEASONS=['winter','summer','autumn'] as const
/** How many numbers the panel on J has, and the largest of them, in per cent. */
export const TUNES=23,MOST=300
/** A blow to a car, as in the game's damage.ts, in whole numbers: where it was, which way it pushed, the speed it took, how high the thing was, all in hundredths, and 1 if that was thin. And how many of them a car has at most. */
export type Hurt=readonly number[]
export const HURTS=40
/** The world that all share, with how everybody's rides handle. `deep` is three times the snow, and `tune` the numbers of the panel on J in its order. */
export type World={season:typeof SEASONS[number],deep:boolean,time:typeof TIMES[number],weather:typeof WEATHERS[number],tune:readonly number[]}

const FLAGS=['mounted','brake','gas','hand','shift','horn','aloft','broken'] as const
// Each number of a pose: how it is stored, how many steps make one, and the largest that is let through, of either sign.
const NUMBERS=[
  ['x','Int32',100,4e4],['y','Int32',100,2e3],['z','Int32',100,4e4],
  ['angle','Int16',1e4,3.1416],['pitch','Int16',1e4,3.1416],['roll','Int16',1e4,3.1416],['speed','Int16',100,120],
  ['steer','Int8',100,1],['lean','Int8',100,1],['rpm','Uint8',200,1],['lift','Uint8',200,1],['sink','Uint8',100,2.5],
] as const
/** What `sink` says of a snowmobile that has gone over: more than any lies in the snow. */
export const OVER=2.5
const WIDTH={Int32:4,Int16:2,Int8:1,Uint8:1},HEAD=9
/** Bytes in a pose. */
export const SIZE=NUMBERS.reduce((sum,[,kind])=>sum+WIDTH[kind],HEAD)
/** A ride at one moment, `t` milliseconds by its sender's own clock. `paint` is a colour, or for the bus 1 if it is the green one. */
export type Pose=Record<typeof NUMBERS[number][0],number>&Record<typeof FLAGS[number],boolean>&{t:number,ride:typeof RIDES[number],paint:number}

export function writePose(pose:Pose){
  const bytes=new Uint8Array(SIZE),view=new DataView(bytes.buffer)
  view.setUint32(0,RIDES.indexOf(pose.ride)<<24|pose.paint)
  view.setUint8(4,FLAGS.reduce((bits,flag,i)=>bits|Number(pose[flag])<<i,0))
  view.setUint32(5,pose.t)
  let at=HEAD
  for(const [name,kind,steps,most] of NUMBERS){
    view[`set${kind}`](at,Math.round(Math.min(most,Math.max(kind==='Uint8'?0:-most,pose[name]))*steps))
    at+=WIDTH[kind]
  }
  return bytes
}
/** The pose in `bytes`, or nothing if any of it is out of bounds. */
export function readPose(bytes:Uint8Array):Pose|undefined{
  if(bytes.length!==SIZE)return
  const view=new DataView(bytes.buffer,bytes.byteOffset),ride=RIDES[view.getUint8(0)],flags=view.getUint8(4)
  if(!ride)return
  let at=HEAD
  const numbers=NUMBERS.map(([name,kind,steps,most])=>{
    const value=view[`get${kind}`](at)/steps
    at+=WIDTH[kind]
    return [name,value,Math.abs(value)<=most] as const
  })
  if(numbers.some(([,,fits])=>!fits))return
  return {...Object.fromEntries(numbers),...Object.fromEntries(FLAGS.map((flag,i)=>[flag,!!(flags>>i&1)])),ride,paint:view.getUint32(0)&0xffffff,t:view.getUint32(5)} as Pose
}

/** Another player, as the server tells of them: their nickname, the number plate of their cars, and whose passenger they are, or 0. */
export type Player={id:number,name:string,plate:string,with:number}
/** Milliseconds: how long the others may join a race or a chase, how long all then stand at the start, how much later the first chaser gets away,
 *  how long the chase lasts at most, how long whoever is caught must wait to catch others, and how long one may stay outside the arena. */
export const OFFER=15e3,LINE=5e3,LEAD=1e4,ROUND=18e4,FRESH=3e3,STRAY=8e3
/** Metres from the start of a chase to the edge of its arena, and the most gates in a course. */
export const ARENA=600,GATES=128
/** Metres that there must be at least between the start and the finish of a race that somebody makes up. */
export const SHORT=100
/** How long all may climb a hill, in ms. */
export const CLIMB=24e4
/** One in a contest. `gate` is how many gates are behind them, `time` when they passed the last one or were caught, in ms after the start, and `out` that they left.
 *  In a climb `high` is how many metres up they got at best, the top is its only gate, and `time` is how long their quickest climb to it took. */
export type Contestant={id:number,name:string,gate:number,time:number,high:number,chases:boolean,out:boolean}
/** What somebody sets for a race they make up: where it ends, what all drive and whether the `pro` way, each null for everybody's own, whether one may `mend` a broken ride on the way or go `back` to the road,
 *  and whether the world stays `still`: no change to it by anybody online until the race is over. */
export type Rules={to:[x:number,z:number],ride:typeof RIDES[number]|null,pro:boolean|null,mend:boolean,back:boolean,still:boolean}
/** A race over a course, by its slug, or one with `rules` of its own from (x, z) by any way, a chase round (x, z), or a climb up a hill, by its slug too, of which there is one at a time. It is open to all until LINE before `go`, a time by the server's clock. */
export type Contest={kind:'race'|'chase'|'climb',stage:'open'|'on'|'over',go:number,course:string,gates:number,x:number,z:number,rules?:Rules,players:Contestant[]}
/** What a page may say of a contest: begin one, join or leave it, the time at which it passed a gate, the first being 0, whom it caught, and how high up a hill it got, when, and for the top how long that climb took, or else 0. */
export type Move={is:'race',course:string,gates:[number,number][]}|{is:'own',x:number,z:number,rules:Rules}|{is:'chase',x:number,z:number}|{is:'in'}|{is:'out'}|{is:'gate',n:number,time:number}|{is:'catch',id:number}|{is:'climb',hill:string}|{is:'high',high:number,time:number,took:number}
/** What a page asks: to come in, to change some of the world for all, to say something, to be the passenger of the player `with`, or of nobody with 0, all the blows that its car has had since it was whole, and what the server's clock shows. `key` is the page's own secret, by which it gets its place back. */
export type Ask={is:'hello',name:string,plate:string,key:string,world:World}|{is:'world',world:Partial<World>}|{is:'chat',text:string}|{is:'ride',with:number}|{is:'hurt',blows:Hurt[]}|{is:'clock',t:number}|Move
/** What the server tells: who is there and which world it is to the one who came in, and to all what changes and what is said. */
export type News={is:'welcome',id:number,world:World,players:Player[]}|({is:'join'}&Player)|{is:'leave',id:number}|{is:'world',world:Partial<World>}|{is:'chat',id:number,text:string}|{is:'ride',id:number,with:number}|{is:'hurt',id:number,blows:Hurt[]}|{is:'clock',t:number,now:number}|{is:'contest',now:number,contest:Contest|null}
/** No message in JSON is longer. */
export const LONGEST=2000

/** Why the server closes a connection for good. After any other reason a page tries again. */
export const CLOSED={reload:4001,full:4002,misused:4004,replaced:4005} as const

// 32 letters and digits that are hard to mix up; ten of them make 50 bits.
const LETTERS='abcdefghijkmnpqrstuvwxyz23456789'
export const randomCode=(length=10)=>Array.from(crypto.getRandomValues(new Uint8Array(length)),byte=>LETTERS[byte&31]).join('')
export const isCode=(code:unknown):code is string=>typeof code==='string'&&/^[a-km-np-z2-9]{10}$/.test(code)

// What a player wrote as it may be shown: one line, with no control or combining characters.
const clean=(text:string,most:number)=>[...text.normalize('NFC').replace(/[^\P{C}\s]|\p{M}/gu,'').replace(/[\p{Z}\s]+/gu,' ').trim()].slice(0,most).join('').trim()
/** Characters in a name, and in what one says at once. */
export const NAME=16,TALK=120
export const cleanName=(name:string)=>clean(name,NAME)
export const cleanTalk=(text:string)=>clean(text,TALK)

/** A number plate, such as HÖK-123. */
const isPlate=(plate:unknown):plate is string=>typeof plate==='string'&&/^[A-ZÅÄÖ]{2,3}-\d{1,3}$/.test(plate)

type Loose=Record<string,unknown>
const isObject=(value:unknown):value is Loose=>typeof value==='object'&&value!==null
const isId=(id:unknown):id is number=>Number.isInteger(id)&&Number(id)>=1&&Number(id)<=SEATS
function parse(text:string){
  if(text.length>LONGEST)return
  try{const value:unknown=JSON.parse(text);return isObject(value)?value:undefined}catch{return}
}
const isTune=(value:unknown):value is number[]=>Array.isArray(value)&&value.length===TUNES&&value.every(n=>Number.isInteger(n)&&n>=0&&n<=MOST)
/** Those parts of a world that are in order. */
function readParts(value:unknown):Partial<World>{
  if(!isObject(value))return {}
  const {deep,tune}=value,season=SEASONS.find(s=>s===value.season),time=TIMES.find(t=>t===value.time),weather=WEATHERS.find(w=>w===value.weather)
  return {...season&&{season},...typeof deep==='boolean'&&{deep},...time&&{time},...weather&&{weather},...isTune(tune)&&{tune}}
}
function readWorld(value:unknown):World|undefined{
  const {season,deep,time,weather,tune}=readParts(value)
  return season&&deep!==undefined&&time&&weather&&tune?{season,deep,time,weather,tune}:undefined
}
function readPlayer(value:unknown):Player|undefined{
  const name=isObject(value)&&typeof value.name==='string'&&cleanName(value.name)
  return isObject(value)&&isId(value.id)&&name&&isPlate(value.plate)?{id:value.id,name,plate:value.plate,with:isId(value.with)?value.with:0}:undefined
}
// The largest that each number of a blow may be, of either sign.
const WORST=[800,400,800,100,100,9900,9900,1]
const isHurt=(value:unknown):value is Hurt=>Array.isArray(value)&&value.length===WORST.length&&value.every((n,i)=>Number.isInteger(n)&&Math.abs(n)<=WORST[i])
const areHurts=(value:unknown):value is Hurt[]=>Array.isArray(value)&&value.length<=HURTS&&value.every(isHurt)
const isNumber=(value:unknown,most:number):value is number=>typeof value==='number'&&Math.abs(value)<=most
const isTime=(value:unknown):value is number=>isNumber(value,1e13)
const isSlug=(value:unknown):value is string=>typeof value==='string'&&/^[a-z0-9-]{1,40}$/.test(value)
const isGate=(value:unknown):value is [number,number]=>Array.isArray(value)&&value.length===2&&value.every(n=>isNumber(n,4e4))
function readRules(value:unknown):Rules|undefined{
  if(!isObject(value))return
  const {to,ride,pro,mend,back,still}=value,known=ride===null?ride:RIDES.find(r=>r===ride)
  return isGate(to)&&known!==undefined&&(pro===null||typeof pro==='boolean')&&typeof mend==='boolean'&&typeof back==='boolean'&&typeof still==='boolean'?{to,ride:known,pro,mend,back,still}:undefined
}
function readMove(ask:Loose):Move|undefined{
  const {is,course,gates,x,z,n,time,id,hill,high,took}=ask
  if(is==='in'||is==='out')return {is}
  if(is==='race'&&isSlug(course)&&Array.isArray(gates)&&gates.length>1&&gates.length<=GATES&&gates.every(isGate))return {is,course,gates}
  if((is==='chase'||is==='own')&&isNumber(x,4e4)&&isNumber(z,4e4)){
    if(is==='chase')return {is,x,z}
    const rules=readRules(ask.rules)
    return rules&&Math.hypot(rules.to[0]-x,rules.to[1]-z)>=SHORT?{is,x,z,rules}:undefined
  }
  if(is==='gate'&&isNumber(n,GATES)&&isTime(time))return {is,n,time}
  if(is==='catch'&&isId(id))return {is,id}
  if(is==='climb'&&isSlug(hill))return {is,hill}
  if(is==='high'&&isNumber(high,1e4)&&isTime(time)&&isTime(took))return {is,high,time,took}
}
function readContest(value:unknown):Contest|undefined{
  if(!isObject(value)||!Array.isArray(value.players))return
  const {go,course,gates,x,z}=value,kind=(['race','chase','climb'] as const).find(k=>k===value.kind),stage=(['open','on','over'] as const).find(s=>s===value.stage)
  if(!kind||!stage||!isTime(go)||typeof course!=='string'||!isNumber(gates,GATES)||!isNumber(x,4e4)||!isNumber(z,4e4))return
  const players=value.players.map((p:unknown):Contestant|undefined=>{
    const name=isObject(p)&&typeof p.name==='string'&&cleanName(p.name)
    // One whose connection is lost for the moment has the id 0.
    return isObject(p)&&(p.id===0||isId(p.id))&&name&&isNumber(p.gate,GATES)&&isTime(p.time)?{id:p.id,name,gate:p.gate,time:p.time,high:isNumber(p.high,1e4)?p.high:0,chases:p.chases===true,out:p.out===true}:undefined
  }).filter(p=>!!p)
  const rules=readRules(value.rules)
  return {kind,stage,go,course,gates,x,z,...rules&&{rules},players}
}
export function readAsk(text:string):Ask|undefined{
  const ask=parse(text)
  const move=ask&&readMove(ask)
  if(move)return move
  if(ask?.is==='clock'&&isTime(ask.t))return {is:'clock',t:ask.t}
  if(ask?.is==='chat'&&typeof ask.text==='string'){const text=cleanTalk(ask.text);return text?{is:'chat',text}:undefined}
  if(ask?.is==='hurt'&&areHurts(ask.blows))return {is:'hurt',blows:ask.blows}
  if(ask?.is==='ride'&&(ask.with===0||isId(ask.with)))return {is:'ride',with:ask.with}
  if(ask?.is==='world'){const world=readParts(ask.world);return Object.keys(world).length?{is:'world',world}:undefined}
  const world=readWorld(ask?.world)
  if(!ask||!world)return
  const name=typeof ask.name==='string'&&cleanName(ask.name)
  if(ask.is==='hello'&&name&&isPlate(ask.plate)&&isCode(ask.key))return {is:'hello',name,plate:ask.plate,key:ask.key,world}
}
export function readNews(text:string):News|undefined{
  const news=parse(text)
  if(!news)return
  const world=readWorld(news.world),player=readPlayer(news),contest=readContest(news.contest)
  if(news.is==='clock'&&isTime(news.t)&&isTime(news.now))return {is:'clock',t:news.t,now:news.now}
  if(news.is==='contest'&&isTime(news.now)&&(contest||news.contest===null))return {is:'contest',now:news.now,contest:contest??null}
  if(news.is==='world')return {is:'world',world:readParts(news.world)}
  if(news.is==='leave'&&isId(news.id))return {is:'leave',id:news.id}
  if(news.is==='chat'&&isId(news.id)&&typeof news.text==='string')return {is:'chat',id:news.id,text:cleanTalk(news.text)}
  if(news.is==='hurt'&&isId(news.id)&&areHurts(news.blows))return {is:'hurt',id:news.id,blows:news.blows}
  if(news.is==='ride'&&isId(news.id)&&(news.with===0||isId(news.with)))return {is:'ride',id:news.id,with:news.with}
  if(news.is==='join'&&player)return {is:'join',...player}
  if(news.is==='welcome'&&world&&isId(news.id)&&Array.isArray(news.players))
    return {is:'welcome',id:news.id,world,players:news.players.map(readPlayer).filter(p=>!!p)}
}
