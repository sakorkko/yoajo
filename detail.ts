import data from './detail.json' with {type:'json'}

// Where the 2 m elevation model departs from the 10 m surveys in elevation.ts and strips.ts: embankments, cuttings, ditches,
// river banks and pits. It lies on posts 4 m apart, in squares of 4 by 4 posts that are listed only where the surveys are off
// by more than a few tenths of a metre, along the roads by less.
//
// NLS Finland Elevation model 2 m, sheets S4244, S4421, S4422 and T4311, CC BY 4.0; see public/credits.txt.
//
// The squares come row by row from north to south. `blocks` has a character for each, how many squares on it lies from the one
// before, plus 34, where a ~ stands for 90 more. `steps` has one for each post, the step from the post before in its row, .1 m, plus 80. The
// first post of a row steps from the first of the row above.
const GAP=4,SIDE=4,WEST=-1600,NORTH=-9600,across=1250
const squares=new Int32Array(across*1200),heights=new Float32Array(data.steps.length)
{
  let at=-1,n=0
  for(const c of data.blocks){
    if(c==='~'){at+=90;continue}
    at+=c.charCodeAt(0)-34
    squares[at]=n+1
    for(let row=0,first=0;row<SIDE;row++)for(let i=0,h=first;i<SIDE;i++){
      h+=data.steps.charCodeAt(n)-80
      if(!i)first=h
      heights[n++]=h/10
    }
  }
}
const post=(i:number,j:number)=>{
  const at=squares[(j>>2)*across+(i>>2)]
  return at?heights[at-1+(j&3)*SIDE+(i&3)]:0
}
/** How much higher the ground is than the 10 m survey has it, in metres. */
export function detail(x:number,z:number){
  const u=(x-WEST)/GAP,v=(z-NORTH)/GAP,i=Math.floor(u),j=Math.floor(v),s=u-i,t=v-j
  if(i<0||j<0||i>=across*SIDE-1||j>=4799)return 0
  return (post(i,j)*(1-s)+post(i+1,j)*s)*(1-t)+(post(i,j+1)*(1-s)+post(i+1,j+1)*s)*t
}
