/** Measures how far a point is inside a body of water, in metres: negative on land, and -8 anywhere further out. Further rings are its islands. */
export function shoreOf(coords:number[][],holes:number[][][]=[]){
  const xs=coords.map(p=>p[0]),zs=coords.map(p=>p[1]),west=Math.min(...xs)-8,east=Math.max(...xs)+8,north=Math.min(...zs)-8,south=Math.max(...zs)+8
  // The edges that come within 8 m of each band of 32 m from north to south.
  const bands=Array.from({length:Math.ceil((south-north)/32)},(_,i)=>[coords,...holes].flatMap(ring=>ring.flatMap(([x1,z1],k)=>{
    const [x0,z0]=ring.at(k-1)!
    return Math.max(z0,z1)>north+i*32-8&&Math.min(z0,z1)<north+i*32+40?[[x0,z0,x1,z1]]:[]
  })))
  return (x:number,z:number)=>{
    if(x<west||x>east||z<north||z>=south)return -8
    let d2=64,inside=false
    for(const [x0,z0,x1,z1] of bands[Math.floor((z-north)/32)]){
      const dx=x1-x0,dz=z1-z0
      if((z0>z)!==(z1>z)&&x<x0+(z-z0)*dx/dz)inside=!inside
      const t=Math.min(1,Math.max(0,((x-x0)*dx+(z-z0)*dz)/(dx*dx+dz*dz)))
      d2=Math.min(d2,(x-x0-t*dx)**2+(z-z0-t*dz)**2)
    }
    return inside?Math.sqrt(d2):-Math.sqrt(d2)
  }
}
