// What lies over the game, and the keys held in it. walker.active says whether the player walks or rides; on top of
// that at most one overlay is open. main.ts creates this once with the effects only the page has, reads `open` to
// know what the player sees, and changes it through toggle, photo and show, so every way in or out cleans up alike.
export type Overlay='garage'|'map'|'graphics'|'photo'
type Effects={
  screens:Record<Overlay,{enter():void,exit():void}>
  loadPhoto():Promise<unknown>
  photoBlocked():boolean
  horn(down:boolean):void
  // Cuts the horn off, where horn(false) lets it finish.
  stopHorn():void
  // Everything else that ends with a mode: the engine sound, the pointer lock, the drawn radar.
  leave():void
}

export function createMode(fx:Effects){
  let open:Overlay|undefined
  const keys=new Set<string>()
  // Forgetting a held KeyH also means its keyup does nothing, so the horn has to stop here.
  function drop(){keys.clear();fx.stopHorn()}
  function clean(){drop();fx.leave()}
  // Closes whatever is open and opens `next`, if any. `open` changes first, so the screens see where they are going.
  // With nothing open or opening, as when a trial restarts, the player keeps driving with the keys they hold.
  function show(next?:Overlay){
    if(open||next)drop()
    fx.leave()
    const last=open
    open=next
    if(last)fx.screens[last].exit()
    if(next)fx.screens[next].enter()
  }
  const canPhoto=()=>!open&&!fx.photoBlocked()
  // Losing focus drops held keys so the car can't drive on by itself.
  window.addEventListener('blur',drop)
  return {
    get open(){return open},
    show,
    toggle(name:Overlay){show(open===name?undefined:name)},
    // Loads on first use; whatever the player opened meanwhile wins.
    async photo(){
      if(!canPhoto())return
      await fx.loadPhoto()
      if(canPhoto())show('photo')
    },
    // For getting in or out of the vehicle, which leaves the overlay alone.
    clean,
    held:(...codes:string[])=>codes.some(c=>keys.has(c)),
    press(code:string){
      keys.add(code)
      if(code==='KeyH')fx.horn(true)
    },
    release(code:string){
      if(keys.delete(code)&&code==='KeyH')fx.horn(false)
    },
  }
}
