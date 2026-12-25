import type {Key} from '../page/i18n.js'
import {createGovernor,type Frame,type Rung} from './governor.js'
import {deaths,forgive} from '../page/guard.js'
import {phone,tablet} from '../page/phone.js'

// The graphics settings, without the page. A setting is one entry in `settings`: its choices with their names, what each
// preset picks, and `apply` if something has to be told when it changes. All else reads `graphics.<setting>` when it needs
// it, from the start of loading on. The screen (graphicsScreen.ts) lists every entry by itself.

/** What a setting can act on. main.ts states it once all of it is built. */
export type Game={plants:{grow(far:boolean):void,group:{visible:boolean}}}
export const presets=['potato','low','medium','high'] as const
export type Preset=typeof presets[number]
/** `weight` says how much of a frame the setting takes at its most, as measured, or saves. */
type Setting<C extends string>=Record<Preset,NoInfer<C>>&{name:Key,weight:Key,choices:Record<C,Key>,apply?(game:Game,choice:NoInfer<C>):void}
const setting=<C extends string>(s:Setting<C>)=>s

export const settings={
  // The names are FSR's own; `scale` below has the numbers. The potato is for the weakest machines: picture.ts enlarges it into even squares, which costs less than FSR.
  fsr:setting({name:'fsr',weight:'relief',choices:{off:'off',ultra:'ultra',quality:'quality',balanced:'balanced',performance:'performance',potato:'potato'},potato:'potato',low:'quality',medium:'ultra',high:'off'}),
  // One size of map for all, since a smaller one saves next to nothing and changing it breaks three.js's bindings.
  shadows:setting({name:'shadows',weight:'moderate',choices:{off:'off',on:'on'},potato:'off',low:'off',medium:'on',high:'on'}),
  // The shade where things meet: `contact` in look.ts.
  contacts:setting({name:'contacts',weight:'moderate',choices:{off:'off',on:'on'},potato:'off',low:'off',medium:'on',high:'on'}),
  // mirror.ts says what the two kinds are.
  mirrors:setting({name:'mirrors',weight:'moderate',choices:{off:'off',ssr:'normal',both:'finest'},potato:'off',low:'off',medium:'ssr',high:'ssr'}),
  plants:setting({
    name:'plants',weight:'moderate',choices:{off:'off',near:'nearby',full:'all'},potato:'off',low:'off',medium:'near',high:'full',
    apply({plants},choice){plants.group.visible=choice!=='off';plants.grow(choice==='full')},
  }),
  // How far off trees are drawn from their shapes, and how finely: `RANGE` in nature.ts.
  trees:setting({name:'trees',weight:'moderate',choices:{simple:'simple',normal:'normal',finest:'finest'},potato:'simple',low:'simple',medium:'normal',high:'finest'}),
  view:setting({name:'sight',weight:'moderate',choices:{near:'nearby',short:'short',full:'long'},potato:'near',low:'short',medium:'full',high:'full'}),
  glow:setting({name:'glow',weight:'slight',choices:{off:'off',on:'on'},potato:'off',low:'off',medium:'on',high:'on'}),
  weather:setting({name:'weatherFx',weight:'slight',choices:{light:'few',full:'all'},potato:'light',low:'light',medium:'full',high:'full'}),
}
/** Goes from one value towards another by so much at most. What a setting changes comes and goes a little every frame like this, since the game may change it as one drives. */
export const toward=(from:number,to:number,by:number)=>from+Math.max(-by,Math.min(by,to-from))
export type SettingName=keyof typeof settings
export const names=Object.keys(settings) as SettingName[]
type Choices={[N in SettingName]:keyof (typeof settings)[N]['choices']}

