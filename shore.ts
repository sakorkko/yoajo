/** Measures how far a point is inside a body of water, in metres: negative on land, and -8 anywhere further out. */
export function shoreOf(coords:number[][]){
  const xs=coords.map(p=>p[0]),zs=coords.map(p=>p[1]),west=Math.min(...xs)-8,east=Math.max(...xs)+8,north=Math.min(...zs)-8,south=Math.max(...zs)+8
  return (x:number,z:number)=>{
    if(x<west||x>east||z<north||z>south)return -8
    let d2=64,inside=false
    for(let k=0,l=coords.length-1;k<coords.length;l=k++){
      const [x0,z0]=coords[l],[x1,z1]=coords[k],dx=x1-x0,dz=z1-z0
      if((z0>z)!==(z1>z)&&x<x0+(z-z0)*dx/dz)inside=!inside
      const t=Math.min(1,Math.max(0,((x-x0)*dx+(z-z0)*dz)/(dx*dx+dz*dz)))
      d2=Math.min(d2,(x-x0-t*dx)**2+(z-z0-t*dz)**2)
    }
    return inside?Math.sqrt(d2):-Math.sqrt(d2)
  }
}
