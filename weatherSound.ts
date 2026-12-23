import {seamless,trim,level as levelled} from './samples.js'
import {blown} from './weather.js'

// The sound of the summer's weather: rain, wind in the trees, thunder, tyres on a wet road and, when it is calm, birds
// far away. All of it is recordings from public/sounds, each fetched when it is first heard. The winter's wind is in
// samples.ts and audio.ts.
const {PI,cos,max,random,sin}=Math
const clamp=(v:number,lo=0,hi=1)=>Math.min(hi,max(lo,v))
const between=(a:number,b:number)=>a+(b-a)*random()

export type Air={
  rain:number,wet:number,wind:number // as in weather.ts
  x:number,z:number,height:number // the listener, height in metres above the ground
  roof:boolean // inside a cabin
  tyres:number // m/s of tyres rolling on a road, 0 for none
  night:number
}

/** The gusts of `lean` in weather.ts at a place, 0 to 1, so that the wind swells as the trees bend. */
export const gust=(x:number,z:number,blown:number)=>sin((x-blown)*.045+sin(z*.021)*1.5)*sin(x*.013-blown*.02+z*.037)*.5+.5

/** How loud each loop is. Drizzle hands over to rain and the breeze to the gale, so that no two of them are ever full. */
export function mix({rain,wet,wind,height,roof,tyres,night}:Air,swell:number){
  const pour=clamp((rain-.15)/.5)*PI/2,storm=clamp((wind-.55)/.4)*PI/2
  const near=1-.8*clamp(height/120),calm=clamp(1-rain*6)*clamp(1-(wind-.2)*5)
  return {
    drizzle:.2*clamp(rain/.2)*cos(pour)*near,
    rain:(.1+.2*rain)*sin(pour)*near,
    'rain-roof':roof?.3*rain**.8:0,
    breeze:.3*clamp((wind-.2)/.35)*cos(storm)*swell*near,
    gale:.5*sin(storm)*swell*near,
    'wet-road':.34*wet*clamp((tyres-2)/28)**1.3,
    'night-birds':.1*calm*(.5+.5*night)*clamp(1-height/40),
  }
}

/** Plays into `out`. Call `update` every frame, `thunder` as lightning strikes and `silence` when the game pauses. */
export function createWeatherSound(audio:BaseAudioContext,out:AudioNode,base='./sounds/'){
  const gain=(to:AudioNode,level=0)=>{const g=audio.createGain();g.gain.value=level;g.connect(to);return g}
  const filter=(to:AudioNode,hz:number)=>{const f=audio.createBiquadFilter();f.frequency.value=hz;f.Q.value=.5;f.connect(to);return f}
  // `master` runs at the vehicles' own .14, which keeps rain and wind below the engine. A cabin muffles what is outside
  // it, thunder the least.
  const master=gain(out),outside=filter(master,4200),sky=filter(master,9000)

  const takes=new Map<string,Promise<AudioBuffer>>()
  function load(name:string,shape:(take:Float32Array<ArrayBuffer>)=>Float32Array<ArrayBuffer>[]){
    let take=takes.get(name)
    if(!take){
      take=fetch(`${base}${name}.mp3`).then(r=>r.arrayBuffer()).then(b=>audio.decodeAudioData(b)).then(decoded=>{
        const data=shape(decoded.getChannelData(0)),buffer=audio.createBuffer(data.length,data[0].length,audio.sampleRate)
        data.forEach((c,i)=>buffer.copyToChannel(c,i))
        return buffer
      })
      take.catch(()=>{})
      takes.set(name,take)
    }
    return take
  }
  // The right ear hears the same loop from another point, which surrounds the listener.
  const around=(take:Float32Array<ArrayBuffer>)=>{
    const [left]=seamless([take],audio.sampleRate),at=Math.round(left.length*.43),right=new Float32Array(left.length)
    right.set(left.subarray(at));right.set(left.subarray(0,at),left.length-at)
    return [left,right]
  }
  const clap=(name:string)=>load(name,take=>levelled(trim([take]),.9,true))

  const loops=new Map<string,GainNode>()
  function loop(name:string,level:number){
    let g=loops.get(name)
    if(!g){
      if(level<.001)return
      const made=g=gain(name==='rain-roof'?master:outside)
      loops.set(name,made)
      load(name,around).then(buffer=>{
        const source=audio.createBufferSource()
        source.buffer=buffer;source.loop=true
        source.connect(made)
        source.start(audio.currentTime,random()*buffer.duration)
      }).catch(()=>{})
    }
    g.gain.setTargetAtTime(level,audio.currentTime,.4)
  }

  function update(air:Air){
    const now=audio.currentTime
    const levels=mix(air,.3+.95*gust(air.x,air.z,blown.value))
    // The birds sing for a while and rest for a while.
    levels['night-birds']*=clamp(.3+sin(now*.11)+.6*sin(now*.047+2))
    for(const [name,level] of Object.entries(levels))loop(name,level)
    outside.frequency.setTargetAtTime(air.roof?700:4200,now,.08)
    sky.frequency.setTargetAtTime(air.roof?1800:9000,now,.08)
    master.gain.setTargetAtTime(.14,now,.15)
    if(air.wind>.8)for(const name of ['thunder-near1','thunder-near2','thunder-far1','thunder-far2'])clap(name)
  }

  // Which recording of each kind comes next. They take turns, each time at another pitch, dullness and side.
  let turn=Math.floor(random()*2)
  function roll(kind:'near'|'far',at:number,level:number,metres:number){
    clap(`thunder-${kind}${1+turn%2}`).then(buffer=>{
      const late=audio.currentTime-at
      if(late>1)return
      const g=gain(sky,level),pan=audio.createStereoPanner(),source=audio.createBufferSource()
      pan.pan.value=between(-.5,.5);pan.connect(g)
      source.buffer=buffer;source.playbackRate.value=kind==='near'?between(.86,1.08):between(.72,1.05)
      source.connect(filter(pan,between(.7,1.2)*9000*(350/9000)**clamp(metres/6000)))
      source.onended=()=>g.disconnect()
      source.start(max(at,audio.currentTime))
    }).catch(()=>{})
  }
  /** Lightning struck this many metres away; its sound follows at 340 m/s. */
  function thunder(metres:number){
    const at=audio.currentTime+metres/340,level=2.2/(1+metres/800)
    turn++
    if(metres<2200){
      roll('near',at,level,metres)
      // The rest of the bolt, further off, rolls after the crack.
      roll('far',at+between(1.2,3.5),level*between(.35,.6),metres+1500)
    }else roll('far',at,level*1.5,metres)
  }
  const silence=()=>{master.gain.setTargetAtTime(0,audio.currentTime,.024)}
  return {update,thunder,silence}
}
