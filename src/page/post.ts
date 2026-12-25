/** The address of the game's server, if the page was built with one. */
export const server:string|undefined=import.meta.env.VITE_SERVER
/** Asks the server's desk (server/desk.ts) one thing. Throws the answer's status, or 0 if there was none; a host that sleeps may take a minute. */
export async function post<T>(way:'results'|'board'|'save'|'open',body:string){
  const answer=await fetch(`${server}/${way}`,{method:'POST',body,signal:AbortSignal.timeout(6e4)}).catch(()=>{throw 0})
  if(!answer.ok)throw answer.status
  return await answer.json() as T
}