/** The picture styles, in the order they are shown. look.ts says what each one does; no preset changes the player's. */
export const styles={natural:'styleNatural',own:'styleOwn',cinema:'styleCinema',film:'styleFilm',noir:'styleNoir',camcorder:'styleCamcorder',all:'styleAll'} satisfies Record<string,Key>
export type Style=keyof typeof styles
const isStyle=(name:string|null):name is Style=>name!==null&&name in styles
const saved=localStorage.getItem('yoajo.style')
/** The picture style, whether bars make the picture as wide as a cinema's, and whether what is far or right in front of the lens is out of focus. */
export const look={style:isStyle(saved)?saved:'natural' as Style,bars:localStorage.getItem('yoajo.bars')==='true',focus:localStorage.getItem('yoajo.focus')==='true'}
export function chooseStyle(name:string){if(isStyle(name))localStorage.setItem('yoajo.style',look.style=name)}
export function chooseBars(on:boolean){look.bars=on;localStorage.setItem('yoajo.bars',String(on))}
export function chooseFocus(on:boolean){look.focus=on;localStorage.setItem('yoajo.focus',String(on))}

const KEY='yoajo.graphics',FOUND='yoajo.graphics.taken',TARGET='yoajo.target',OLD='yoajo.perf'
const choicesOf=(preset:Preset)=>Object.fromEntries(names.map(name=>[name,settings[name][preset]])) as Choices
/** The choice of every setting now. */
export const graphics=choicesOf('high')
/** The preset that the choices make up, or none once the player has changed one. */
export const preset=()=>presets.find(p=>names.every(name=>graphics[name]===settings[name][p]))
/** How many metres one sees. */
export const sight=()=>({near:210,short:280,full:430})[graphics.view]
const SCALES={off:1,ultra:.77,quality:.67,balanced:.59,performance:.5,potato:0}
/** How many of the canvas's pixels the side of one square of the potato's picture takes. A whole number keeps them alike, and some 280 rows of them show the road on any screen. */
export const square=()=>Math.max(2,Math.round(innerHeight*Math.min(1.5,devicePixelRatio)/280))
const holds=(name:SettingName,choice:unknown)=>typeof choice==='string'&&choice in settings[name].choices

