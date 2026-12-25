import {copyPicture,png} from './card.js'
import {apply} from '../page/i18n.js'

// The speed cameras' pictures: the last ones are kept in the browser and shown in the menu, newest first.
export const KEEP=24
export type Shot={at:number,blob:Blob}

const opened=new Promise<IDBDatabase>((resolve,reject)=>{
  const asked=indexedDB.open('yoajo',1)
  asked.onupgradeneeded=()=>asked.result.createObjectStore('shots',{keyPath:'at'})
  asked.onsuccess=()=>resolve(asked.result);asked.onerror=()=>reject(asked.error)
})
// Where the browser keeps nothing, as in some private windows, pictures last until the page is closed.
opened.catch(()=>{})
const ask=<V>(mode:IDBTransactionMode,what:(store:IDBObjectStore)=>IDBRequest<V>)=>opened.then(db=>new Promise<V>((resolve,reject)=>{
  const asked=what(db.transaction('shots',mode).objectStore('shots'))
  asked.onsuccess=()=>resolve(asked.result);asked.onerror=()=>reject(asked.error)
}))
const drop=(at:number)=>ask('readwrite',store=>store.delete(at)).catch(()=>{})

/** The pictures of earlier visits and of this one, newest first. `changed` is called when they change. */
export function keepShots(changed:(shots:readonly Shot[])=>void){
  let shots:Shot[]=[]
  const loaded=ask<Shot[]>('readonly',store=>store.getAll()).catch(():Shot[]=>[]).then(kept=>{
    shots=[...shots,...kept.reverse()];trim();changed(shots)
  })
  function trim(){for(const {at} of shots.splice(KEEP))drop(at)}
  return {
    loaded,
    add(shot:Shot){
      shots.unshift(shot);trim();changed(shots)
      return ask('readwrite',store=>store.put(shot)).catch(()=>{})
    },
    remove(at:number){
      shots=shots.filter(shot=>shot.at!==at);changed(shots)
      return drop(at)
    },
  }
}

// The clipboard takes no JPEG.
async function asPng(blob:Blob){
  const image=await createImageBitmap(blob),canvas=document.createElement('canvas')
  canvas.width=image.width;canvas.height=image.height
  canvas.getContext('2d')!.drawImage(image,0,0)
  return png(canvas)
}

/** Fills the menu's section with the pictures. What it returns shows a new one beside the road and keeps it. */
export function createAlbum(){
  const el=(id:string)=>document.getElementById(id)!
  const section=el('shots'),list=section.querySelector('div')!,large=document.createElement('dialog'),urls=new Map<number,string>()
  large.id='shot'
  large.innerHTML='<img alt=""><div><button data-i18n="share"></button><button data-i18n="remove"></button><button data-i18n="dismiss" autofocus></button></div>'
  document.body.append(large);apply(large)
  const picture=large.querySelector('img')!,[copy,remove,close]=large.querySelectorAll('button')
  const src=({at,blob}:Shot)=>urls.get(at)??urls.set(at,URL.createObjectURL(blob)).get(at)!
  const album=keepShots(shots=>{
    section.hidden=!shots.length
    for(const [at,url] of urls)if(!shots.some(shot=>shot.at===at)){URL.revokeObjectURL(url);urls.delete(at)}
    list.replaceChildren(...shots.map(shot=>{
      const button=document.createElement('button'),small=new Image()
      small.src=src(shot);small.alt=new Date(shot.at).toLocaleString('fi')
      button.append(small)
      button.onclick=()=>{
        picture.src=src(shot)
        copy.onclick=()=>copyPicture(asPng(shot.blob),copy)
        remove.onclick=()=>{large.close();album.remove(shot.at)}
        large.showModal()
      }
      return button
    }))
  })
  close.onclick=()=>large.close()
  large.onclick=e=>{if(e.target===large)large.close()}
  // The game's own keys, M above all, would close the menu under the picture.
  large.onkeydown=e=>e.stopPropagation()
  return (shot:Shot)=>{
    album.add(shot)
    // Style.css slides it in and out. It waits, hidden, while a time trial runs or the menu is open.
    const print=new Image()
    print.id='print';print.alt='';print.src=src(shot)
    print.onanimationend=()=>print.remove()
    document.getElementById('print')?.remove()
    el('hud').append(print)
  }
}
