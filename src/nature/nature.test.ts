import {expect,test} from 'vitest'
import {broadleaves} from './broadleaves.js'
import {conifers} from './conifers.js'
import {plan,variant} from './nature.js'
import {trees} from '../town/placement.js'
import {treeKinds,type TreeKind} from './trees.js'

const makerOf=(kind:TreeKind)=>kind==='spruce'||kind==='pine'?conifers:broadleaves,sizes=treeKinds.map(kind=>makerOf(kind).size[kind]!)
const planted=()=>plan(trees,()=>false,({kind})=>treeKinds.indexOf(kind),sizes)

test('every tree stands where the survey has it, as tall as it says, and the same each time',()=>{
  const {data,cells}=planted(),spot=(x:number,z:number)=>[Math.fround(x),Math.fround(z)].join(),heights=new Map<string,number[]>()
  // A few stand twice at one spot.
  for(const {x,z,h} of trees)heights.set(spot(x,z),[...heights.get(spot(x,z))??[],h])
  expect(data).toEqual(planted().data)
  expect(cells.reduce((n,cell)=>n+cell.n,0)).toBe(trees.length)
  const askew:string[]=[]
  for(const {from,n,x,z} of cells)for(let k=from*12;k<(from+n)*12;k+=12){
    const here=spot(data[k],data[k+2]),tall=data[k+5]*sizes[data[k+6]].tall
    if(!heights.get(here)?.some(h=>Math.abs(h-tall)<.01)||Math.abs(data[k]-x)>32.01||Math.abs(data[k+2]-z)>32.01)askew.push(here)
  }
  expect(askew).toEqual([])
})

test('each tree gets a shape that its kind has, and a low spruce a young one',()=>{
  for(const tree of trees.slice(0,5000))for(const u of [0,.5,.999])expect(variant(tree,u)).toBeLessThan(makerOf(tree.kind).variants(tree.kind))
  expect(variant({x:0,z:0,h:3,r:.8,kind:'spruce'},.2)).toBe(conifers.variants('spruce')-1)
})
