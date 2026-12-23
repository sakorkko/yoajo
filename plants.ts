import * as T from 'three/webgpu'
import {attribute,cameraPosition,cos,float,mix,positionGeometry,positionViewDirection,sin,smoothstep,texture,time,transformNormalToView,varying,vec2,vec3} from 'three/tsl'
import {altitude} from './elevation.js'
import {ditch} from './ditches.js'
import {drop} from './levels.js'
import {onRailway} from './railway.js'
import {at,outlines} from './sideroads.js'
import {snow,white} from './season.js'
import {onGrass} from './surfaces.js'
import town from './town.js'
import type {Tree} from './trees.js'
import vegetation from './vegetation.json' with {type:'json'}

// The grass, flowers and bushes of all the land: the roadsides, what vegetation.json says grows in the open, and the
// undergrowth of the woods. There would be millions of plants, so only those within REACH of the camera exist: they are sown
// a square of land at a time, the same way each time, and fewer of them stand the farther off the square is.

// Cells of plants.webp, four a row: what grows in summer, and what is left standing of it in winter (undefined under the snow).
const GRASS=0,SEDGE=1,FIREWEED=2,YELLOW=3,UMBEL=4,WILLOW=5,BIRCH=6,LOW=7
const REACH=115,size=23,most=45000,span=Math.ceil(REACH/size)
const key=(i:number,j:number)=>i*65536+j
const hash=(a:number,b:number)=>{const s=Math.sin(a*127.1+b*311.7)*43758.5453;return s-Math.floor(s)}
// Smooth noise, 0 to 1, for where a kind grows in a patch.
function patch(x:number,z:number,n:number){
  const i=Math.floor(x),j=Math.floor(z),u=x-i,v=z-j,s=u*u*(3-2*u),t=v*v*(3-2*v),h=(a:number,b:number)=>hash(i+a+n*57,j+b)
  return (h(0,0)*(1-s)+h(1,0)*s)*(1-t)+(h(0,1)*(1-s)+h(1,1)*s)*t
}

// What grows where, outlined on the orthophoto; a later area lies on top of an earlier one. Each square knows the ones that touch it.
type Area={kind:string,coords:number[]}
const areas=new Map<number,Area[]>()
for(const [kind,...coords] of vegetation as [string,...number[]][]){
  const xs=coords.filter((_,i)=>i%2===0),zs=coords.filter((_,i)=>i%2)
  for(let i=Math.floor(Math.min(...xs)/size);i<=Math.max(...xs)/size;i++)for(let j=Math.floor(Math.min(...zs)/size);j<=Math.max(...zs)/size;j++){
    const list=areas.get(key(i,j))
    if(list)list.unshift({kind,coords});else areas.set(key(i,j),[{kind,coords}])
  }
}
function within({coords:c}:Area,x:number,z:number){
  let odd=false
  for(let i=0,j=c.length-2;i<c.length;j=i,i+=2)if(c[i+1]>z!==c[j+1]>z&&x<c[i]+(z-c[i+1])/(c[j+1]-c[i+1])*(c[j]-c[i]))odd=!odd
  return odd
}
const grows=(x:number,z:number)=>onGrass(x,z)&&!onRailway(x,z)
// Plants a square metre. Where nobody has outlined anything it is `rough`, or a `yard` near a house.
const thick:Record<string,number>={lawn:.12,yard:.12,meadow:1.4,crop:1.5,wet:1.5,scrub:.9,rough:.5,bare:0},STEP=.8
// How much of a square's plants stand, by its distance from the camera in squares.
const share=(d:number)=>Math.min(1,1.25-.21*d)

