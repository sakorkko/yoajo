import './gamepad.css'
import type {Vehicle} from '../rides/driving.js'
import {dressKeys,t} from '../page/i18n.js'
import type {createMode} from '../page/mode.js'
import type {createWalker} from '../people/walking.js'

// Xbox and PlayStation pads by the browser's standard layout. A button is a key that main.ts knows already; what a stick or a
// trigger tells more finely than a key does is in `hold`. In the menu, the garage and the settings they move the browser's own focus.
// Nothing is asked of the browser before a pad is there, and the texts show its buttons while it is the one in use.

type Kit={
  mode:ReturnType<typeof createMode>
  press(code:string):void
  /** Does what a tap on a key does. */
  tap(code:string):void
  vehicle():Vehicle
  walker:ReturnType<typeof createWalker>
  turnCamera(dx:number,dy:number,sens:number):void
  /** Moves the menu's map by shares of its sides, shows `by` times as much, and says or goes to what lies in its middle. */
  map:{move(x:number,y:number,by:number):{x:number,y:number},go():void}
}
/** `forward` is for the walker; the rest is rides.ts' `Input`. */
type Hold={steer:number,forward:number,open?:number,press?:number,weight?:number}
const enum B {a,b,x,y,lb,rb,lt,rt,view,menu,ls,rs,up,down,left,right}

/** Nothing in the middle, then gently more and more. */
export const axis=(at:number)=>Math.sign(at)*Math.min(1,Math.max(0,Math.abs(at)-.12)/.83)**1.6
export const trigger=(at:number)=>Math.min(1,Math.max(0,at-.05)/.9)**1.4

/** Which keys the buttons are, by what the player is on. */
export function buttonKeys(v:Vehicle,foot:boolean):Partial<Record<B,string>>{
  const back={[B.rs]:'KeyL'}
  if(foot)return {...back,[B.a]:'Space',[B.rb]:'ShiftLeft'}
  if(v.ride.flies)return {...back,[B.a]:'Space',[B.rb]:'Space',[B.lb]:'ShiftLeft'}
  return {...back,[B.a]:'Space',[B.rb]:'ShiftLeft',[B.lb]:'ControlLeft',[B.x]:'KeyH'}
}
const taps:readonly (readonly [B,string])[]=[[B.y,'KeyF'],[B.b,'KeyC'],[B.view,'KeyR'],[B.menu,'KeyM'],[B.up,'KeyT'],[B.left,'KeyX'],[B.right,'KeyB']]

