import type * as T from 'three/webgpu'
import type {TreeKind} from './trees.js'

// What a tree is made of, agreed between those who shape them (conifers.ts, broadleaves.ts) and nature.ts, which plants, lights and
// thins them. A shape stands at the origin with its foot at y 0, in metres, `tall` high, and is stretched to each tree's own height.

/** Attributes of both parts: `position`, `normal`, `uv` and `give` (vec2): how far along its branch a corner is, 0 at the trunk to 1 at the
 *  tip, for the wind, and a number from 0 to 1 that all corners of one branch share. */
export type TreeShape={
  /** Trunk and limbs, with a closed top. `uv` is for bark: u once round, v in metres. A birch's bark is white, a pine's turns orange upwards: `tone` (float), 0 at the foot to 1 where the bark has changed. */
  wood:T.BufferGeometry
  /** Sprays of needles, or of leaves with their twigs. `uv` points into the file's own picture. The normals are the crown's, not the card's, so
   *  that light falls on it as on a whole. `light` (vec2): how much sky reaches it, 0 deep inside to 1 outside, and how level the spray lies, for the snow on it. */
  sprays:T.BufferGeometry
  /** What stands in the sprays' place in winter: bare twigs, for those that drop their leaves. Same attributes. */
  bare?:T.BufferGeometry
}
/** From close by, across a road, and across a field. Farther off nature.ts draws pictures of the first. */
export type Detail='fine'|'plain'|'rough'
export type TreeMaker={
  kinds:readonly TreeKind[]
  /** How tall a kind's shapes are built, and how wide their crowns are, in metres. */
  size:Partial<Record<TreeKind,{tall:number,wide:number}>>
  /** How many different trees there are of a kind. */
  variants(kind:TreeKind):number
  /** Which of the dyes in treeLook.ts a kind's leaves turn to in autumn. */
  dye?(kind:TreeKind,variant:number):number
  /** The same tree in every detail, from the same random numbers. */
  shape(kind:TreeKind,variant:number,detail:Detail):TreeShape
  /** The pictures in public/: the sprays' colour with alpha, and the bark's. */
  pictures:{sprays:string,bark:Partial<Record<TreeKind,string>>}
}
