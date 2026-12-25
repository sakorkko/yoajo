import type {PerspectiveCamera} from 'three/webgpu'
import {MathUtils,Vector3} from 'three/webgpu'
import {bell,ear} from './eggSounds.js'
import {crossings,line,project,rail} from '../traffic/train.js'

// What a train and the crossings sound like, all of it made here: noise for the wheels on the rails, tones for the motors
// and the horn, and a bell for the barriers. It goes the secrets' way out, which the sound button mutes.

function voices(){
  const {audio,out}=ear(),noise=audio.createBuffer(1,audio.sampleRate*5,audio.sampleRate),data=noise.getChannelData(0)
  let low=0
  for(let i=0;i<data.length;i++){const w=Math.random()*2-1;low=low*.985+w*.12;data[i]=low*.8+w*.22}
  // The seam of the loop fades over.
  const seam=Math.round(audio.sampleRate*.1)
  for(let i=0;i<seam;i++)data[i]=data[i]*Math.sqrt(i/seam)+data[data.length-seam+i]*Math.sqrt(1-i/seam)
  const place=()=>{const pan=audio.createStereoPanner();pan.connect(out);return pan}
  const filtered=(type:BiquadFilterType,frequency:number,to:AudioNode)=>{
    const filter=audio.createBiquadFilter(),gain=audio.createGain()
    filter.type=type;filter.frequency.value=frequency;gain.gain.value=0
    filter.connect(gain).connect(to)
    return {filter,gain:gain.gain}
  }
  const wheels=place(),front=place(),post=place()
  const roll=filtered('lowpass',300,wheels),hiss=filtered('bandpass',2400,wheels),motor=filtered('lowpass',900,front),horn=filtered('lowpass',1500,front)
  const source=audio.createBufferSource()
  source.buffer=noise;source.loop=true;source.loopEnd=(data.length-seam)/audio.sampleRate
  source.connect(roll.filter);source.connect(hiss.filter);source.start()
  const tone=(pitch:number,level:number,to:AudioNode)=>{
    const o=audio.createOscillator(),g=audio.createGain()
    o.type='sawtooth';o.frequency.value=pitch;g.gain.value=level
    o.connect(g).connect(to);o.start()
    return {o,pitch}
  }
  return {audio,wheels,front,post,roll,hiss,motor,horn,source,
    hums:[tone(100,.4,motor.filter),tone(201,.25,motor.filter),tone(603,.1,motor.filter)],
    blasts:[tone(311,.3,horn.filter),tone(370,.3,horn.filter),tone(466,.16,horn.filter)]}
}

/** Returns what sounds them each frame, heard from the camera. Left uncalled, as when the map is open, it falls silent. */
export function trainSound(){
  let v:ReturnType<typeof voices>|undefined,strike=0
  const p=new Vector3(),right=new Vector3(),nose=new Vector3()
  return (dt:number,camera:PerspectiveCamera)=>{
    const {train,horn}=line,ears=camera.position
    const ringing=crossings.filter(c=>c.guarded&&c.closed).map(c=>({c,d:Math.hypot(c.x-ears.x,c.z-ears.z)})).filter(({d})=>d<450)
    if(!train&&!ringing.length||!navigator.userActivation.hasBeenActive)return
    v??=voices()
    const {audio}=v,t=audio.currentTime
    right.setFromMatrixColumn(camera.matrixWorld,0)
    const side=(at:{x:number,z:number})=>{const x=at.x-ears.x,z=at.z-ears.z;return MathUtils.clamp((x*right.x+z*right.z)/(Math.hypot(x,z)+6),-1,1)*.8}
    // Each level fades out by itself unless the next frame sets it again.
    const set=(gain:AudioParam,level:number)=>{
      gain.cancelScheduledValues(t);gain.setTargetAtTime(level,t,.05);gain.setTargetAtTime(0,t+.35,.12)
    }
    if(train){
      const {dir,head,length,speed,wagons}=train,here=project(ears)
      rail(head,nose)
      rail(MathUtils.clamp(here.s,Math.min(head,head-dir*length),Math.max(head,head-dir*length)),p)
      const d=p.distanceTo(ears),far=nose.distanceTo(ears)
      // Every bogie that rolls by is heard for itself.
      let beat=0
      if(d<120)for(const {s,pivot} of wagons)for(const k of [-1,1]){const off=(s+k*pivot/2-here.s)/2.4;if(Math.abs(off)<3)beat+=Math.exp(-off*off)}
      const pace=speed/38,loud=(train.passenger?.75:1)*(.45+.55*pace)
      set(v.roll.gain,loud*(.62+.75*beat*Math.min(1,14/(d+4)))/(1+(d/16)**1.25))
      v.roll.filter.frequency.setTargetAtTime(180+900/(1+d/45),t,.1)
      set(v.hiss.gain,loud*(.3+.4*beat)*pace/(1+(d/11)**2))
      v.wheels.pan.setTargetAtTime(side(p),t,.05)
      // Higher as it comes and lower as it goes.
      const coming=(far-rail(head+dir*speed*.1,p).distanceTo(ears))/.1,shift=343/(343-MathUtils.clamp(coming,-60,60))
      v.source.playbackRate.setTargetAtTime(.75+.25*shift*pace,t,.05)
      for(const {o,pitch} of v.hums)o.frequency.setTargetAtTime(pitch*shift*(.6+.4*pace),t,.04)
      for(const {o,pitch} of v.blasts)o.frequency.setTargetAtTime(pitch*shift,t,.04)
      set(v.motor.gain,.1/(1+(far/22)**1.6))
      set(v.horn.gain,horn>0?.34/(1+(far/150)**1.4):0)
      v.horn.filter.frequency.setTargetAtTime(350+1500/(1+far/260),t,.05)
      v.front.pan.setTargetAtTime(side(nose),t,.05)
    }
    strike-=dt
    if(ringing.length&&strike<=0){
      const {c,d}=ringing.sort((a,b)=>a.d-b.d)[0]
      strike=.42
      v.post.pan.setTargetAtTime(side(c),t,.02)
      bell(1130,.2/(1+(d/22)**1.5),.01,.55,v.post)
    }
  }
}
