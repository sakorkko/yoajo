import {seamless} from './samples.js'
import {output} from './volume.js'

// The secrets' sounds, on one context that starts with the first of them. The sound button mutes them.
let context:AudioContext|undefined,master:GainNode,muted=false
/** The context, and the node to connect sounds to. */
export function ear(){
  if(!context){
    context=new AudioContext()
    master=context.createGain();master.gain.value=+!muted
    master.connect(output(context))
  }
  if(context.state==='suspended')context.resume().catch(()=>{})
  return {audio:context,out:master}
}
export function hush(on:boolean){
  muted=on
  if(context)master.gain.setTargetAtTime(+!on,context.currentTime,.03)
}
/** A bell-like note: `at` seconds from now, fading over `fade` seconds, through `to` if given. */
export function bell(pitch:number,level:number,at=0,fade=.5,to?:AudioNode){
  const {audio,out}=ear(),from=audio.currentTime+at
  for(const [ratio,share] of [[1,1],[2.76,.35],[5.4,.12]]){
    const tone=audio.createOscillator(),gain=audio.createGain()
    tone.frequency.value=pitch*ratio
    gain.gain.setValueAtTime(0,from);gain.gain.linearRampToValueAtTime(level*share,from+.004);gain.gain.exponentialRampToValueAtTime(1e-4,from+fade)
    tone.connect(gain).connect(to??out)
    tone.start(from);tone.stop(from+fade)
  }
}
/** Plays public/sounds/`name`.mp3 round and round through the gain it returns, which starts silent, to `to` if given. `begun` gets it as it starts. */
export function loop(name:string,to?:AudioNode,begun?:(source:AudioBufferSourceNode)=>void){
  const {audio,out}=ear(),gain=audio.createGain()
  gain.gain.value=0;gain.connect(to??out)
  fetch(`./sounds/${name}.mp3`).then(r=>r.arrayBuffer()).then(b=>audio.decodeAudioData(b)).then(take=>{
    const [data]=seamless([take.getChannelData(0)],Math.round(audio.sampleRate*.06)),source=audio.createBufferSource()
    source.buffer=audio.createBuffer(1,data.length,audio.sampleRate);source.buffer.copyToChannel(data,0)
    source.loop=true;source.connect(gain);source.start();begun?.(source)
  }).catch(()=>{})
  return gain.gain
}
/** What plays when a secret is found. */
export function chime(){[659,784,988,1319].forEach((pitch,i)=>bell(pitch,.07,i*.11,.9))}
