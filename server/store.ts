import {createCipheriv,createDecipheriv,createHash} from 'node:crypto'
import {DatabaseSync} from 'node:sqlite'
import {rises,type Result,type Row} from './boards.ts'
import {randomCode} from './protocol.ts'

// What the server keeps, in one file of SQLite: the leaderboards, and saves on their way from one device to another. Of a player it knows the
// nickname and a hash of the page's secret.

// Each step takes the file on from the version before it, which the file itself keeps. Never change one that has been live: add another.
const STEPS=[`
  CREATE TABLE players(key BLOB PRIMARY KEY,name TEXT NOT NULL) WITHOUT ROWID;
  CREATE TABLE results(board TEXT,key BLOB REFERENCES players,value REAL NOT NULL,ride TEXT NOT NULL,pro INTEGER NOT NULL,at INTEGER NOT NULL,PRIMARY KEY(board,key)) WITHOUT ROWID;
  CREATE TABLE saves(code BLOB PRIMARY KEY,data BLOB NOT NULL,until INTEGER NOT NULL);
`]
const DAY=864e5
/** Bytes of saves that may wait at once. */
const ROOM=2e8
const hash=(text:string)=>createHash('sha256').update(text).digest()
// A save has the player's secret in it, so it lies here locked with its code, of which only a hash is kept. A code locks one save, so the nonce may stay the same.
const lock=(code:string)=>['aes-256-gcm',hash('lock '+code),Buffer.alloc(12)] as const

/** Opens the file at `path`, or keeps all in memory without one. */
export function openStore(path=':memory:'){
  const db=new DatabaseSync(path)
  const version=Number(db.prepare('PRAGMA user_version').get()!.user_version)
  STEPS.slice(version).forEach((step,i)=>db.exec(`BEGIN;${step};PRAGMA user_version=${version+i+1};COMMIT`))
  const named=db.prepare('INSERT INTO players VALUES(?,?) ON CONFLICT DO UPDATE SET name=excluded.name')
  const bettered=db.prepare(`INSERT INTO results VALUES(?,?,?,?,?,?) ON CONFLICT DO UPDATE SET value=excluded.value,ride=excluded.ride,pro=excluded.pro,at=excluded.at
    WHERE CASE WHEN ? THEN excluded.value>value ELSE excluded.value<value END`)
  // The value is turned round for a board whose best is the highest.
  const ranked=db.prepare(`SELECT * FROM (SELECT row_number() OVER (ORDER BY value*?,at) rank,name,ride,pro,value,at,key IS ? mine FROM results JOIN players USING(key) WHERE board=?)
    WHERE rank<=10 OR mine ORDER BY rank`)
  const old=db.prepare('DELETE FROM saves WHERE until<?'),held=db.prepare('SELECT total(length(data)) bytes FROM saves')
  const laid=db.prepare('INSERT INTO saves VALUES(?,?,?)'),taken=db.prepare('DELETE FROM saves WHERE code=? AND until>=? RETURNING data')
  return {
    /** Gives a player their name on every board, and those of the results that beat their own. */
    add(key:string,name:string,results:Result[]){
      const who=hash(key)
      db.exec('BEGIN')
      try{
        named.run(who,name)
        for(const {board,value,ride,pro,at} of results)bettered.run(board,who,value,ride,+pro,at,+rises(board))
        db.exec('COMMIT')
      }catch(error){db.exec('ROLLBACK');throw error}
    },
    /** The ten best of a board, and after them the player with this secret, if they are farther down. */
    board:(board:string,key?:string)=>ranked.all(rises(board)?-1:1,key?hash(key):null,board).map(row=>({...row,pro:!!row.pro,mine:!!row.mine}) as Row),
    /** Keeps a save for a day and returns its code, or nothing if there is no room. */
    lay(save:string,now=Date.now()){
      old.run(now)
      if(Number(held.get()!.bytes)+save.length>ROOM)return
      const code=randomCode(),cipher=createCipheriv(...lock(code)),data=Buffer.concat([cipher.update(save,'utf8'),cipher.final()])
      laid.run(hash(code),Buffer.concat([cipher.getAuthTag(),data]),now+DAY)
      return code
    },
    /** Hands out the save with this code, once. */
    take(code:string,now=Date.now()){
      const data=taken.get(hash(code),now)?.data as Uint8Array|undefined
      if(!data)return
      const plain=createDecipheriv(...lock(code)).setAuthTag(data.subarray(0,16))
      return plain.update(data.subarray(16),undefined,'utf8')+plain.final('utf8')
    },
  }
}
