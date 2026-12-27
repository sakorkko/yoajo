import {achievements,anyFresh,fresh,onWin,seen,toWin,won} from '../missions/achievements.js'
import {put} from '../page/i18n.js'
import {mode} from '../page/saves.js'

// Draws the achievements in a panel of the menu: the new ones first, then those left to win, each with how or where. Until
// it is opened, a dot on the menu's button and the panel's says that there are new ones. main.ts calls it once.
export function listAchievements(){
  const box=document.getElementById('prizes')!,list=box.querySelector('ul')!
  const count=()=>{
    put(box.querySelector('b')!,'plain',`${achievements.filter(([id])=>won(id)).length}/${achievements.length}`)
    document.body.classList.toggle('prized',anyFresh())
  }
  onWin(count)
  count()
  document.querySelector('#dock [data-panel=prizes]')!.addEventListener('click',()=>{
    if(box.hidden)return
    const place=(id:typeof achievements[number][0])=>fresh(id)?0:won(id)?2:1
    list.replaceChildren(...[...achievements].sort(([a],[b])=>place(a)-place(b)).map(goal=>draw(document.createElement('li'),goal)))
    seen();count()
  })
}
function draw(row:HTMLElement,[id,{icon,hint,story,at,of=1}]:typeof achievements[number]){
  const mine=won(id),far=!mine&&of>1?Math.floor(at!()):0
  row.classList.add('prize');row.classList.toggle('won',mine)
  row.innerHTML=`<svg><use href="#i-${icon}"/></svg><span><b></b><small></small></span><i></i>`
  const [name,how,mark]=row.querySelectorAll<HTMLElement>('b,small,i')
  put(name,`won:${id}`);put(how,!mine&&hint||`how:${id}`,far,of)
  if(fresh(id))put(mark,'fresh')
  else if(!mine&&story&&mode==='free')put(mark,'story')
  else if(far)mark.textContent=`${far.toLocaleString('fi')}/${of.toLocaleString('fi')}`
  return row
}

const card=document.getElementById('goal')!
let from=Math.floor(Math.random()*achievements.length)
/** Shows one achievement left to win on the menu's card, the same until it is won or the card is pressed. main.ts calls it as the menu opens. */
export function showGoal(){
  const goal=toWin(from)
  card.hidden=!goal
  if(!goal)return
  from=achievements.indexOf(goal)
  draw(card.querySelector('div')!,goal)
}
card.onclick=()=>{from++;showGoal()}
