import {expect,test} from 'vitest'
import {damaged,SLED_WRECK,suffer,type Blow} from './damage.js'

const models=import.meta.glob<string>(['../../models/*.sculta','../../models/parts/sled.sculta'],{query:'?raw',import:'default',eager:true})

const parts=damaged.w124
const pole=(lost:number):Blow=>({at:[0,.55,-2.1],push:[0,1],lost,tall:6,pole:true})
const names=(worn:Map<string,number>,blow:Blow)=>suffer(worn,parts,blow).map(({name,off})=>name+(off?' off':''))

test('a nudge breaks nothing, a knock loosens the front, and a crash tears it off',()=>{
  expect(names(new Map(),pole(2))).toEqual([])
  const knock=names(new Map(),pole(11))
  expect(knock).toContain('bumper_f')
  expect(knock.some(name=>/^(boot|door|bumper_r|screen_r|bonnet off)/.test(name))).toBe(false)
  const crash=names(new Map(),pole(26))
  expect(crash).toContain('bonnet off')
  expect(crash).toContain('bumper_f off')
  expect(crash).not.toContain('bumper_r')
})
test('past the limit nothing holds, and no light hit takes a wheel',()=>{
  const wreck=names(new Map(),pole(29))
  for(const name of ['wheel_fl','wheel_fr','screen_f','door_fl','door_fr','bonnet','grille'])expect(wreck).toContain(name+' off')
  expect(wreck).not.toContain('wheel_rl off')
  const worn=new Map<string,number>()
  expect(Array.from({length:30},()=>names(worn,pole(9))).flat().some(name=>name.startsWith('wheel'))).toBe(false)
})
test('the Skyline breaks at the same speeds, and its wing goes with the boot lid or by itself',()=>{
  const names=(blow:Blow)=>suffer(new Map(),damaged.r32,blow).map(({name,off})=>name+(off?' off':'')),front=(lost:number)=>names({...pole(lost),at:[0,.55,-2.22]}),rear=(lost:number)=>names({...pole(lost),at:[0,.55,2.22],push:[0,-1]})
  expect(front(2)).toEqual([])
  expect(front(11)).toContain('bumper_f')
  expect(front(11).some(name=>/^(boot|door|wing|wheel|bonnet off)/.test(name))).toBe(false)
  for(const name of ['wheel_fl','wheel_fr','screen_f','door_fl','door_fr','bonnet','grille'])expect(front(29)).toContain(name+' off')
  expect(rear(18)).toEqual(expect.arrayContaining(['boot','wing off','bumper_r off','lamp_rl off']))
  expect(rear(25)).toContain('boot off')
})
test('a hit on the side takes that side and leaves the other',()=>{
  const side=names(new Map(),{at:[-.88,.55,0],push:[1,0],lost:21,tall:6,pole:true})
  expect(side).toContain('door_fl off')
  expect(side.some(name=>/^(door|mirror|pane)_?.*r( off)?$/.test(name))).toBe(false)
})
test('small hits add up, and each part gives way once to each degree',()=>{
  const worn=new Map<string,number>(),all=Array.from({length:12},()=>names(worn,pole(5))).flat()
  expect(all).toContain('bonnet')
  expect(all).toContain('bonnet off')
  expect(new Set(all).size).toBe(all.length)
})
test('what sits on a part that has come off is not lost again',()=>{
  const worn=new Map([['door_fl',parts.door_fl.off!]])
  expect(suffer(worn,parts,{at:[-.9,.6,-.3],push:[1,0],lost:30,tall:6,pole:true}).some(({name})=>['door_fl','mirror_l','pane_fl'].includes(name))).toBe(false)
})
test.each(Object.keys(damaged))('every part of the %s but its plates is a group in the model',name=>{
  const own=models[`../../models/${name}.sculta`],groups=new Set([...((own.startsWith('# uses parts/sled')?models['../../models/parts/sled.sculta']:'')+own).matchAll(/group\("(\w+)"/g)].map(([,group])=>group))
  // skidoo.ts mirrors the left ones of these.
  for(const group of groups)if(group.endsWith('_R'))groups.add(group.replace('_R','_L'))
  expect(Object.keys(damaged[name]).filter(part=>!groups.has(part)&&!part.startsWith('plate_'))).toEqual([])
})
test('a tree takes the Felicia apart at 110 km/h, and one from behind opens its tailgate at 40',()=>{
  const hit=(blow:Blow)=>suffer(new Map(),damaged.felicia,blow).map(({name,off})=>name+(off?' off':''))
  const wreck=hit({at:[0,.55,-1.96],push:[0,1],lost:30,tall:6,pole:true})
  for(const name of ['wheel_fl','wheel_fr','screen_f','door_fl','door_fr','bonnet','grille'])expect(wreck).toContain(name+' off')
  const rear=hit({at:[0,.55,1.86],push:[0,-1],lost:11,tall:6,pole:true})
  expect(rear).toContain('tailgate');expect(rear).toContain('bumper_r')
  expect(rear.some(name=>/^(bonnet|door|bumper_f)/.test(name))).toBe(false)
})
test.each(['skidoo','lynx','parked-snowmobile'])('the %s shrugs off a bump, loses its lamps and panels first, then a ski, and is a wreck at 70 km/h',name=>{
  const hit=(lost:number,at:Blow['at']=[0,.55,-1.3],push:Blow['push']=[0,1])=>suffer(new Map(),damaged[name],{at,push,lost,tall:6,pole:true},false,SLED_WRECK).map(({name,off})=>name+(off?' off':''))
  expect(hit(3)).toEqual([])
  const knock=hit(8)
  for(const part of ['lamp_fl off','lamp_fr off','bumper_f'])expect(knock).toContain(part)
  expect(knock.some(part=>/^(ski|panel.*off|bonnet off|bumper_r|lamp_r|snowflap)/.test(part))).toBe(false)
  const crash=hit(16)
  expect(crash).toContain('bonnet off');expect(crash).toContain('bumper_f off')
  expect(crash.some(part=>/^(ski|bumper_r|lamp_r|snowflap)/.test(part))).toBe(false)
  const wreck=hit(22)
  for(const part of ['ski_L','ski_R','bonnet','panel_l','panel_r'])expect(wreck).toContain(part+' off')
  // From the side only what is there.
  const side=hit(13,[-.5,.55,-.6],[1,0])
  expect(side).toContain('panel_l off')
  expect(side.some(part=>/^(panel_r|ski_R|bumper_r|lamp_r)/.test(part))).toBe(false)
})
