import {DurableObject} from 'cloudflare:workers'
import {CLOSED,LONGEST,RATE,SEATS,SIZE,VERSION,isCode,readAsk,readPose,type News,type World} from '../protocol.js'

// The server of the online game: it lets pages of the game into rooms and passes on what they say there. It drives nothing and keeps
// nothing: a room is there for as long as somebody is in it, and what it knows of them goes with their connections.
type Env={ROOMS:DurableObjectNamespace<Room>,HALL:DurableObjectNamespace<Hall>,
  /** The addresses of the pages that may come in, with commas between them. */
  ORIGINS:string}
/** Rooms open at once, and how long one counts as open if its end was never heard of. */
const ROOMS=20,FORGET=12*36e5
/** Milliseconds after which a silent player's place is free: a page in the background speaks once a minute. */
const GONE=9e4
// Not one of the reasons to stay away: its page may come back.
const SILENT=4000

export default {
  async fetch(request,env){
    const {pathname}=new URL(request.url),origin=request.headers.get('Origin')
    if(!origin||!env.ORIGINS.split(',').includes(origin))return new Response(null,{status:403})
    // It asks the hall, so that the game offers no rooms on a day whose free share is used up.
    if(pathname==='/health')return env.HALL.getByName('hall').ready().then(()=>200,()=>503).then(status=>new Response(null,{status,headers:{'Access-Control-Allow-Origin':origin,'Cache-Control':'no-store'}}))
    const code=pathname.slice('/room/'.length)
    if(!pathname.startsWith('/room/')||!isCode(code)||request.headers.get('Upgrade')!=='websocket')return new Response(null,{status:404})
    return env.ROOMS.getByName(code).fetch(request)
  },
} satisfies ExportedHandler<Env>

/** Knows which rooms are open, and nothing else about them. */
export class Hall extends DurableObject<Env>{
  ready(){return true}
  async open(code:string){
    const rooms=await this.ctx.storage.list<number>(),old=[...rooms].filter(([,at])=>at<Date.now()-FORGET).map(([room])=>room)
    if(old.length)await this.ctx.storage.delete(old)
    if(!rooms.has(code)&&rooms.size-old.length>=ROOMS)return false
    await this.ctx.storage.put(code,Date.now())
    return true
  }
  async close(code:string){await this.ctx.storage.delete(code)}
}

// What a connection carries through hibernation. One has no `id` until it has said hello. `maker` is the key of whoever made the room.
type Seat={code:string,id?:number,name:string,key:string,maker:string,world?:World}
type Member=Seat&{socket:WebSocket,heard:number,left:number}

export class Room extends DurableObject<Env>{
  hall=this.env.HALL.getByName('hall')
  members=new Map<WebSocket,Member>(this.ctx.getWebSockets().map(socket=>[socket,{...socket.deserializeAttachment() as Seat,socket,heard:Date.now(),left:RATE}]))

  async fetch(request:Request){
    const {pathname,searchParams}=new URL(request.url),code=pathname.slice('/room/'.length),[page,socket]=Object.values(new WebSocketPair())
    this.sweep()
    // Said the plain way: a close right after `acceptWebSocket` never reaches the page.
    const answer=new Response(null,{status:101,webSocket:page}),refuse=(why:number)=>{socket.accept();socket.close(why);return answer}
    if(searchParams.get('v')!==String(VERSION))return refuse(CLOSED.reload)
    // One more than there are seats may wait, since it may be a player who comes back before the old connection has ended.
    if(this.members.size>SEATS)return refuse(CLOSED.full)
    if(!this.members.size&&!await this.hall.open(code))return refuse(CLOSED.crowded)
    const member:Member={code,name:'',key:'',maker:'',socket,heard:Date.now(),left:RATE}
    this.ctx.acceptWebSocket(socket)
    this.members.set(socket,member);this.save(member)
    return answer
  }
  save({code,id,name,key,maker,world,socket}:Member){socket.serializeAttachment({code,id,name,key,maker,world} satisfies Seat)}
  get seated(){return [...this.members.values()].filter(m=>m.id)}
  tell(news:News,but?:Member){
    const text=JSON.stringify(news)
    for(const m of this.seated)if(m!==but)m.socket.send(text)
  }
  sweep(){for(const m of this.members.values())if(m.heard<Date.now()-GONE)this.drop(m,SILENT)}
  drop(member:Member,why:number){this.leave(member);member.socket.close(why)}
  leave(member:Member){
    if(!this.members.delete(member.socket))return
    if(member.id)this.tell({is:'leave',id:member.id})
    if(!this.members.size)this.ctx.waitUntil(this.hall.close(member.code))
  }

  webSocketMessage(socket:WebSocket,message:string|ArrayBuffer){
    const me=this.members.get(socket)
    if(!me)return
    // Somewhat more than the rate gets through. What comes at once after a break in the net is dropped, and who never stops is shown out.
    const now=Date.now()
    me.left=Math.min(3*RATE,me.left+(now-me.heard)*RATE*1.5/1e3)-1;me.heard=now
    if(me.left< -30*RATE){this.drop(me,CLOSED.misused);return}
    if(me.left<0)return
    if(typeof message!=='string'){
      const bytes=message.byteLength===SIZE&&new Uint8Array(message)
      if(!me.id||!bytes||!readPose(bytes)){me.left-=RATE;return}
      const passed=new Uint8Array(1+SIZE)
      passed[0]=me.id;passed.set(bytes,1)
      for(const m of this.seated)if(m!==me)m.socket.send(passed)
      return
    }
    const ask=message.length<=LONGEST?readAsk(message):undefined
    me.left-=RATE/2
    if(!ask){me.left-=RATE;return}
    if(ask.is==='world'){
      if(!me.id||me.key!==me.maker)return
      for(const m of this.seated){m.world=ask.world;this.save(m)}
      this.tell(ask,me)
      return
    }
    if(!me.id){
      // Whoever comes back takes their old place.
      for(const m of this.seated)if(m.key===ask.key)this.drop(m,CLOSED.replaced)
      this.sweep()
      const others=this.seated,id=Array.from({length:SEATS},(_,i)=>i+1).find(id=>others.every(m=>m.id!==id))
      if(!id){this.drop(me,CLOSED.full);return}
      Object.assign(me,{id,key:ask.key,maker:others[0]?.maker??ask.key,world:others[0]?.world??ask.world})
      socket.send(JSON.stringify({is:'welcome',id,mine:me.key===me.maker,world:me.world!,players:others.map(({id,name})=>({id:id!,name}))} satisfies News))
    }
    me.name=ask.name;this.save(me)
    this.tell({is:'join',id:me.id!,name:me.name},me)
  }
  // Without an answer the page would never hear that its connection has ended, and not try again.
  webSocketClose(socket:WebSocket){const me=this.members.get(socket);if(me)this.leave(me);socket.close()}
  webSocketError(socket:WebSocket){this.webSocketClose(socket)}
}
