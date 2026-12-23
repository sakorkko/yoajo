import {expect,test} from 'vitest'
import {damaged,suffer,type Blow} from './damage.js'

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
