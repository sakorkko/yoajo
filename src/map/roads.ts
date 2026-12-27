import town,{type Way} from './town.js'
import {frayed} from '../town/kuurna.js'

// Every road's real cross-section, surveyed from Street View and the NLS orthophoto, in metres and
// daylight albedo. This is the one place widths live: the road mesh, the collision raster, the terrain
// grading, tree clearing and the traffic lanes all read a way's profile through `roads` or `profile(way)`.
export type Rgb=[r:number,g:number,b:number]
export type Profile={
  // Carriageway edge, and the width of the gravel shoulder (or worn edge) and the grass verge outside it.
  half:number,shoulder:number,verge:number,
  // The surface's material, and the tints of the surface and the shoulder, where 1 is the main street's asphalt.
  surface:'asphalt'|'gravel'|'chips',tint:Rgb,edge:Rgb,
  // How far the asphalt's edge wanders, metres either way.
  ragged:number,
  // Where two roads overlap, the higher rank lies on top; 9 marks the ways drawn as the route or the roundabout instead.
  rank:number,
  // Painted centre dashes as [length, pitch], edge lines' offset per side of the way (0 for none) and the paint's strength.
  dashes?:[number,number],lines?:[left:number,right:number],paint:number,
  // Width of a raised path behind a .2 m kerb along the left of the way.
  walk?:number,
  // Whether it has ditches, whose banks nobody mows.
  ditch?:boolean,
  // For what no plough clears in winter: the share of the snow that lies on it, trodden or driven down.
  snow?:number,
}
const make=(base:Profile,change:Partial<Profile>):Profile=>({...base,...change})

const mid:Rgb=[1.2,1.17,1.12],gritted:Rgb=[1.6,1.42,1.25],worn:Rgb=[1.5,1.3,.92]
// A: kerbed main street. Its cross-section, kerbs and paths are built along the route in stage.ts and streets.ts.
export const keskustie:Profile={half:3.75,shoulder:0,verge:0,surface:'asphalt',tint:[1,1,1],edge:gritted,ragged:0,rank:6,dashes:[1,4.5],paint:1}
export const kurjentie=make(keskustie,{half:3.6})
// The section north of the centre, from the stream to the roundabout.
export const keskustieNorth=make(keskustie,{half:3.88,dashes:[3,9]})
// B: regional road, gravel shoulders and mown grass.
const regional:Profile={half:3.6,shoulder:.5,verge:2,surface:'asphalt',tint:[.9,.92,.95],edge:gritted,ragged:.03,rank:5,paint:.75,ditch:true}
// Nelostie: a trunk road whose asphalt runs on past its edge lines, with one-way carriageways either side of the medians at Kuksa.
const trunk=make(regional,{half:4.4,shoulder:.6,verge:2.5,tint:[.92,.94,.97],rank:5.5,dashes:[3,12],lines:[3.6,3.6],paint:.9,ditch:true})
// Its older, paler asphalt from Loue on to Peura.
const trunkOld=make(trunk,{tint:[1.16,1.17,1.18]})
export const carriageway=make(trunk,{half:3.6,shoulder:.3,dashes:undefined,lines:[3.3,3.3]})
// Keskustie south of its last edge lines: narrower, pale and unpainted.
const keskustieSouth=make(regional,{half:3.1,shoulder:.25,tint:[1.35,1.32,1.27],ragged:.08,paint:0})
// Lehmikummuntie through the forest east of its lamps, where no line is painted.
export const lehmikummuntieEast=make(regional,{rank:4.6,shoulder:.3,paint:0})
// The regional road's gravel, from the forest east of the town to Kivalontie: wide, pale and dusty.
export const gravelRoad=make(regional,{rank:4.6,half:3.7,shoulder:.5,surface:'gravel',tint:[2.75,2.3,1.75],edge:[2.2,1.85,1.3],ragged:.12,paint:0})
// D: residential street: no kerb, shoulder or markings, only a worn edge the grass grows over.
const residential:Profile={half:2.4,shoulder:.2,verge:1.5,surface:'asphalt',tint:[1.6,1.53,1.36],edge:worn,ragged:.12,rank:4,paint:0}
const street=(width:number,change:Partial<Profile>={})=>make(residential,{half:width/2,...change})
// E: gravel lane.
const lane:Profile={half:1.9,shoulder:.25,verge:1.2,surface:'gravel',tint:[2.6,2.2,1.65],edge:[2.1,1.75,1.2],ragged:.15,rank:3,paint:0}
// F: pale, patched yard asphalt. Car parks wear it too.
export const yard:Profile={half:2.5,shoulder:.15,verge:1,surface:'asphalt',tint:[1.75,1.69,1.53],edge:worn,ragged:.06,rank:2,paint:0}
// G: asphalt path, and the fine-gravel footways through the parks.
const path:Profile={half:1.5,shoulder:.1,verge:.6,surface:'asphalt',tint:[.98,.95,.93],edge:worn,ragged:.05,rank:1,paint:0}
const castren=make(path,{half:2.5}),footway=make(path,{half:1,surface:'gravel',tint:[1.9,1.65,1.25],ragged:.1,rank:0})
// The running tracks, whose snow a machine grooms for the skiers.
const track=make(footway,{half:2,surface:'chips',tint:[.8,.72,.64],snow:.16})
// H: a track through forest or fields, two ruts with grass between them.
const ruts=make(lane,{half:1.35,shoulder:.2,verge:.9,tint:[2.1,1.75,1.3],edge:[1.6,1.4,.95],ragged:.22,rank:2.5,snow:.55})
// A path that feet have worn, and the sand oval where trotters train.
const trodden=make(footway,{half:.5,shoulder:0,verge:0,tint:[1.25,1,.75],ragged:.25,snow:.35}),oval=make(lane,{half:4,tint:[2.9,2.5,1.9],rank:2,snow:.3})

