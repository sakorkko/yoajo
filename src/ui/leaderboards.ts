import './boards.css'
import {errands} from '../missions/errandPlaces.js'
import {apply,lang,put,t,type Key} from '../page/i18n.js'
import {post} from '../page/post.js'
import {keepResults,results,scoring} from '../missions/results.js'
import type {RideName} from '../rides/rides.js'
import {winter} from '../weather/season.js'
import {has} from '../secrets/secrets.js'
import {rises,type Row} from '../../server/boards.js'
import {NAME,RIDES,cleanName,randomCode} from '../../server/protocol.js'
import {courses,nameOf} from '../missions/courses.js'
import {hillName,worth} from '../missions/climb.js'
import {hills} from '../../server/hills.js'

// The leaderboards in the panel of missions, each season's apart. Nothing is sent before the player has a nickname, the same as online, and what
// the server did not get goes with the next result, the next look at a board or the next visit.
const NICK='yoajo.nickname',KEY='yoajo.player'
const nickname=()=>cleanName(localStorage.getItem(NICK)??'')
/** The secret by which the results are this player's, drawn when the first ones are sent. */
function own(){
  const key=localStorage.getItem(KEY)??randomCode(20)
  localStorage.setItem(KEY,key)
  return key
}
let sending:Promise<void>|undefined
async function sendAll(){
  const name=nickname(),waiting=Object.entries(results()).flatMap(([board,best])=>best&&best.sent!==name?[{board,...best}]:[])
  if(!name||!waiting.length)return
  const {taken}=await post<{taken:string[]}>('results',JSON.stringify({key:own(),name,results:waiting.map(({sent,...result})=>result)}))
  // One may have been beaten meanwhile.
  const all=results()
  for(const {board,at} of waiting)if(taken.includes(board)&&all[board]?.at===at)all[board].sent=name
  keepResults(all)
}
const send=()=>sending??=sendAll().finally(()=>{sending=undefined})
const clock=(s:number)=>Math.floor(s/60)+':'+(s%60).toFixed(2).padStart(5,'0')

/** main.ts calls it once, if there is a server. `named` is what a ride is called. */
export function leaderboards(named:(ride:RideName)=>string){
  const box=document.getElementById('boards') as HTMLDetailsElement,body=box.querySelector('div')!
  body.innerHTML='<div><select data-i18n-aria="boards"></select><span class="choice"><label><input type="radio" name="boardSeason"><span data-i18n="summer"></span></label><label><input type="radio" name="boardSeason"><span data-i18n="winter"></span></label></span></div><form><input autocomplete="off" spellcheck="false" enterkeyhint="done" data-i18n-placeholder="nickname" data-i18n-aria="nickname"><button data-i18n="joinBoards"></button></form><ol></ol><p></p>'
  const pick=body.querySelector('select')!,seasons=[...body.querySelectorAll<HTMLInputElement>('[type=radio]')],list=body.querySelector('ol')!,note=body.querySelector('p')!,form=body.querySelector('form')!,input=form.querySelector('input')!
  apply(body);input.maxLength=NAME
  function choices(){
    const last=pick.value,all:[string,Key][]=[...courses.map((c):[string,Key]=>[c.slug,nameOf(c)]),...hills.map((h):[string,Key]=>[h.slug,hillName(h)]),['drift','bestDrift'],...errands.filter(({id,seconds})=>seconds&&has(id)).map(({id}):[string,Key]=>[id,id])]
    pick.replaceChildren(...all.map(([what,key])=>{
      const option=document.createElement('option')
      option.value=what;put(option,key)
      return option
    }))
    if(all.some(([what])=>what===last))pick.value=last
  }
  let turn=0
  async function show(){
    const mine=++turn,board=`${pick.value}.${seasons[1].checked?'winter':'summer'}`,late=()=>mine!==turn
    form.hidden=!!nickname();list.replaceChildren();note.hidden=false;put(note,'fetchingBoard')
    try{
      await send()
      const {rows}=await post<{rows:Row[]}>('board',JSON.stringify({board,key:localStorage.getItem(KEY)??undefined}))
      if(late())return
      note.hidden=!!rows.length;put(note,'emptyBoard')
      list.replaceChildren(...rows.map(({rank,name,ride,pro,value,at,mine})=>{
        const row=document.createElement('li'),known=RIDES.find(r=>r===ride)
        row.classList.toggle('mine',mine)
        row.innerHTML='<b></b><span><span></span><small></small></span><i></i>'
        const [place,who,how,what]=row.querySelectorAll<HTMLElement>('b,span span,small,i')
        // What another player wrote is text, never HTML.
        place.textContent=String(rank);who.textContent=name
        how.textContent=[known&&named(known)+(pro?' '+t('pro'):''),new Date(at).toLocaleDateString(lang==='fi'?'fi':'en-GB',{day:'numeric',month:'numeric',year:'2-digit'})].filter(Boolean).join(' • ')
        what.textContent=hills.some(({slug})=>slug===pick.value)?worth(value):rises(board)?value.toLocaleString('fi'):clock(value)
        return row
      }))
    }catch{if(!late())put(note,'noServer')}
  }
  box.ontoggle=()=>{if(box.open){seasons[+winter].checked=true;choices();show()}}
  pick.onchange=show
  for(const season of seasons)season.onchange=show
  // The letters are no shortcuts.
  input.onkeydown=e=>e.stopPropagation()
  form.onsubmit=e=>{
    e.preventDefault()
    const name=input.value=cleanName(input.value)
    if(name){localStorage.setItem(NICK,name);show()}
  }
  scoring.sent=()=>{send().catch(()=>{})}
  scoring.sent()
  box.hidden=false
}