// The buttons as they are drawn in the texts: letters, or a drawing in a square of 24.
const cross='M9 3h6v6h6v6h-6v6H9v-6H3V9h6z',filled=(d:string)=>`<path d="${d}" fill="currentColor"/>`
const drawn={
  view:'<rect x="4" y="4" width="11" height="9" rx="1.5"/><path d="M9 17v3h11V10h-2"/>',menu:'<path d="M5 7h14M5 12h14M5 17h14"/>',
  up:`<path d="${cross}"/>`+filled('M9 3h6v6H9z'),down:`<path d="${cross}"/>`+filled('M9 15h6v6H9z'),left:`<path d="${cross}"/>`+filled('M3 9h6v6H3z'),right:`<path d="${cross}"/>`+filled('M15 9h6v6h-6z'),
  a:'<path d="M6 6l12 12M18 6 6 18"/>',b:'<circle cx="12" cy="12" r="7.5"/>',x:'<rect x="5.500" y="5.500" width="13" height="13"/>',y:'<path d="M12 5l8 14H4z"/>',
}
const stick=(letter:string,way='')=>`<b>${letter}</b>${way}`
const letters={xbox:{a:'A',b:'B',x:'X',y:'Y',lb:'LB',rb:'RB',lt:'LT',rt:'RT',r3:'RS'},sony:{lb:'L1',rb:'R1',lt:'L2',rt:'R2',r3:'R3'}}
const sticks:Record<string,string>={ls:stick('L'),rs:stick('R'),fore:stick('R','↑'),aft:stick('R','↓')}
function glyph(name:string,sony:boolean){
  const text=(sony?letters.sony:letters.xbox)[name as keyof typeof letters.sony]??sticks[name]
  return `<i class="${sticks[name]?'stick':name}">${text??`<svg viewBox="0 0 24 24">${drawn[name as keyof typeof drawn]}</svg>`}</i>`
}
const common={L:'r3',Weight:'rs',Mouse:'rs',F:'y',H:'x',C:'b',M:'menu',R:'view',T:'up',X:'left',B:'right',Z:'down',Q:'down',Y:'down',W:'rt',S:'lt',A:'ls',D:'ls',Space:'a',Shift:'rb',Ctrl:'lb',E:'lb'}
function names(v:Vehicle,foot:boolean):Record<string,string>{
  if(foot)return {...common,WASD:'ls',W:'ls',S:'ls'}
  if(v.ride.flies)return {...common,Space:'rb',Shift:'lb'}
  return v.loose||v.body?{...common,Shift:'fore',Ctrl:'aft',E:'aft'}:common
}
/** Puts the pad's buttons in the place of a text's keys, and leaves out what it has none for. */
export function dress(text:string,sony:boolean,v:Vehicle,foot:boolean){
  if(!text.includes('<kbd>'))return text
  const own=names(v,foot)
  // What only the sticks do ends the list of a ride's keys.
  if(!foot&&/^<kbd>(W|Space|Välilyönti)<\/kbd><span>/.test(text))text+=`${v.ride.sled&&!v.loose&&!v.body?`<kbd>Weight</kbd><span>${t('padWeight')}</span>`:''}<kbd>Mouse</kbd><span>${t('padLook')}</span>`
  return text.replace(/ • [^<]*Shift[^<]*/,'').replace(/((?:<kbd>[^<]*<\/kbd>)+)(<span>[^<]*<\/span>|[^<]*)/g,(_,keys:string,does:string)=>{
    const said=keys.replace(/<\/?kbd>/g,' ').replace(/välilyönti/i,'Space').replace('Hiiri','Mouse')
    const parts=said.split('+').map(part=>[...new Set(part.match(/[\wäö]+/gi)?.map(key=>own[key]).filter(Boolean))])
    if(!parts.flat().length)return ''
    // One presses no key gently, but a trigger.
    return `<kbd class="pad">${parts.map(part=>part.map(name=>glyph(name,sony)).join('')).join('+')}</kbd>${/^ *W *$/.test(said)?does.replace(/, (tap it|naputta)[^<]*/,''):does}`
  })
}

const el=(id:string)=>document.getElementById(id)
const screens={map:'map',garage:'garage',graphics:'graphics',photo:'photo-panel'}
const leave={garage:'done',graphics:'fromGraphics',photo:'photo-close'}
/** What can be chosen on a screen. Of a tile that goes on to the next with each tap, only the choice that is on. */
const choices=(root:HTMLElement)=>[...root.querySelectorAll<HTMLElement>('button,input,select,summary,a[href]')].filter(e=>
  !e.matches(':disabled,.next input:not(:checked)')&&(e.closest('label')??e).checkVisibility({visibilityProperty:true}))
const place=(e:HTMLElement)=>(e.closest('label')??e).getBoundingClientRect()
/** The nearest of them one way from where the focus is: straight on is nearer than aside. */
function next(from:HTMLElement,all:HTMLElement[],x:number,y:number){
  const a=place(from);let best:HTMLElement|undefined,least=Infinity
  for(const e of all){
    if(e===from)continue
    const b=place(e),way=x?x*(b.left+b.right-a.left-a.right)/2:y*(b.top+b.bottom-a.top-a.bottom)/2
    if(way<4)continue
    const gap=Math.max(0,x>0?b.left-a.right:x?a.left-b.right:y>0?b.top-a.bottom:a.top-b.bottom)
    const aside=Math.max(0,x?Math.max(b.top-a.bottom,a.top-b.bottom):Math.max(b.left-a.right,a.left-b.right))
    const far=gap+3*aside+way*.05
    if(far<least){least=far;best=e}
  }
  return best
}
const changed=(e:HTMLElement)=>{for(const type of ['input','change'])e.dispatchEvent(new Event(type,{bubbles:true}))}
function choose(e:HTMLElement){
  const tile=e.closest<HTMLElement>('.next')
  if(tile)tile.click()
  else if(e instanceof HTMLSelectElement){e.selectedIndex=(e.selectedIndex+1)%e.options.length;changed(e)}
  else e.click()
}

const saved='yoajo.rumble'
/** How hard the tyres shake the hands: the slow motor and the fast one, over 0 to 1. `gravel` is the share of the wheels on it. */
export function shaking(speed:number,skid:number,gravel:number){
  const v=Math.abs(speed),slides=Math.min(1,Math.max(0,skid-.2)/.5)*Math.min(1,v/8),rough=gravel*Math.min(1,v/18)
  return [.16*slides,.12*rough+.22*slides] as const
}

