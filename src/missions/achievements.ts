import type {Vehicle} from '../rides/driving.js'
import {onFell} from '../fell/fell.js'
import type {Key} from '../page/i18n.js'
import {mode} from '../page/saves.js'
import type {RideName} from '../rides/rides.js'
import {CAMPERS,campersFound,GNOMES,gnomesFound,has,type Hinted,type Secret} from '../secrets/secrets.js'

// The achievements: what each is won by, and which the player has, without the page. They are the player's own, whatever
// mode is played, and stay won even if what won them is taken back. achievementList.ts draws them.
type Goal={
  /** Its symbol in index.html. */
  icon:string
  /** Where to look for one of the hidden extras, shown until it is won. */
  hint?:Key
  /** Free play has no way to win it. */
  story?:true
  /** How far the player has come, and how far it is (1 if not said). Without it, `watch` or main.ts wins it. */
  at?:()=>number,of?:number
}
const KEY='yoajo.achievements',saved=localStorage.getItem(KEY)
/** What adds up over the visits: the rides driven, the kilometres and the metres on foot. */
const sums={rides:[] as RideName[],km:0,walked:0}
const errandsWon=()=>Array.from({length:12},(_,i)=>i+1).filter(n=>has(`errand${n}` as Secret)).length
const stored=(key:string)=>Number(localStorage.getItem(key))||0
const lap=(end:string)=>+Object.keys(localStorage).some(key=>key.startsWith('yoajo.best.')&&key.endsWith(end))
/** How many courses of the time trials have a best time. */
const driven=()=>new Set(Object.keys(localStorage).filter(key=>key.startsWith('yoajo.best.')).map(key=>key.split('.')[2])).size
const hidden=(icon:string,secret:Hinted|'lynx'|'worksled'):Goal=>({icon,hint:`find:${secret}`,at:()=>+has(secret)})
/** The rides of the garage, all of which have to be driven. */
const garage:RideName[]=['felicia','w124','trike','bus','coupe','heli','skidoo','lynx','potkuri','tractor','worksled']

const goals={
  first:{icon:'flag',story:true,at:errandsWon},
  errands:{icon:'trophy',story:true,at:errandsWon,of:12},
  trial:{icon:'race',at:()=>+Object.keys(localStorage).some(key=>key.startsWith('yoajo.best.kylan-kierros.'))},
  courses:{icon:'again',at:driven,of:4},
  // A best time that was beaten is kept as the old one.
  ghost:{icon:'ghost',at:()=>lap('.old')},
  drift:{icon:'drift',at:()=>Math.max(stored('yoajo.drift.winter'),stored('yoajo.drift.summer')),of:5000},
  fast:{icon:'speed'},
  air:{icon:'jump'},
  wreck:{icon:'crash'},
  photo:{icon:'camera'},
  moose:{icon:'moose'},
  away:{icon:'siren'},
  both:{icon:'sirens'},
  far:{icon:'road',at:()=>sums.km,of:100},
  walk:{icon:'run',at:()=>sums.walked,of:1000},
  rides:{icon:'garage',at:()=>sums.rides.length,of:garage.length},
  ice:{icon:'winter'},
  dam:{icon:'dam'},
  north:{icon:'sign'},
  end:{icon:'end'},
  fell:{icon:'fell'},
  summit:{icon:'summit'},
  santa:hidden('sleigh','santa'),
  bath:hidden('tub','bath'),
  fisher:hidden('fish','fisher'),
  ufo:hidden('ufo','ufo'),
  monster:hidden('monster','monster'),
  duck:hidden('duck','duck'),
  disco:hidden('disco','disco'),
  gnomes:{icon:'gnome',hint:'find:gnomes',at:gnomesFound,of:GNOMES},
  campers:{icon:'fire',hint:'find:campers',at:campersFound,of:CAMPERS},
  sled:hidden('kick','sled'),
  tractor:hidden('tractor','tractor'),
  lynx:{...hidden('sled','lynx'),story:true},
  worksled:hidden('sled','worksled'),
} satisfies Record<string,Goal>
export type Achievement=keyof typeof goals
export const achievements=Object.entries(goals) as [Achievement,Goal][]

// Reached by being within so many metres of a point, on the ground: the power station's dam, Varejoki, where Lehmikummuntie
// ends and the top of Indre Stabben.
const places:[Achievement,x:number,z:number,near:number][]=[['dam',15366,-8031.5,70],['north',-520,-4555,120],['end',11246,4815,60],['summit',6184,19800,60]]

/** `fresh` are those won since the list was last looked at. */
const kept={won:[] as Achievement[],fresh:[] as Achievement[]}
if(saved){const {sums:old,...rest}=JSON.parse(saved);Object.assign(sums,old);Object.assign(kept,rest)}
const save=()=>localStorage.setItem(KEY,JSON.stringify({...kept,sums}))
let tell=()=>{}
/** Runs `then` after any is won. */
export const onWin=(then:()=>void)=>{tell=then}
export const won=(id:Achievement)=>kept.won.includes(id)
export const fresh=(id:Achievement)=>kept.fresh.includes(id)
/** The first from place `from` of the list on, and round again, that is left to win in the mode played. */
export const toWin=(from:number)=>[...achievements.slice(from),...achievements.slice(0,from)].find(([id,{story}])=>!won(id)&&!(story&&mode==='free'))
export const anyFresh=()=>kept.fresh.length>0
/** The player has seen the new ones. */
export function seen(){kept.fresh=[];save()}
export function win(id:Achievement){
  if(won(id))return
  kept.won.push(id);kept.fresh.push(id)
  save();tell()
}
/** Wins all that has been reached. */
export function check(){for(const [id,{at,of=1}] of achievements)if(at&&!won(id)&&at()>=of)win(id)}
check()
// What a player had before there were achievements is theirs, but no news.
if(!saved)seen()

let wait=0,flown=0,km:number|undefined,walked:number|undefined
/** main.ts calls it every frame while the player is in charge. `metres` is how far they have walked in all, and `iced` says whether they are on the ice track. */
export function watch(dt:number,v:Vehicle,ride:RideName,foot:boolean,metres:number,iced:()=>boolean){
  flown=v.airborne&&!foot&&!v.ride.flies?flown+dt:0
  if(flown>=1)win('air')
  if((wait+=dt)<1)return
  wait=0
  sums.km+=Math.max(0,v.km-(km??v.km));km=v.km
  sums.walked+=Math.max(0,metres-(walked??metres));walked=metres
  if(!foot){
    const speed=Math.abs(v.speed)*3.6
    if(speed>5&&garage.includes(ride)&&!sums.rides.includes(ride))sums.rides.push(ride)
    if(speed>=200&&!v.ride.flies)win('fast')
    if(v.broken)win('wreck')
    if(speed>5&&!v.height&&iced())win('ice')
    if(!v.height)for(const [id,x,z,near] of places)if(Math.hypot(v.pos.x-x,v.pos.z-z)<near)win(id)
    if(onFell(v.pos.x,v.pos.z))win('fell')
  }
  save();check()
}
