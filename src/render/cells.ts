/**
 * Finds what lies near a place, by squares of `size` metres. It holds numbers, such as places in a list, and gives those of a square in the order they came:
 * `for(let end=cells.at(x,z),k=cells.next(0,end);k;k=cells.next(k,end))cells.id(k)`.
 * Safari takes some hundred bytes for each small array in a Map, so this keeps eight for each number and 1 KB for each 16 by 16 squares that have any.
 */
export function grid(size:number){
  // A square has the last of its links, and the last one leads back to the first.
  const blocks=new Map<number,Int32Array>()
  let links=new Int32Array(2048),count=1
  return {
    /** Adds `id` to all squares that a box touches. */
    add(id:number,west:number,north:number,east=west,south=north){
      for(let i=Math.floor(west/size);i<=east/size;i++)for(let j=Math.floor(north/size);j<=south/size;j++){
        const key=(i>>4)*65536+(j>>4),at=(i&15)*16+(j&15)
        let block=blocks.get(key)
        if(!block)blocks.set(key,block=new Int32Array(256))
        if(2*count===links.length)links=grown(links)
        const last=block[at]
        links[2*count]=id
        links[2*count+1]=last?links[2*last+1]:count
        if(last)links[2*last+1]=count
        block[at]=count++
      }
    },
    at(x:number,z:number){
      const i=Math.floor(x/size),j=Math.floor(z/size)
      return blocks.get((i>>4)*65536+(j>>4))?.[(i&15)*16+(j&15)]??0
    },
    next:(k:number,end:number)=>k===end?0:links[2*(k||end)+1],
    id:(k:number)=>links[2*k],
  }
}
/** The same numbers in an array with twice the room. */
export function grown<A extends Int32Array|Float32Array|Float64Array>(array:A){
  const wide=new (array.constructor as new(length:number)=>A)(2*array.length)
  wide.set(array)
  return wide
}

/** The corners of all the lines that are kept for good, x and z by turns. Read it anew after each `keep`. */
export let corners=new Float64Array(1<<16)
let end=0
/** Where a line's corners begin and end in `corners`. */
export type Line={from:number,to:number}
/** Keeps a line without an array for each of its corners. */
export function keep(line:readonly (readonly number[])[]):Line{
  const from=end
  for(const [x,z] of line){
    if(end===corners.length)corners=grown(corners)
    corners[end++]=x;corners[end++]=z
  }
  return {from,to:end}
}
