import type {Vehicle} from '../rides/driving.js'
import type {createMode} from '../page/mode.js'
import type {createWalker} from '../people/walking.js'
import type {Key} from '../page/i18n.js'
import {shotgun} from '../online/shotgun.js'

// The screen as the control. A thumb may land anywhere below the view: on the left it steers, on the right it drives,
// and where it landed is its middle. A mark with small icons lies where each thumb rests until the player has used them.

/** How far a thumb slides from its middle to full lock, and to what lies up, down and aside; `BACK` is where it lets go of that. */
const LOCK=64,FAR=40,BACK=28
const ways=['on','up','down','aside'] as const
type Way=typeof ways[number]
/** What a thumb does on each way, by icon and key. `on` is for as long as it is down and not braking. */
type Jobs=Partial<Record<Way,readonly [icon:string,code:string]>>
type Thumb={x:number,y:number,dx:number,dy:number,up:boolean,down:boolean,aside:boolean,lastX:number,lastY:number,since:number,still:boolean,room:number}
type Kit={
  mode:ReturnType<typeof createMode>
  press(code:string):void
  vehicle():Vehicle
  walker:ReturnType<typeof createWalker>
  turnCamera(dx:number,dy:number,sens:number):void
}
const clamp=(n:number,most:number)=>Math.max(-most,Math.min(most,n))
/** Nothing for the first few pixels, then gently more and more. */
const curve=(slid:number)=>Math.sign(slid)*Math.min(1,Math.max(0,Math.abs(slid)-5)/(LOCK-5))**1.55
const icons:Partial<Record<Key,string>>={nos:'nitro',lift:'wheelie',bucket:'bucket',run:'run',hb:'hand',brake:'hand'}

