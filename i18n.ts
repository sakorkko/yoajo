// UI text in Finnish (the default) and English. Static markup names its text with data-i18n (inner HTML),
// data-i18n-title and data-i18n-aria; code writes text through put, which marks the element the same way, so
// setLang re-renders everything on screen. Text set every frame (street label, countdown) just calls t.
// Parameters fill {0}, {1}… in order. The strings are trusted HTML: they may hold <kbd>, <b>, <br> and links.
import {news} from './changelog.js'

// The key guide's rows, from 'key: what it does • key: what it does'.
const keys=(list:string)=>list.split(' • ').map(row=>row.split(': ')).map(([key,does])=>`<kbd>${key}</kbd><span>${does}</span>`).join('')
const en={
  town:'TERVOLA <b> / </b> FINLAND',latitude:'FINLAND &nbsp; / &nbsp; 66°05′ N',
  radio:'Night radio',radioTitle:'Night radio (B)',sound:'Sound',soundTitle:'Sound (V)',camera:'Camera',cameraTitle:'Camera (C)',
  photoMode:'Photo mode',photoTitle:'Photo mode (O)',garage:'Garage',garageTitle:'Garage (G)',pause:'Map and pause',pauseTitle:'Map and pause (M / Esc)',
  fullscreen:'Fullscreen',fsHint:'Tap <b>Share</b> → <b>Add to Home Screen</b>',dismiss:'Dismiss',air:'● &nbsp; NIGHT FM &nbsp; / &nbsp; 98.0',openMap:'Open map',
  retry:'Start again',retryTitle:'Start again (T)',retryLabel:'Retry <kbd>T</kbd>',quit:'Quit',quitTitle:'Quit (X)',quitLabel:'Close <kbd>X</kbd>',share:'Copy picture',copied:'Copied',
  horn:'Horn',foot:'Exit or enter vehicle',in:'In',out:'Out',lift:'Lift',nos:'NOS',hb:'HB',brake:'Brake',run:'Run',jump:'Jump',up:'Up',down:'Down',
  getIn:'<kbd>F</kbd> Get in',getOn:'<kbd>F</kbd> Get on',getOut:'<kbd>F</kbd> Get out',getOff:'<kbd>F</kbd> Get off',
  promptWalk:'<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> Walk <kbd>Shift</kbd> Sprint <kbd>Space</kbd> Jump <kbd>Mouse</kbd> Look <kbd>C</kbd> View <kbd>M</kbd> Map <kbd>K</kbd> Keys',
  promptFly:'<kbd>Space</kbd> Climb <kbd>Shift</kbd> Descend <kbd>W</kbd><kbd>S</kbd> Fly <kbd>A</kbd><kbd>D</kbd> Turn <kbd>C</kbd> View <kbd>M</kbd> Map <kbd>K</kbd> Keys',
  promptCar:'<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> Drive <kbd>Shift</kbd> NOS <kbd>Ctrl</kbd> Clutch <kbd>Space</kbd> Brake <kbd>F</kbd> Exit <kbd>M</kbd> Map <kbd>K</kbd> Keys',
  promptBus:'<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> Drive • Shift to wheelie <kbd>Space</kbd> Brake <kbd>F</kbd> Exit <kbd>M</kbd> Map <kbd>K</kbd> Keys',
  promptTrike:'<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> Pedal • Shift to wheelie <kbd>Space</kbd> Brake <kbd>F</kbd> Exit <kbd>M</kbd> Map <kbd>K</kbd> Keys',
  promptSled:'<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> Carve • Shift to wheelie <kbd>Space</kbd> Brake <kbd>F</kbd> Exit <kbd>M</kbd> Map <kbd>K</kbd> Keys',
  promptSledPro:'<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> Carve <kbd>Shift</kbd> Weight forward <kbd>Ctrl</kbd> Back <kbd>Space</kbd> Brake <kbd>F</kbd> Exit <kbd>M</kbd> Map <kbd>K</kbd> Keys',
  controlsWalk:keys('WASD: walk • Shift: sprint • Space: jump • Mouse: look • F: get in'),
  controlsFly:keys('Space: climb • Shift: descend • W S: fly forward or back • A D: turn • F: get out once landed • R: return to road'),
  controlsSled:keys('W: throttle, nose up in the air • S: brake, reverse, nose down in the air • A D: lean and carve • Space: lock the track • Shift: lift the skis, or lay the sled over in a turn • J: handling sliders • F: get off • H: horn • R: return to road'),
  controlsSledPro:keys('W: throttle, tap it for a gentle one • S: brake, reverse • A D: lean and carve • Shift: weight forward, nose down in the air • Ctrl / E: weight back, nose up in the air • Shift or Ctrl + A D: throw your weight to the side • Space: lock the track • J: handling sliders • F: get off; on foot you can stamp the snow beside the sled and push it round by its nose or tail • H: horn • R: return to road'),
  weightFore:'Forward',weightBack:'Back',
  controlsTrike:keys('W: pedal • S: brake • A D: steer • Shift: wheelie • Shift + Space: drift on a wheelie • F: get off • H: horn • R: return to road'),
  controlsCar:keys('W: accelerate • S: brake, reverse • A D: steer • Space: handbrake • Shift: nitrous • Ctrl / E: clutch • W + S: tighten a drift (Pro) • J: handling sliders (Pro) • F: get out • H: horn • R: return to road'),
  controlsBus:keys('W: accelerate • S: brake, reverse • A D: steer • Space: handbrake • Shift: wheelie • Shift + Space: drift on a wheelie • J: handling sliders (Pro) • F: get out • H: horn • R: return to road'),
  help:keys('M: map, menu • G: garage • C: camera • B: radio • V: sound • O: photo mode • U: hide the gauges • T: restart the errand or time trial • K: this guide'),
  mapHint:'Pick a spot to teleport there<span class="mouse"> • Scroll to zoom</span>',near:'Near {0} • {1} m',teleport:'Teleport to {0} • {1} m',closed:'You can’t drive here',place:'Place',height:'Go here • {0} m above sea level',fetching:'Fetching the fell…',free:'Free from the snow',map:'Tervola fast travel map',
  keskustieBridge:'Keskustie Bridge',kemijokiBridge:'Kemijoki Bridge',churches:'Churches',
  resumeDrive:'Resume drive',resumeRide:'Resume ride',resumeWalk:'Resume walk',resumeFlight:'Resume flight',reset:'Return to road',reverse:'Turn around',
  driving:'Driving',handling:'Handling',easy:'Easy',pro:'Pro',shots:'Speed camera',shotsTitle:'Speed camera pictures',limit:'Limit {0} km/h',highway:'Nelostie, Highway 4',remove:'Delete',handlingNote:'Pro is for cars, the bus and snowmobiles',moreSnow:'Lots of snow',moreSnowNote:'Three times as much in winter',
  world:'World',season:'Season',winter:'Winter',summer:'Summer',daytime:'Time of day',night:'Night',evening:'Evening',day:'Day',weather:'Weather',changing:'Changing',clear:'Clear',breeze:'Windy',rain:'Rain',storm:'Storm',mist:'Mist',snow:'Snow',blizzard:'Blizzard',fog:'Fog',traffic:'Traffic',
  soundScreen:'Sound and display',volume:'Volume',gauges:'Gauges',guide:'Key guide (K)',news:'What’s new',update:'Update available',newsList:news('en'),language:'Language',settings:'Settings',credits:'Credits',timeTrial:'Time trial',ghost:'Ghost',replay:'Watch the best run',replayOld:'Watch the previous best ({0})',previous:'Previous best {0}',replaying:'Replay',
  graphics:'Graphics',presets:'Quality',auto:'Auto',potato:'Potato',low:'Low',medium:'Medium',high:'High',own:'Custom',toMenu:'Back to the menu',
  fsr:'FSR',ultra:'Ultra',quality:'Quality',balanced:'Balanced',performance:'Performance',shadows:'Shadows',mirrors:'Rain reflections',normal:'Normal',finest:'Best',off:'Off',plants:'Grass and plants',trees:'Trees',simple:'Simple',nearby:'Near',all:'All',sight:'View distance',short:'Short',long:'Long',glow:'Glow of lights',on:'On',pictureStyle:'Picture style',styleNatural:'Natural photo',styleOwn:'The game’s own',styleCinema:'Cinema',styleFilm:'35 mm film',styleNoir:'Nordic noir',styleCamcorder:'90s camcorder',styleAll:'All effects',focus:'Depth of field',bars:'Widescreen bars',weatherFx:'Weather effects',few:'Fewer',counter:'FPS in the game',small:'Number',curve:'Graph',
  relief:'Speeds up the most',moderate:'Moderate',slight:'Light',spare:'{0}% to spare',average:'Average',slowest:'Slowest 1%',cpu:'Processor',gpu:'Graphics card',size:'Picture',calls:'Draw calls',triangles:'Triangles',millions:'M',
  footer:'Cropped, color-adjusted orthophoto and <a href="https://www.maanmittauslaitos.fi/en/maps-and-spatial-data/datasets-and-interfaces/product-descriptions/elevation-model-10-m" target="_blank">10 m and 2 m elevation models</a> (S4243, S4244, S4421, S4422, T4311, V41, reprojected and quantized) © <a href="https://www.maanmittauslaitos.fi/en/maps-and-spatial-data/datasets-and-interfaces/product-descriptions/orthophotos" target="_blank">National Land Survey of Finland</a> via Kapsi, <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank">CC BY 4.0</a>. Roads and buildings © <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap contributors</a>, ODbL. Surface textures by Poly Haven (CC0). <a href="./credits.txt" target="_blank">Licenses and credits</a>',
  garageHead:'GARAGE',trike:'Trike',bus:'Bus',heli:'Heli',paint:'Paint',underglow:'Underglow',back:'Back to the street',
  green:'Salmela • Green ⇄',cream:'Salmela • Cream ⇄',
  Gunmetal:'Gunmetal',Iris:'Iris',Pacific:'Pacific',Arctic:'Arctic',Cherry:'Cherry',Citrus:'Citrus',Lagoon:'Lagoon',Graphite:'Graphite',Gold:'Gold',
  Ice:'Ice',Pink:'Pink',Violet:'Violet',Lime:'Lime',Ember:'Ember',White:'White',Off:'Off',
  offRoad:'Off road',serviceRoad:'Service road',iceTrack:'Ice track',airborne:'Airborne',
  plain:'{0}',trialMenu:'{0}<small>{1}</small>',trialMenuEmpty:'{0}<small>No time yet</small>',best:'Best {0}',noBest:'No best yet',finish:'Finish • {0}',
  newBest:'New best!',newBestDiff:'New best! {1}',bestDiff:'Best {0} • {1}',go:'GO',
  photo:'Photo',hide:'Hide UI',hideTitle:'Hide UI (U)',resetPhoto:'Reset',resetTitle:'Reset sliders',save:'Save',saveTitle:'Save PNG',saved:'Saved',error:'Error',
  done:'Done',doneTitle:'Exit (O / Esc)',fov:'FOV',roll:'Roll',light:'Light',
  potkuri:'Kick-sled',tractor:'Tractor','parked-car':'Small car','car-estate':'Estate car','car-saloon':'Saloon','car-suv':'SUV','car-van':'Van','car-pickup':'Pickup','parked-snowmobile':'Snowmobile',bucket:'Bucket',
  promptTractor:'<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> Drive <kbd>Shift</kbd> Raise the bucket <kbd>Space</kbd> Brake <kbd>F</kbd> Exit <kbd>M</kbd> Map <kbd>K</kbd> Keys',
  controlsTractor:keys('W: accelerate • S: brake, reverse • A D: steer • Space: handbrake • Shift: raise the bucket • F: get out • H: horn • R: return to road'),
  promptKick:'<kbd>W</kbd> Kick <kbd>A</kbd><kbd>D</kbd> Steer <kbd>Shift</kbd> Hurry <kbd>Space</kbd> Brake <kbd>F</kbd> Exit <kbd>M</kbd> Map <kbd>K</kbd> Keys',
  controlsKick:keys('W: kick • S: brake • A D: steer • Shift: kick faster • F: get off • H: horn • R: return to road'),
  driftBest:'Best drift<span>Winter <b>{0}</b></span><span>Summer <b>{1}</b></span>',
  findOut:'Something hidden around Tervola opens each of these. Tap a locked one for a hint.',
  'find:santa':'On winter nights someone in a hurry crosses the sky. Fly the heli alongside for a while.',
  'find:bath':'The tub in the yard of the yellow house on Riiheläntie is hot. Walk up to it.',
  'find:fisher':'In winter someone fishes through the ice near the big bridge. Wait quietly beside them.',
  'find:ufo':'At night a light hovers over the sawmill’s log yard. Drive in under it.',
  'find:monster':'Something large swims under the big bridge. It shows only to the heli and the photo mode.',
  'find:duck':'Something very yellow floats off the Museotie shore.',
  'find:disco':'Music thumps out of an old barn in the fields along Viiantie.',
  'find:sled':'A kick-sled has been forgotten in the hay barn on Kaasilantie.',
  'find:tractor':'The tractor stands in the farmyard on Kaasilantie. Climb in.',
  'find:gnomes':'Ten garden gnomes hide around Tervola, by sheds, schools and piers. You have found {0} of {1}.',
  secrets:'Secrets found {0}/{1} • Gnomes {2}/{3}',bathe:'<kbd>F</kbd> Climb in the tub',getUp:'<kbd>F</kbd> Climb out',
  errand:'Errand',errandsDone:'Errands done',startOver:'Start over',
  errand1:'Sauna beers','errand1:asks':'The sauna’s warming up, but we’re out of beer.','errand1:goal':'K-Market',
  'errand1:won':'You got the twelve-pack. The W124 is yours.','errand1:late':'It’s nine o’clock.',
  errand2:'Eggs','errand2:asks':'Twelve eggs to Tervolahovi. In one piece, please.','errand2:goal':'Tervolahovi',
  'errand2:won':'Eggs delivered. Your pay is a trike.',
  errand3:'The bus is late','errand3:asks':'The bus is late. You drive.','errand3:goal':'Three stops',
  'errand3:won':'Everyone got a ride. The bus is yours.',
  errand4:'Picture proof','errand4:asks':'I don’t believe it does {0} km/h. Prove it with a picture.','errand4:goal':'Speed camera',
  'errand4:won':'All right, I believe you. The Skyline is yours.',
  errand5:'Follow that car','errand5:asks':'The heli keys were left in that car. Follow it, and no bumps.','errand5:goal':'Stay behind it',
  'errand5:won':'You got the keys. The heli is yours.',
  errand6:'Ice track','errand6:asks':'The ice track is open. Show us what you can do.','errand6:goal':'Drift on the ice',
  'errand6:won':'That was something. The Ski-Doo is yours.',
  errand7:'Out of beer again','errand7:asks':'We’re out of beer AGAIN. I got a twelve-pack at Sale in Loue. Bring it before the sauna cools.','errand7:goal':'To the tub',
  'errand7:won':'Just in time, says the sauna crowd. You got the paint Lager.','errand7:late':'The sauna went cold.',
  'lost:late':'Time ran out.','lost:broken':'That’s an omelette now.','lost:away':'The car got away.','lost:close':'The driver noticed you.','lost:touched':'You bumped the car.','lost:short':'Not enough points.',
  gaveUp:'The game did not get through loading twice in a row. This device may not have enough memory for it.',tryAgain:'Try again',
  loading:'Loading',downloading:'Downloading',planting:'Planting trees',paving:'Paving roads',placing:'Placing buildings',adding:'Adding traffic',warming:'Warming up',
}
export type Key=keyof typeof en
const fi:Record<Key,string>={
  town:'TERVOLA <b> / </b> SUOMI',latitude:'SUOMI &nbsp; / &nbsp; 66°05′ P',
  radio:'Yöradio',radioTitle:'Yöradio (B)',sound:'Äänet',soundTitle:'Äänet (V)',camera:'Kamera',cameraTitle:'Kamera (C)',
  photoMode:'Kuvaustila',photoTitle:'Kuvaustila (O)',garage:'Talli',garageTitle:'Talli (G)',pause:'Kartta ja tauko',pauseTitle:'Kartta ja tauko (M / Esc)',
  fullscreen:'Koko näyttö',fsHint:'Napauta <b>Jaa</b> → <b>Lisää Koti-valikkoon</b>',dismiss:'Sulje',air:'● &nbsp; YÖRADIO &nbsp; / &nbsp; 98,0',openMap:'Avaa kartta',
  retry:'Aloita alusta',retryTitle:'Aloita alusta (T)',retryLabel:'Uusiksi <kbd>T</kbd>',quit:'Lopeta',quitTitle:'Lopeta (X)',quitLabel:'Sulje <kbd>X</kbd>',share:'Kopioi kuva',copied:'Kopioitu',
  horn:'Torvi',foot:'Nouse kyytiin tai pois',in:'Kyytiin',out:'Ulos',lift:'Keuli',nos:'Nitro',hb:'Luisu',brake:'Jarru',run:'Juoksu',jump:'Hyppy',up:'Ylös',down:'Alas',
  getIn:'<kbd>F</kbd> Nouse kyytiin',getOn:'<kbd>F</kbd> Nouse kyytiin',getOut:'<kbd>F</kbd> Nouse ulos',getOff:'<kbd>F</kbd> Nouse pois',
  promptWalk:'<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> Kävele <kbd>Shift</kbd> Juokse <kbd>Välilyönti</kbd> Hyppää <kbd>Hiiri</kbd> Katsele <kbd>C</kbd> Näkymä <kbd>M</kbd> Kartta <kbd>K</kbd> Näppäimet',
  promptFly:'<kbd>Välilyönti</kbd> Nouse <kbd>Shift</kbd> Laskeudu <kbd>W</kbd><kbd>S</kbd> Lennä <kbd>A</kbd><kbd>D</kbd> Käänny <kbd>C</kbd> Näkymä <kbd>M</kbd> Kartta <kbd>K</kbd> Näppäimet',
  promptCar:'<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> Aja <kbd>Shift</kbd> Nitro <kbd>Ctrl</kbd> Kytkin <kbd>Välilyönti</kbd> Jarru <kbd>F</kbd> Ulos <kbd>M</kbd> Kartta <kbd>K</kbd> Näppäimet',
  promptBus:'<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> Aja • keuli Shiftillä <kbd>Välilyönti</kbd> Jarru <kbd>F</kbd> Ulos <kbd>M</kbd> Kartta <kbd>K</kbd> Näppäimet',
  promptTrike:'<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> Polje • keuli Shiftillä <kbd>Välilyönti</kbd> Jarru <kbd>F</kbd> Pois <kbd>M</kbd> Kartta <kbd>K</kbd> Näppäimet',
  promptSled:'<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> Kaarra • keuli Shiftillä <kbd>Välilyönti</kbd> Jarru <kbd>F</kbd> Pois <kbd>M</kbd> Kartta <kbd>K</kbd> Näppäimet',
  promptSledPro:'<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> Kaarra <kbd>Shift</kbd> Paino eteen <kbd>Ctrl</kbd> Taakse <kbd>Välilyönti</kbd> Jarru <kbd>F</kbd> Pois <kbd>M</kbd> Kartta <kbd>K</kbd> Näppäimet',
  controlsWalk:keys('WASD: kävele • Shift: juokse • Välilyönti: hyppää • Hiiri: katsele • F: nouse kyytiin'),
  controlsFly:keys('Välilyönti: nouse • Shift: laskeudu • W S: lennä eteen tai taakse • A D: käänny • F: nouse ulos maassa • R: takaisin tielle'),
  controlsSled:keys('W: kaasuta, ilmassa nosta keulaa • S: jarruta, peruuta, ilmassa laske keulaa • A D: kallista ja kaarra • Välilyönti: lukitse telamatto • Shift: nosta sukset, tai kaada kelkka kyljelleen kaarteessa • J: ajotuntuman säätimet • F: nouse pois • H: torvi • R: takaisin tielle'),
  controlsSledPro:keys('W: kaasuta, naputtamalla kevyesti • S: jarruta, peruuta • A D: kallista ja kaarra • Shift: paino eteen, ilmassa keula alas • Ctrl / E: paino taakse, ilmassa keula ylös • Shift tai Ctrl + A D: heitä paino sivulle • Välilyönti: lukitse telamatto • J: ajotuntuman säätimet • F: nouse pois; jalan voit tampata lunta kelkan vierestä ja kääntää kelkkaa työntämällä sen keulaa tai perää • H: torvi • R: takaisin tielle'),
  weightFore:'Eteen',weightBack:'Taakse',
  controlsTrike:keys('W: polje • S: jarruta • A D: ohjaa • Shift: keuli • Shift + välilyönti: luisuta keulien • F: nouse pois • H: torvi • R: takaisin tielle'),
  controlsCar:keys('W: kaasuta • S: jarruta, peruuta • A D: ohjaa • Välilyönti: käsijarru • Shift: nitro • Ctrl / E: kytkin • W + S: tiukenna luisua (Pro) • J: ajotuntuman säätimet (Pro) • F: nouse ulos • H: torvi • R: takaisin tielle'),
  controlsBus:keys('W: kaasuta • S: jarruta, peruuta • A D: ohjaa • Välilyönti: käsijarru • Shift: keuli • Shift + välilyönti: luisuta keulien • J: ajotuntuman säätimet (Pro) • F: nouse ulos • H: torvi • R: takaisin tielle'),
  help:keys('M: kartta, valikko • G: talli • C: kamera • B: radio • V: äänet • O: kuvaustila • U: piilota mittarit • T: aloita tehtävä tai aika-ajo alusta • K: tämä ohje'),
  mapHint:'Valitse paikka, niin siirryt sinne<span class="mouse"> • Lähennä rullalla</span>',near:'Lähelle: {0} • {1} m',teleport:'Siirry: {0} • {1} m',closed:'Täällä ei voi ajaa',place:'Paikka',height:'Siirry tänne • {0} m merenpinnasta',fetching:'Haetaan tunturia…',free:'Irti hangesta',map:'Tervolan kartta pikasiirtoon',
  keskustieBridge:'Keskustien silta',kemijokiBridge:'Kemijoen silta',churches:'Kirkot',
  resumeDrive:'Jatka ajoa',resumeRide:'Jatka ajoa',resumeWalk:'Jatka kävelyä',resumeFlight:'Jatka lentoa',reset:'Takaisin tielle',reverse:'Käänny ympäri',
  driving:'Ajaminen',handling:'Ajotuntuma',easy:'Helppo',pro:'Pro',shots:'Nopeuskamera',shotsTitle:'Nopeuskameran kuvat',limit:'Rajoitus {0} km/h',highway:'Nelostie, valtatie 4',remove:'Poista',handlingNote:'Pro autoissa, bussissa ja moottorikelkoissa',moreSnow:'Paljon lunta',moreSnowNote:'Kolminkertainen määrä talvella',
  world:'Maailma',season:'Vuodenaika',winter:'Talvi',summer:'Kesä',daytime:'Vuorokaudenaika',night:'Yö',evening:'Ilta',day:'Päivä',weather:'Sää',changing:'Vaihtuva',clear:'Selkeä',breeze:'Tuulinen',rain:'Sade',storm:'Myrsky',mist:'Sumu',snow:'Lumisade',blizzard:'Lumimyrsky',fog:'Sumu',traffic:'Liikenne',
  soundScreen:'Ääni ja näyttö',volume:'Äänenvoimakkuus',gauges:'Mittarit',guide:'Näppäinohje (K)',news:'Uutta',update:'Päivitys saatavilla',newsList:news('fi'),language:'Kieli',settings:'Asetukset',credits:'Tekijätiedot',timeTrial:'Aika-ajo',ghost:'Haamu',replay:'Katso ennätysajo',replayOld:'Katso edellinen ennätys ({0})',previous:'Edellinen ennätys {0}',replaying:'Uusinta',
  graphics:'Grafiikka',presets:'Laatu',auto:'Auto',potato:'Peruna',low:'Matala',medium:'Keskitaso',high:'Korkea',own:'Oma',toMenu:'Takaisin valikkoon',
  fsr:'FSR',ultra:'Huippu',quality:'Laatu',balanced:'Tasapaino',performance:'Nopeus',shadows:'Varjot',mirrors:'Sateen heijastukset',normal:'Tavallinen',finest:'Paras',off:'Pois',plants:'Ruoho ja kasvit',trees:'Puut',simple:'Pelkistetty',nearby:'Lähellä',all:'Kaikki',sight:'Näkyvyys',short:'Lyhyt',long:'Pitkä',glow:'Valojen hehku',on:'Päällä',pictureStyle:'Kuvan tyyli',styleNatural:'Luonnollinen valokuva',styleOwn:'Pelin oma',styleCinema:'Elokuva',styleFilm:'35 mm:n filmi',styleNoir:'Nordic noir',styleCamcorder:'90-luvun videokamera',styleAll:'Kaikki tehosteet',focus:'Syväterävyys',bars:'Elokuvapalkit',weatherFx:'Sään tehosteet',few:'Vähemmän',counter:'FPS pelissä',small:'Luku',curve:'Käyrä',
  relief:'Nopeuttaa eniten',moderate:'Keskiraskas',slight:'Kevyt',spare:'{0} % varaa',average:'Keskiarvo',slowest:'Hitain 1 %',cpu:'Suoritin',gpu:'Näytönohjain',size:'Kuvan koko',calls:'Piirtokutsut',triangles:'Kolmiot',millions:'milj.',
  footer:'Rajattu ja värikorjattu ortokuva sekä <a href="https://www.maanmittauslaitos.fi/en/maps-and-spatial-data/datasets-and-interfaces/product-descriptions/elevation-model-10-m" target="_blank">10 ja 2 metrin korkeusmallit</a> (S4243, S4244, S4421, S4422, T4311, V41, uudelleenprojisoitu ja kvantisoitu) © <a href="https://www.maanmittauslaitos.fi/en/maps-and-spatial-data/datasets-and-interfaces/product-descriptions/orthophotos" target="_blank">Maanmittauslaitos</a> Kapsin kautta, <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank">CC BY 4.0</a>. Tiet ja rakennukset © <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMapin tekijät</a>, ODbL. Pintatekstuurit: Poly Haven (CC0). <a href="./credits.txt" target="_blank">Lisenssit ja tekijät</a>',
  garageHead:'TALLI',trike:'Kolmipyörä',bus:'Bussi',heli:'Kopteri',paint:'Väri',underglow:'Alustavalot',back:'Takaisin kadulle',
  green:'Salmela • Vihreä ⇄',cream:'Salmela • Kermanvalkoinen ⇄',
  Gunmetal:'Teräksenharmaa',Iris:'Orvokki',Pacific:'Merensininen',Arctic:'Huurre',Cherry:'Kirsikka',Citrus:'Appelsiini',Lagoon:'Laguuni',Graphite:'Grafiitti',Gold:'Kulta',
  Ice:'Jää',Pink:'Pinkki',Violet:'Violetti',Lime:'Lime',Ember:'Hiillos',White:'Valkoinen',Off:'Pois',
  offRoad:'Maastossa',serviceRoad:'Huoltotie',iceTrack:'Jäärata',airborne:'Ilmassa',
  plain:'{0}',trialMenu:'{0}<small>{1}</small>',trialMenuEmpty:'{0}<small>Ei vielä aikaa</small>',best:'Ennätys {0}',noBest:'Ei ennätystä',finish:'Maali • {0}',
  newBest:'Uusi ennätys!',newBestDiff:'Uusi ennätys! {1}',bestDiff:'Ennätys {0} • {1}',go:'NYT!',
  photo:'Kuvaus',hide:'Piilota',hideTitle:'Piilota käyttöliittymä (U)',resetPhoto:'Nollaa',resetTitle:'Nollaa säätimet',save:'Tallenna',saveTitle:'Tallenna PNG-kuvana',saved:'Tallennettu',error:'Virhe',
  done:'Valmis',doneTitle:'Poistu (O / Esc)',fov:'Kuvakulma',roll:'Kallistus',light:'Valo',
  potkuri:'Potkukelkka',tractor:'Traktori','parked-car':'Pikkuauto','car-estate':'Farmariauto','car-saloon':'Sedan','car-suv':'Katumaasturi','car-van':'Pakettiauto','car-pickup':'Avolava-auto','parked-snowmobile':'Moottorikelkka',bucket:'Kauha',
  promptTractor:'<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> Aja <kbd>Shift</kbd> Nosta kauha <kbd>Välilyönti</kbd> Jarru <kbd>F</kbd> Ulos <kbd>M</kbd> Kartta <kbd>K</kbd> Näppäimet',
  controlsTractor:keys('W: kaasuta • S: jarruta, peruuta • A D: ohjaa • Välilyönti: käsijarru • Shift: nosta kauha • F: nouse ulos • H: torvi • R: takaisin tielle'),
  promptKick:'<kbd>W</kbd> Potki <kbd>A</kbd><kbd>D</kbd> Ohjaa <kbd>Shift</kbd> Vauhtia <kbd>Välilyönti</kbd> Jarru <kbd>F</kbd> Pois <kbd>M</kbd> Kartta <kbd>K</kbd> Näppäimet',
  controlsKick:keys('W: potki • S: jarruta • A D: ohjaa • Shift: potki nopeammin • F: nouse pois • H: torvi • R: takaisin tielle'),
  driftBest:'Paras luisu<span>Talvi <b>{0}</b></span><span>Kesä <b>{1}</b></span>',
  findOut:'Nämä avautuvat, kun löydät Tervolasta jotakin kätkettyä. Napauta lukittua, niin saat vihjeen.',
  'find:santa':'Talviöinä taivaan poikki lentää joku kiireinen. Pysy hetki rinnalla kopterilla.',
  'find:bath':'Riiheläntien keltaisen talon pihassa on palju lämpimänä. Kävele sen viereen.',
  'find:fisher':'Talvella joku pilkkii jäällä ison sillan lähellä. Odota vieressä hiljaa.',
  'find:ufo':'Öisin sahan tukkikentän yllä leijuu valo. Aja sen alle.',
  'find:monster':'Ison sillan alla ui jotakin suurta. Se näkyy vain kopterista ja kuvaustilassa.',
  'find:duck':'Museotien rannassa kelluu jotakin hyvin keltaista.',
  'find:disco':'Viiantien varrella pellon vanhasta ladosta kuuluu jytkettä.',
  'find:sled':'Kaasilantien heinälatoon on unohtunut potkukelkka.',
  'find:tractor':'Traktori seisoo Kaasilantien maatilan pihassa. Nouse kyytiin.',
  'find:gnomes':'Kymmenen puutarhatonttua piileksii eri puolilla Tervolaa: vajojen, koulujen ja laitureiden luona. Löydetty {0}/{1}.',
  secrets:'Salaisuuksia löydetty {0}/{1} • Tonttuja {2}/{3}',bathe:'<kbd>F</kbd> Astu paljuun',getUp:'<kbd>F</kbd> Nouse paljusta',
  errand:'Tehtävä',errandsDone:'Ajetut tehtävät',startOver:'Aloita alusta',
  errand1:'Saunaoluet','errand1:asks':'Sauna lämpiää, mutta olut on loppu.','errand1:goal':'K-Market',
  'errand1:won':'Mäyräkoira saatiin. W124 on nyt sinun.','errand1:late':'Kello on yhdeksän.',
  errand2:'Kananmunat','errand2:asks':'Kaksitoista munaa Tervolahoviin. Ehjinä, kiitos.','errand2:goal':'Tervolahovi',
  'errand2:won':'Munat perillä. Palkaksi sait kolmipyörän.',
  errand3:'Bussi on myöhässä','errand3:asks':'Bussi on myöhässä. Aja sinä.','errand3:goal':'Kolme pysäkkiä',
  'errand3:won':'Kaikki pääsivät kyytiin. Bussi on nyt sinun.',
  errand4:'Todista kuvalla','errand4:asks':'En usko, että se kulkee {0} kilsaa tunnissa. Todista kuvalla.','errand4:goal':'Nopeuskamera',
  'errand4:won':'No niin, uskotaan. Skyline on nyt sinun.',
  errand5:'Seuraa autoa','errand5:asks':'Kopterin avaimet jäivät tuohon autoon. Seuraa, älä kolhi.','errand5:goal':'Pysy perässä',
  'errand5:won':'Avaimet saatiin. Kopteri on nyt sinun.',
  errand6:'Jäärata','errand6:asks':'Jäärata on auki. Näytä, mitä osaat.','errand6:goal':'Luisuta jäällä',
  'errand6:won':'Komeaa menoa. Ski-Doo on nyt sinun.',
  errand7:'Olut loppu taas','errand7:asks':'Olut loppu TAAS. Hain Louen Salesta mäyräkoiran, tuo se ennen kuin sauna jäähtyy.','errand7:goal':'Paljulle',
  'errand7:won':'Saunaväki kiittää. Sait maalin Lager.','errand7:late':'Sauna ehti jäähtyä.',
  'lost:late':'Aika loppui.','lost:broken':'Munista tuli munakas.','lost:away':'Auto karkasi.','lost:close':'Kuljettaja huomasi sinut.','lost:touched':'Kolhit autoa.','lost:short':'Pisteet eivät riittäneet.',
  gaveUp:'Pelin lataus katkesi kahdesti peräkkäin. Laitteen muisti ei ehkä riitä siihen.',tryAgain:'Yritä uudelleen',
  loading:'Ladataan',downloading:'Ladataan',planting:'Istutetaan puita',paving:'Päällystetään teitä',placing:'Rakennetaan taloja',adding:'Lisätään liikennettä',warming:'Lämmitellään',
}
export type Lang='fi'|'en'
const dict={fi,en}
export let lang:Lang=localStorage.getItem('yoajo.lang')==='en'?'en':'fi'
export const t=(key:Key,...params:(string|number)[])=>dict[lang][key].replace(/\{(\d)\}/g,(_,i:string)=>String(params[+i]))
// Odometer and slider readouts; lap times keep m:ss.cc in both languages.
export const decimal=(n:number,digits:number)=>lang==='fi'?n.toFixed(digits).replace('.',','):n.toFixed(digits)
// Params are kept on the element joined by a unit separator, so a language switch can fill them in again.
export function put(e:HTMLElement,key:Key,...params:(string|number)[]){
  e.dataset.i18n=key
  if(params.length)e.dataset.i18nArgs=params.join('\u001f');else delete e.dataset.i18nArgs
  e.innerHTML=t(key,...params)
}
export function apply(root:ParentNode=document){
  for(const e of root.querySelectorAll<HTMLElement>('[data-i18n]'))e.innerHTML=t(e.dataset.i18n as Key,...e.dataset.i18nArgs?.split('\u001f')??[])
  for(const e of root.querySelectorAll<HTMLElement>('[data-i18n-title]'))e.title=t(e.dataset.i18nTitle as Key)
  for(const e of root.querySelectorAll<HTMLElement>('[data-i18n-aria]'))e.setAttribute('aria-label',t(e.dataset.i18nAria as Key))
}
export function setLang(next:Lang){
  lang=next
  localStorage.setItem('yoajo.lang',next)
  document.documentElement.lang=next
  apply()
}
// index.html marks <html> with relabel when English was chosen, hiding its Finnish text until this runs.
document.documentElement.lang=lang
apply()
document.documentElement.classList.remove('relabel')
