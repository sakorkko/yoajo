import {createServer} from 'node:http'
import {WebSocketServer,type WebSocket} from 'ws'
import {openContest,type Running} from './contests.ts'
import {serve} from './desk.ts'
import {hills} from './hills.ts'
import {CLOSED,LONGEST,RATE,SEATS,VERSION,readAsk,readPose,type Hurt,type Move,type News,type World} from './protocol.ts'

// The server of the online game: all who play it are together, and it passes on what their pages say. It drives nothing, and the
// world they share is there for as long as somebody is. The contest of the moment is in contests.ts. What it keeps, the leaderboards and saves on the move, is behind desk.ts. Node runs this
// file as it is. It takes the port from PORT, from DATA the path of the file it keeps that in, and from ORIGINS the addresses of the pages that may come in, with commas between them.
const {PORT=8784,ORIGINS}=process.env
if(!ORIGINS)throw Error('ORIGINS must list the addresses of the game, such as https://example.org')
const origins=ORIGINS.split(',')
/** Connections from one address, so that nobody takes all the seats. */
const HOME=6
/** Milliseconds after which a silent player's place is free: a page in the background speaks once a minute. */
const GONE=9e4
// Not one of the reasons to stay away: its page may come back.
const SILENT=4000
/** Bytes that may wait for a slow connection before it misses poses, some ten seconds of all the others. */
const BEHIND=3e4

// One has no `id` until it has said hello. `with` is the id of whoever drives it as a passenger, and `from` its address.
type Member={socket:WebSocket,id:number,name:string,plate:string,with:number,key:string,from?:string,heard:number,left:number,pose?:Buffer,blows:Hurt[]}
const members=new Set<Member>()
// As whoever came first has it, and then as anybody changes it.
let world:World|undefined
// The race, chase or climb that is open or on, and what keeps its time meanwhile: without one the server does nothing by itself.
let contest:Running|undefined,ticking:NodeJS.Timeout|undefined
const clock=()=>Math.round(performance.now())

const seated=()=>[...members].filter(m=>m.id)
const say=(to:Member,news:News)=>to.socket.send(JSON.stringify(news))
function tell(news:News,but?:Member){for(const m of seated())if(m!==but)say(m,news)}
function leave(member:Member){
  if(!members.delete(member)||!member.id)return
  for(const m of members)if(m.with===member.id)m.with=0
  tell({is:'leave',id:member.id})
  heed(contest?.lost(member.key,clock()))
}
/** Tells all how the contest stands if it has `changed`. */
function heed(changed?:boolean){
  if(!contest||!changed)return
  tell({is:'contest',now:clock(),contest:contest.view()})
  if(contest.view().stage==='over'){contest=undefined;clearInterval(ticking)}
}
function play(me:Member,move:Move){
  const now=clock(),{id,name,key}=me
  if(move.is==='race'||move.is==='own'||move.is==='chase'||move.is==='climb'){
    // A newer page may know a hill that this server does not.
    if(contest||move.is==='climb'&&!hills.some(({slug})=>slug===move.hill))return
    contest=openContest(move,now)
    ticking=setInterval(()=>heed(contest?.tick(clock())),250)
    // Where everybody stands is known before anybody moves.
    for(const m of seated()){const pose=m.pose&&readPose(m.pose);if(pose)contest.seen(m.id,pose,now)}
    heed(contest.join({id,name,key},seated().length,now))
  }else if(move.is==='in')heed(contest?.join({id,name,key},seated().length,now))
  else if(move.is==='out')heed(contest?.quit(id,now))
  else if(move.is==='gate')heed(contest?.gate(id,move.n,move.time,now))
  else if(move.is==='high')heed(contest?.high(id,move.high,move.time,move.took,now))
  else heed(contest?.touch(id,move.id,now))
}
function drop(member:Member,why:number){leave(member);member.socket.close(why)}