export function createThumbs({mode,press,vehicle,walker,turnCamera}:Kit){
  const pad=document.createElement('div')
  pad.id='thumbs'
  const marks=['steer','drive'].map(kind=>{
    const mark=document.createElement('div')
    mark.className='thumb '+kind
    mark.innerHTML='<i></i><b></b>'+ways.map(way=>`<svg class="${way}"><use/></svg>`).join('')
    pad.append(mark)
    return mark
  })
  document.getElementById('hud')!.before(pad)
  const known=new Set(localStorage.getItem('yoajo.thumbs')?.split(','))
  function learn(icon:string){
    if(known.has(icon))return
    known.add(icon);localStorage.setItem('yoajo.thumbs',[...known].join())
  }
  // Which finger is each thumb: 0 steers and 1 drives. A second one on the same half is only counted.
  const lead:(number|undefined)[]=[undefined,undefined],fingers=new Map<number,{side:number,thumb:Thumb}>(),held=new Set<string>()
  const thumb=(side:number)=>lead[side]===undefined?undefined:fingers.get(lead[side])?.thumb
  const second=(side:number)=>[...fingers.values()].filter(f=>f.side===side).length>1

  function jobs():[Jobs,Jobs]{
    const v=vehicle(),{words,flies,gears}=v.ride
    if(shotgun.driver)return [{},{}]
    if(walker.active)return [{up:['up','KeyW'],down:['down','KeyS']},{on:['jump','']}]
    if(flies)return [{up:['gas','KeyW'],down:['brake','KeyS']},{up:['up','Space'],down:['down','ShiftLeft']}]
    return [{up:['horn','KeyH'],down:v.loose||v.body?['aft','ControlLeft']:v.pro&&gears?['clutch','ControlLeft']:undefined},
      {on:['gas','KeyW'],up:[v.loose||v.body?'fore':icons[words.shift]??'up','ShiftLeft'],down:['brake','KeyS'],aside:[icons[words.hand]??'hand','Space']}]
  }
  let jump=0,steer:number|undefined
  function sync(){
    const all=jobs(),keys=new Set<string>(),left=thumb(0),steering=left&&curve(left.dx)
    steer=steering
    if(steering&&Math.abs(steering)>.3)learn('steer')
    all.forEach((job,side)=>{
      const t=thumb(side),mark=marks[side]
      const does=(way:Way)=>!!t&&(way==='on'?!t.down:t[way]||way==='up'&&!walker.active&&second(side))
      mark.classList.toggle('on',!!t)
      if(t){
        mark.style.setProperty('--x',t.x+'px');mark.style.setProperty('--y',t.y+'px')
        mark.style.setProperty('--turn',(steering??0).toFixed(3))
      }else mark.removeAttribute('style')
      let fresh=!side&&!known.has('steer')
      ways.forEach((way,n)=>{
        const drawn=mark.children[n+2],[icon,code]=job[way]??[],now=!!code&&does(way)
        if(now){keys.add(code);learn(icon!)}
        drawn.classList.toggle('now',now);drawn.classList.toggle('known',!icon||known.has(icon))
        if(icon&&!known.has(icon))fresh=true
        if(icon)drawn.firstElementChild!.setAttribute('href','#i-'+icon)
        drawn.toggleAttribute('hidden',!icon)
      })
      mark.classList.toggle('fresh',fresh)
    })
    if(walker.active){
      if(left&&left.dy<-52)keys.add('ShiftLeft')
      if(second(1)||performance.now()<jump){keys.add('Space');learn('jump')}
    }
    for(const code of held)if(!keys.has(code)){held.delete(code);mode.release(code)}
    // The game lets go of every key when one gets in or out, so ask it.
    for(const code of keys)if(!mode.held(code)){held.add(code);press(code)}
  }
  pad.onpointerdown=e=>{
    if(mode.open)return
    e.preventDefault();pad.setPointerCapture(e.pointerId)
    const {clientX:x,clientY:y}=e,side=+(x>innerWidth/2)
    fingers.set(e.pointerId,{side,thumb:{x,y,dx:0,dy:0,up:false,down:false,aside:false,lastX:x,lastY:y,since:performance.now(),still:true,room:Math.max(12,innerHeight-12-y)}})
    lead[side]??=e.pointerId
    sync()
  }
  pad.onpointermove=e=>{
    const finger=fingers.get(e.pointerId)
    if(!finger||lead[finger.side]!==e.pointerId)return
    const t=finger.thumb,stepX=e.clientX-t.lastX,stepY=e.clientY-t.lastY
    t.lastX=e.clientX;t.lastY=e.clientY
    // The middle follows a thumb that slides past the end, so that the way back is never longer than the way there.
    t.dx=clamp(e.clientX-t.x,LOCK+8);t.dy=clamp(e.clientY-t.y,LOCK+8)
    t.x=e.clientX-t.dx;t.y=e.clientY-t.dy
    if(Math.hypot(t.dx,t.dy)>10)t.still=false
    const past=(on:boolean,slid:number,far=FAR)=>slid>(on?far*BACK/FAR:far)
    // While it steers, only a slide that is clearly up or down counts. A thumb that rests low has less room to brake.
    const steep=finger.side||Math.abs(t.dy)>Math.abs(t.dx)*1.2
    t.up=!!steep&&past(t.up,-t.dy);t.down=!!steep&&past(t.down,t.dy,Math.min(FAR,t.room*.7));t.aside=past(t.aside,Math.abs(t.dx))
    if(walker.active&&finger.side)turnCamera(stepX,stepY,.006)
    sync()
  }
  pad.onlostpointercapture=e=>{
    const finger=fingers.get(e.pointerId)
    if(!finger)return
    const {side,thumb:t}=finger
    fingers.delete(e.pointerId)
    if(lead[side]===e.pointerId){
      lead[side]=[...fingers].find(([,f])=>f.side===side)?.[0]
      if(walker.active&&side&&t.still&&performance.now()-t.since<260)jump=performance.now()+120
    }
    sync()
  }
  return {
    /** How far the left thumb steers, -1 to 1; undefined while it is up. */
    get steer(){return steer},
    /** Call it once a frame. */
    update(){
      pad.hidden=!!mode.open
      if(mode.open&&fingers.size){fingers.clear();lead.fill(undefined)}
      sync()
    },
  }
}
