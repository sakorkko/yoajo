import {nearest} from '../rides/driving.js'
import {planRoute,type Route,type Spot} from '../map/routes.js'
import {apply,decimal,put,t,type Key} from '../page/i18n.js'
import {rides,type GarageName,type Ride} from '../rides/rides.js'
import {SHORT,type Move} from '../../server/protocol.js'

// A race that the player makes up: the start and the finish, picked on the menu's map while this form shows, and the rules. contest.ts has the form in
// its part of the menu and sends off what comes of it.

export type Own=Extract<Move,{is:'own'}>
type Kit={
  garage:readonly GarageName[]
  /** What a ride is called. */
  named(name:GarageName):string
  /** What the player rides now. */
  riding():Ride
  open(ask:Own):void
  cancel():void
  /** Draws the menu's map anew. */
  redraw():void
}
export function drafting({garage,named,riding,open,cancel,redraw}:Kit){
  const make=<K extends 'form'|'button'|'label'|'span'|'select'|'input'|'i'|'b'|'h3'>(name:K,...inside:(Node|string)[])=>{const e=document.createElement(name);e.append(...inside);return e}
  const text=(key:Key)=>{const e=make('span');put(e,key);return e}
  // The start and the finish, and which of them the next pick on the map sets.
  const spots:(Spot|undefined)[]=[undefined,undefined]
  let at=0,route:Route|undefined
  const long=make('b'),buttons=(['raceFrom','raceTo'] as const).map((key,i)=>{
    const b=make('button',make('i'),text(key),make('b'))
    b.type='button';b.className='spot';b.onclick=()=>{at=i;show()}
    return b
  })
  const given=make('select'),way=make('select'),toggle=(key:Key,on:boolean)=>{
    const input=make('input'),label=make('label',text(key),input)
    input.type='checkbox';input.checked=on;input.setAttribute('role','switch');label.className='row'
    return {input,label}
  }
  const mend=toggle('mayMend',true),back=toggle('mayReturn',false),still=toggle('worldStays',true)
  const send=make('button',text('openRace')),stop=make('button',text('cancel')),all=make('label',text('raceRide'),given),how=make('label',text('handling'),way),form=make('form',make('h3',text('ownRace'),long),...buttons,all,how,mend.label,back.label,still.label,send,stop)
  way.append(...(['ownRide','easy','pro'] as const).map((key,i)=>{const o=new Option('',['','easy','pro'][i]);put(o,key);return o}))
  form.id='draft';all.className=how.className='row';stop.type='button';stop.onclick=cancel
  const ride=()=>garage.find(name=>name===given.value)
  given.onchange=()=>{plan();redraw()}
  form.onsubmit=e=>{
    e.preventDefault()
    const [start,to]=spots
    if(start&&to)open({is:'own',x:start[0],z:start[1],rules:{to,ride:ride()??null,pro:way.value?way.value==='pro':null,mend:mend.input.checked,back:back.input.checked,still:still.input.checked}})
  }
  function plan(){
    const [start,to]=spots,name=ride()
    route=start&&to?planRoute(start,to,name?rides[name]:riding()):undefined
    show()
  }
  function show(){
    const [start,to]=spots
    buttons.forEach((b,i)=>{
      const spot=spots[i],name=b.querySelector('b')!
      b.setAttribute('aria-pressed',String(i===at))
      if(!spot){put(name,'pickOnMap');return}
      const {street,distance}=nearest(...spot),road=street.name||t('serviceRoad')
      if(distance>2)put(name,'near',road,Math.round(distance));else put(name,'plain',road)
    })
    if(route)put(long,'plain',decimal(route.long/1000,1)+' km');else put(long,'plain','')
    send.disabled=!start||!to||Math.hypot(to[0]-start[0],to[1]-start[1])<SHORT
  }
  return {
    form,
    /** Gets it ready to be shown, with the rides as they are called now. */
    ready(){
      const {value}=given
      given.replaceChildren(new Option(t('ownRide'),''),...garage.map(name=>new Option(named(name),name)))
      given.value=value
      plan();apply(form)
    },
    /** What a pick on the map says it sets, or nothing while the form is not to be seen. */
    get asks():Key|undefined{return form.checkVisibility()?at?'pickFinish':'pickStart':undefined},
    /** Puts the start or the finish there, and goes on to the other if that is missing. */
    pick(x:number,z:number){
      spots[at]=[Math.round(x),Math.round(z)]
      if(!spots[1-at])at=1-at
      plan()
    },
    get ends(){return spots},
    get route(){return route},
  }
}
