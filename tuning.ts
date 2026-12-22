import {tune} from './pro.js'

// Sliders for trying out the pro handling while driving, behind the J key. The values are kept in this browser; Copy
// gives them as text, to be made the defaults in pro.ts.
const sliders:Record<keyof typeof tune,readonly [label:string,from:number,to:number]>={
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
}
const names=Object.keys(sliders) as (keyof typeof tune)[],factory={...tune},key='yoajo.tuning'
const saved:Partial<typeof tune>=JSON.parse(localStorage.getItem(key)??'{}')
for(const name of names)tune[name]=saved[name]??tune[name]

const panel=document.createElement('form'),head=document.createElement('p'),copy=document.createElement('button'),reset=document.createElement('button')
panel.id='tuner';panel.hidden=true
head.textContent='Pro handling only. J hides this.'
copy.type=reset.type='button';copy.textContent='Copy values';reset.textContent='Reset'
const rows=names.map(name=>{
  const [label,min,max]=sliders[name],row=document.createElement('label'),range=document.createElement('input'),out=document.createElement('output')
  Object.assign(range,{type:'range',min,max,step:5})
  const show=()=>{range.value=String(tune[name]*100);out.textContent=Math.round(tune[name]*100)+'%'}
  range.oninput=()=>{tune[name]=Number(range.value)/100;show();localStorage.setItem(key,JSON.stringify(tune))}
  // The arrow keys go back to driving.
  range.onchange=()=>range.blur()
  row.append(label,range,out);show()
  return {row,show}
})
copy.onclick=()=>navigator.clipboard.writeText(JSON.stringify(tune)).then(()=>{copy.textContent='Copied';setTimeout(()=>copy.textContent='Copy values',1500)})
reset.onclick=()=>{Object.assign(tune,factory);localStorage.removeItem(key);for(const {show} of rows)show()}
panel.append(head,...rows.map(r=>r.row),copy,reset)
document.getElementById('hud')!.append(panel)
document.getElementById('tuning')!.onclick=()=>{panel.hidden=!panel.hidden}