// Itäpuolentie from the town up to the dam, painted afresh.
const itapuolentieNorth=make(regional,{tint:[1.42,1.38,1.31],dashes:[3,12],lines:[3.3,3.3],paint:.8})
// Ossauksentie over the dam: narrow, pale and patched, its edge lines all but gone; newer north of the railway.
const ossauksentie=make(regional,{half:3.3,shoulder:.35,verge:1.6,tint:[1.45,1.4,1.33],ragged:.07,lines:[3.1,3.1],paint:.2}),ossauksentieNew=make(ossauksentie,{half:3.5,tint:[1.05,1.05,1.07],ragged:.03,lines:[3.25,3.25],paint:.5})
const named:Record<string,Profile>={
  Ossauksentie:ossauksentie,Louentie:make(regional,{half:3,shoulder:.3,verge:1.6,tint:[1.35,1.31,1.25],ragged:.08,paint:0}),
  Kätkävaarantie:make(regional,{half:2.75,shoulder:.3,tint:[1.3,1.28,1.24],ragged:.08,paint:0}),Liimatantie:make(regional,{half:2.4,shoulder:.3,verge:1.6,tint:[1.5,1.44,1.36],ragged:.1,paint:0}),
  Kivalontie:make(regional,{half:3.2,shoulder:.3,tint:[1.45,1.4,1.33],ragged:.08,paint:0}),
  Itäpuolentie:make(regional,{tint:[1.5,1.31,1.28],dashes:[3,9],lines:[3.35,3.35],paint:.45}),
  Lehmikummuntie:make(regional,{rank:4.6,shoulder:.3,lines:[3.3,3.3]}),
  Keskustie:make(regional,{half:3.45,shoulder:.3,tint:[1.02,1.02,1],lines:[3.2,0],paint:.5}),
  Viiantie:make(regional,{half:3.5,shoulder:.2,tint:[1,1,1]}),
  Saareksentie:street(5,{tint:mid}),Hannulantie:street(5,{tint:mid}),Seitasaarentie:street(4),Hakkauksentie:street(4),
  Kolhikontie:street(4.2),Vuolukantie:street(5.2),Paloasemantie:street(5),Päiväkodintie:street(5.2,{shoulder:.4}),
  Jurvantie:street(4.8,{tint:mid}),Lapinniementie:street(4.8,{tint:mid}),Ahontie:street(4,{tint:mid}),Seurantie:street(4.6,{tint:[.95,.95,.95]}),
  Museotie:street(5,{shoulder:.6,tint:[1.2,1.12,1.1]}),Hevosmiehentie:street(3,{shoulder:.25,tint:[.85,.84,.82]}),Romsintie:street(4.5),
  Välikuja:street(4.8,{shoulder:.35,edge:gritted,ragged:.02,tint:[.62,.62,.63]}),Löökintie:street(4.4,{tint:mid}),
  Vaatturintie:street(3.8,{tint:[.85,.85,.86],ragged:.18}),Lukiontie:street(6,{tint:mid}),Kympintie:street(4.5),
  Hakalantie:street(5.3,{tint:[.95,.95,.95]}),Kirkkokuja:street(4.5,{tint:[.95,.95,.95]}),'M.A. Castrenintie':street(4.5),
  Urheilukuja:street(4.2),Lossitie:street(3.5,{tint:[.95,.95,.94]}),
  Paakontie:make(lane,{half:2.25}),Romsinvaara:make(lane,{half:2.5,tint:[2.6,2,1.5]}),Asevelitie:lane,
  Paakkolantie:make(regional,{tint:[1.15,1.14,1.12],dashes:[3,12],lines:[3.1,3.1]}),Asemantie:street(6,{tint:mid}),Purotie:street(5,{tint:mid}),Konepajantie:street(5.6,{tint:mid}),
  Varejoentie:make(regional,{tint:[1.5,1.31,1.28],dashes:[3,9],lines:[3.35,3.35],paint:.45}),Löylyvaarantie:make(gravelRoad,{half:3}),Forssellintie:make(lane,{half:2.3}),Tikantie:make(lane,{half:1.9,tint:[2.7,2.5,2.25]}),
  Kuusikontie:make(lane,{half:3}),Tuunivaarantie:make(lane,{half:2.4}),Kaasilantie:make(lane,{half:2}),
  Annalantie:street(5.2,{tint:mid}),Lainranta:street(4.6,{tint:[1,1,1]}),Hermannintie:street(4.5,{tint:[1,1,1]}),Marjamiehentie:street(5.2,{tint:mid}),Kiviahontie:street(5.6,{tint:mid}),Tervolahovi:street(5,{tint:[1.5,1.45,1.35]}),
}
// C: the causeway to the bridge, whose lanes run on over it, and Siltatie east of the roundabout.
export const causeway=make(regional,{ditch:false,half:3.2,shoulder:.3,verge:.8,tint:[1.05,1.05,1.03],lines:[3.05,0],walk:2.8})
// Paakkolantie has such a path north of Asemantie too. West of it Siltatie's runs apart from the road.
const paakkolantie=make(causeway,{half:3.3,walk:2.6,tint:[1.5,1.48,1.43],lines:undefined,paint:0,rank:4.5}),siltatieWest=make(causeway,{half:3.6,shoulder:.4,verge:2,walk:undefined,lines:[3.2,3.2],rank:4.7,ditch:true})
const siltatie=make(regional,{ditch:false,rank:4.7,half:3.7,shoulder:.3,dashes:[3,9]})
// The one-way legs between the splitters, and what lies under the route's and the roundabout's own meshes:
// the ring and the north arm's legs.
const leg=make(regional,{ditch:false,half:3.1,shoulder:.3,verge:1.2}),ring=make(leg,{shoulder:0,verge:0,rank:9})
const kinds:Record<string,Profile>={trunk,trunk_link:carriageway,secondary:ring,tertiary:regional,residential,unclassified:yard,service:yard,cycleway:path,footway}
const legs=new Set(town.roads.filter(([kind,name,c])=>['Keskustie','Siltatie'].includes(name)&&c.every(([x,z])=>Math.hypot(x-929.6,z-314.1)<57)))