export function createGamepad({mode,press,tap,vehicle,walker,turnCamera,map}:Kit){
  let there=0,pad:Gamepad|undefined,using=false,busy=false,sony=false,hold:Hold|undefined,look=0
  let down=new Set<number>(),stale=new Set<number>(),screen:HTMLElement|undefined
  const held=new Set<string>()
  // The focus goes on by itself while a way is held.
  let way='',again=0,was:HTMLElement|undefined
  const mark=document.createElement('div')
  mark.id='aim';mark.hidden=true;el('map')!.append(mark)

  const tile=el('rumble')!,box=tile.querySelector('input')!
  box.checked=localStorage.getItem(saved)!=='false'
  box.onchange=()=>localStorage.setItem(saved,String(box.checked))

  function letGo(){for(const code of held)mode.release(code);held.clear();hold=undefined;look=0}
  function use(on:boolean){
    if(!on)letGo()
    if(using===on)return
    using=on;document.body.classList.toggle('pad',on);mark.hidden=true
    if(on)mark.innerHTML=glyph('x',sony)
    dressKeys(on?text=>dress(text,sony,vehicle(),walker.active):undefined)
  }
  function count(){
    there=navigator.getGamepads?.().filter(p=>p?.mapping==='standard').length??0
    tile.hidden=!there
    if(!there){use(false);pad=undefined;busy=false}
  }
  addEventListener('gamepadconnected',count);addEventListener('gamepaddisconnected',count);count()
  addEventListener('keydown',()=>use(false),true);addEventListener('pointerdown',()=>use(false),true)

  function read(){
    for(const p of navigator.getGamepads()){
      if(p?.mapping!=='standard')continue
      const on=p.buttons.some(b=>b.value>.3)||p.axes.some(a=>Math.abs(a)>.5)
      if(p.index===pad?.index){pad=p;if(on&&!busy&&!using)use(true);busy=on}
      else if(on&&!busy||!pad){
        pad=p;busy=on;sony=/sony|playstation|dualsense|dualshock|054c/i.test(p.id)
        use(false);if(on)use(true)
      }
    }
  }
  function drive(fresh:(b:B)=>boolean){
    const {axes:[lx,ly,rx,ry],buttons}=pad!,v=vehicle(),foot=walker.active,keys=new Set<string>(),pedal=(b:B)=>foot?0:trigger(buttons[b].value)
    const open=pedal(B.rt),brake=pedal(B.lt),lean=!foot&&v.ride.sled?axis(ry):0
    for(const [b,code] of Object.entries(buttonKeys(v,foot)))if(down.has(+b)&&!stale.has(+b))keys.add(code)
    if(open)keys.add('KeyW')
    if(brake)keys.add('KeyS')
    // The keys that throw the weight do more than that: they lift the skis and lay the sled over.
    if(lean>.5)keys.add(v.loose||v.body?'ControlLeft':'ShiftLeft')
    else if(lean<-.5&&(v.loose||v.body))keys.add('ShiftLeft')
    hold={steer:axis(lx),forward:-axis(ly),open:open||undefined,press:brake||undefined,weight:lean||undefined}
    // Whoever leans on a sled does not mean to look aside.
    look=foot||lean&&Math.abs(ry)>Math.abs(rx)?0:axis(rx)
    for(const code of held)if(!keys.has(code)){held.delete(code);mode.release(code)}
    // The game lets go of every key when one gets in or out, so ask it.
    for(const code of keys)if(!mode.held(code)){held.add(code);press(code)}
    for(const [b,code] of taps)if(fresh(b))tap(code)
    if(fresh(B.down))tap(!el('offer')!.hidden?'KeyY':el('tow')!.hidden?'KeyZ':'KeyQ')
  }
  function menu(root:HTMLElement,dt:number,fresh:(b:B)=>boolean){
    const {axes:[lx,ly,rx,ry],buttons}=pad!,all=choices(root),now=document.activeElement,on=now instanceof HTMLElement&&all.includes(now)?now:undefined
    // What had the focus may hide or be switched off by its own press, as the tiles' choices do.
    if(on)was=on;else if(was&&root.contains(was))(was.closest('.next')?.querySelector<HTMLElement>(':checked')??was).focus()
    if(fresh(B.menu)&&mode.open==='map'){tap('KeyM');return}
    if(fresh(B.b)||fresh(B.menu)){
      const panel=root.querySelector<HTMLElement>('#dock [aria-expanded=true]')
      if(mode.open==='map'){if(panel){panel.click();panel.focus()}else tap('KeyM')}
      else if(mode.open)el(leave[mode.open])?.click()
      return
    }
    const to=down.has(B.up)||ly<-.6?'up':down.has(B.down)||ly>.6?'down':down.has(B.left)||lx<-.6?'left':down.has(B.right)||lx>.6?'right':''
    const time=performance.now()
    if(to&&(to!==way||time>again)){
      again=time+(to!==way?380:120)
      const x=+(to==='right')-+(to==='left'),y=+(to==='down')-+(to==='up')
      if(on instanceof HTMLInputElement&&on.type==='range'&&x){if(x>0)on.stepUp();else on.stepDown();changed(on)}
      else (on?next(on,all,x,y):all[0])?.focus()
    }
    way=to
    if(on&&fresh(B.a)){choose(on);return}
    if(mode.open!=='map')return
    const x=axis(rx),y=axis(ry),by=trigger(buttons[B.lt].value)-trigger(buttons[B.rt].value)
    if(x||y||by){
      const middle=map.move(x*dt*.9,y*dt*.9,Math.exp(by*dt*1.8))
      mark.style.left=middle.x+'px';mark.style.top=middle.y+'px';mark.hidden=false
    }
    if(fresh(B.x)&&!mark.hidden)map.go()
  }

  let felt={vy:0,airborne:false},quiet=0
  const pulse=(strong:number,weak:number,ms:number)=>{
    quiet=performance.now()+ms*.8
    pad?.vibrationActuator?.playEffect('dual-rumble',{duration:ms,strongMagnitude:strong,weakMagnitude:weak}).catch(()=>{})
  }
  return {
    /** What the sticks and triggers say while the pad drives or walks. */
    get hold(){return using?hold:undefined},
    /** How far to the side the player looks, -1 to 1; undefined while no pad is in use. */
    get look(){return using?look:undefined},
    /** Call it once a frame, before the game reads its keys. */
    update(dt:number){
      if(!there)return
      read()
      if(!pad||!using)return
      const last=down;down=new Set(pad.buttons.flatMap((b,i)=>b.pressed||b.value>.5?[i]:[]))
      const root=el('pick')??(mode.open&&el(screens[mode.open]))??undefined
      if(root!==screen){
        // What closed one screen or opened the next is not meant for that one.
        screen=root;stale=new Set(down);mark.hidden=true;letGo()
        if(root&&!(document.activeElement!==root&&root.contains(document.activeElement)))(root.querySelector<HTMLElement>('#rides [aria-pressed=true]')??choices(root)[0])?.focus()
      }
      for(const b of stale)if(!down.has(b))stale.delete(b)
      const fresh=(b:B)=>down.has(b)&&!last.has(b)&&!stale.has(b)
      if(root)menu(root,dt,fresh);else drive(fresh)
      if(walker.active&&!root)turnCamera(axis(pad.axes[2])*2.6*dt,axis(pad.axes[3])*1.8*dt,1)
    },
    /** Shakes the pad by how the vehicle fares. `gravel` is asked only when it is needed. */
    feel(v:Vehicle,gravel:()=>number){
      const {vy,airborne}=felt;felt={vy:v.vy,airborne:v.airborne}
      if(!using||!box.checked||!pad?.vibrationActuator)return
      const lost=v.crash?.lost??0
      if(lost>1.5){pulse(Math.min(.9,lost/16),Math.min(.7,lost/10),120+Math.min(260,lost*14));return}
      if(v.down&&v.shake){pulse(.6,.3,150);return}
      if(airborne&&!v.airborne&&v.dip>.03){pulse(Math.min(.6,v.dip*4),.2,130);return}
      if(performance.now()<quiet||v.airborne)return
      if(!airborne&&Math.abs(v.vy-vy)>.45&&Math.abs(v.speed)>2){pulse(.25,.35,70);return}
      const [strong,weak]=shaking(v.speed,Math.max(v.skid,Math.abs(v.slip)),v.ride.flies||v.ride.skis?0:gravel())
      if(strong+weak>.02)pulse(strong,weak,130)
    },
  }
}
