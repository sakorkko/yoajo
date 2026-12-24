import type {ErrandId} from './errands.js'
import {t} from './i18n.js'
import type {GarageName} from './rides.js'
import {forget,has,type Opener} from './secrets.js'

// Which rides are the player's, without the page or the town: models.ts asks before anything is loaded, and main.ts after it.
/** What opens each ride. The Felicia is everybody's. */
const keys:Record<GarageName,Opener|undefined>={felicia:undefined,w124:'errand1',trike:'errand2',bus:'errand3',coupe:'errand4',heli:'errand5',skidoo:'errand6',lynx:'lynx',potkuri:'sled',tractor:'tractor',worksled:'worksled'}
/** Whoever had played before the errands came keeps every ride (`all`), and the rest win theirs (`won`). It is settled once, before the first ride is saved. */
export function settle(){if(!localStorage.getItem('yoajo.rides'))localStorage.setItem('yoajo.rides',localStorage.getItem('yoajo.ride')?'all':'won')}
settle()
/** The secret or errand that still keeps a ride shut, if any does. */
export function lock(name:GarageName){
  const key=keys[name],old=key==='sled'||key==='tractor'
  return key&&!has(key)&&(old||localStorage.getItem('yoajo.rides')!=='all')?key:undefined
}
/** The ride the player comes with: the one they had last, if it is theirs. */
export function ownRide():GarageName{
  const saved=localStorage.getItem('yoajo.ride') as GarageName|null
  return saved&&Object.hasOwn(keys,saved)&&!lock(saved)?saved:'felicia'
}
/** Takes back the errands won and the rides, and nothing else. */
export function giveBack(){
  localStorage.setItem('yoajo.rides','won')
  localStorage.setItem('yoajo.ride','felicia')
  forget(...[1,2,3,4,5,6,7].map(n=>`errand${n}` as ErrandId),'lynx','worksled')
}
/** Lets the player win the rides from the beginning, once they have said yes. */
export function startOver(){
  if(!confirm(t('startOverAsk')))return
  giveBack()
  location.reload()
}