function hear(me:Member,data:Buffer,binary:boolean){
  // Somewhat more than the rate gets through. What comes at once after a break in the net is dropped, and who never stops is shown out.
  const now=Date.now()
  me.left=Math.min(3*RATE,me.left+(now-me.heard)*RATE*1.5/1e3)-1;me.heard=now
  if(me.left< -30*RATE){drop(me,CLOSED.misused);return}
  if(me.left<0)return
  if(binary){
    const pose=me.id&&readPose(data)
    if(!pose){me.left-=RATE;return}
    me.pose=data;contest?.seen(me.id,pose,clock())
    const passed=Buffer.concat([Buffer.of(me.id),data])
    for(const m of seated())if(m!==me&&m.socket.bufferedAmount<BEHIND)m.socket.send(passed)
    return
  }
  const ask=readAsk(data.toString())
  if(!ask){me.left-=1.5*RATE;return}
  if(ask.is==='clock'){if(me.id)say(me,{...ask,now:clock()});return}
  if(ask.is==='gate'||ask.is==='catch'||ask.is==='high'){if(me.id)play(me,ask);return}
  // Kept for whoever comes in later.
  if(ask.is==='hurt'){if(me.id){me.blows=ask.blows;tell({...ask,id:me.id},me)};return}
  me.left-=RATE/2
  // The one who asked is told too: if two change the world at once, all end up with the one that came last.
  if(ask.is==='world'){
    if(!me.id||!world)return
    // In a race for which it stays as it is, the page that has changed it takes that back.
    if(contest?.still)say(me,{is:'world',world})
    else{world={...world,...ask.world};tell(ask)}
    return
  }
  if(ask.is==='chat'){if(me.id)tell({...ask,id:me.id});return}
  if(ask.is==='ride'){
    // Each has room for one, and a passenger for nobody.
    const all=seated(),driver=all.find(m=>m!==me&&m.id===ask.with)
    if(!me.id||ask.with&&(!driver||driver.with||all.some(m=>m.with===me.id||m!==me&&m.with===ask.with)))return
    me.with=ask.with;tell({...ask,id:me.id})
    return
  }
  if(ask.is!=='hello'){if(me.id)play(me,ask);return}
  if(me.id)return
  // Whoever comes back takes their old place.
  for(const m of seated())if(m.key===ask.key)drop(m,CLOSED.replaced)
  const others=seated(),id=Array.from({length:SEATS},(_,i)=>i+1).find(id=>others.every(m=>m.id!==id))
  if(!id){drop(me,CLOSED.full);return}
  if(!others.length||!world)world=ask.world
  Object.assign(me,{id,key:ask.key,name:ask.name,plate:ask.plate})
  say(me,{is:'welcome',id,world,players:others.map(({id,name,plate,with:driver})=>({id,name,plate,with:driver}))})
  tell({is:'join',id,name:ask.name,plate:ask.plate,with:0},me)
  // One who stands says so only now and then, and the newcomer must not land on them.
  for(const m of others){
    if(m.pose)me.socket.send(Buffer.concat([Buffer.of(m.id),m.pose]))
    if(m.blows.length)say(me,{is:'hurt',id:m.id,blows:m.blows})
  }
  if(!contest?.back({id,name:ask.name,key:ask.key}))say(me,{is:'contest',now:clock(),contest:contest?.view()??null})
  else heed(true)
}

const http=createServer((ask,answer)=>{
  const {url,headers:{origin}}=ask
  // The host may ask too, and it has no origin.
  if(origin&&origins.includes(origin))answer.setHeader('Access-Control-Allow-Origin',origin)
  if(serve(ask,answer))return
  answer.writeHead(url==='/health'?200:404,{'Cache-Control':'no-store'}).end()
})
const line=new WebSocketServer({server:http,maxPayload:4*LONGEST,verifyClient:({origin}:{origin:string})=>origins.includes(origin)})
line.on('connection',(socket,{url,headers})=>{
  // An error is followed by a close.
  socket.on('error',()=>{})
  if(URL.parse(url??'','http://server')?.searchParams.get('v')!==String(VERSION)){socket.close(CLOSED.reload);return}
  // Railway says here who asks, whatever the page claims. Without a proxy it is missing, and nothing is counted.
  const from=headers['x-real-ip']?.toString()
  // One more than there are seats may wait, since it may be a player who comes back before the old connection has ended.
  if(members.size>SEATS||from&&[...members].filter(m=>m.from===from).length>=HOME){socket.close(CLOSED.full);return}
  const me:Member={socket,id:0,name:'',plate:'',with:0,key:'',from,heard:Date.now(),left:3*RATE,blows:[]}
  members.add(me)
  socket.on('message',(data,binary)=>{if(members.has(me))hear(me,data as Buffer,binary)})
  socket.on('close',()=>leave(me))
})
setInterval(()=>{for(const m of members)if(m.heard<Date.now()-GONE)drop(m,SILENT)},1e4).unref()
// The pages come back by themselves, to this server or the next one.
process.on('SIGTERM',()=>{
  http.close()
  for(const socket of line.clients)socket.close(1001)
  setTimeout(()=>process.exit(),3e3).unref()
})
http.listen(+PORT,'0.0.0.0',()=>console.log(`Listening on ${PORT}`))
