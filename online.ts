import './online.css'
import {pickWeather,pickedWeather,weatherNow} from './atmosphere.js'
import {setTime,time} from './daytime.js'
import {put,t,type Key} from './i18n.js'
import {others,type Stage} from './others.js'
import {ownPlate} from './plate.js'
import {CLOSED,RATE,SIZE,TIMES,VERSION,cleanName,isCode,randomCode,readNews,readPose,writePose,type Ask,type News,type Pose,type RIDES,type World} from './server/protocol.js'
import type {RideName} from './rides.js'
import {setThick,thick,winter} from './season.js'
import {showWeather} from './ui.js'

// Driving together: a room that one comes into by its link, the connection to its server and the few things in the menu. main.ts loads it only if
// there is a server and it answers. The game goes on whatever the net does.

type Same<A,B>=[A] extends [B]?[B] extends [A]?true:never:never
const everyRide:Same<RideName,typeof RIDES[number]>=true
void everyRide

type Game=Stage&{
  /** The player's own ride as it is in the picture now. */
  me():Omit<Pose,'t'>
  setSeason(winter:boolean):void
  /** Draws the maps anew for another time of day. */
  repicture():void
  film(seconds:number):void
}
const words:Partial<Record<number,Key>>={[CLOSED.reload]:'oldPage',[CLOSED.full]:'roomFull',[CLOSED.crowded]:'crowded',[CLOSED.misused]:'shutOut',[CLOSED.replaced]:'shutOut'}
/** Milliseconds between the poses of a ride that stands, which only say that somebody is there. */
const REST=5e3
function make<K extends 'div'|'button'|'input'|'ul'|'li'|'p'>(name:K,own:Partial<HTMLElementTagNameMap[K]>={}){
  const element=document.createElement(name)
  Object.assign(element,own)
  return element
}

