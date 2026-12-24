import type {DirectionalLight,PerspectiveCamera} from 'three/webgpu'
import type {Key} from './i18n.js'
import {deaths,forgive} from './guard.js'
import {phone} from './phone.js'

// The graphics settings, without the page. A setting is one entry in `settings`: its choices with their names, what each
// preset picks, and `apply` if something has to be told when it changes. All else reads `graphics.<setting>` when it needs
// it, from the start of loading on. The screen (graphicsScreen.ts) lists every entry by itself.

/** What a setting can act on. main.ts states it once all of it is built. */
export type Game={sun:DirectionalLight,camera:PerspectiveCamera,plants:{grow(far:boolean):void,group:{visible:boolean}}}
export const presets=['potato','low','medium','high'] as const
export type Preset=typeof presets[number]
/** `weight` says how much of a frame the setting takes at its most, as measured, or saves. */
type Setting<C extends string>=Record<Preset,NoInfer<C>>&{name:Key,weight:Key,choices:Record<C,Key>,apply?(game:Game,choice:NoInfer<C>):void}
const setting=<C extends string>(s:Setting<C>)=>s

export const settings={
  // The names are FSR's own; `scale` below has the numbers. The potato is a joke, which picture.ts enlarges into squares instead.
  fsr:setting({name:'fsr',weight:'relief',choices:{off:'off',ultra:'ultra',quality:'quality',balanced:'balanced',performance:'performance',potato:'potato'},potato:'potato',low:'quality',medium:'ultra',high:'off'}),
  // One size of map for all, since a smaller one saves next to nothing and changing it breaks three.js's bindings.
  shadows:setting({
    name:'shadows',weight:'moderate',choices:{off:'off',on:'on'},potato:'off',low:'off',medium:'on',high:'on',
    // The light goes on casting them, unseen: one that casts none would recompile every material.
    apply({sun:{shadow}},choice){shadow.autoUpdate=choice==='on';shadow.intensity=+shadow.autoUpdate},
  }),
  // mirror.ts says what the two kinds are.
  mirrors:setting({name:'mirrors',weight:'moderate',choices:{off:'off',ssr:'normal',both:'finest'},potato:'off',low:'off',medium:'ssr',high:'ssr'}),
  plants:setting({
    name:'plants',weight:'moderate',choices:{off:'off',near:'nearby',full:'all'},potato:'off',low:'off',medium:'near',high:'full',
    apply({plants},choice){plants.group.visible=choice!=='off';plants.grow(choice==='full')},
  }),
  // How far off trees are drawn from their shapes, and how finely: `RANGE` in nature.ts.
  trees:setting({name:'trees',weight:'moderate',choices:{simple:'simple',normal:'normal',finest:'finest'},potato:'simple',low:'simple',medium:'normal',high:'finest'}),
  view:setting({
    name:'sight',weight:'moderate',choices:{near:'nearby',short:'short',full:'long'},potato:'near',low:'short',medium:'full',high:'full',
    apply({camera}){camera.far=sight();camera.updateProjectionMatrix()},
  }),
  glow:setting({name:'glow',weight:'slight',choices:{off:'off',on:'on'},potato:'off',low:'off',medium:'on',high:'on'}),
  weather:setting({name:'weatherFx',weight:'moderate',choices:{light:'few',full:'all'},potato:'light',low:'light',medium:'full',high:'full'}),
}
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

const KEY='yoajo.graphics',FOUND='yoajo.graphics.auto',OLD='yoajo.perf'
const choicesOf=(preset:Preset)=>Object.fromEntries(names.map(name=>[name,settings[name][preset]])) as Choices
/** The choice of every setting now. */
export const graphics=choicesOf('high')
/** The preset that the choices make up, or none once the player has changed one. */
export const preset=()=>presets.find(p=>names.every(name=>graphics[name]===settings[name][p]))
/** How many metres one sees. */
export const sight=()=>({near:160,short:280,full:430})[graphics.view]
/** How large to draw the scene that FSR enlarges, as a part of the canvas's width and height. */
export const scale=()=>({off:1,ultra:.77,quality:.67,balanced:.59,performance:.5,potato:.1})[graphics.fsr]
const holds=(name:SettingName,choice:unknown)=>typeof choice==='string'&&choice in settings[name].choices

/** Whether the game picks the preset, and whether it is still finding out which. */
export let automatic=false,judging=false
const AUTO='auto',FIRST=phone?'medium':'high'
/** Reads what the player chose last time, or else what the game found this machine to manage. A preset is kept by its name, so that it covers settings that come later too. */
export function restore(){
  const old=localStorage.getItem(OLD)
  // The switch these settings replaced.
  if(old!==null){
    if(old==='true'&&!localStorage.getItem(KEY))localStorage.setItem(KEY,'low')
    localStorage.removeItem(OLD)
  }
  const saved=localStorage.getItem(KEY)??AUTO,named=(name:string|null)=>presets.find(p=>p===name)
  automatic=saved===AUTO
  const known=named(automatic?localStorage.getItem(FOUND):saved)
  judging=automatic&&!known
  Object.assign(graphics,choicesOf(known??FIRST))
  // The last loading died, so this one is as light as the game still looks well with.
  if(deaths){judging=false;Object.assign(graphics,choicesOf('low'));return}
  if(known||automatic)return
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
  automatic=judging=false
  forgive()
  put(to)
  localStorage.setItem(KEY,preset()??JSON.stringify(graphics))
}
export const choose=(name:SettingName,choice:string)=>change({[name]:choice})
export const choosePreset=(to:Preset)=>change(choicesOf(to))
/** Leaves the preset to the game, which starts from the full look and judges it anew. */
export function chooseAutomatic(){
  localStorage.setItem(KEY,AUTO);localStorage.removeItem(FOUND)
  automatic=judging=true
  forgive()
  put(choicesOf(FIRST))
}

// How long to let things calm down after loading, a dive or a change, and how long to watch after that, in ms.
const CALM=1500,WATCH=2500
/** Picks the preset from real frames, going down only and twice at most. Tell it of every frame while `judging`: how long after the
 *  last one it came, how long the machine worked on it, and whether the player is out driving, since nothing else counts. */
export function createJudge(){
  let calm=0,gaps:number[]=[],busy=0,down=0
  const again=()=>{calm=0;gaps=[];busy=0}
  return (gap:number,work:number,driving:boolean)=>{
    if(!driving||gap>1000){again();return}
    if((calm+=gap)<CALM)return
    gaps.push(gap);busy+=work
    if(calm<CALM+WATCH)return
    // Without the longest twentieth, which are hitches.
    const steady=gaps.sort((a,b)=>a-b).slice(0,Math.ceil(gaps.length*.95)),mean=steady.reduce((sum,ms)=>sum+ms,0)/steady.length
    // A browser that saves power holds even a fast machine at 30 frames a second.
    const held=mean>32&&mean<35&&busy/gaps.length<.5*mean,now=preset()??'low'
    again()
    if(mean<20||held||now==='low'||down===2){judging=false;localStorage.setItem(FOUND,now);return}
    down++
    const to=mean>40||now==='medium'?'low':'medium'
    put(choicesOf(to));localStorage.setItem(FOUND,to)
  }
}