export function addPlants(scene:T.Scene,trees:Tree[],picture:HTMLImageElement){
  const map=new T.Texture(picture)
  map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;map.needsUpdate=true
  const rows=new Map<number,[line:number,row:number][]>(),wood=new Map<number,Tree[]>()
  const put=<V>(to:Map<number,V[]>,x:number,z:number,v:V)=>{
    const k=key(Math.floor(x/size),Math.floor(z/size)),list=to.get(k)
    if(list)list.push(v);else to.set(k,[v])
  }
  outlines.forEach(({line:{profile:{ditch,surface,rank}},rows:stations},l)=>{
    if(ditch||surface==='gravel'&&rank>=3)stations.forEach(({x,z,double},r)=>double||put(rows,x,z,[l,r]))
  })
  for(const tree of trees)if(tree.kind!=='bush')put(wood,tree.x,tree.z,tree)
  const homes=new Set(town.buildings.flatMap(([,,[[x,z]]])=>[-1,0,1].flatMap(a=>[-1,0,1].map(b=>key(Math.floor(x/size)+a,Math.floor(z/size)+b)))))

  // Tall grass with flowers in patches among it.
  function wild(x:number,z:number,h:(m:number)=>number):[kind:number,height:number]{
    if(h(7)<.45&&patch(x*.035,z*.035,2)>.78)return [FIREWEED,.8+.55*h(6)]
    if(h(7)<.3&&patch(x*.05,z*.05,3)>.62)return [UMBEL,.6+.45*h(6)]
    if(h(7)<.3&&patch(x*.06,z*.06,4)>.62)return [YELLOW,.5+.35*h(6)]
    return [patch(x*.09,z*.09,1)>.55?SEDGE:GRASS,.45+.55*h(6)]
  }
  function sow(i:number,j:number){
    const plants:number[][]=[]
    // A negative shade is for what is harvested before the winter.
    const plant=(x:number,z:number,kind:number,height:number,seed:number,sign=1)=>plants.push([x,altitude(x,z)-drop.land-.04,z,height,seed*40,kind,sign*(.8+.4*hash(seed,3)),hash(seed,4)])
    for(const [l,r] of rows.get(key(i,j))??[]){
      const {line:{profile:{shoulder,half,ditch:deep,walk=0}},rows:stations}=outlines[l],row=stations[r]
      for(const side of [-1,1])for(let n=0;n<(deep?64:18);n++){
        const seed=l*31.7+r*2.39+n*.0713+side*.31,h=(m:number)=>hash(seed,m)
        // Thicker towards the road, where the camera is.
        const o=deep?.15+6.6*h(1)**1.25:.1+2.4*h(1),along=(h(2)-.5)*3
        const [px,pz]=at(row,side*(Math.max(row.w,half)+shoulder+(side>0&&walk?.2+walk:0)+o)),x=px-row.nz*along,z=pz+row.nx*along
        // Where nothing is dug the verge is mown, in front of houses and at junctions.
        const mown=deep&&!ditch(x,z)&&o<5.3
        if(mown&&h(5)>.3||!grows(x,z))continue
        if(mown||o<.9||!deep)plant(x,z,patch(x*.09,z*.09,1)>.55?SEDGE:GRASS,.16+.2*h(6),seed)
        else if(o>4.6&&h(8)<.05&&patch(x*.05,z*.05,5)>.48)plant(x,z,h(9)<.6?WILLOW:BIRCH,1+1.5*h(6),seed)
        else plant(x,z,...wild(x,z,h),seed)
      }
    }
    const here=areas.get(key(i,j)),stand=wood.get(key(i,j))??[],closed=stand.length>5,home=homes.has(key(i,j))
    const area=(x:number,z:number)=>here?.find(a=>within(a,x,z))?.kind
    // The open land. In a wood only what is outlined there is open.
    if(here||!closed)for(let a=0;a<size;a+=STEP)for(let b=0;b<size;b+=STEP){
      const seed=i*17.3+j*5.77+a*3.19+b*.0837,h=(m:number)=>hash(seed,m),x=i*size+a+STEP*h(1),z=j*size+b+STEP*h(2),kind=area(x,z)??(closed?'bare':home?'yard':'rough')
      if(h(5)>thick[kind]*STEP*STEP||!grows(x,z))continue
      if(kind==='lawn'||kind==='yard')plant(x,z,h(7)<.25?UMBEL:h(7)<.4?YELLOW:GRASS,.1+.1*h(6),seed)
      else if(kind==='crop')plant(x,z,GRASS,.5+.15*h(6),seed,-1)
      else if(kind==='wet')plant(x,z,SEDGE,.8+.6*h(6),seed)
      else if(kind==='scrub'&&h(8)<.2)plant(x,z,h(9)<.6?WILLOW:BIRCH,1+2*h(6)**2,seed)
      else plant(x,z,...wild(x,z,h),seed)
    }
    // Under the trees, where they stand close enough to be a wood.
    if(closed)for(const [t,tree] of stand.entries())for(let n=0;n<10;n++){
      const seed=i*17.3+j*5.77+t*.619+n*.083,h=(m:number)=>hash(seed,m),a=h(1)*6.283,d=.5+4*h(2),x=tree.x+Math.cos(a)*d,z=tree.z+Math.sin(a)*d
      if(area(x,z)||home&&!here||!grows(x,z))continue
      const kind=h(3)<.6?LOW:h(3)<.78?GRASS:h(3)<.9?WILLOW:BIRCH
      plant(x,z,kind,kind===LOW?.7+.6*h(4):kind===GRASS?.4+.4*h(4):.9+2*h(4)**2,seed)
    }
    // The ones that also stand from afar come first.
    return new Float32Array(plants.sort((a,b)=>a[7]-b[7]).flat())
  }

  const quad=new T.InstancedBufferGeometry()
  quad.setAttribute('position',new T.Float32BufferAttribute([-.5,0,0,.5,0,0,-.5,1,0,.5,1,0, 0,0,-.5,0,0,.5,0,1,-.5,0,1,.5],3))
  quad.setAttribute('uv',new T.Float32BufferAttribute([0,0,1,0,0,1,1,1,0,0,1,0,0,1,1,1],2))
  quad.setIndex([0,1,2,1,3,2,4,5,6,5,7,6])
  const data=new T.InstancedInterleavedBuffer(new Float32Array(most*8),8)
  data.setUsage(T.DynamicDrawUsage)
  quad.setAttribute('spot',new T.InterleavedBufferAttribute(data,4,0));quad.setAttribute('look',new T.InterleavedBufferAttribute(data,4,4))
  quad.instanceCount=0
  const spot=attribute<'vec4'>('spot','vec4'),look=attribute<'vec4'>('look','vec4'),{x:turn,y:kind,z:signed,w:luck}=look,shade=signed.abs()
  const leafy=kind.greaterThan(WILLOW-.5),low=kind.greaterThan(LOW-.5),flower=kind.greaterThan(SEDGE+.5)
  // In winter half of the stalks stand out of the snow, dry, and the bushes are bare.
  const cell=mix(kind,leafy.select(kind.add(5),flower.select(float(9),float(8))),snow)
  const left=low.select(float(0),leafy.select(float(1),luck.lessThan(.55).and(signed.greaterThan(0)).select(flower.select(float(.85),float(.65)),float(0))))
  // They shrink away with the distance, one by one, before their square leaves them out.
  const far=spot.xz.sub(cameraPosition.xz).length(),end=float(1.25-.04).sub(luck).mul(size/.21).min(REACH),height=spot.w.mul(mix(1,left,snow)).mul(smoothstep(end,end.mul(.85),far))
  const p=positionGeometry,wide=height.mul(leafy.select(float(1.1),flower.select(float(1.5),float(2.1)))),x=p.x.mul(cos(turn)).sub(p.z.mul(sin(turn))),z=p.x.mul(sin(turn)).add(p.z.mul(cos(turn)))
  const sway=sin(time.mul(1.7).add(spot.x.mul(.35)).add(spot.z.mul(.2)).add(luck.mul(2))).mul(p.y.mul(p.y)).mul(height).mul(.05)
  const material=new T.MeshLambertNodeMaterial({side:T.DoubleSide,alphaTest:.35,alphaToCoverage:true})
  material.positionNode=spot.xyz.add(vec3(x.mul(wide).add(sway),p.y.mul(height),z.mul(wide).add(sway.mul(.6))))
  const inCell=attribute<'vec2'>('uv','vec2').mul(.98).add(.01),column=cell.mod(4),line=cell.div(4).floor()
  const drawn=texture(map,varying(vec2(column.add(inCell.x).div(4),float(1).sub(line.add(1).sub(inCell.y).div(3)))))
  // Darker towards the ground, and a dust of snow on top of what stands in winter.
  const height01=varying(p.y),tone=varying(shade)
  material.colorNode=mix(drawn.rgb.mul(height01.mul(.75).add(.5)).mul(tone),white,snow.mul(.22))
  material.opacityNode=drawn.a
  // Lit like the ground they stand on, and a little from where one looks, so that headlights catch them.
  material.normalNode=transformNormalToView(vec3(0,1,0)).add(positionViewDirection.mul(.55)).normalize()
  const mesh=new T.Mesh(quad,material)
  mesh.frustumCulled=false;mesh.matrixAutoUpdate=false;mesh.receiveShadow=true
  scene.add(mesh)

  const sown=new Map<number,Float32Array>()
  let ci=Infinity,cj=0,missing=true
  /** Keeps the plants round the camera sown, a square a frame but all of them where it has just jumped to. Hiding `mesh` stops that. */
  function sowNear(eye:T.Vector3){
    if(!mesh.visible)return
    const i=Math.floor(eye.x/size),j=Math.floor(eye.z/size),jumped=Math.hypot(i-ci,j-cj)>3
    if(i===ci&&j===cj&&!missing)return
    ci=i;cj=j;missing=false
    if(sown.size>400)sown.clear()
    let count=0,left=jumped?Infinity:1
    for(let ring=0;ring<=span;ring++)for(let a=-ring;a<=ring;a++)for(let b=-ring;b<=ring;b++){
      if(Math.max(Math.abs(a),Math.abs(b))!==ring||Math.hypot(Math.max(0,Math.abs(a)-1),Math.max(0,Math.abs(b)-1))*size>REACH)continue
      const k=key(i+a,j+b)
      let part=sown.get(k)
      if(!part){
        if(!left){missing=true;continue}
        left--;sown.set(k,part=sow(i+a,j+b))
      }
      const stand=part.subarray(0,8*Math.min(most-count/8,Math.ceil(part.length/8*share(Math.max(0,Math.hypot(a,b)-1.42)))))
      data.array.set(stand,count);count+=stand.length
    }
    quad.instanceCount=count/8
    data.clearUpdateRanges();data.addUpdateRange(0,count);data.needsUpdate=true
  }
  return {mesh,sowNear}
}
