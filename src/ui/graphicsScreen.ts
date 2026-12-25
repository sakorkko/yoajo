import type * as T from 'three/webgpu'
import {graph,note,summary} from '../page/frames.js'
import {automatic,choose,chooseBars,chooseFocus,chooseStyle,chooseAutomatic,choosePreset,chooseTarget,graphics,look,names,preset,presets,scale,settings,styles,target,targets,watched} from '../render/graphics.js'
import {apply,decimal,put,t,type Key} from '../page/i18n.js'
import {story} from '../loading.js'
import {safari} from '../page/phone.js'

// The graphics screen: a panel beside the running game, with a row for each entry of graphics.ts and how the frames are
// doing, and the frame rate in the game's corner. main.ts opens it through mode.ts and calls `frame` after each frame.

const el=<E extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as E
/** A row of buttons of which one is on. Returns what shows another choice. */
function radios(box:HTMLElement,name:string,choices:readonly (readonly [value:string,label:Key])[],pick:(value:string)=>void){
  const inputs=choices.map(([value,label])=>{
    const row=document.createElement('label'),input=document.createElement('input'),text=document.createElement('span')
    Object.assign(input,{type:'radio',name,value});text.dataset.i18n=label
    input.onchange=()=>pick(value)
    row.append(input,text);box.append(row)
    return input
  })
  return (value:string)=>{for(const input of inputs)input.checked=input.value===value}
}
function row(name:Key,choices:readonly (readonly [string,Key])[],pick:(value:string)=>void,weight?:Key){
  const field=document.createElement('fieldset'),title=document.createElement('span'),choice=document.createElement('span')
  field.className='row';field.dataset.i18nAria=name;choice.className='choice'
  title.innerHTML=`<span data-i18n="${name}"></span>${weight?`<small data-i18n="${weight}"></small>`:''}`
  field.append(title,choice);el('graphicsRows').append(field)
  return radios(choice,name,choices,pick)
}

