import {expect,test} from 'vitest'
import {createMode,type Overlay} from './mode.js'

// A page reduced to what the mode changes: the open screens in order, whether the horn sounds, and the clean-ups.
function page(){
  const seen={screens:[] as Overlay[],horn:false,left:0,racing:false}
  const screen=(name:Overlay)=>({
    enter(){seen.screens.push(name)},
    exit(){seen.screens=seen.screens.filter(s=>s!==name)},
  })
  let loaded=()=>{}
  const loading=new Promise<void>(resolve=>loaded=resolve)
  const mode=createMode({
    screens:{garage:screen('garage'),map:screen('map'),graphics:screen('graphics'),photo:screen('photo')},
    loadPhoto:()=>loading,photoBlocked:()=>seen.racing,
    horn(down){seen.horn=down},stopHorn(){seen.horn=false},leave(){seen.left++},
  })
  return {mode,seen,loaded}
}

test('one overlay is open at a time, and opening another closes the first',async()=>{
  const {mode,seen,loaded}=page()
  loaded()
  await mode.photo()
  expect(seen.screens).toEqual(['photo'])
  for(const name of ['garage','map'] as const){
    mode.toggle(name)
    expect(mode.open).toBe(name)
    expect(seen.screens).toEqual([name])
  }
  mode.toggle('map')
  expect(mode.open).toBeUndefined()
  expect(seen.screens).toEqual([])
})

test('every way out lets go of the held keys and the horn',async()=>{
  const {mode,seen,loaded}=page()
  loaded()
  const ways:Record<string,()=>unknown>={
    blur:()=>window.dispatchEvent(new Event('blur')),
    garage:()=>mode.toggle('garage'),map:()=>mode.toggle('map'),graphics:()=>mode.toggle('graphics'),photo:mode.photo,
    'getting in or out':mode.clean,
  }
  for(const [name,leave] of Object.entries(ways)){
    mode.show()
    mode.press('KeyH');mode.press('KeyW')
    expect(seen.horn,name).toBe(true)
    const {left}=seen
    await leave()
    expect(seen.horn,name).toBe(false)
    expect(mode.held('KeyW','KeyH'),name).toBe(false)
    // Losing focus alone does not end the mode: the engine keeps running.
    expect(seen.left-left,name).toBe(name==='blur'?0:1)
  }
})

test('a teleport keeps the held keys, unless it closes the map',()=>{
  const {mode}=page()
  mode.press('KeyW');mode.show()
  expect(mode.held('KeyW')).toBe(true)
  mode.show('map');mode.press('KeyW');mode.show()
  expect(mode.held('KeyW')).toBe(false)
})

test('a photo mode that loads late gives way to what the player opened meanwhile',async()=>{
  for(const meanwhile of ['garage','race'] as const){
    const {mode,seen,loaded}=page()
    const photo=mode.photo()
    if(meanwhile==='race')seen.racing=true
    else mode.toggle(meanwhile)
    loaded()
    await photo
    expect(mode.open).toBe(meanwhile==='race'?undefined:meanwhile)
    expect(seen.screens).not.toContain('photo')
  }
})
