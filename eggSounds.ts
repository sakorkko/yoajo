import {output} from './volume.js'

// The secrets' sounds, all synthesised, on one context that starts with the first of them. The sound button mutes them.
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
/** A bell-like note: `at` seconds from now, fading over `fade` seconds. */
export function bell(pitch:number,level:number,at=0,fade=.5){
  const {audio,out}=ear(),from=audio.currentTime+at
  for(const [ratio,share] of [[1,1],[2.76,.35],[5.4,.12]]){
    const tone=audio.createOscillator(),gain=audio.createGain()
    tone.frequency.value=pitch*ratio
    gain.gain.setValueAtTime(0,from);gain.gain.linearRampToValueAtTime(level*share,from+.004);gain.gain.exponentialRampToValueAtTime(1e-4,from+fade)
    tone.connect(gain).connect(out)
    tone.start(from);tone.stop(from+fade)
  }
}
/** What plays when a secret is found. */
export function chime(){[659,784,988,1319].forEach((pitch,i)=>bell(pitch,.07,i*.11,.9))}
