import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {after,test} from 'node:test'
import {climbed} from './boards.ts'
import {hills} from './hills.ts'
import {randomCode} from './protocol.ts'
import {openStore} from './store.ts'

// The desk as the pages see it, on a server of its own: `pnpm test` in this folder. The name keeps it out of the game's tests, which run in a browser.
const folder=mkdtempSync(join(tmpdir(),'yoajo-')),PORT='8812',origin='http://game.test'
async function begin(){
  const server=spawn(process.execPath,['index.ts'],{cwd:import.meta.dirname,env:{...process.env,PORT,ORIGINS:origin,DATA:join(folder,'yoajo.db')},stdio:['ignore','pipe','inherit']})
  await once(server.stdout,'data')
  return server
}
let server=await begin()
after(()=>{server.kill();rmSync(folder,{recursive:true})})
async function ask(way:string,body:unknown,from='1.1.1.1',headers={}){
  const answer=await fetch(`http://127.0.0.1:${PORT}/${way}`,{method:'POST',body:typeof body==='string'?body:JSON.stringify(body),headers:{origin,'x-real-ip':from,...headers}})
  return {status:answer.status,said:await answer.json().catch(()=>undefined)}
}
const keys=Array.from({length:12},()=>randomCode(20)),board='kylan-kierros.winter'
const drove=(value:number,board='kylan-kierros.winter')=>({board,value,ride:'coupe',pro:false,at:Date.now()})

test('a board has the ten best, each player once, and one’s own rank, and outlives a restart',async()=>{
  for(const [i,key] of keys.entries())assert.deepEqual((await ask('results',{key,name:`P${i}`,results:[drove(100+i)]})).said,{taken:[board]})
  // A slower one changes only the name.
  await ask('results',{key:keys[11],name:'Hidas',results:[drove(300)]})
  server.kill();await once(server,'exit');server=await begin()
  const {rows}=(await ask('board',{board,key:keys[11]})).said
  assert.deepEqual(rows.map(({rank}:{rank:number})=>rank),[1,2,3,4,5,6,7,8,9,10,12])
  assert.deepEqual({...rows.at(-1),at:0},{rank:12,name:'Hidas',ride:'coupe',pro:false,value:111,at:0,mine:true})
  await ask('results',{key:keys[11],name:'Hidas',results:[drove(90)]})
  assert.equal((await ask('board',{board,key:keys[11]})).said.rows[0].name,'Hidas')
  assert.equal((await ask('board',{board})).said.rows.some(({mine}:{mine:boolean})=>mine),false)
  for(const [i,value] of [500,900].entries())await ask('results',{key:keys[i],name:'D',results:[drove(value,'drift.summer')]})
  assert.deepEqual((await ask('board',{board:'drift.summer'})).said.rows.map(({value}:{value:number})=>value),[900,500])
})
test('on a hill the top comes before all metres, the quicker first',async()=>{
  const [{slug,rise}]=hills,board=slug+'.winter',values=[120.5,climbed(rise,95),climbed(rise,60),30]
  for(const [i,value] of values.entries())assert.deepEqual((await ask('results',{key:keys[i],name:`P${i}`,results:[drove(value,board)]},'7')).said,{taken:[board]})
  // Fewer metres take nothing away.
  await ask('results',{key:keys[2],name:'P2',results:[drove(rise,board)]},'7')
  assert.deepEqual((await ask('board',{board},'7')).said.rows.map(({name}:{name:string})=>name),['P2','P1','P0','P3'])
})
test('what nobody can have driven is not taken, nor what is no result at all',async()=>{
  const bad=[drove(5),drove(1e5),drove(100,'moon.winter'),drove(100,'constructor.winter'),drove(105,'drift.winter'),{...drove(100),ride:'rocket'},null,7]
  assert.deepEqual((await ask('results',{key:keys[0],name:'A',results:bad},'2')).said,{taken:[]})
  assert.equal((await ask('results',{key:'x',name:'A',results:[]},'2')).status,400)
  assert.equal((await ask('results',{key:keys[0],name:' \u202e',results:[drove(100)]},'2')).status,400)
  assert.equal((await ask('results','null','2')).status,400)
  assert.equal((await ask('results','x'.repeat(3e4),'2')).status,413)
})
test('a save comes back once, as it was',async()=>{
  const save=JSON.stringify({text:'Yöajo '.repeat(1e5)}),{code}=(await ask('save',save,'3')).said
  assert.match(code,/^[a-z2-9]{10}$/)
  assert.deepEqual(await ask('open',code,'3'),{status:200,said:{save}})
  assert.equal((await ask('open',code,'3')).status,404)
  const store=openStore(),late=store.lay('x',0)!
  assert.equal(store.take(late,9e7),undefined)
  assert.equal(store.take(store.lay('x',0)!,8e7),'x')
})
test('only the game’s pages get in, and nobody may ask without end',async()=>{
  assert.equal((await ask('board',{board},'4',{origin:'http://other.test'})).status,403)
  const all=[];for(let i=0;i<20;i++)all.push((await ask('open','abcdefghij','5')).status)
  assert.deepEqual([...new Set(all)],[404,429])
  assert.equal((await ask('board',{board},'6')).status,200)
})
