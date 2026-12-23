import type {DirectionalLight,PerspectiveCamera} from 'three/webgpu'
import type {Key} from './i18n.js'

// The graphics settings, without the page. A setting is one entry in `settings`: its choices with their names, what each
// preset picks, and `apply` if something has to be told when it changes. All else reads `graphics.<setting>` when it needs
// it, from the start of loading on. The screen (graphicsScreen.ts) lists every entry by itself.

/** What a setting can act on. main.ts states it once all of it is built. */
export type Game={sun:DirectionalLight,camera:PerspectiveCamera,plants:{grow(far:boolean):void,group:{visible:boolean}},resize():void}
export const presets=['low','medium','high'] as const
export type Preset=typeof presets[number]
/** `weight` says how much of a frame the setting takes at its most. */
type Setting<C extends string>=Record<Preset,NoInfer<C>>&{name:Key,weight:Key,choices:Record<C,Key>,apply?(game:Game,choice:NoInfer<C>):void}
const setting=<C extends string>(s:Setting<C>)=>s

export const settings={
  resolution:setting({
    name:'resolution',weight:'heavy',choices:{half:'half',most:'most',full:'full'},low:'most',medium:'full',high:'full',
    apply:({resize})=>resize(),
  }),
  shadows:setting({
    name:'shadows',weight:'heavy',choices:{off:'off',soft:'normal',sharp:'sharp'},low:'off',medium:'soft',high:'sharp',
    apply({sun:{shadow}},choice){
      // The light goes on casting them, unseen: one that casts none would recompile every material.
      shadow.autoUpdate=choice!=='off';shadow.intensity=+shadow.autoUpdate
      shadow.mapSize.setScalar(choice==='sharp'?2048:1024)
    },
  }),
  plants:setting({
    name:'plants',weight:'heavy',choices:{off:'off',near:'nearby',full:'all'},low:'off',medium:'near',high:'full',
    apply({plants},choice){plants.group.visible=choice!=='off';plants.grow(choice==='full')},
  }),
  view:setting({
    name:'sight',weight:'moderate',choices:{short:'short',full:'long'},low:'short',medium:'full',high:'full',
    apply({camera}){camera.far=sight();camera.updateProjectionMatrix()},
  }),
  weather:setting({name:'weatherFx',weight:'moderate',choices:{light:'few',full:'all'},low:'light',medium:'full',high:'full'}),
}
export type SettingName=keyof typeof settings
export const names=Object.keys(settings) as SettingName[]
type Choices={[N in SettingName]:keyof (typeof settings)[N]['choices']}

const KEY='yoajo.graphics',OLD='yoajo.perf'
const choicesOf=(preset:Preset)=>Object.fromEntries(names.map(name=>[name,settings[name][preset]])) as Choices
/** The choice of every setting now. */
export const graphics=choicesOf('high')
/** The preset that the choices make up, or none once the player has changed one. */
export const preset=()=>presets.find(p=>names.every(name=>graphics[name]===settings[name][p]))
/** How many metres one sees. */
export const sight=()=>graphics.view==='short'?280:430
/** How many pixels to draw for one of the page's. */
export const pixelRatio=()=>Math.min(1.5,devicePixelRatio)*{half:.5,most:.75,full:1}[graphics.resolution]
const holds=(name:SettingName,choice:unknown)=>typeof choice==='string'&&choice in settings[name].choices

/** Reads what the player chose last time. A preset is kept by its name, so that it covers settings that come later too. */
export function restore(){
  const old=localStorage.getItem(OLD)
  // The switch these settings replaced.
  if(old!==null){
    if(old==='true'&&!localStorage.getItem(KEY))localStorage.setItem(KEY,'low')
    localStorage.removeItem(OLD)
  }
  const saved=localStorage.getItem(KEY)??'high',known=presets.find(p=>p===saved)
  Object.assign(graphics,choicesOf(known??'high'))
  if(known)return
  const own:Record<string,unknown>=JSON.parse(saved)
  for(const name of names)if(holds(name,own[name]))Object.assign(graphics,{[name]:own[name]})
}
restore()

let game:Game|undefined
const tell=(name:SettingName)=>{if(game)(settings[name] as Setting<string>).apply?.(game,graphics[name])}
/** Puts the choices into effect, now and whenever one changes. */
export function connect(to:Game){game=to;names.forEach(tell)}
function change(to:Partial<Record<SettingName,string>>){
  const changed=names.filter(name=>holds(name,to[name])&&to[name]!==graphics[name])
  Object.assign(graphics,Object.fromEntries(changed.map(name=>[name,to[name]])))
  localStorage.setItem(KEY,preset()??JSON.stringify(graphics))
  changed.forEach(tell)
}
export const choose=(name:SettingName,choice:string)=>change({[name]:choice})
export const choosePreset=(to:Preset)=>change(choicesOf(to))