export function profile(way:Way):Profile{
  const [kind,name,coords,surface]=way
  if(legs.has(way))return name==='Keskustie'&&coords[0][1]<314?ring:leg
  if(name==='Keskustie'&&coords[0][1]>600)return keskustieSouth
  if(surface==='gravel'&&(name==='Lehmikummuntie'||name==='Kivalontie'))return gravelRoad
  if(name==='Lehmikummuntie'&&coords[0][0]>1500)return lehmikummuntieEast
  if(kind==='trunk_link')return carriageway
  if(name==='Nelostie'&&coords[0][0]>7500&&coords[0][0]<12120)return trunkOld
  if(name==='Itäpuolentie'&&coords[0][0]>2690)return itapuolentieNorth
  if(name==='Ossauksentie'&&coords[0][0]<14445)return ossauksentieNew
  if(name==='Siltatie')return coords[0][0]<-600?siltatieWest:coords[0][0]<900?causeway:siltatie
  if(name==='Paakkolantie'&&coords[0][1]<30)return paakkolantie
  if(kind==='path')return trodden
  if(kind==='bridleway')return oval
  if(surface==='ruts')return ruts
  if(kind==='cycleway')return name?castren:path
  if(surface==='chips')return track
  if(surface==='gravel'&&named[name]?.surface!=='gravel')return lane
  return named[name]??kinds[kind]
}
const crushed:Rgb=[4.1,3.65,3.1]
// Cuts an outline's corners off, twice, and frays it.
const rounded=(line:[number,number][])=>{
  for(let n=0;n<2;n++)line=line.flatMap(([x,z],i):[number,number][]=>{const [u,w]=line[(i+1)%line.length];return [[x*.75+u*.25,z*.75+w*.25],[x*.25+u*.75,z*.25+w*.75]]})
  return frayed(line)
}
// Yards. The sawmill's: asphalt round the halls and the log plant, gravel over the log and package yards (OSM landuse=industrial,
// clipped to the orthophoto's open ground).
const yards:{surface:'asphalt'|'gravel',tint?:Rgb,coords:[number,number][]}[]=[
  // Nelostie's junction at Kuksa, paved from one carriageway to the other and round the corners into Siltatie.
  {surface:'asphalt',tint:trunk.tint,coords:[[-603.4,-298.3],[-615.9,-282.7],[-628.8,-267.5],[-642.1,-252.5],[-654.9,-237.1],[-667.7,-221.8],[-680.4,-206.3],[-693,-190.8],[-705.9,-175.5],[-718.9,-160.3],[-732,-145.2],[-745.6,-130.5],[-759.8,-116.4],[-774,-102.3],[-787.3,-87.5],[-800.1,-72.1],[-812.7,-56.6],[-825.9,-41.5],[-817.8,-41],[-803.4,-54.9],[-789.4,-69.1],[-775.3,-83.3],[-761.6,-97.9],[-747.9,-112.5],[-734.3,-127.1],[-721.3,-142.3],[-707.9,-157.2],[-695.1,-172.5],[-682.5,-188],[-669.7,-203.4],[-657,-218.8],[-644.6,-234.6],[-632.3,-250.3],[-620,-266.1],[-608.2,-282.3]]},
  {surface:'asphalt',tint:trunk.tint,coords:[[-759.5,-99.7],[-755,-100.4],[-746,-108.2],[-737,-112],[-725,-112.7],[-715.9,-109.7],[-710.7,-106.7],[-699.4,-110.2],[-690.4,-113.9],[-697.4,-121],[-702.4,-120],[-711.4,-124.7],[-717.7,-131.9],[-718.3,-139.4],[-715.6,-145.5],[-709.9,-153.7],[-707.7,-157.2],[-734,-126.7]]},
  {surface:'asphalt',coords:[[2120,-120],[2330.9,-120],[2340,-147.6],[2340,-361.3],[2251.4,-394.7],[2232.8,-478.2],[2152.5,-492.6],[2139,-461.5],[2116.8,-469.4],[2096.3,-404],[2088,-407.1],[2088,-200]]},
  {surface:'asphalt',coords:[[2130,434],[2165.1,440],[2262,440],[2262,400.5],[2251.7,368.9],[2262,370.5],[2262,144.3],[2260.3,140],[2130,140]]},
  {surface:'gravel',coords:[[2008.2,-277.3],[2011.9,-253.2],[1998.4,-194.2],[1992.8,-110.2],[2017.9,21.1],[2067,216.1],[2067.9,324.9],[2045.7,419.5],[2130,434],[2130,140],[2260.3,140],[2258.8,97.2],[2330.9,-120],[2120,-120],[2088,-200],[2088,-378],[2012,-372],[1990,-341],[1990,-317.9],[2001.7,-297.3]]},
  {surface:'gravel',coords:[[2329.2,380.9],[2340,311.8],[2340,252.3],[2262,144.3],[2262,370.5]]},
  // The works yard on Konepajantie, Kaisajoen koulu's playground and sports field, and the farms on Kaasilantie and Itäpuolentie.
  {surface:'gravel',coords:[[-932.9,111.4],[-890,62],[-806,79.2],[-792.1,53.4],[-742.6,74.1],[-718.2,47.9],[-700.8,51],[-689.8,33.3],[-611.4,71.4],[-606.8,87.4],[-633.4,156.7],[-660,208.6],[-681.3,231.6]]},
  {surface:'gravel',coords:[[-697,865],[-688,846],[-680,848],[-667,848],[-664,858],[-668,866],[-692,868]]},
  {surface:'gravel',coords:[[-659.4,798.4],[-596,791.6],[-594,818],[-639,826],[-660,828]]},
  {surface:'gravel',coords:[[1957,-1980],[1972,-1968],[1980,-1966],[1986,-1975],[1982,-1979],[1997,-1992],[2006,-1982],[2004,-1966],[1996,-1958],[1988,-1950],[1980,-1950],[1970,-1959],[1959,-1967]]},
  {surface:'gravel',coords:[[2360,-2300],[2352,-2330],[2375,-2352],[2425,-2365],[2470,-2350],[2478,-2325],[2440,-2322],[2385,-2298]]},
  // Tervolahovi's yard with its parking strip and works yard, the hall south of it, and the yards off Museotie, Annalantie,
  // Lainranta, Marjamiehentie and Itäpuolentie, all from the orthophoto.
  {surface:'asphalt',coords:[[701,763.5],[709,765.5],[722,762],[735,757],[742,761],[748,765],[748,775],[746,784],[741,788],[741,798],[728,800],[724.5,793],[712,789.5],[709,783],[708,770]]},
  {surface:'asphalt',coords:[[767,763.5],[807,764],[807,769],[767,769]]},
  {surface:'asphalt',coords:[[782,797],[799,797],[800,816],[781.5,816]]},
  {surface:'asphalt',coords:[[801,835],[812,841],[856,843],[858,859],[831,859],[829,856],[809,855],[803,850]]},
  {surface:'asphalt',coords:[[820,882.5],[838,883],[838,892],[860,892.5],[864,894],[850,897.5],[830,893.5]]},
  {surface:'asphalt',coords:[[706,650],[711,652],[733,654.5],[734,643.5],[745,645],[743,658],[735,660],[727,668],[706,667]]},
  {surface:'asphalt',coords:[[725.5,675],[741,676],[740,685],[728,688],[717,685.5],[724.5,684.5]]},
  {surface:'gravel',coords:[[691,722.5],[727,724],[734,730],[734,757],[724,757],[723,744.5],[691,744]]},
  {surface:'gravel',coords:[[781.5,816],[800,816],[800,832],[792,840],[783.5,841],[783.5,825]]},
  {surface:'gravel',coords:[[814,617],[834.5,620],[833,640],[829,646],[813,646],[810,634]]},
  {surface:'gravel',coords:[[779,626],[789.5,627],[788,639],[776,638]]},
  {surface:'gravel',coords:[[913,633],[951,638],[950.5,647],[913,645]]},
  {surface:'gravel',coords:[[717,618],[729,618],[729,632],[717,632]]},
  {surface:'gravel',coords:[[742,680],[761,682],[761,698],[756,700],[744,700],[740.5,698]]},
  {surface:'gravel',coords:[[996,883],[1043,880],[1044,908],[1059,907],[1059,917],[1048,921],[1046,948],[1064,951],[1052,960],[1036,955],[1008,951],[1015,945],[1016,910],[1000,908]]},
  {surface:'gravel',coords:[[934,882],[950,883],[972,890],[980,893],[978,912],[968,913],[967,895],[957,895],[957,913],[953,913],[953,892],[936,889]]},
  {surface:'gravel',coords:[[1158,900],[1165,902],[1170,920],[1176,930],[1173,942],[1176,948],[1174,962],[1152,964],[1143,950],[1142,938],[1157,936]]},
  {surface:'gravel',coords:[[1250,570],[1277,581],[1268,598],[1257,606],[1250,624],[1243,622],[1236,612],[1232,600],[1244,588]]},
  {surface:'gravel',coords:[[703,973.5],[713,969],[722,962],[737,975],[738,983],[724,996],[716,990],[710,985],[704,986]]},
  // The yards off Marjamiehentie, Kiviahontie and the streets beyond it, from the orthophoto too.
  {surface:'asphalt',coords:[[1432,650],[1446,653],[1446,671],[1431,670]]},
  {surface:'asphalt',coords:[[1358,773],[1378,769],[1388,768],[1394,775],[1388,779],[1362,781]]},
  {surface:'asphalt',coords:[[1449,823],[1474,829],[1473,834],[1458,832],[1456,848],[1446,848],[1447,835]]},
  {surface:'asphalt',coords:[[1544,786],[1556,786],[1558,796],[1545,797]]},
  {surface:'asphalt',coords:[[1621.5,964],[1628,964],[1632,976],[1626,981],[1628,996],[1622,996],[1621.5,978]]},
  {surface:'gravel',coords:[[1380,622],[1385,614],[1392,607],[1394.5,613],[1394,622],[1388,628]]},
  {surface:'gravel',coords:[[1503,621],[1510,622.5],[1526.5,625.5],[1525.5,633.5],[1514,633],[1508,640],[1503,640]]},
  {surface:'gravel',coords:[[1565,638],[1577,639],[1579,645],[1577,660],[1573,660],[1573,646],[1564,641]]},
  {surface:'gravel',coords:[[1694,656],[1699,656],[1698,668],[1700,675],[1694,679]]},
  {surface:'gravel',coords:[[1790,702],[1798,703],[1805,719],[1822,722],[1823,728],[1808,729],[1806,745],[1799,746],[1799,727],[1787,725.5],[1787,712]]},
  {surface:'gravel',coords:[[1729,765],[1736,765],[1741,770],[1744,773],[1738,780],[1728,791],[1723,789],[1729,779]]},
  {surface:'gravel',coords:[[1780,800],[1785,798],[1789,799],[1788,807],[1784,813],[1778,817],[1776,816],[1781.5,808]]},
  {surface:'gravel',coords:[[1753,819],[1757,822],[1745,838],[1742,841],[1739,840],[1744,835],[1749.5,826]]},
  {surface:'gravel',coords:[[1789,884],[1794,880],[1801,883],[1802,891.5],[1814,891.5],[1811,896],[1797,895],[1790,901]]},
  {surface:'gravel',coords:[[1821.5,931],[1833,931],[1833,939],[1821.5,940]]},
  {surface:'gravel',coords:[[1536,891],[1548,889.5],[1549,893],[1539,898],[1537,912],[1527,914],[1525.5,905],[1514,903],[1515,898.5],[1536,897]]},
  {surface:'gravel',coords:[[1561,940],[1567,932],[1570,935],[1562,949],[1556,960],[1550,960],[1556,952],[1561,946]]},
  {surface:'gravel',coords:[[1670,960],[1674,960],[1681,973],[1676,977]]},
  {surface:'gravel',coords:[[1368,885],[1374,885],[1388,891],[1397,896],[1392,901],[1385,897],[1376,892],[1370,892]]},
  {surface:'gravel',coords:[[1404,889],[1414,891],[1424,896],[1429,901],[1443,909],[1432,910],[1426,908],[1424,914],[1419,908],[1420,899],[1405,895]]},
  {surface:'gravel',coords:[[1410,949],[1420,953],[1430,948],[1436,951],[1428,958],[1414,957]]},
  {surface:'gravel',coords:[[1379,966],[1393,961],[1394,966],[1385,976],[1380,978],[1380,990],[1372,990],[1372,977],[1379,975]]},
  // The southern end of Paakkolantie, from the orthophoto: the yard round the house by the last crossing, then its neighbours'.
  {surface:'gravel',coords:[[-320.2,1663.5],[-314.2,1667.3],[-309,1668.8],[-302.2,1667.3],[-301.1,1669.5],[-304.1,1671],[-304.1,1680],[-306,1683.8],[-309.7,1685.6],[-313.5,1684.5],[-316.1,1680],[-319.1,1672.5]]},
  {surface:'gravel',coords:[[-304.9,1641],[-300,1642.1],[-292.5,1641],[-285,1640.9],[-278.2,1642.9],[-279,1644],[-288,1642.5],[-291.4,1647],[-291.4,1653],[-290.2,1656.8],[-292.5,1660.5],[-292.3,1662.5],[-300,1667.3],[-301.1,1664.3],[-302.6,1657.5],[-304.5,1648.5],[-306.4,1643.3]]},
  {surface:'gravel',coords:[[-390,1527.7],[-383,1527],[-378,1528],[-375.8,1539],[-381,1541],[-388.5,1534.5]]},
  {surface:'gravel',coords:[[-381,1457.5],[-371,1485],[-377.5,1490],[-389,1469]]},
  {surface:'gravel',coords:[[-541,1522],[-532,1520],[-529,1526],[-539,1535],[-543,1531]]},
  {surface:'gravel',coords:[[-315,1827.9],[-304.3,1826.4],[-301.5,1828.6],[-301.7,1841],[-314.3,1841.7],[-317.9,1834.3]]},
  // Louen Sale's forecourt and Teboil's, from the orthophoto.
  {surface:'asphalt',coords:[[8021,-6861],[8018,-6868],[8024,-6874],[8057,-6907],[8052,-6921],[8030,-6938],[8014,-6926],[8028,-6906],[8017,-6895],[8005,-6892],[8003,-6880],[7998,-6873],[8006,-6864]]},
  {surface:'asphalt',coords:[[7868,-6812],[7879,-6817],[7888,-6808],[7907,-6790],[7899,-6780],[7885,-6767],[7885,-6759],[7891,-6755],[7880,-6746],[7871,-6758],[7872,-6770],[7868,-6784],[7863,-6788],[7869,-6794]]},
  // The farmyard on Kivalontie with its two drives, from the orthophoto.
  {surface:'gravel',coords:[[10169.2,8534.6],[10186.0,8529.8],[10198.0,8531.6],[10201.0,8536.4],[10202.8,8543.6],[10212.4,8546.4],[10250.8,8547.2],[10250.8,8551.3],[10212.4,8551.0],[10203.4,8551.0],[10202.2,8556.8],[10202.8,8566.4],[10207.6,8569.6],[10250.8,8570.2],[10250.8,8574.8],[10217.2,8574.4],[10204.0,8576.2],[10202.8,8582.0],[10183.6,8582.6],[10168.0,8584.4],[10163.2,8582.0],[10171.6,8571.2],[10178.2,8562.8],[10178.2,8547.2],[10177.0,8542.4],[10168.6,8540.0]]},
  // Nelostie's rest area north of the town, from OpenStreetMap.
  {surface:'asphalt',coords:[[782.4,-2122.5],[783.1,-2127.2],[784.3,-2131.8],[791.9,-2134.0],[833.4,-2173.1],[834.5,-2177.5],[838.8,-2178.9],[842.5,-2178.8],[842.3,-2170.7],[839.7,-2162.5],[800.9,-2125.3],[792.8,-2122.7]]},
  // The fork before the garage at the end of Kuurnantie, from the orthophoto.
  {surface:'gravel',coords:[[8568,-6511],[8577,-6507],[8586,-6503.5],[8580,-6500.5],[8576.5,-6498],[8573,-6496],[8571.5,-6502]]},
  // At the dam of Ossauskoski, from the orthophoto: the switchyard, the yard below the power station and the workshop's.
  {surface:'gravel',tint:[1.05,1.02,.97],coords:[[15061.5,-7889.4],[15215.9,-7877.5],[15209.7,-7797],[15055.3,-7808.8]]},
  {surface:'gravel',coords:[[15250,-8005],[15319,-8006],[15320.5,-7984],[15301,-7981],[15277,-7970.5],[15262,-7954],[15254.5,-7936],[15250,-7894],[15241,-7936],[15242.5,-7993]]},
  {surface:'asphalt',coords:[[15473.5,-7872],[15507,-7873],[15508,-7790],[15497,-7790],[15497,-7824],[15493.5,-7824],[15493.5,-7831.5],[15488,-7831.5],[15488,-7846],[15473.5,-7846]]},
  // The bus bays of Nelostie and Itäpuolentie, from the orthophoto.
  {surface:'asphalt',tint:trunkOld.tint,coords:[[9266.8,-7619.4],[9266.6,-7620.2],[9284.3,-7628.2],[9296.9,-7631.2],[9309.5,-7634.3],[9329.1,-7634.9],[9329.3,-7634],[9310.6,-7630],[9297.9,-7627],[9285.3,-7623.9]]},
  {surface:'asphalt',tint:trunkOld.tint,coords:[[9346.3,-7630.7],[9346.5,-7629.8],[9365.7,-7630.3],[9378.4,-7632.8],[9391.1,-7635.2],[9409.2,-7642.1],[9409,-7642.9],[9390.3,-7639.6],[9377.6,-7637.1],[9364.8,-7634.6]]},
  {surface:'asphalt',tint:trunk.tint,coords:[[14282.8,-8507.9],[14282.4,-8508.7],[14297.4,-8520.8],[14308.9,-8526.9],[14320.3,-8533.1],[14338.7,-8539],[14339.1,-8538.2],[14322.4,-8529.2],[14311,-8523.1],[14299.5,-8516.9]]},
  {surface:'asphalt',tint:trunk.tint,coords:[[14377.3,-8551.9],[14377.8,-8551.2],[14395.9,-8557.7],[14407.2,-8564.2],[14418.4,-8570.7],[14433.1,-8583.3],[14432.6,-8584.1],[14416.2,-8574.5],[14405,-8568],[14393.7,-8561.5]]},
  {surface:'asphalt',tint:trunk.tint,coords:[[14961.4,-8866.7],[14961.8,-8865.8],[14980.5,-8870.8],[14992.2,-8876.1],[15004.1,-8881.5],[15019.9,-8892.5],[15019.6,-8893.3],[15002.2,-8885.5],[14990.4,-8880.1],[14978.6,-8874.7]]},
  {surface:'asphalt',tint:trunk.tint,coords:[[15040.6,-8910],[15040.3,-8910.8],[15056.4,-8921.5],[15068.3,-8926.6],[15080.4,-8931.7],[15099.3,-8935.7],[15099.7,-8934.8],[15082.1,-8927.6],[15070.1,-8922.6],[15058.1,-8917.5]]},
  {surface:'asphalt',tint:itapuolentieNorth.tint,coords:[[5734.8,-3713.3],[5734.6,-3714.2],[5751.7,-3722.9],[5764.2,-3726.8],[5777.3,-3730.1],[5796.5,-3731.1],[5796.7,-3730.2],[5778.2,-3726],[5765.4,-3722.7],[5753,-3718.9]]},
  // The white yard of crushed quartzite at Tikanmonttu, and the ways off it, from the orthophoto.
  {surface:'gravel',tint:crushed,coords:rounded([[11923.0,11511.1],[11936.0,11514.7],[11946.7,11516.7],[11954.7,11512.4],[11956.3,11501.5],[11962.9,11503.1],[11964.5,11510.0],[11960.8,11519.3],[11957.6,11527.6],[11961.6,11537.3],[11963.7,11548.7],[11961.3,11556.7],[11956.7,11568.7],[11954.0,11576.7],[11946.7,11580.4],[11938.7,11587.3],[11932.7,11596.7],[11920.0,11600.0],[11912.0,11596.0],[11907.3,11587.3],[11906.0,11583.3],[11914.7,11578.7],[11926.7,11584.0],[11933.3,11580.7],[11938.7,11574.0],[11946.7,11568.7],[11950.0,11558.0],[11946.7,11552.7],[11940.0,11551.3],[11938.7,11546.7],[11943.3,11542.0],[11945.3,11528.7],[11944.0,11523.3],[11938.7,11520.7],[11924.0,11518.0]])},
  {surface:'gravel',tint:crushed,coords:rounded([[11907.3,11587.3],[11894.7,11576.7],[11893.3,11568.0],[11900.0,11562.7],[11900.7,11567.3],[11905.3,11575.3],[11914.9,11579.1]])},
  {surface:'gravel',tint:crushed,coords:rounded([[11939.3,11547.1],[11938.7,11551.3],[11924.0,11548.7],[11912.0,11548.7],[11902.7,11547.3],[11903.3,11545.3],[11920.0,11544.7]])},
  {surface:'gravel',tint:crushed,coords:rounded([[11962.7,11548.7],[11980.0,11557.3],[11990.7,11562.7],[12006.7,11559.6],[12018.7,11562.0],[12021.3,11575.3],[12018.7,11575.3],[12016.0,11565.3],[11993.3,11566.3],[11981.3,11562.0],[11962.7,11556.0]])},
  {surface:'gravel',tint:crushed,coords:rounded([[11880.0,11555.3],[11889.3,11558.0],[11900.0,11558.0],[11900.0,11563.3],[11892.7,11562.0],[11880.0,11558.7]])},
]
// Car parks: the K-Market's is fresh black asphalt, those by Urheilukuja and Viiantie are gravel, and so are the sawmill's outer yards.
export const lots=[...town.parking.map((coords,i)=>({coords,profile:i===4?make(yard,{tint:[.5,.5,.52]}):i===11||i===12?make(yard,{surface:'gravel',tint:lane.tint}):yard})),
  ...yards.map(({surface,tint=surface==='gravel'?lane.tint:yard.tint,coords})=>({coords,profile:make(yard,{surface,tint})}))]