// What the automatic quality gives up, the least missed first, with the shares of a frame that each saves on the processor and the graphics card.
// It either draws the picture smaller, for FSR to enlarge, or picks another choice for some setting.
type Step=Rung&({size:number}|{put:Partial<Choices>})
const smaller=(...sizes:number[])=>sizes.map((size):Step=>{
  // A quarter of the card's time does not depend on the size.
  const spent=(size:number)=>.24+.76*size*size,last=[1,...SIZES].findLast(s=>s>size)!
  return {name:'size '+size,size,cpu:0,gpu:1-spent(size)/spent(last)}
}),pick=<N extends SettingName>(name:N,choice:Choices[N],cpu:number,gpu:number):Step=>({name:name+' '+String(choice),put:{[name]:choice} as Partial<Choices>,cpu,gpu})
const SIZES=[.92,.85,.77,.71,.65,.6,.55,.5,.42,.36]
const LADDER=[
  pick('contacts','off',0,.2),...smaller(.92,.85,.77),pick('glow','off',.06,.02),pick('trees','normal',.02,.07),...smaller(.71,.65),
  pick('mirrors','off',0,.12),...smaller(.6,.55,.5),pick('view','short',.05,.02),pick('trees','simple',.03,.08),
  pick('shadows','off',.12,.04),pick('weather','light',.02,.07),...smaller(.42,.36),pick('view','near',.08,.02),pick('plants','near',.02,.05),pick('plants','off',.09,.05),
  // Squares are for whoever misses even the lowest target without. A phone that gets hot misses it now and then.
  {...pick('fsr','potato',0,.3),over:phone?25:18},
]
/** Whether the game picks the settings. */
export let automatic=false
/** How many frames a second it aims at. */
export const targets:readonly (60|120)[]=phone?[60]:[60,120]
export let target:typeof targets[number]=60
const AUTO='auto',FIRST=phone?'low':'high'
// The most that the game picks by itself. A phone has no room for shadows, reflections or land farther off, a small one neither for a larger picture, and starts from the low preset instead of the most.
const MOST=phone?{...choicesOf('low'),fsr:'ultra',trees:'normal',glow:'on',weather:'full',...tablet&&{fsr:'off',contacts:'on',plants:'near'}} as Choices:choicesOf(FIRST)
const START=phone?LADDER.filter(step=>'size' in step?step.size>=SCALES[settings.fsr.low]-.03:!step.over).map(step=>step.name):[]
// What the game starts from and never goes above, and what it has given up of that.
let full=MOST,taken=new Set<string>(),watch=(_:Frame)=>false,size=1
const rank=(name:SettingName,choice:string)=>Object.keys(settings[name].choices).indexOf(choice)
function govern(from:Choices,known:Iterable<string>){
  full=from
  const steps=LADDER.filter(step=>'size' in step?step.size<SCALES[from.fsr]&&step.size*Math.min(1.5,devicePixelRatio)>=.5:step.over||names.some(name=>step.put[name]&&rank(name,step.put[name])<rank(name,from[name])))
  taken=new Set([...known].filter(name=>steps.some(step=>step.name===name)))
  // A phone that is kept busy all the time gets hot, and slow by that.
  watch=createGovernor(steps,taken,()=>target,phone)
}
/** The choices with what is taken away from the full look. */
function left(){
  const all={...full}
  size=SCALES[all.fsr]
  for(const step of LADDER)if(taken.has(step.name)){if('size' in step)size=Math.min(size,step.size);else Object.assign(all,step.put)}
  // The nearest of the names, for the screen.
  if(all.fsr!=='potato'&&size<1)all.fsr=(['quality','balanced','performance'] as const).findLast(name=>SCALES[name]>size-.04)??'ultra'
  return all
}
/** How large to draw the scene that FSR enlarges, as a part of the canvas's width and height. */
export const scale=()=>graphics.fsr==='potato'?1/square():automatic?size:SCALES[graphics.fsr]
/** Reads what the player chose last time, or else what the game found this machine to manage. A preset is kept by its name, so that it covers settings that come later too. */
export function restore(){
  const old=localStorage.getItem(OLD)
  // The switch these settings replaced.
  if(old!==null){
    if(old==='true'&&!localStorage.getItem(KEY))localStorage.setItem(KEY,'low')
    localStorage.removeItem(OLD)
  }
  const saved=localStorage.getItem(KEY)??AUTO,known=presets.find(p=>p===saved)
  target=targets.find(rate=>String(rate)===localStorage.getItem(TARGET))??60
  automatic=saved===AUTO
  // The last loading died, so this one is as light as the game still looks well with, and the one after that as light as it can be.
  const light=deaths&&(deaths>1?'potato':'low')
  govern(light?choicesOf(light):MOST,JSON.parse(localStorage.getItem(FOUND)??JSON.stringify(START)) as string[])
  Object.assign(graphics,light?choicesOf(light):automatic?left():choicesOf(known??FIRST))
  if(light||known||automatic)return
  const own:Record<string,unknown>=JSON.parse(saved)
  for(const name of names)if(holds(name,own[name]))Object.assign(graphics,{[name]:own[name]})
}
restore()

let game:Game|undefined
const tell=(name:SettingName)=>{if(game)(settings[name] as Setting<string>).apply?.(game,graphics[name])}
/** Puts the choices into effect, now and whenever one changes. */
export function connect(to:Game){game=to;names.forEach(tell)}
function put(to:Partial<Record<SettingName,string>>){
  const changed=names.filter(name=>holds(name,to[name])&&to[name]!==graphics[name])
  Object.assign(graphics,Object.fromEntries(changed.map(name=>[name,to[name]])))
  changed.forEach(tell)
}
function change(to:Partial<Record<SettingName,string>>){
  automatic=false
  forgive()
  put(to)
  localStorage.setItem(KEY,preset()??JSON.stringify(graphics))
}
export const choose=(name:SettingName,choice:string)=>change({[name]:choice})
export const choosePreset=(to:Preset)=>change(choicesOf(to))
/** Leaves the settings to the game, which starts from what it last found and may give up less if this machine has had to load light. */
export function chooseAutomatic(){
  localStorage.setItem(KEY,AUTO)
  automatic=true
  forgive()
  govern(MOST,taken);put(left())
}
export function chooseTarget(to:number){localStorage.setItem(TARGET,String(target=targets.find(rate=>rate===to)??60))}
/** Tells the game of a frame, for which it may change the settings if they are its own. Says whether it did. */
export function watched(frame:Frame){
  if(!automatic||!watch(frame))return false
  put(left());localStorage.setItem(FOUND,JSON.stringify([...taken]))
  return true
}
