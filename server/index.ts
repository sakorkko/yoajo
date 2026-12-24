import {createServer} from 'node:http'
import {WebSocketServer,type WebSocket} from 'ws'
import {serve} from './desk.ts'
import {CLOSED,LONGEST,RATE,SEATS,VERSION,readAsk,readPose,type News,type World} from './protocol.ts'

// The server of the online game: all who play it are together, and it passes on what their pages say. It drives nothing, and the
// world they share is there for as long as somebody is. What it keeps, the leaderboards and saves on the move, is behind desk.ts. Node runs this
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

// One has no `id` until it has said hello. `from` is its address.
type Member={socket:WebSocket,id:number,name:string,plate:string,key:string,from?:string,heard:number,left:number}
const members=new Set<Member>()
// As whoever came first has it, and then as anybody changes it.
let world:World|undefined

const seated=()=>[...members].filter(m=>m.id)
const say=(to:Member,news:News)=>to.socket.send(JSON.stringify(news))
function tell(news:News,but?:Member){for(const m of seated())if(m!==but)say(m,news)}
function leave(member:Member){if(members.delete(member)&&member.id)tell({is:'leave',id:member.id})}
function drop(member:Member,why:number){leave(member);member.socket.close(why)}

function hear(me:Member,data:Buffer,binary:boolean){
  // Somewhat more than the rate gets through. What comes at once after a break in the net is dropped, and who never stops is shown out.
  const now=Date.now()
  me.left=Math.min(3*RATE,me.left+(now-me.heard)*RATE*1.5/1e3)-1;me.heard=now
  if(me.left< -30*RATE){drop(me,CLOSED.misused);return}
  if(me.left<0)return
  if(binary){
    if(!me.id||!readPose(data)){me.left-=RATE;return}
    const passed=Buffer.concat([Buffer.of(me.id),data])
    for(const m of seated())if(m!==me&&m.socket.bufferedAmount<BEHIND)m.socket.send(passed)
    return
  }
  const ask=readAsk(data.toString())
  me.left-=RATE/2
  if(!ask){me.left-=RATE;return}
  // The one who asked is told too: if two change the world at once, all end up with the one that came last.
  if(ask.is==='world'){if(me.id&&world){world={...world,...ask.world};tell(ask)};return}
  if(ask.is==='chat'){if(me.id)tell({...ask,id:me.id});return}
  if(me.id)return
  // Whoever comes back takes their old place.
  for(const m of seated())if(m.key===ask.key)drop(m,CLOSED.replaced)
  const others=seated(),id=Array.from({length:SEATS},(_,i)=>i+1).find(id=>others.every(m=>m.id!==id))
  if(!id){drop(me,CLOSED.full);return}
  if(!others.length||!world)world=ask.world
  Object.assign(me,{id,key:ask.key,name:ask.name,plate:ask.plate})
  say(me,{is:'welcome',id,world,players:others.map(({id,name,plate})=>({id,name,plate}))})
  tell({is:'join',id,name:ask.name,plate:ask.plate},me)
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
  const me:Member={socket,id:0,name:'',plate:'',key:'',from,heard:Date.now(),left:3*RATE}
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
