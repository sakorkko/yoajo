import './online.css'
import {pickWeather,pickedWeather,weatherNow} from '../weather/atmosphere.js'
import {contests,type Field} from './contest.js'
import type {Blow} from '../rides/damage.js'
import {cycle,cycling,setTime,time} from '../weather/daytime.js'
import {apply,put,t,type Key} from '../page/i18n.js'
import {others,tint,type Player,type Stage} from './others.js'
import {ownPlate} from '../rides/plate.js'
import {CLOSED,NAME,RATE,SIZE,TALK,TIMES,VERSION,cleanName,cleanTalk,isCode,randomCode,readNews,readPose,writePose,type Ask,type Hurt,type News,type Pose,type RIDES,type World} from '../../server/protocol.js'
import type {RideName} from '../rides/rides.js'
import {SEASONS,season,setThick,thick,type Season} from '../weather/season.js'
import {shotgun} from './shotgun.js'
import {makeRoom} from './spots.js'
import {retune,tuned} from '../ui/tuning.js'
import {openPanel,showWeather} from '../ui/ui.js'
import {canEnterCar,canExitCar,type Walker} from '../people/walking.js'

// Playing online: everybody who is there drives in the same world. One is offline until one goes in under a name. This has the connection to the
// server, the list of players and the chat. main.ts loads it only if there is a server and it answers. The game goes on whatever the net does.

type Same<A,B>=[A] extends [B]?[B] extends [A]?true:never:never
const everyRide:Same<RideName,typeof RIDES[number]>=true
void everyRide

type Game=Stage&Field&{
  /** The player's own ride as it is in the picture now. */
  me():Omit<Pose,'t'>
  /** The blows that ride has had since it was whole. */
  blows():readonly Blow[]
  /** Whether nothing lies over the game. */
  playing():boolean
  setSeason(to:Season):void
  /** Draws the maps anew for another time of day. */
  repicture():void
  film(seconds:number):void
  /** Seats the player beside this one, and takes them back to their own ride. */
  climbIn(driver:Player):void
  goBack():void
}
const words:Partial<Record<number,Key>>={[CLOSED.reload]:'oldPage',[CLOSED.full]:'gameFull',[CLOSED.misused]:'shutOut',[CLOSED.replaced]:'shutOut'}
const writeBlow=({at,push,lost,tall,pole}:Blow):Hurt=>[...[...at,...push,Math.min(99,lost),Math.min(99,tall)].map(n=>Math.round(n*100)),+pole]
const readBlow=([x,y,z,px,pz,lost,tall,pole]:Hurt):Blow=>({at:[x/100,y/100,z/100],push:[px/100,pz/100],lost:lost/100,tall:tall/100,pole:pole>0})
/** Milliseconds between the poses of a ride that stands, which only say that somebody is there. */
const REST=5e3
/** Milliseconds after coming in when one looks whether somebody stands in the same place. */
const arrivals=[400,1400,2600]
/** Lines of the chat that the menu keeps. */
const KEPT=60
function make<K extends 'div'|'button'|'input'|'ul'|'li'|'p'|'b'|'span'|'form'>(name:K,own:Partial<HTMLElementTagNameMap[K]>={}){
  const element=document.createElement(name)
  Object.assign(element,own)
  return element
}
/** A field for one line of text, which `done` gets when it is sent. */
function field(name:Key,maxLength:number,done:(text:string)=>void){
  const form=make('form'),input=make('input',{maxLength,autocomplete:'off',spellcheck:false,enterKeyHint:'send'})
  input.dataset.i18nAria=input.dataset.i18nPlaceholder=name
  form.append(input);apply(form)
  form.onsubmit=e=>{e.preventDefault();done(input.value)}
  // Its letters are no shortcuts, nor is a key that was held down for the car. Letting go of that one goes through to the car.
  input.onkeydown=e=>{e.stopPropagation();if(e.repeat&&e.key.length===1)e.preventDefault()}
  return {form,input}
}

