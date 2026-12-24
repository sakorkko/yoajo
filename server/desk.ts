import type {IncomingMessage,ServerResponse} from 'node:http'
import {isBoard,isKey,readResult} from './boards.ts'
import {cleanName,isCode} from './protocol.ts'
import {openStore} from './store.ts'

// What the pages ask over HTTP: the leaderboards, and moving a save to another device. All is a POST with a plain text body, which a browser sends
// without asking first. The file of store.ts is at DATA; without it all is kept in memory.
const store=openStore(process.env.DATA)

const json=(text:string)=>{try{const value:unknown=JSON.parse(text);return typeof value==='object'&&value?value as Record<string,unknown>:{}}catch{return {}}}
// Each says how many bytes it takes, what it costs and what it answers: nothing if it cannot, with the status `none`.
const ways:Record<string,{most:number,cost:number,none:number,answer(body:string):unknown}>={
  /** Which results were taken. A page keeps the others, since a newer server may know their board. */
  '/results':{most:2e4,cost:3,none:400,answer(body){
    const {key,name,results}=json(body),clean=typeof name==='string'&&cleanName(name)
    if(!isKey(key)||!clean||!Array.isArray(results))return
    const good=results.slice(0,100).map(result=>readResult(result)).filter(r=>!!r)
    if(good.length)store.add(key,clean,good)
    return {taken:good.map(({board})=>board)}
  }},
  '/board':{most:200,cost:1,none:400,answer(body){
    const {board,key}=json(body)
    if(isBoard(board))return {rows:store.board(board,isKey(key)?key:undefined)}
  }},
  '/save':{most:6e6,cost:20,none:507,answer(body){const code=store.lay(body);return code&&{code}}},
  '/open':{most:100,cost:20,none:404,answer(code){const save=isCode(code)&&store.take(code);return save?{save}:undefined}},
}

// What each address has cost in these ten minutes.
const SPELL=6e5,MOST=300,spent=new Map<string,number>()
let since=0
function afford(from:string,cost:number){
  if(Date.now()-since>SPELL){spent.clear();since=Date.now()}
  const sum=(spent.get(from)??0)+cost
  spent.set(from,sum)
  return sum<=MOST
}

async function reply(way:typeof ways[string],ask:IncomingMessage,answer:ServerResponse){
  const {headers,method,socket}=ask,end=(status:number,body?:unknown)=>{answer.writeHead(status,{'Cache-Control':'no-store','Content-Type':'application/json'}).end(body&&JSON.stringify(body))}
  // index.ts has let the origin in, or not.
  if(!answer.hasHeader('Access-Control-Allow-Origin'))return end(403)
  if(method!=='POST')return end(405)
  if(!afford(headers['x-real-ip']?.toString()??socket.remoteAddress??'',way.cost))return end(429)
  // Node reads no more than what the header says.
  if(!(Number(headers['content-length'])<=way.most))return end(413)
  const parts:Buffer[]=[]
  for await(const part of ask)parts.push(part)
  const said=way.answer(Buffer.concat(parts).toString())
  end(said?200:way.none,said)
}
/** Answers what is asked of the desk, and says whether it was. */
export function serve(ask:IncomingMessage,answer:ServerResponse){
  const {url=''}=ask
  if(!Object.hasOwn(ways,url))return false
  reply(ways[url],ask,answer).catch(error=>{console.error(error);if(!answer.headersSent)answer.writeHead(500);answer.end()})
  return true
}
