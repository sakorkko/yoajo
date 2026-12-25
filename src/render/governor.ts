// Holds a frame rate with the best picture that allows, without the page: what it may give up is a list of rungs, the least missed first,
// and it is told of every frame. graphics.ts has the rungs and puts what is taken into effect.

/** One thing to give up, and which share of the processor's and of the graphics card's time for a frame that saves, as measured. One with `over` goes only where frames take longer than so many ms, whatever the target. */
export type Rung={name:string,cpu:number,gpu:number,over?:number}
/** How long after the last one a frame came, how long this thread and the graphics card worked on it, all in ms, and whether the player is out driving, since nothing else counts. */
export type Frame={gap:number,work:number,gpu:number,driving:boolean}
type Side='cpu'|'gpu'

// In ms: how much is judged at once, how long to let things calm down first, how long there must be room before something comes back, how long
// before that is tried without knowing, and how soon after it a miss counts as its fault, for how long it then stays away at first and at most.
const WINDOW=500,CALM=900,ROOM=3000,TRY=30_000,FAULT=20_000,AWAY=30_000,LONGEST=480_000
// The share of a frame's time to fill when something goes and when something comes back, what counts as missing it, and no screen is so slow that the
// picture should fill more time than this.
const LESS=.9,FILL=.82,MISSED=1.08,SLOWEST=17

const at=(sorted:number[],share:number)=>sorted[Math.min(sorted.length-1,Math.floor(sorted.length*share))]
const sorted=(l:number[])=>[...l].sort((a,b)=>a-b)

/** Watches the frames for a `target` in frames a second. `taken` has the names of the rungs that are given up, and changes when the function it returns says so. With `gentle` it gives up less at once and only after longer, for a phone, whose browser stops for a moment now and then, and leaves it more room. */
export function createGovernor(ladder:readonly Rung[],taken:Set<string>,target:()=>number,gentle=false){
  const share=gentle?.9:1
  let calm=0,past=0,gaps:number[]=[],works:number[]=[],gpus:number[]=[],now=0,late=0,held=0,room=0,still=0,limit=0,goal=0
  // When each rung came back last, how long it stays away once it had to go again soon, and until when.
  const back=new Map<string,number>(),away=new Map<string,number>(),until=new Map<string,number>()
  const again=()=>{calm=past=0;gaps=[];works=[];gpus=[]}
  function down(side:Side,need:number,mean:number){
    let left=1,changed=false
    for(const rung of ladder){
      if(left<=1-need)break
      if(taken.has(rung.name)||!rung[side]||mean<(rung.over??0))continue
      const {name}=rung,since=now-(back.get(name)??-Infinity)
      if(since<FAULT){const wait=Math.min(LONGEST,2*(away.get(name)??AWAY/2));away.set(name,wait);until.set(name,now+wait)}
      taken.add(name);left*=1-rung[side];changed=true
    }
    return changed
  }
  function up(cpu:number,gpu:number,most:number){
    const rung=ladder.findLast(r=>taken.has(r.name)&&(until.get(r.name)??0)<=now&&Math.max(cpu/(1-r.cpu),gpu/(1-r.gpu))<=most)
    if(!rung)return false
    taken.delete(rung.name);back.set(rung.name,now)
    return true
  }
  function judge(){
    // Without the longest tenth, which are hitches.
    const steady=sorted(gaps).slice(0,Math.ceil(gaps.length*.9)),mean=steady.reduce((sum,ms)=>sum+ms,0)/steady.length,cpu=at(sorted(works),.6),gpu=at(sorted(gpus),.6),busy=Math.max(cpu,gpu),budget=1000/target()
    if(goal!==budget){goal=budget;away.clear();until.clear();late=held=room=still=0}
    if(mean<limit*.93)limit=0
    // A frame that waits for the screen takes less than twice what it needs, unless one refresh takes that long. So this is the screen's own pace, or that of a browser that saves power.
    if(busy<.48*mean&&at(steady,.9)-at(steady,.1)<.15*mean){if(++held>2)limit=mean}else held=0
    const due=Math.max(budget,limit),aim=Math.max(budget,Math.min(limit,SLOWEST))
    if(mean>due*MISSED){
      if(held)return false
      room=still=0
      // The processor also has work that passes, such as the woods that come into sight. So it gets more time, and gives up less at once.
      const side:Side=gpu>cpu?'gpu':'cpu',card=side==='gpu'
      if(++late<(card&&!gentle?2:4))return false
      late=0
      const need=Math.min(card?gentle?.2:.5:.12,1-LESS*due/(busy>LESS*due?busy:mean))
      // The other one has a part in it only if it is late as well, or nearly as busy while neither clock knows why. Nothing with `over` goes on such a guess.
      return down(side,need,mean)||(Math.min(cpu,gpu)>LESS*due||busy<=LESS*due&&Math.min(cpu,gpu)>.6*busy)&&down(card?'cpu':'gpu',need,0)
    }
    late=0;room+=WINDOW;still+=WINDOW
    if(room>ROOM&&up(cpu,gpu,FILL*share*aim)){room=ROOM-1000;return true}
    // The clocks may show too much, as a card that has little to do runs slower.
    if(still>TRY&&up(cpu,gpu,share*aim)){room=still=0;return true}
    return false
  }
  /** Takes a frame and says whether `taken` has changed. */
  return ({gap,work,gpu,driving}:Frame)=>{
    if(!driving||gap>1000){again();return false}
    if((calm+=gap)<CALM)return false
    now+=gap;past+=gap;gaps.push(gap);works.push(work);gpus.push(gpu)
    if(past<WINDOW||gaps.length<8)return false
    const changed=judge()
    if(changed)again();else{past=0;gaps=[];works=[];gpus=[]}
    return changed
  }
}
