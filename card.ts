import {time as hour} from './daytime.js'
import {put,t} from './i18n.js'
import {season} from './season.js'

const [W,H]=[1280,720]
const stamp=()=>{
  const d=new Date(),p=(n:number)=>String(n).padStart(2,'0')
  return `yoajo-${d.getFullYear()}${p(d.getMonth()+1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}.png`
}
function download(blob:Blob){
  const url=URL.createObjectURL(blob),a=document.createElement('a')
  a.href=url;a.download=stamp();a.click()
  setTimeout(()=>URL.revokeObjectURL(url),1000)
}
export const png=(canvas:HTMLCanvasElement)=>new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('No picture')),'image/png'))

/** The picture of a finished time trial that players post elsewhere: the view at the finish with the time on it. */
export function createCard(){
  const canvas=document.createElement('canvas'),view=document.createElement('canvas')
  return {
    // Call it from the frame that draws the finish. A WebGPU canvas can only be read before that frame ends, so this waits just for the drawing.
    snap(world:HTMLCanvasElement){
      queueMicrotask(()=>{
        // They have no size before the first finish, since few loadings lead to one.
        view.width=canvas.width=W;view.height=canvas.height=H
        const k=Math.max(W/world.width,H/world.height),w=world.width*k,h=world.height*k
        view.getContext('2d')!.drawImage(world,(W-w)/2,(H-h)/2,w,h)
      })
    },
    async draw({route,time,result,ride}:{route:string,time:string,result:string,ride:string}){
      const c=canvas.getContext('2d')!,x=56
      const line=(text:string,y:number,font:string,color:string)=>{c.font=font;c.fillStyle=color;c.fillText(text,x,y)}
      c.drawImage(view,0,0)
      // Dark behind the words, on the left and along the bottom, and clear of the car in the middle.
      for(const [x0,y0,x1,y1] of [[0,0,W*.44,0],[0,H,0,H-170]]){
        const shade=c.createLinearGradient(x0,y0,x1,y1)
        shade.addColorStop(0,'#070c1bd9');shade.addColorStop(1,'#070c1b00')
        c.fillStyle=shade;c.fillRect(0,0,W,H)
      }
      c.fillStyle='#ffc56e';c.fillRect(0,H-8,W,8)
      line(route,H-236,'800 32px Nunito','#ffc56e')
      line(time,H-112,'900 124px Nunito','#ffffff')
      line(result,H-68,'700 28px Nunito','#ffffff')
      line([ride,t(season),t(hour)].join(' • '),H-30,'600 24px Nunito','#bdcada')
      c.textAlign='right'
      c.font='900 54px Nunito';c.fillStyle='#ffffff';c.fillText('Yöajo',W-x,H-68)
      c.font='600 24px Nunito';c.fillStyle='#bdcada';c.fillText(location.host+location.pathname.replace(/\/$/,''),W-x,H-30)
      c.textAlign='left'
      return png(canvas)
    },
  }
}
const resets=new WeakMap<HTMLElement,number>()
/** Puts a picture on the clipboard, or downloads it where the browser won't, and tells how it went for a moment in `words`, which else read `share`. Call it straight from a click. */
export async function copyPicture(picture:Promise<Blob>,words:HTMLElement){
  const tell=(key:'copied'|'saved'|'error')=>{
    put(words,key);clearTimeout(resets.get(words))
    resets.set(words,window.setTimeout(()=>put(words,'share'),1500))
  }
  try{
    // Safari takes the promise itself, but no picture made after a wait.
    await navigator.clipboard.write([new ClipboardItem({'image/png':picture})])
    tell('copied')
  }catch{
    await picture.then(blob=>{download(blob);tell('saved')},()=>tell('error'))
  }
}
