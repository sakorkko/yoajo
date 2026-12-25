import {t} from '../page/i18n.js'
import type {GarageName} from './rides.js'
import {emptyStory,kept,mode} from '../page/saves.js'
import {has,type Opener} from '../secrets/secrets.js'

// Which rides are the player's, without the page or the town: models.ts asks before anything is loaded, and main.ts after it.
/** What opens each ride in the story. The Felicia is everybody's. */
const keys:Record<GarageName,Opener|undefined>={felicia:undefined,w124:'errand1',trike:'errand2',bus:'errand3',coupe:'errand4',heli:'errand5',skidoo:'errand6',lynx:'lynx',potkuri:'sled',tractor:'tractor',worksled:'worksled'}
/** The secret or errand that still keeps something shut, if any does. In free play nothing is. */
export const shut=(key?:Opener)=>mode!=='free'&&key&&!has(key)?key:undefined
/** The same for a ride. */
export const lock=(name:GarageName)=>shut(keys[name])
/** The ride the player comes with: the one they had last, if it is theirs. */
export function ownRide():GarageName{
  const saved=kept('ride') as GarageName|null
  return saved&&Object.hasOwn(keys,saved)&&!lock(saved)?saved:'felicia'
}
/** Begins the story anew, once the player has said yes. */
export function startOver(){
  if(!confirm(t('startOverAsk')))return
  emptyStory()
  location.reload()
}
