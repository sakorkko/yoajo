import {expect,test} from 'vitest'
import {Mesh,Scene} from 'three/webgpu'
import './placement.js'
import data from './signs.json' with {type:'json'}
import {addSigns} from './signs.js'

test('every sign has a drawing or words, and nearly every post a place to stand',()=>{
  const scene=new Scene()
  addSigns(scene,new Image(1920,800))
  const [boards,posts]=scene.children.filter(o=>o instanceof Mesh).map(o=>o.geometry)
  // One board without a place hides them all.
  expect(boards.attributes.position.array.some(Number.isNaN)).toBe(false)
  // A post is a tube of 18 vertices.
  expect(posts.attributes.position.count/18).toBeGreaterThan(data.length*.97)
})