export function online(server:string,game:Game){
  const company=others(game),contest=contests({...game,company,say:ask=>say(ask),id:()=>id,tell:()=>tell(),freeze:on=>freeze(on)})
  // `key` is there while one is online, or trying to be.
  let key:string|undefined,socket:WebSocket|undefined,id=0,name='',tries=0,again=0,seen='',told:readonly Blow[]=[],tally=0,shared:Partial<World>={},status:Key|undefined,asking=false

  const box=document.querySelector('#company')!,tab=document.querySelector<HTMLElement>('#toCompany')!,start=make('button',{id:'together',innerHTML:'<svg><use href="#i-people"/></svg><span></span>'}),leaves=make('button',{id:'leave'}),list=make('ul',{id:'players'}),log=make('ul',{id:'talk'}),note=make('p')
  const login=field('nickname',NAME,text=>{
    login.input.value=text=cleanName(text)
    if(!text)return
    localStorage.setItem('yoajo.nickname',text)
    enter(randomCode())
  }),join=make('button'),talk=field('sayIt',TALK,text=>{speak(text);talk.input.value=''})
  login.input.value=localStorage.getItem('yoajo.nickname')??''
  login.form.append(join)
  put(start.querySelector('span')!,'together');put(join,'goOnline');put(leaves,'leaveOnline')
  document.querySelector('#go')!.prepend(start)
  box.append(login.form,note,list,contest.box,log,talk.form,leaves)
  start.onclick=()=>{asking=true;refresh();openPanel('company');login.input.focus()}
  function refresh(){
    start.hidden=!!key||asking;login.form.hidden=!!key||!asking
    // Offline the large button is the way in, and the panel has nothing to show.
    leaves.hidden=!key;tab.hidden=!key&&!asking&&!status;box.classList.toggle('idle',tab.hidden)
    list.hidden=log.hidden=talk.form.hidden=!id
    note.hidden=!status
    if(status)put(note,status)
    const rows=[...company.players.values()]
    seen=seats()
    list.replaceChildren(...[...id?[{id,name:t('you',name)}]:[],...rows].map(p=>{
      const row=make('li'),driver=lifts.get(p.id),whose=driver&&(driver===id?name:company.players.get(driver)?.name)
      row.append(make('span',{textContent:whose?`${p.name} → ${whose}`:p.name}))
      row.style.setProperty('--tint',tint(p.id))
      const mine='takes' in p&&lifts.get(id)===p.id
      if('takes' in p&&(mine||open(p))){
        const button=make('button',{onclick:()=>mine?game.goBack():say({is:'ride',with:p.id})})
        put(button,mine?'backToOwn':'in');row.append(button)
      }
      return row
    }))
    contest.refresh()
    tab.querySelector('b')!.textContent=id?String(rows.length+1):''
  }

  // Who is whose passenger, by their ids, as the server says.
  const lifts=new Map<number,number>()
  function seat(who:number,driver:number){
    if(driver)lifts.set(who,driver);else lifts.delete(who)
    company.seat(lifts)
    const p=company.players.get(driver)
    if(who===id&&p&&p!==shotgun.driver)game.climbIn(p)
  }
  /** Whether this player has a seat for one's own. */
  const open=(p:Player)=>p.takes&&!!p.body&&!p.full&&!lifts.has(p.id)&&![...lifts.values()].includes(id)
  const seats=()=>[...company.players.values()].map(p=>+open(p)).join()

  // The chat, in the menu with all that was said and over the game with the latest lines, which fade.
  const said=make('ul'),reply=field('sayIt',TALK,text=>{speak(text);reply.input.blur()}),over=make('div',{id:'chat'})
  reply.form.hidden=true
  over.append(said,reply.form);document.querySelector('#hud')!.append(over)
  reply.input.addEventListener('keydown',e=>{if(e.code==='Escape')reply.input.blur()})
  reply.input.onblur=()=>{reply.input.value='';reply.form.hidden=true}
  addEventListener('keydown',e=>{
    if(e.code!=='Enter'||e.repeat||!id||!game.playing())return
    e.preventDefault();reply.form.hidden=false;reply.input.focus()
  })
  function speak(text:string){text=cleanTalk(text);if(text)say({is:'chat',text})}
  /** Adds what the player `by` said, or without `text` that they came or left. */
  function line(by:number,who:string,text?:string,left=false){
    const row=()=>{
      const li=make('li')
      if(text===undefined){li.className='notice';li.textContent=t(left?'leftGame':'joinedGame',who)}
      else{const b=make('b',{textContent:who});b.style.color=tint(by);li.append(b,' '+text)}
      return li
    }
    const fades=row()
    fades.onanimationend=()=>fades.remove()
    said.append(fades);while(said.children.length>6)said.firstChild!.remove()
    log.append(row());while(log.children.length>KEPT)log.firstChild!.remove()
    log.scrollTop=log.scrollHeight
  }

  const world=():World=>({season,deep:thick>1,time,weather:weatherNow(),tune:tuned()})
  // What the player had before, with no weather or time if that changes by itself.
  type Own=Omit<World,'weather'|'time'>&{weather:World['weather']|null,time:World['time']|null}
  let own:Partial<Own>|undefined
  const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b)
  /** Makes the world so in the parts that are named. */
  function setWorld(to:Partial<Own>){
    // The others' world is not what the player chose for their own drives.
    const kept=['season','time','cycle','weather','snow'].map(name=>['yoajo.'+name,localStorage.getItem('yoajo.'+name)] as const)
    if(to.tune)retune(to.tune)
    if(Object.keys(to).some(part=>part!=='tune'))game.film(4)
    if(to.season&&to.season!==season)game.setSeason(to.season)
    if(to.deep!==undefined&&to.deep!==thick>1)setThick(to.deep)
    if(to.time===null)cycle()
    else if(to.time&&(cycling||to.time!==time)){setTime(to.time);game.repicture()}
    if(to.weather!==undefined&&to.weather!==pickedWeather())pickWeather(to.weather)
    for(const [name,value] of kept)if(value===null)localStorage.removeItem(name);else localStorage.setItem(name,value)
    const tick=(id:string,at:number)=>{document.querySelectorAll<HTMLInputElement>(`#${id} input`)[at].checked=true}
    tick('season',SEASONS.indexOf(season));tick('daytime',cycling?TIMES.length:TIMES.indexOf(time))
    document.querySelector<HTMLInputElement>('#moreSnow input')!.checked=thick>1
    document.querySelector<HTMLSelectElement>('#weather')!.value=pickedWeather()??''
    showWeather()
  }

  // What went on changing by itself before a race that keeps the world still.
  let loose:Partial<Own>|undefined
  function freeze(on:boolean){
    if(on===!!loose)return
    const was=loose
    loose=on?{...!pickedWeather()&&{weather:null},...cycling&&{time:null}}:undefined
    setWorld(was??{weather:weatherNow(),time})
  }

  const say=(ask:Ask)=>{if(socket?.readyState===WebSocket.OPEN)socket.send(JSON.stringify(ask))}
  const hello=()=>say({is:'hello',name,plate:ownPlate,key:key!,world:world()})
  /** What the player has changed since the others were told. */
  function changes():Partial<World>{const is=world();return Object.fromEntries(Object.entries(is).filter(([part,value])=>!same(value,shared[part as keyof World])))}
  /** Takes over what came from the server, but for what the player has changed meanwhile, which goes out next and comes last. */
  function share(parts:Partial<World>,mine:Partial<World>={}){
    const is=world(),news=Object.fromEntries(Object.entries(parts).filter(([part,value])=>!(part in mine)&&!same(value,is[part as keyof World])))
    if(Object.keys(news).length)setWorld(news)
    shared={...world(),...Object.fromEntries(Object.keys(mine).map(part=>[part,{...shared,...parts}[part as keyof World]]))}
  }
  function hear(news:News){
    if(news.is==='world'){share(news.world,changes());return}
    if(news.is==='hurt'){company.hurt(news.id,news.blows.map(readBlow),performance.now());return}
    if(news.is==='clock'){contest.timed(news.t,news.now);return}
    if(news.is==='contest'){contest.hear(news.contest,news.now);return}
    if(news.is==='chat'){
      const who=news.id===id?name:company.players.get(news.id)?.name
      if(who)line(news.id,who,news.text)
      return
    }
    if(news.is==='ride')seat(news.id,news.with)
    else if(news.is==='leave'){
      const who=company.players.get(news.id)?.name
      company.leave(news.id);lifts.delete(news.id)
      for(const [who,driver] of lifts)if(driver===news.id)lifts.delete(who)
      company.seat(lifts)
      if(who)line(news.id,who,undefined,true)
    }else if(news.is==='join'){company.join(news);line(news.id,news.name)}
    else{
      id=news.id;tries=0;status=undefined
      own??={...world(),weather:pickedWeather(),time:cycling?null:time}
      // Where others are already, nothing goes on changing by itself here.
      if(news.players.length)setWorld(news.world)
      share(news.world)
      news.players.forEach(company.join);for(const p of news.players)if(p.with)seat(p.id,p.with)
      contest.prepare()
      for(const ms of arrivals)setTimeout(settle,ms,news.players.map(p=>p.id))
    }
    refresh()
  }
  /** Whoever comes in where one stands who was there `before` gives way, unless they are already driving. Asked a few times, since that one may have just come too. */
  function settle(before:number[]){const v=game.vehicle();if(id&&Math.abs(v.speed)<1&&!contest.racing)makeRoom(v,places().filter(p=>before.includes(p.id)))}
  const places=()=>[...company.players.entries()].flatMap(([id,p])=>p.placed&&p.ride?[{id,pos:p.pos,angle:p.angle,ride:p.ride,name:p.title,color:contest.color(id)??p.color}]:[])
  // Lets go of the connection without waiting for the other end, which may be out of reach.
  function hangUp(){
    if(socket){socket.onopen=socket.onmessage=socket.onclose=null;socket.close()}
    if(id)contest.gone()
    told=[];tally=0
    socket=undefined;id=0;lifts.clear()
    for(const id of [...company.players.keys()])company.leave(id)
  }
  function connect(){
    clearTimeout(again)
    hangUp()
    const line=socket=new WebSocket(`${server.replace(/^http/,'ws')}/?v=${VERSION}`)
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
    if(final){key=undefined;sessionStorage.removeItem('yoajo.online')}
    // Waits longer each time, and not as long as the others, who may have lost it at the same moment.
    if(!final)again=window.setTimeout(connect,Math.min(30,2**tries++)*(750+500*Math.random()))
    refresh()
  }
  function enter(as:string){
    key=as;name=login.input.value;asking=false
    // Loading the page anew keeps one online, in the same seat.
    sessionStorage.setItem('yoajo.online',key)
    status='connecting';tries=0
    connect();refresh()
  }
  leaves.onclick=()=>{
    contest.quit()
    clearTimeout(again);hangUp();key=status=undefined;sessionStorage.removeItem('yoajo.online')
    log.replaceChildren();said.replaceChildren()
    if(own)setWorld(own)
    own=undefined
    refresh()
  }
  addEventListener('offline',()=>{if(socket)lost()})
  addEventListener('online',()=>{if(status==='retrying')connect()})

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

  /** Tells the others what the player has changed of the world. */
  function tell(){
    const mine=changes(),parts=Object.keys(mine) as (keyof World)[]
    if(!parts.length)return
    shared={...shared,...mine}
    // What they choose for all is their own choice too.
    for(const part of parts)delete own?.[part]
    say({is:'world',world:mine})
  }
  let due=0,sent=-Infinity,last=new Uint8Array(SIZE),before=0,reported=0
  /** Tells the others what the player's car has been through, once more after each blow or repair. */
  function report(now:number){
    const blows=game.blows()
    if(!id||now-reported<300||blows===told&&blows.length===tally||!blows.length&&!tally)return
    told=blows;tally=blows.length;reported=now
    say({is:'hurt',blows:blows.map(writeBlow)})
  }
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
    if(!id)return
    if(seats()!==seen)refresh()
    tell()
  },1e3)

  refresh()
  const kept=sessionStorage.getItem('yoajo.online')
  if(isCode(kept)&&login.input.value)enter(kept)
  return {
    /** Whether one is online, or trying to be. */
    get on(){return !!key},
    /** Where the others are, for the maps. */
    get places(){return places()},
    contest,
    /** Whether somebody rides along with the player. */
    get full(){return [...lifts.values()].includes(id)},
    /** Who would take the walker along from where they stand. */
    near:(w:Walker)=>[...company.players.values()].find(p=>open(p)&&p.ride&&p.body&&canExitCar(p.body.v)&&!p.body.v.airborne&&canEnterCar(w,{pos:p.pos,angle:p.angle,ride:p.ride})),
    /** Asks for the seat beside the player of this id, or with 0 says that one has got out. */
    ride(driver:number){say({is:'ride',with:driver})},
    /** To be called before each frame is made: what the player's ride did in the last one goes out, and the others are put where they are by now. Says ten times a second whether anybody is there. */
    frame(dt:number,now:number){
      const turn=now>=due
      if(turn){due=Math.max(due+1e3/RATE,now-20);send(before,now);report(now)}
      before=now
      company.update(dt,now)
      return turn&&company.players.size>0
    },
  }
}
