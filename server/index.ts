import {createServer,type IncomingMessage} from 'node:http'
import {WebSocketServer,type WebSocket} from 'ws'
import {CLOSED,LONGEST,RATE,SEATS,SIZE,VERSION,isCode,readAsk,readPose,type News,type World} from './protocol.ts'

// The server of the online game: it lets pages of the game into rooms and passes on what they say there. It drives nothing and keeps
// nothing: a room is there for as long as somebody is in it. Node runs this file as it is. It takes the port from PORT, and from ORIGINS
// the addresses of the pages that may come in, with commas between them.
const {PORT=8784,ORIGINS}=process.env
if(!ORIGINS)throw Error('ORIGINS must list the addresses of the game, such as https://example.org')
const origins=ORIGINS.split(',')
/** Rooms open at once. */
const ROOMS=20
/** How many of them may have been opened from one address, so that nobody fills them all. */
const OPENED=3
/** Milliseconds after which a silent player's place is free: a page in the background speaks once a minute. */
const GONE=9e4
// Not one of the reasons to stay away: its page may come back.
const SILENT=4000
/** Bytes that may wait for a slow connection before it misses poses, some ten seconds of a full room. */
const BEHIND=3e4

// One has no `id` until it has said hello. `maker` is the key of whoever made the room.
type Member={socket:WebSocket,id:number,name:string,plate:string,key:string,heard:number,left:number}
// `from` is the address it was opened from.
type Room={code:string,maker:string,from?:string,world?:World,members:Set<Member>}
const rooms=new Map<string,Room>()

const seated=({members}:Room)=>[...members].filter(m=>m.id)
const say=(to:Member,news:News)=>to.socket.send(JSON.stringify(news))
function tell(room:Room,news:News,but?:Member){for(const m of seated(room))if(m!==but)say(m,news)}
function leave(room:Room,member:Member){
  if(!room.members.delete(member))return
  if(member.id)tell(room,{is:'leave',id:member.id})
  if(!room.members.size)rooms.delete(room.code)
}
function drop(room:Room,member:Member,why:number){leave(room,member);member.socket.close(why)}
function sweep(room:Room){for(const m of room.members)if(m.heard<Date.now()-GONE)drop(room,m,SILENT)}

function hear(room:Room,me:Member,data:Buffer,binary:boolean){
  // Somewhat more than the rate gets through. What comes at once after a break in the net is dropped, and who never stops is shown out.
  const now=Date.now()
  me.left=Math.min(3*RATE,me.left+(now-me.heard)*RATE*1.5/1e3)-1;me.heard=now
  if(me.left< -30*RATE){drop(room,me,CLOSED.misused);return}
  if(me.left<0)return
  if(binary){
    if(!me.id||!readPose(data)){me.left-=RATE;return}
    const passed=Buffer.concat([Buffer.of(me.id),data])
    for(const m of seated(room))if(m!==me&&m.socket.bufferedAmount<BEHIND)m.socket.send(passed)
    return
  }
  const ask=readAsk(data.toString())
  me.left-=RATE/2
  if(!ask){me.left-=RATE;return}
  if(ask.is==='world'){
    if(!me.id||me.key!==room.maker)return
    room.world=ask.world
    tell(room,ask,me)
    return
  }
  if(!me.id){
    // Whoever comes back takes their old place.
    for(const m of seated(room))if(m.key===ask.key)drop(room,m,CLOSED.replaced)
    const others=seated(room),id=Array.from({length:SEATS},(_,i)=>i+1).find(id=>others.every(m=>m.id!==id))
    if(!id){drop(room,me,CLOSED.full);return}
    if(!others.length){room.maker=ask.key;room.world=ask.world}
    me.id=id;me.key=ask.key
    say(me,{is:'welcome',id,mine:me.key===room.maker,world:room.world!,players:others.map(({id,name,plate})=>({id,name,plate}))})
  }
  me.name=ask.name;me.plate=ask.plate
  tell(room,{is:'join',id:me.id,name:me.name,plate:me.plate},me)
}

const http=createServer(({url,headers:{origin}},answer)=>{
  // The host may ask too, and it has no origin.
  if(origin&&origins.includes(origin))answer.setHeader('Access-Control-Allow-Origin',origin)
  answer.writeHead(url==='/health'?200:404,{'Cache-Control':'no-store'}).end()
})
const asked=(url='')=>{const at=URL.parse(url,'http://server');return {code:at?.pathname.match(/^\/room\/(.+)$/)?.[1],version:at?.searchParams.get('v')}}
const line=new WebSocketServer({server:http,maxPayload:4*LONGEST,verifyClient:({origin,req}:{origin:string,req:IncomingMessage})=>origins.includes(origin)&&isCode(asked(req.url).code)})
line.on('connection',(socket,{url,headers})=>{
  const {code,version}=asked(url)
  // An error is followed by a close.
  socket.on('error',()=>{})
  if(version!==String(VERSION)){socket.close(CLOSED.reload);return}
  // Railway says here who asks, whatever the page claims. Without a proxy it is missing, and nothing is counted.
  const from=headers['x-real-ip']?.toString()
  const old=rooms.get(code!)
  if(!old&&(rooms.size>=ROOMS||from&&[...rooms.values()].filter(r=>r.from===from).length>=OPENED)){socket.close(CLOSED.crowded);return}
  // One more than there are seats may wait, since it may be a player who comes back before the old connection has ended.
  if(old&&old.members.size>SEATS){socket.close(CLOSED.full);return}
  const room=old??{code:code!,maker:'',from,members:new Set()},me:Member={socket,id:0,name:'',plate:'',key:'',heard:Date.now(),left:RATE}
  rooms.set(room.code,room);room.members.add(me)
  socket.on('message',(data,binary)=>{if(room.members.has(me))hear(room,me,data as Buffer,binary)})
  socket.on('close',()=>leave(room,me))
})
setInterval(()=>rooms.forEach(sweep),1e4).unref()
// The pages come back by themselves, to this server or the next one.
process.on('SIGTERM',()=>{
  http.close()
  for(const socket of line.clients)socket.close(1001)
  setTimeout(()=>process.exit(),3e3).unref()
})
http.listen(+PORT,'0.0.0.0',()=>console.log(`Listening on ${PORT}`))
