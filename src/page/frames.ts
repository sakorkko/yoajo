import {decimal} from './i18n.js'
import {unit} from './phone.js'

// How long the frames of the last ten seconds took, for the counter in the corner and the graphics screen.
const SPAN=10_000,MOST=2400,times=new Float32Array(MOST)
let next=0,kept=0
/** Notes the time from one frame to the next, in ms. A hidden tab's pause is no frame. */
export function note(ms:number){
  if(ms<=0||ms>1000)return
  times[next]=ms;next=(next+1)%MOST;kept=Math.min(MOST,kept+1)
}
/** The frames of the last `span` ms, the newest first. */
function* recent(span:number){
  for(let i=1,past=0;i<=kept&&past<span;i++){const ms=times[(next-i+MOST)%MOST];past+=ms;yield ms}
}
/** The mean frame of the last `span` ms, and the mean of its slowest hundredth. */
export function summary(span=SPAN){
  const all=[...recent(span)].sort((a,b)=>b-a),mean=(l:number[])=>l.reduce((sum,ms)=>sum+ms,0)/Math.max(1,l.length)
  return {mean:mean(all),slowest:mean(all.slice(0,Math.ceil(all.length/100)))}
}

/** Draws the last ten seconds as a line, the newest at the right, over marks at 60 and 30 frames a second. */
export function graph(canvas:HTMLCanvasElement){
  const px=Math.min(devicePixelRatio,2)*unit(),w=canvas.clientWidth/unit(),h=canvas.clientHeight/unit(),c=canvas.getContext('2d')!
  if(canvas.width!==Math.round(w*px)||canvas.height!==Math.round(h*px)){canvas.width=Math.round(w*px);canvas.height=Math.round(h*px)}
  c.setTransform(px,0,0,px,0,0);c.clearRect(0,0,w,h)
  const top=42,left=48,y=(ms:number)=>h-1.5-(h-3)*Math.min(ms,top)/top
  c.font='700 11px Nunito';c.textBaseline='middle'
  for(const ms of [1000/60,1000/30]){
    c.fillStyle='#a9bccd40';c.fillRect(left,Math.round(y(ms)),w-left,1)
    c.fillStyle='#bdcada';c.fillText(decimal(ms,1)+' ms',0,y(ms))
  }
  // The longest frame in each pixel's stretch of time, so that no stutter falls between two.
  const line=new Path2D()
  let past=0,x=w,longest=0,first=true
  for(const ms of recent(SPAN)){
    longest=Math.max(longest,ms);past+=ms
    const to=Math.max(left,w-(w-left)*past/SPAN)
    if(x-to<1&&!first)continue
    if(first)line.moveTo(x,y(longest))
    x=to;first=false
    line.lineTo(x,y(longest));longest=0
  }
  c.lineWidth=1.75;c.lineJoin='round';c.strokeStyle='#ffc56e';c.stroke(line)
}
