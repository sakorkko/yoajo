// How far the loading has come, as a share of its time and not of its steps, so that the bar moves evenly. It goes from what is left: the
// steps' usual times, corrected by how long this machine has taken over those it has done and by what the step at hand says of itself.

/** The steps of the loading in their order, and what each usually takes in ms. Only what they are to each other matters much. */
export type Times=Record<string,number>
export function createPace(usual:Times){
  const steps=Object.keys(usual),took:Times={}
  let now=0,step=0,since=0,done=0,shown=0
  // The first step is the network's, which says nothing of how fast the machine is.
  function slower(){
    let was=400,is=400
    for(const name of steps.slice(1,step)){was+=usual[name];is+=took[name]??usual[name]}
    return is/was
  }
  function left(){
    const all=slower(),span=usual[steps[step]]*(step?all:1),t=now-since
    // Without word from the step itself its last fifth takes ever longer.
    const here=done?(1-done)*((1-done)*span+t):t<.8*span?span-t:.2*span*Math.exp(.8-t/span)
    return here+steps.slice(step+1).reduce((sum,name)=>sum+usual[name]*all,0)
  }
  return {
    took,
    /** The next step begins. */
    enter(name:string,at:number){took[steps[step]]=Math.round(at-since);step=Math.max(step,steps.indexOf(name));since=at;done=0},
    /** The step at hand is this far, 0 to 1. */
    reached(share:number){done=Math.max(done,Math.min(share,1))},
    /** The share to show at a time in ms from the start. It never goes back and never gets to 1. */
    share(at:number){
      const passed=at-now;now=at
      if(passed>0)shown+=(1-shown)*passed/(passed+left())
      return shown
    },
    /** What it will be in so many ms if all goes on like this. */
    soon(ms:number){return shown+(1-shown)*ms/(ms+left())},
  }
}

let since=performance.now()
/** Lets the page show how far the loading is, if a long step has kept it busy for a while. Call it often. */
export function breathe(){
  if(performance.now()-since<100)return
  return new Promise<void>(resolve=>setTimeout(()=>{since=performance.now();resolve()}))
}
