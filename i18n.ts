// UI text in Finnish (the default) and English. Static markup names its text with data-i18n (inner HTML),
// data-i18n-title and data-i18n-aria; code writes text through put, which marks the element the same way, so
// setLang re-renders everything on screen. Text set every frame (street label, countdown) just calls t.
// Parameters fill {0}, {1}… in order. The strings are trusted HTML: they may hold <kbd>, <b>, <br> and links.
const en={
  town:'TERVOLA <b> / </b> FINLAND',latitude:'FINLAND &nbsp; / &nbsp; 66°05′ N',
  radio:'Night radio',radioTitle:'Night radio (B)',sound:'Sound',soundTitle:'Sound (V)',camera:'Camera',cameraTitle:'Camera (C)',
  photoMode:'Photo mode',photoTitle:'Photo mode (O)',garage:'Garage',garageTitle:'Garage (G)',pause:'Map and pause',pauseTitle:'Map and pause (M / Esc)',
  fullscreen:'Fullscreen',fsHint:'Tap <b>Share</b> → <b>Add to Home Screen</b>',dismiss:'Dismiss',air:'● &nbsp; NIGHT FM &nbsp; / &nbsp; 98.0',openMap:'Open map',
  retry:'Restart trial',retryTitle:'Restart trial (T)',retryLabel:'Retry <kbd>T</kbd>',quit:'Quit trial',quitTitle:'Quit trial (X)',quitLabel:'Close <kbd>X</kbd>',
  horn:'Horn',foot:'Exit or enter vehicle',in:'In',out:'Out',lift:'Lift',nos:'NOS',hb:'HB',brake:'Brake',run:'Run',jump:'Jump',up:'Up',down:'Down',
  getIn:'<kbd>F</kbd> Get in',getOn:'<kbd>F</kbd> Get on',getOut:'<kbd>F</kbd> Get out',getOff:'<kbd>F</kbd> Get off',
  promptWalk:'<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> Walk <kbd>Shift</kbd> Sprint <kbd>Space</kbd> Jump <kbd>Mouse</kbd> Look <kbd>C</kbd> View <kbd>M</kbd> Map',
  promptFly:'<kbd>Space</kbd> Climb <kbd>Shift</kbd> Descend <kbd>W</kbd><kbd>S</kbd> Fly <kbd>A</kbd><kbd>D</kbd> Turn <kbd>C</kbd> View <kbd>M</kbd> Map',
  promptCar:'<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> Drive <kbd>Shift</kbd> NOS <kbd>Ctrl</kbd> Clutch <kbd>Space</kbd> Brake <kbd>F</kbd> Exit <kbd>H</kbd> Horn <kbd>R</kbd> Recover <kbd>M</kbd> Map',
  promptBus:'<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> Drive • Shift to wheelie <kbd>Space</kbd> Brake <kbd>F</kbd> Exit <kbd>H</kbd> Horn <kbd>R</kbd> Recover <kbd>M</kbd> Map',
  promptTrike:'<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> Pedal • Shift to wheelie <kbd>Space</kbd> Brake <kbd>F</kbd> Exit <kbd>H</kbd> Horn <kbd>R</kbd> Recover <kbd>M</kbd> Map',
  promptSled:'<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> Carve • Shift to wheelie <kbd>Space</kbd> Brake <kbd>F</kbd> Exit <kbd>H</kbd> Horn <kbd>R</kbd> Recover <kbd>M</kbd> Map',
  controlsWalk:'WASD to walk • Shift to sprint • Space to jump • Mouse to look • C for first person • F to enter',
  controlsFly:'Space to climb • Shift to descend • W/S to fly forward/back • A/D to turn • Release to hover • F to exit after landing • R to recover',
  controlsSled:'W or ↑ to accelerate • A/D to carve • Space to brake • Hold S to reverse • Shift to lift skis • F to get off',
  controlsTrike:'W to pedal • A/D to steer • S or Space to brake • Hold Shift to wheelie • Shift + Space to drift on a wheelie • F to get out',
  controlsCar:'WASD or arrows to drive • Hold brake to reverse • Space to drift • W + S to tighten a drift (Pro) • Shift for nitrous • Ctrl or E for the clutch • F to get out',
  controlsBus:'WASD or arrows to drive • Hold brake to reverse • Space to drift • Hold Shift to wheelie • Shift + Space to drift on a wheelie • F to get out',
  help:'H: horn • R: return to road • G: garage • C: camera • B: radio • O: photo • U: gauges',
  mapHint:'Pick a spot to teleport there<span class="mouse"> • Scroll to zoom</span>',near:'Near {0} • {1} m',teleport:'Teleport to {0} • {1} m',map:'Tervola fast travel map',
  keskustieBridge:'Keskustie Bridge',kemijokiBridge:'Kemijoki Bridge',churches:'Churches',
  resumeDrive:'Resume drive',resumeRide:'Resume ride',resumeWalk:'Resume walk',resumeFlight:'Resume flight',reset:'Return to road',reverse:'Turn around',
  driving:'Driving',handling:'Handling',easy:'Easy',pro:'Pro',handlingNote:'Pro is for cars and the bus',
  world:'World',season:'Season',winter:'Winter',summer:'Summer',daytime:'Time of day',night:'Night',day:'Day',traffic:'Traffic',
  soundScreen:'Sound and display',volume:'Volume',newSounds:'New',classicSounds:'Classic',gauges:'Gauges',language:'Language',timeTrial:'Time trial',ghost:'Ghost',
  footer:'Cropped, color-adjusted orthophoto and <a href="https://www.maanmittauslaitos.fi/en/maps-and-spatial-data/datasets-and-interfaces/product-descriptions/elevation-model-10-m" target="_blank">10 m elevation model</a> (S4244, reprojected and quantized) © <a href="https://www.maanmittauslaitos.fi/en/maps-and-spatial-data/datasets-and-interfaces/product-descriptions/orthophotos" target="_blank">National Land Survey of Finland</a> via Kapsi, <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank">CC BY 4.0</a>. Roads and buildings © <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap contributors</a>, ODbL. Surface textures by Poly Haven (CC0). <a href="./credits.txt" target="_blank">Licenses and credits</a>',
  garageHead:'GARAGE',coupe:'Coupe',trike:'Trike',bus:'Bus',heli:'Heli',paint:'Paint',underglow:'Underglow',back:'Back to the street',
  green:'Salmela • Green ⇄',cream:'Salmela • Cream ⇄',
  Gunmetal:'Gunmetal',Iris:'Iris',Pacific:'Pacific',Arctic:'Arctic',Cherry:'Cherry',Citrus:'Citrus',Lagoon:'Lagoon',Graphite:'Graphite',Gold:'Gold',
  Ice:'Ice',Pink:'Pink',Violet:'Violet',Lime:'Lime',Ember:'Ember',White:'White',Off:'Off',
  offRoad:'Off road',serviceRoad:'Service road',iceTrack:'Ice track',airborne:'Airborne',
  plain:'{0}',trialMenu:'{0}<small>{1}</small>',trialMenuEmpty:'{0}<small>No time yet</small>',best:'Best {0}',noBest:'No best yet',finish:'Finish • {0}',
  newBest:'New best!',newBestDiff:'New best! {1}',bestDiff:'Best {0} • {1}',go:'GO',
  photo:'Photo',hide:'Hide UI',hideTitle:'Hide UI (U)',resetPhoto:'Reset',resetTitle:'Reset sliders',save:'Save',saveTitle:'Save PNG',saved:'Saved',error:'Error',
  done:'Done',doneTitle:'Exit (O / Esc)',fov:'FOV',roll:'Roll',light:'Light',
  santaDrop:'Ho ho ho! Something fell off the sleigh. <b>See the radar.</b>',santaGift:'<b>Merry Christmas!</b> You caught up with Joulupukki.',
  ufoFound:'Where… am I?',bathFound:'Ahh, nice and warm.',bathLights:'Ahh… and here come the northern lights.',
  potkuri:'Kick-sled',foundSled:'<b>An old kick-sled!</b> It is in your garage now.',
  promptKick:'<kbd>W</kbd> Kick <kbd>A</kbd><kbd>D</kbd> Steer <kbd>Shift</kbd> Hurry <kbd>Space</kbd> Brake <kbd>F</kbd> Exit <kbd>H</kbd> Horn <kbd>R</kbd> Recover <kbd>M</kbd> Map',
  controlsKick:'W to kick • A/D to steer • Shift to kick faster • Space or S to brake • F to get off',
  secrets:'Secrets found {0}/{1} • Gnomes {2}/{3}',gnome:'You found a garden gnome! <b>{0}/{1}</b>',allGnomes:'That was the last gnome! <b>Gold paint</b> is waiting in the garage.',bathe:'<kbd>F</kbd> Climb in the tub',getUp:'<kbd>F</kbd> Climb out',
  fisherAngry:'“Quiet! You’ll scare the fish!”',fisherPike:'<b>What a pike!</b> Patience pays off.',monsterSeen:'<b>Something big</b> swims in the Kemijoki.',
  loading:'Loading',downloading:'Downloading',planting:'Planting trees',paving:'Paving roads',placing:'Placing buildings',adding:'Adding traffic',warming:'Warming up',
}
export type Key=keyof typeof en
const fi:Record<Key,string>={
  town:'TERVOLA <b> / </b> SUOMI',latitude:'SUOMI &nbsp; / &nbsp; 66°05′ P',
  radio:'Yöradio',radioTitle:'Yöradio (B)',sound:'Äänet',soundTitle:'Äänet (V)',camera:'Kamera',cameraTitle:'Kamera (C)',
  photoMode:'Kuvaustila',photoTitle:'Kuvaustila (O)',garage:'Talli',garageTitle:'Talli (G)',pause:'Kartta ja tauko',pauseTitle:'Kartta ja tauko (M / Esc)',
  fullscreen:'Koko näyttö',fsHint:'Napauta <b>Jaa</b> → <b>Lisää Koti-valikkoon</b>',dismiss:'Sulje',air:'● &nbsp; YÖRADIO &nbsp; / &nbsp; 98,0',openMap:'Avaa kartta',
  retry:'Aloita aika-ajo alusta',retryTitle:'Aloita aika-ajo alusta (T)',retryLabel:'Uusiksi <kbd>T</kbd>',quit:'Lopeta aika-ajo',quitTitle:'Lopeta aika-ajo (X)',quitLabel:'Sulje <kbd>X</kbd>',
  horn:'Torvi',foot:'Nouse kyytiin tai pois',in:'Kyytiin',out:'Ulos',lift:'Keuli',nos:'Nitro',hb:'Luisu',brake:'Jarru',run:'Juoksu',jump:'Hyppy',up:'Ylös',down:'Alas',
  getIn:'<kbd>F</kbd> Nouse kyytiin',getOn:'<kbd>F</kbd> Nouse kyytiin',getOut:'<kbd>F</kbd> Nouse ulos',getOff:'<kbd>F</kbd> Nouse pois',
  promptWalk:'<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> Kävele <kbd>Shift</kbd> Juokse <kbd>Välilyönti</kbd> Hyppää <kbd>Hiiri</kbd> Katsele <kbd>C</kbd> Näkymä <kbd>M</kbd> Kartta',
  promptFly:'<kbd>Välilyönti</kbd> Nouse <kbd>Shift</kbd> Laskeudu <kbd>W</kbd><kbd>S</kbd> Lennä <kbd>A</kbd><kbd>D</kbd> Käänny <kbd>C</kbd> Näkymä <kbd>M</kbd> Kartta',
  promptCar:'<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> Aja <kbd>Shift</kbd> Nitro <kbd>Ctrl</kbd> Kytkin <kbd>Välilyönti</kbd> Jarru <kbd>F</kbd> Ulos <kbd>H</kbd> Torvi <kbd>R</kbd> Tielle <kbd>M</kbd> Kartta',
  promptBus:'<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> Aja • keuli Shiftillä <kbd>Välilyönti</kbd> Jarru <kbd>F</kbd> Ulos <kbd>H</kbd> Torvi <kbd>R</kbd> Tielle <kbd>M</kbd> Kartta',
  promptTrike:'<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> Polje • keuli Shiftillä <kbd>Välilyönti</kbd> Jarru <kbd>F</kbd> Pois <kbd>H</kbd> Torvi <kbd>R</kbd> Tielle <kbd>M</kbd> Kartta',
  promptSled:'<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> Kaarra • keuli Shiftillä <kbd>Välilyönti</kbd> Jarru <kbd>F</kbd> Pois <kbd>H</kbd> Torvi <kbd>R</kbd> Tielle <kbd>M</kbd> Kartta',
  controlsWalk:'WASD: kävele • Shift: juokse • Välilyönti: hyppää • Hiiri: katsele • C: minäkuvakulma • F: nouse kyytiin',
  controlsFly:'Välilyönti: nouse • Shift: laskeudu • W/S: lennä eteen tai taakse • A/D: käänny • Päästä irti: leiju • F: nouse pois laskeuduttuasi • R: takaisin tielle',
  controlsSled:'W tai ↑: kaasuta • A/D: kaarra • Välilyönti: jarruta • Pidä S pohjassa: peruuta • Shift: nosta sukset • F: nouse pois',
  controlsTrike:'W: polje • A/D: ohjaa • S tai välilyönti: jarruta • Pidä Shift pohjassa: keuli • Shift + välilyönti: luisuta keulien • F: nouse pois',
  controlsCar:'WASD tai nuolet: aja • Pidä jarrua pohjassa: peruuta • Välilyönti: luisuta • W + S: tiukenna luisua (Pro) • Shift: nitro • Ctrl tai E: kytkin • F: nouse ulos',
  controlsBus:'WASD tai nuolet: aja • Pidä jarrua pohjassa: peruuta • Välilyönti: luisuta • Pidä Shift pohjassa: keuli • Shift + välilyönti: luisuta keulien • F: nouse ulos',
  help:'H: torvi • R: takaisin tielle • G: talli • C: kamera • B: radio • O: kuvaustila • U: mittarit',
  mapHint:'Valitse paikka, niin siirryt sinne<span class="mouse"> • Lähennä rullalla</span>',near:'Lähelle: {0} • {1} m',teleport:'Siirry: {0} • {1} m',map:'Tervolan kartta pikasiirtoon',
  keskustieBridge:'Keskustien silta',kemijokiBridge:'Kemijoen silta',churches:'Kirkot',
  resumeDrive:'Jatka ajoa',resumeRide:'Jatka ajoa',resumeWalk:'Jatka kävelyä',resumeFlight:'Jatka lentoa',reset:'Takaisin tielle',reverse:'Käänny ympäri',
  driving:'Ajaminen',handling:'Ajotuntuma',easy:'Helppo',pro:'Pro',handlingNote:'Pro vain autoissa ja bussissa',
  world:'Maailma',season:'Vuodenaika',winter:'Talvi',summer:'Kesä',daytime:'Vuorokaudenaika',night:'Yö',day:'Päivä',traffic:'Liikenne',
  soundScreen:'Ääni ja näyttö',volume:'Äänenvoimakkuus',newSounds:'Uudet',classicSounds:'Klassiset',gauges:'Mittarit',language:'Kieli',timeTrial:'Aika-ajo',ghost:'Haamu',
  footer:'Rajattu ja värikorjattu ortokuva sekä <a href="https://www.maanmittauslaitos.fi/en/maps-and-spatial-data/datasets-and-interfaces/product-descriptions/elevation-model-10-m" target="_blank">10 metrin korkeusmalli</a> (S4244, uudelleenprojisoitu ja kvantisoitu) © <a href="https://www.maanmittauslaitos.fi/en/maps-and-spatial-data/datasets-and-interfaces/product-descriptions/orthophotos" target="_blank">Maanmittauslaitos</a> Kapsin kautta, <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank">CC BY 4.0</a>. Tiet ja rakennukset © <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMapin tekijät</a>, ODbL. Pintatekstuurit: Poly Haven (CC0). <a href="./credits.txt" target="_blank">Lisenssit ja tekijät</a>',
  garageHead:'TALLI',coupe:'Coupé',trike:'Kolmipyörä',bus:'Bussi',heli:'Kopteri',paint:'Väri',underglow:'Alustavalot',back:'Takaisin kadulle',
  green:'Salmela • Vihreä ⇄',cream:'Salmela • Kermanvalkoinen ⇄',
  Gunmetal:'Teräksenharmaa',Iris:'Orvokki',Pacific:'Merensininen',Arctic:'Huurre',Cherry:'Kirsikka',Citrus:'Appelsiini',Lagoon:'Laguuni',Graphite:'Grafiitti',Gold:'Kulta',
  Ice:'Jää',Pink:'Pinkki',Violet:'Violetti',Lime:'Lime',Ember:'Hiillos',White:'Valkoinen',Off:'Pois',
  offRoad:'Maastossa',serviceRoad:'Huoltotie',iceTrack:'Jäärata',airborne:'Ilmassa',
  plain:'{0}',trialMenu:'{0}<small>{1}</small>',trialMenuEmpty:'{0}<small>Ei vielä aikaa</small>',best:'Ennätys {0}',noBest:'Ei ennätystä',finish:'Maali • {0}',
  newBest:'Uusi ennätys!',newBestDiff:'Uusi ennätys! {1}',bestDiff:'Ennätys {0} • {1}',go:'NYT!',
  photo:'Kuvaus',hide:'Piilota',hideTitle:'Piilota käyttöliittymä (U)',resetPhoto:'Nollaa',resetTitle:'Nollaa säätimet',save:'Tallenna',saveTitle:'Tallenna PNG-kuvana',saved:'Tallennettu',error:'Virhe',
  done:'Valmis',doneTitle:'Poistu (O / Esc)',fov:'Kuvakulma',roll:'Kallistus',light:'Valo',
  santaDrop:'Ho ho hoo! Reestä putosi jotain. <b>Katso tutkaa.</b>',santaGift:'<b>Hyvää joulua!</b> Sait Joulupukin kiinni.',
  ufoFound:'Missä… minä olen?',bathFound:'Ahh, onpa lämmintä.',bathLights:'Ahh… ja revontulet syttyvät.',
  potkuri:'Potkukelkka',foundSled:'<b>Vanha potkukelkka!</b> Se on nyt tallissasi.',
  promptKick:'<kbd>W</kbd> Potki <kbd>A</kbd><kbd>D</kbd> Ohjaa <kbd>Shift</kbd> Vauhtia <kbd>Välilyönti</kbd> Jarru <kbd>F</kbd> Pois <kbd>H</kbd> Torvi <kbd>R</kbd> Tielle <kbd>M</kbd> Kartta',
  controlsKick:'W: potki • A/D: ohjaa • Shift: potki nopeammin • Välilyönti tai S: jarruta • F: nouse pois',
  secrets:'Salaisuuksia löydetty {0}/{1} • Tonttuja {2}/{3}',gnome:'Löysit puutarhatontun! <b>{0}/{1}</b>',allGnomes:'Se oli viimeinen tonttu! Tallissa odottaa <b>kultamaali</b>.',bathe:'<kbd>F</kbd> Astu paljuun',getUp:'<kbd>F</kbd> Nouse paljusta',
  fisherAngry:'”Hiljaa siellä! Kalat säikkyy!”',fisherPike:'<b>Melkoinen hauki!</b> Kärsivällisyys palkitaan.',monsterSeen:'<b>Jotain suurta</b> ui Kemijoessa.',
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