export function online(server:string,game:Game){
  const company=others(game)
  let room:string|undefined,key='',socket:WebSocket|undefined,id=0,mine=false,tries=0,again=0,shared='',status:Key|undefined

  const box=document.querySelector('#company')!,tab=document.querySelector<HTMLElement>('#toCompany')!,invite=make('button',{id:'together'}),leaves=make('button'),nick=make('input',{maxLength:16,autocomplete:'off',spellcheck:false,value:localStorage.getItem('yoajo.nickname')??''}),list=make('ul'),note=make('p')
  put(leaves,'leaveRoom')
  box.append(invite,leaves,nick,list,note)
  tab.hidden=false
  function refresh(){
    box.classList.toggle('in',!!room)
    leaves.hidden=nick.hidden=!room
    list.hidden=!id;note.hidden=!!room&&!status
    put(note,status??'togetherNote')
    put(invite,room?'copyLink':'together')
    nick.placeholder=nick.ariaLabel=t('nickname')
    const everyone=[...[...company.players].map(([id,{name}])=>({id,name,me:false})),{id,name:nick.value,me:true}].sort((a,b)=>a.id-b.id)
    list.replaceChildren(...everyone.map(({id,name,me})=>make('li',{textContent:cleanName(name)||t('driver',id),className:me?'me':''})))
    tab.querySelector('b')!.textContent=id?String(everyone.length):''
    // The world is the maker's to change.
    for(const name of ['season','daytime','moreSnow'])for(const input of document.querySelectorAll<HTMLInputElement>(`#${name} input`))input.disabled=!!id&&!mine
    document.querySelector<HTMLSelectElement>('#weather')!.disabled=!!id&&!mine
  }

  const world=():World=>({winter,deep:thick>1,time,weather:weatherNow()})
  // What a guest had before the room's, with no weather if it changes by itself.
  type Own=Omit<World,'weather'>&{weather:World['weather']|null}
  let own:Own|undefined
  function setWorld(to:Own){
    // The room's is not what the player chose for their own drives.
    const kept=['season','time','weather','snow'].map(name=>['yoajo.'+name,localStorage.getItem('yoajo.'+name)] as const)
    game.film(4)
    if(to.winter!==winter)game.setSeason(to.winter)
    if(to.deep!==thick>1)setThick(to.deep)
    if(to.time!==time){setTime(to.time);game.repicture()}
    if(to.weather!==pickedWeather())pickWeather(to.weather)
    for(const [name,value] of kept)if(value===null)localStorage.removeItem(name);else localStorage.setItem(name,value)
    const tick=(id:string,at:number)=>{document.querySelectorAll<HTMLInputElement>(`#${id} input`)[at].checked=true}
    tick('season',+!to.winter);tick('daytime',TIMES.indexOf(to.time))
    document.querySelector<HTMLInputElement>('#moreSnow input')!.checked=to.deep
    document.querySelector<HTMLSelectElement>('#weather')!.value=to.weather??''
    showWeather()
  }

  const say=(ask:Ask)=>socket?.send(JSON.stringify(ask))
  const hello=()=>say({is:'hello',name:nick.value,plate:ownPlate,key,world:world()})
  function hear(news:News){
    if(news.is==='leave')company.leave(news.id)
    else if(news.is==='join')company.join({...news,name:news.name||t('driver',news.id)})
    else if(news.is==='world')setWorld(news.world)
    else{
      ({id,mine}=news);tries=0;status=undefined
      if(!mine){own??={...world(),weather:pickedWeather()};setWorld(news.world)}
      shared=JSON.stringify(news.world)
      for(const player of news.players)company.join({...player,name:player.name||t('driver',player.id)})
    }
    refresh()
  }
  // Lets go of the connection without waiting for the other end, which may be out of reach.
  function hangUp(){
    if(socket){socket.onopen=socket.onmessage=socket.onclose=null;socket.close()}
    socket=undefined;id=0
    for(const id of [...company.players.keys()])company.leave(id)
  }
  function connect(){
    clearTimeout(again)
    hangUp()
    const line=socket=new WebSocket(`${server.replace(/^http/,'ws')}/room/${room}?v=${VERSION}`)
    line.binaryType='arraybuffer'
    line.onopen=hello
    line.onmessage=({data}:MessageEvent<string|ArrayBuffer>)=>{
      if(typeof data==='string'){const news=readNews(data);if(news)hear(news);return}
      const pose=data.byteLength===SIZE+1&&readPose(new Uint8Array(data,1))
      if(pose)company.push(new Uint8Array(data)[0],pose,performance.now())
    }
    line.onclose=({code})=>lost(words[code])
  }
  function lost(final?:Key){
    hangUp()
    status=final??'retrying'
    // Waits longer each time, and not as long as the others, who may have lost it at the same moment.
    if(!final)again=window.setTimeout(connect,Math.min(30,2**tries++)*(750+500*Math.random()))
    refresh()
  }
  function enter(code:string){
    room=code
    const kept=JSON.parse(sessionStorage.getItem('yoajo.room')??'null') as {room:string,key:string}|null
    key=kept?.room===code?kept.key:randomCode()
    sessionStorage.setItem('yoajo.room',JSON.stringify({room,key}))
    address(code);status='connecting';tries=0
    connect();refresh()
  }
  function address(code?:string){
    const url=new URL(location.href)
    if(code)url.searchParams.set('room',code);else url.searchParams.delete('room')
    history.replaceState(null,'',url)
  }

  invite.onclick=async()=>{
    if(!room)enter(randomCode())
    // A link closed for good is tried once more by whoever asks for it.
    else if(!socket&&status!=='retrying')enter(room)
    const url=`${location.origin}${location.pathname}?room=${room}`
    if(matchMedia('(pointer:coarse)').matches&&navigator.share){navigator.share({url}).catch(()=>{});return}
    // Without leave to copy it is still in the address bar.
    await navigator.clipboard.writeText(url).then(()=>{put(invite,'linkCopied');setTimeout(refresh,2e3)},()=>{})
  }
  leaves.onclick=()=>{
    clearTimeout(again);hangUp();room=status=undefined;sessionStorage.removeItem('yoajo.room');address()
    if(own)setWorld(own)
    own=undefined
    refresh()
  }
  nick.onchange=()=>{nick.value=cleanName(nick.value);localStorage.setItem('yoajo.nickname',nick.value);if(id)hello();refresh()}
  // The letters of a name are no shortcuts.
  nick.onkeydown=nick.onkeyup=e=>{e.stopPropagation();if(e.code==='Enter')nick.blur()}
  addEventListener('offline',()=>{if(socket)lost()})
  addEventListener('online',()=>{if(status==='retrying'&&room)connect()})

  // How long the server takes to answer, beside the frame rate. The least of three, since an answer may have to wait for a frame.
  const ping=document.querySelector<HTMLElement>('#ping')!,waits:number[]=[]
  async function measure(){
    if(id&&document.hidden)return
    const asked=performance.now(),heard=!!id&&await fetch(server+'/health').then(({ok})=>ok,()=>false)
    if(heard)waits.unshift(performance.now()-asked)
    waits.length=heard?Math.min(3,waits.length):0
    ping.hidden=!heard||!id
    if(heard)ping.querySelector('b')!.textContent=String(Math.round(Math.min(...waits)))
  }
  setInterval(measure,2e3)

  let due=0,sent=-Infinity,last=new Uint8Array(SIZE),before=0
  function send(at:number,now:number){
    if(!id||socket?.readyState!==WebSocket.OPEN)return
    // Nothing gets through any more, though the browser has not noticed yet.
    if(socket.bufferedAmount>SIZE*RATE*5){lost();return}
    const pose=writePose({...game.me(),t:Math.round(at)}),same=(from:number,to:number)=>pose.subarray(from,to).every((byte,i)=>byte===last[from+i])
    // Under the menu the ride stands still at the speed it had. Bytes 9 to 21 are its place and 27 to 29 its speed.
    if(same(9,21))pose.fill(0,27,29)
    if(same(0,5)&&same(9,SIZE)&&now-sent<REST)return
    last=pose;sent=now
    socket.send(pose)
  }
  setInterval(()=>{
    // In a tab out of sight no frames are drawn.
    const now=performance.now()
    if(now-before>1e3)send(now,now)
    if(!id||!mine)return
    const is=world(),text=JSON.stringify(is)
    if(text!==shared){shared=text;own=undefined;say({is:'world',world:is})}
  },1e3)

  refresh()
  const asked=new URLSearchParams(location.search).get('room')
  if(isCode(asked))enter(asked)
  return {
    /** Where the others are, for the maps. */
    get places(){return company.players.values()},
    /** To be called before each frame is made: what the player's ride did in the last one goes out, and the others are put where they are by now. Says ten times a second whether anybody is there. */
    frame(dt:number,now:number){
      const turn=now>=due
      if(turn){due=Math.max(due+1e3/RATE,now-20);send(before,now)}
      before=now
      company.update(dt,now)
      return turn&&company.players.size>0
    },
  }
}