type Pass={timestampWrites?:{beginningOfPassWriteIndex?:number}}
/** What three.js leaves out of its types. */
type Clock={
  trackTimestamp:boolean
  device:{queue:{onSubmittedWorkDone():Promise<void>}}
  initTimestampQuery(type:string,uid:string,pass:Pass):void
  copyFramebufferToTexture(texture:T.Texture,pass:object,part:T.Vector4):void
  get(pass:object):{descriptor?:Pass}
}
const corners=['off','small','graph'] as const
export function createGraphicsScreen(renderer:T.WebGPURenderer){
  const showPreset=radios(el('preset'),'preset',[['auto','auto'],...presets.map(p=>[p,p] as const),['own','own']],value=>{
    const to=presets.find(p=>p===value)
    if(to)choosePreset(to);else chooseAutomatic()
    show()
  })
  // One's own mix is what the rows make, so it is shown but not picked.
  el('preset').querySelector<HTMLInputElement>('[value=own]')!.disabled=true
  const showStyle=radios(el('styles'),'style',Object.entries(styles),value=>{chooseStyle(value);show()})
  const showTarget=row('target',targets.map(rate=>[String(rate),`fps${rate}` as const] as const),value=>chooseTarget(+value),'chosen'),aim=el('graphicsRows').querySelector<HTMLElement>('[data-i18n-aria=target]')!
  const rows=names.map(name=>{
    const {name:label,weight,choices}=settings[name],shown=row(label,Object.entries(choices) as [string,Key][],value=>{choose(name,value);show()},weight)
    return ()=>shown(graphics[name])
  })
  const showFocus=row('focus',[['off','off'],['on','on']],value=>{chooseFocus(value==='on');show()},'slight')
  const showBars=row('bars',[['off','off'],['on','on']],value=>{chooseBars(value==='on');show()})
  function show(){
    showStyle(look.style);showBars(look.bars?'on':'off');showFocus(look.focus?'on':'off');document.body.classList.toggle('bars',look.bars)
    const now=preset()??'own'
    showPreset(automatic?'auto':now);showTarget(String(target));aim.hidden=!automatic
    put(aim.querySelector('small')!,'chosen',Math.round(scale()*100));for(const row of rows)row()
    // The game's own style has no glow to spend time on.
    el('graphicsRows').querySelector<HTMLElement>('[data-i18n-aria=glow]')!.hidden=look.style==='own'
    // Which one the game has picked.
    for(const input of el('preset').querySelectorAll('input'))input.classList.toggle('picked',automatic&&input.value===now)
  }

  let corner=corners.find(c=>c===localStorage.getItem('yoajo.fps'))??'small'
  const box=el('fps'),rate=box.querySelector('b')!,curve=box.querySelector('canvas')!
  const showCorner=row('counter',[['off','off'],['small','small'],['graph','curve']],value=>{
    corner=corners.find(c=>c===value)!
    localStorage.setItem('yoajo.fps',corner);place()
  })
  function place(){box.hidden=corner==='off';curve.hidden=corner!=='graph';showCorner(corner)}
  apply(el('graphics'));show();place()

  // The GPU's own clock runs all the time while the screen is open, and else for a frame now and then, since each query takes a little time itself.
  // An iPhone's passes overlap and wait for each other, so that their times add up to several frames.
  const clock=renderer.backend as unknown as Clock,timed=renderer.hasFeature('timestamp-query')&&!safari
  // three.js hands every pass the same record of where to write its times, and a pass that a copy of the picture cuts in two
  // begins anew: the drawing of the scene came out as next to nothing.
  const {initTimestampQuery:begin,copyFramebufferToTexture:copy}=clock
  clock.initTimestampQuery=(type,uid,pass)=>{begin.call(clock,type,uid,pass);if(pass.timestampWrites)pass.timestampWrites={...pass.timestampWrites}}
  clock.copyFramebufferToTexture=(texture,pass,part)=>{
    const {descriptor}=clock.get(pass)
    if(descriptor?.timestampWrites)descriptor.timestampWrites={...descriptor.timestampWrites,beginningOfPassWriteIndex:undefined}
    copy.call(clock,texture,pass,part)
  }
  const figures=Object.fromEntries((['average','slowest','cpu','gpu','size','calls','triangles'] as const).map(name=>[name,el('graphics').querySelector<HTMLElement>(`[data-figure=${name}]`)!]))
  const waits:number[]=[]
  let open=false,cpu=0,gpu=0,asked=false,written=0,drawn=0,timedAt=0,sampled=false
  const ms=(n:number)=>decimal(n,1)+' ms'
  function measure(){
    if(asked)return
    asked=true
    const sent=performance.now(),got=(spent?:number)=>{asked=false;if(spent)gpu=gpu?gpu+(spent-gpu)*(open?.1:.4):spent}
    // Without a clock of its own, the card is as slow as it takes to finish what it was sent.
    if(timed)renderer.resolveTimestampsAsync('render').then(got);else clock.device.queue.onSubmittedWorkDone().then(()=>{
      if(!safari)return got(performance.now()-sent)
      // There the word of it may also come late, but never early.
      waits.push(performance.now()-sent);if(waits.length>8)waits.shift()
      asked=false;gpu=Math.min(...waits)
    })
  }
  function write(){
    const {mean,slowest}=summary(),now=1000/summary(500).mean,{width,height}=renderer.domElement,{drawCalls,triangles}=renderer.info.render
    el('rate').textContent=String(Math.round(now))
    // What is left of a frame's time once the slower of the two is done. The screen's own rate hides it.
    el('spare').hidden=!gpu
    if(gpu)put(el('spare'),'spare',Math.max(0,Math.round(100*(1-Math.max(cpu,gpu)*now/1000))))
    const texts={average:ms(mean),slowest:ms(slowest),cpu:ms(cpu),gpu:gpu?ms(gpu):'–',size:`${Math.round(width*scale())} × ${Math.round(height*scale())}`,calls:String(drawCalls),triangles:decimal(triangles/1e6,1)+' '+t('millions')}
    for(const [name,text] of Object.entries(texts))figures[name].textContent=text
  }
  return {
    enter(){el('graphics').hidden=false;el('story').textContent=story();open=true;written=0;show();el('preset').querySelector<HTMLElement>(':checked')?.focus()},
    exit(){el('graphics').hidden=true;open=false},
    /** Takes a frame that came `gap` ms after the last one and for which this thread worked `work` ms. `driving` is whether the player sees the plain game. */
    frame(now:number,gap:number,work:number,driving:boolean){
      note(gap)
      cpu+=(work-cpu)*.05
      if(open||sampled)measure()
      sampled=automatic&&now-timedAt>100
      if(sampled)timedAt=now
      clock.trackTimestamp=timed&&(open||sampled)
      if(watched({gap,work,gpu,driving})&&open)show()
      if(now-written>500){
        written=now
        if(open)write()
        if(corner!=='off')rate.textContent=String(Math.round(1000/summary(500).mean))
      }
      if(now-drawn>100&&(open||corner==='graph')){
        drawn=now
        if(open)graph(el<HTMLCanvasElement>('frames'))
        if(corner==='graph')graph(curve)
      }
    },
  }
}
