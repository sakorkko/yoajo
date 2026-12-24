import {tune} from './pro.js'
import {sledTune} from './sledding.js'

// Sliders for trying out the pro handling and the snowmobiles while driving, behind the J key. The values are kept in this browser; Copy
// gives them as text, to be made the defaults in pro.ts and sledding.ts.
const sliders:Record<keyof typeof tune|keyof typeof sledTune,readonly [label:string,from:number,to:number]>={
  turning:['Turning inertia',30,300],
  snap:['Snapback',20,300],
  angle:['Drift angle',50,180],
  assist:['Drift assist',0,100],
  leftFoot:['Left-foot brake',0,200],
  nos:['NOS power',0,300],
  frontGrip:['Front grip, rolling',30,200],
  frontSlide:['Front grip, sliding',30,200],
  frontBreak:['Front break-loose force',50,200],
  rearGrip:['Rear grip, rolling',30,200],
  rearSlide:['Rear grip, spinning',30,200],
  rearBreak:['Rear break-loose force',50,200],
  float:['Sled: float',50,200],
  bite:['Sled: ski bite',50,180],
  slide:['Sled: side grip',40,200],
  power:['Sled: power',50,200],
  weight:['Sled: rider and load',60,180],
  dig:['Pro sled: digging in',30,250],
  deep:['Pro sled: deepest hole',40,150],
  free:['Pro sled: getting free',40,250],
}
const all={...tune,...sledTune},names=Object.keys(sliders) as (keyof typeof all)[],factory={...all},key='yoajo.tuning'
const saved:Partial<typeof all>=JSON.parse(localStorage.getItem(key)??'{}')
// Hands the values on to the two that are driven by.
const spread=()=>{for(const part of [tune,sledTune])for(const name of Object.keys(part) as (keyof typeof part)[])part[name]=all[name]}
Object.assign(all,saved);spread()

const panel=document.createElement('form'),head=document.createElement('p'),copy=document.createElement('button'),reset=document.createElement('button')
panel.id='tuner';panel.hidden=true
head.textContent='Pro handling and snowmobiles. J hides this.'
copy.type=reset.type='button';copy.textContent='Copy values';reset.textContent='Reset'
const rows=names.map(name=>{
  const [label,min,max]=sliders[name],row=document.createElement('label'),range=document.createElement('input'),out=document.createElement('output')
  Object.assign(range,{type:'range',min,max,step:5})
  const show=()=>{range.value=String(all[name]*100);out.textContent=Math.round(all[name]*100)+'%'}
  range.oninput=()=>{all[name]=Number(range.value)/100;spread();show();localStorage.setItem(key,JSON.stringify(all))}
  // The arrow keys go back to driving.
  range.onchange=()=>range.blur()
  row.append(label,range,out);show()
  return {row,show}
})
copy.onclick=()=>navigator.clipboard.writeText(JSON.stringify(all)).then(()=>{copy.textContent='Copied';setTimeout(()=>copy.textContent='Copy values',1500)})
reset.onclick=()=>{Object.assign(all,factory);spread();localStorage.removeItem(key);for(const {show} of rows)show()}
panel.append(head,...rows.map(r=>r.row),copy,reset)
document.getElementById('hud')!.append(panel)
document.getElementById('tuning')!.onclick=()=>{panel.hidden=!panel.hidden}
