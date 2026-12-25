import {apply,put,type Key} from '../page/i18n.js'

// The menu's cards over its map: the ride, the season, the time and the weather, the way back to the road, and the
// panels that open one at a time from the row of buttons. Upright they are a sheet that is pulled up from the bottom.
// main.ts owns what each control does.

const el=<E extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as E
const {body}=document
/** Draws another of index.html's symbols in an element's icon. */
export const icon=(of:HTMLElement,name:string)=>of.querySelector('use')!.setAttribute('href','#i-'+name)

const map=el('map'),sheet=el('sheet'),cards=el('cards'),dock=el('dock')
const tabs=[...dock.querySelectorAll<HTMLElement>('[data-panel]')]
/** Opens one of the panels and closes the others; without a name it closes all. */
export function openPanel(name=''){
  for(const tab of tabs){
    const on=tab.dataset.panel===name
    tab.setAttribute('aria-expanded',String(on));el(tab.dataset.panel!).hidden=!on
  }
  if(name)el(name).scrollIntoView({block:'end',behavior:'smooth'})
}
for(const tab of tabs)tab.onclick=()=>openPanel(tab.getAttribute('aria-expanded')==='true'?'':tab.dataset.panel)

// The season and the time of day each show what is on, and a tap goes on to the next.
for(const tile of document.querySelectorAll<HTMLElement>('.next'))tile.onclick=e=>{
  if(e.target instanceof HTMLInputElement)return
  e.preventDefault()
  const all=[...tile.querySelectorAll('input')]
  all[(all.findIndex(input=>input.checked)+1)%all.length].click()
}
const weather=el<HTMLSelectElement>('weather'),alike:Partial<Record<string,string>>={'':'changing',fog:'mist',blizzard:'snow'}
/** Shows the weather that is picked in its list. */
export function showWeather(){
  const {value}=weather,tile=weather.parentElement!
  icon(tile,alike[value]??value);put(tile.querySelector('b')!,(value||'changing') as Key)
}
weather.addEventListener('change',showWeather)

const volume=el<HTMLInputElement>('volume'),level=()=>volume.style.setProperty('--at',volume.value)
volume.addEventListener('input',level)

/** Gets the cards ready for the menu to open, and returns the middle of what they leave free of the map, in shares of its sides. */
export function lay(){
  openPanel();level()
  dock.scrollIntoView({block:'end'})
  const {clientWidth:w,clientHeight:h}=map,upright=getComputedStyle(cards).display!=='contents'
  return upright?{x:.5,y:(el('where').offsetHeight+cards.offsetTop-sheet.scrollTop)/2/h}:{x:(el('ride').offsetLeft+el('ride').offsetWidth+el('sky').offsetLeft)/2/w,y:.5}
}

const picture=el('tune').querySelector('img')!,paint=el('tune').querySelector('i')!,painted=['coupe','w124','felicia','trike']
/** Shows what the player rides on its card, by its name in rides.ts and as it is called. */
export function showRide(name:string,label:string){
  document.querySelector('.name h2')!.textContent=label
  picture.hidden=!el(name)
  if(!picture.hidden)picture.src=`./rides/${name}.webp`
  paint.hidden=!painted.includes(name)
  paint.style.maskImage=paint.style.webkitMaskImage=`url(./rides/${name}-paint.webp)`
}
export const showPaint=(color:string)=>{paint.style.backgroundColor=`color-mix(in srgb,${color} 76%,white)`}

/** Names an element that shows only an icon. */
export function name(e:HTMLElement,key:Key){e.dataset.i18nAria=e.dataset.i18nTitle=key;apply(e.parentElement!)}
body.classList.toggle('touch',matchMedia('(pointer:coarse)').matches)