export const roads=town.roads.map(way=>({kind:way[0],name:way[1],coords:way[2],profile:profile(way)}))
// How far from the centreline a vehicle `width` metres wide to each side drives on a carriageway of `half` width.
// A car keeps .85 m off the edge; a coach needs the whole lane.
export const laneOffset=(half:number,width:number)=>half-width-(width>1?.07:.85)

// The roads' centrelines, with ways that continue each other joined so that bends, dashes and profiles run on
// across their shared node, and split at the few implausible jumps between nodes. The higher `level` lies on top.
export type Line={id:number,profile:Profile,level:number,coords:[number,number][]}
export const lines:Line[]=[]
const open=roads.map(r=>({...r,coords:[...r.coords]}))
// Whether `b` starts where `a` ends and runs on from it, rather than doubling back.
function follows(a:[number,number][],b:[number,number][]){
  const [[x,z],[u,v]]=a.slice(-2),[[p,q],[r,s]]=b
  return Math.hypot(u-p,v-q)<.05&&(u-x)*(r-p)+(v-z)*(s-q)>0
}
while(open.length){
  const {name,profile,coords}=open.shift()!
  for(let i=0;i<open.length;i++){
    const next=open[i],there=next.coords,back=[...there].reverse()
    if(next.name!==name||next.profile!==profile)continue
    const after=[there,back].find(c=>follows(coords,c)),before=[there,back].find(c=>follows(c,coords))
    if(after)coords.push(...after.slice(1))
    else if(before)coords.unshift(...before.slice(0,-1))
    else continue
    open.splice(i,1);i=-1
  }
  let from=0
  for(let i=1;i<=coords.length;i++)if(i===coords.length||Math.hypot(coords[i][0]-coords[i-1][0],coords[i][1]-coords[i-1][1])>500){
    if(i-from>1)lines.push({id:lines.length,profile,level:profile.rank+lines.length/1000,coords:coords.slice(from,i)})
    from=i
  }
}
