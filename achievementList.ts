import {achievements,anyFresh,fresh,onWin,seen,won} from './achievements.js'
import {put} from './i18n.js'

// Draws the achievements in the menu's panel of errands, the new ones first. Until the list is opened, a dot on the
// menu's button and the panel's says that there are new ones. main.ts calls it once.
export function listAchievements(){
  const box=document.getElementById('prizes') as HTMLDetailsElement,list=box.querySelector('ul')!
  const count=()=>{
    put(box.querySelector('b')!,'plain',`${achievements.filter(([id])=>won(id)).length}/${achievements.length}`)
    document.body.classList.toggle('prized',anyFresh())
  }
  onWin(()=>{box.open=false;count()})
  count()
  box.ontoggle=()=>{
    if(!box.open)return
    list.replaceChildren(...[...achievements].sort(([a],[b])=>+fresh(b)-+fresh(a)).map(([id,{icon,hidden,at,of=1}])=>{
      const row=document.createElement('li'),mine=won(id),secret=hidden&&!mine,far=!mine&&of>1?Math.floor(at!()):0
      row.classList.toggle('won',mine)
      row.innerHTML=`<svg><use href="#i-${secret?'unknown':icon}"/></svg><span><b></b><small></small></span><i></i>`
      const [name,how,mark]=row.querySelectorAll<HTMLElement>('b,small,i')
      if(secret){name.textContent='???';how.remove()}else{put(name,`won:${id}`);put(how,`how:${id}`)}
      if(fresh(id))put(mark,'fresh')
      else if(far)mark.textContent=`${far.toLocaleString('fi')}/${of.toLocaleString('fi')}`
      return row
    }))
    seen();count()
  }
}
