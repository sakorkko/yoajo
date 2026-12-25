import '../ui/boards.css'
import {apply,put,t,type Key} from './i18n.js'
import {post,server} from './post.js'
import {letGo} from './saves.js'
import {cleanName,isCode} from '../../server/protocol.js'

// Moves all that is the player's to another browser, or to the game at another address: both modes' saves, best times and ghosts, drifts,
// achievements, plate and nickname. What belongs to the device stays: graphics, sound, controls and the loading guard.
const BEFORE='yoajo.replaced',MOST=5e6
type Items=Record<string,string>
const isObject=(value:unknown):value is Record<string,unknown>=>typeof value==='object'&&value!==null
const json=(text:string)=>{try{const value:unknown=JSON.parse(text);return isObject(value)?value:undefined}catch{return}}
const number=(value:unknown)=>typeof value==='number'&&Number.isFinite(value)
const words=(value:unknown)=>Array.isArray(value)&&value.every(word=>typeof word==='string')
const short=(value:string)=>value.length<2000
// Every key that moves, and what its value has to be, since the game reads its own storage without a doubt. New keys that are the player's belong here.
const KEYS:[RegExp,(value:string)=>boolean][]=[
  [/^mode$/,value=>value==='free'||value==='story'],
  [/^(story\.)?(secrets|ride|green|roof|paint(\.[\w.-]+)?)$/,short],
  [/^(story\.)?place$/,value=>{const place=json(value);return !!place&&['x','y','z','angle'].every(name=>number(place[name]))}],
  [/^(best|drift)\.[\w.-]+$/,value=>Number(value)>0&&Number.isFinite(Number(value))],
  [/^ghost\.[\w.-]+$/,value=>!!json(value)],
  [/^achievements$/,value=>{
    const all=json(value),sums=all?.sums
    return !!all&&words(all.won)&&words(all.fresh)&&isObject(sums)&&words(sums.rides)&&number(sums.km)&&number(sums.walked)
  }],
  [/^results$/,value=>{const all=json(value);return !!all&&Object.values(all).every(best=>isObject(best)&&number(best.value)&&number(best.at)&&typeof best.ride==='string'&&typeof best.pro==='boolean')}],
  [/^plate$/,value=>/^[A-ZÅÄÖ]{2,3}-\d{1,3}$/.test(value)],
  [/^nickname$/,value=>!!value&&cleanName(value)===value],
  [/^player$/,value=>/^[a-z2-9]{20}$/.test(value)],
]
const good=(items:Record<string,unknown>)=>Object.fromEntries(Object.entries(items).filter((item):item is [string,string]=>
  typeof item[1]==='string'&&item[0].startsWith('yoajo.')&&KEYS.some(([key,fits])=>key.test(item[0].slice(6))&&fits(item[1] as string))))
const own=()=>good({...localStorage})

/** All that is the player's, as text. */
export const packed=()=>JSON.stringify({yoajo:1,items:own()})
/** What is in such a text, without what does not belong there, or nothing if it is no save. */
export function unpacked(text:string):Items|undefined{
  const save=text.length<=MOST?json(text):undefined,items=save?.yoajo===1&&isObject(save.items)?good(save.items):undefined
  return items?.['yoajo.mode']?items:undefined
}
/** Puts a save in the place of the present one, which is kept to be brought back once, or else throws and leaves all as it was. */
export function replace(items:Items,undo=false){
  const old=own(),before=packed(),both=Object.keys({...old,...items})
  const lay=(items:Items)=>{
    for(const key of both)localStorage.removeItem(key)
    for(const [key,value] of Object.entries(items))localStorage.setItem(key,value)
  }
  try{lay(items);if(undo)localStorage.removeItem(BEFORE);else localStorage.setItem(BEFORE,before)}
  catch(error){lay(old);throw error}
}

/** Draws it in the panel of information. main.ts calls it once. */
export function transfers(){
  const box=document.querySelector('#move div')!
  box.innerHTML=`<p data-i18n="moveNote"></p>${server?'<button data-i18n="makeCode"></button><output hidden></output><form><input maxlength="14" autocomplete="off" autocapitalize="none" spellcheck="false" enterkeyhint="go" data-i18n-placeholder="code" data-i18n-aria="code"><button data-i18n="openCode"></button></form>':''}
    <div><button id="toFile" data-i18n="toFile"></button><button id="fromFile" data-i18n="fromFile"></button></div><input type="file" accept=".json,application/json" hidden><button id="undoMove" data-i18n="undoMove"></button><p role="status" hidden></p>`
  apply(box)
  const file=box.querySelector<HTMLInputElement>('[type=file]')!,back=box.querySelector<HTMLElement>('#undoMove')!,note=box.querySelector<HTMLElement>('[role]')!
  const say=(key:Key)=>{note.hidden=false;put(note,key)}
  function go(items:Items|undefined,undo=false){
    if(!items){say('badSave');return}
    try{replace(items,undo)}catch{say('noRoom');return}
    // The page would write its own place over the new one.
    letGo();location.reload()
  }
  back.hidden=!localStorage.getItem(BEFORE)
  back.onclick=()=>{if(confirm(t('undoMoveAsk')))go(unpacked(localStorage.getItem(BEFORE)??''),true)}
  box.querySelector<HTMLElement>('#toFile')!.onclick=()=>{
    const link=document.createElement('a'),url=URL.createObjectURL(new Blob([packed()],{type:'application/json'}))
    link.href=url;link.download=`yoajo-${new Date().toLocaleDateString('sv')}.json`;link.click()
    setTimeout(()=>URL.revokeObjectURL(url),6e4)
  }
  box.querySelector<HTMLElement>('#fromFile')!.onclick=()=>file.click()
  file.onchange=async()=>{
    const [chosen]=file.files!
    if(!chosen)return
    const items=chosen.size<=2*MOST?unpacked(await chosen.text()):undefined
    file.value=''
    if(!items||confirm(t('moveAsk')))go(items)
  }
  const form=box.querySelector('form')
  if(!form)return
  const make=box.querySelector('button')!,shown=box.querySelector('output')!,input=form.querySelector('input')!
  async function ask<T>(what:Promise<T>,none:Key){
    say('wait')
    try{const got=await what;note.hidden=true;return got}catch(status){say(status===404||status===413||status===507?none:'noServer')}
  }
  make.onclick=async()=>{
    make.disabled=true
    const got=await ask(post<{code:string}>('save',packed()),'tooLarge')
    make.disabled=false
    if(got){shown.hidden=false;shown.textContent=got.code;say('codeNote')}
  }
  // The letters are no shortcuts.
  input.onkeydown=e=>e.stopPropagation()
  form.onsubmit=async e=>{
    e.preventDefault()
    const code=input.value.toLowerCase().replace(/[\s-]/g,'')
    if(!isCode(code)){say('noCode');return}
    // The code is spent once it is asked for, so the question comes first.
    if(!confirm(t('moveAsk')))return
    const got=await ask(post<{save:string}>('open',code),'noCode')
    if(got)go(unpacked(got.save))
  }
}
