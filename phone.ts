/** Whether this is a phone. Its browser ends a page that takes much more memory than 1 GB, so there the pictures are half as fine, which its screen does not show. */
export const phone=matchMedia('(pointer:coarse)').matches&&Math.min(screen.width,screen.height)<500
/** Whether it is an iPhone, whose browser is the one that has gestures. */
export const safari=phone&&'GestureEvent' in window
export const fineness=phone?.5:1
/** Gives an array's memory back at once. The browser would only clear it away after a long step of the loading. */
export const release=({buffer}:ArrayBufferView)=>{const whole=buffer as ArrayBuffer;if(!whole.detached)whole.transfer(0)}
/** How many pixels one of style.css is on this screen: 1, or more in a large window. */
export const unit=()=>parseFloat(getComputedStyle(document.documentElement).fontSize)/10
/** The address of a picture that `public/small` has half as large for phones. */
export const large=(file:string)=>(phone?'./small/':'./')+file
