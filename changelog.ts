import type {Lang} from './i18n.js'

// What players notice in each update, newest first, for the pause menu's "What's new". Secrets are never mentioned.
// `latest` changes with every update worth a dot on the minimap.
type Update=Record<Lang,readonly [title:string,...changes:string[]]>
export const latest='2026-12-23.12'
const updates:Update[]=[
  {
    fi:['23.12. Ossauskosken lenkki ja nopeuskamerat','Luisuista saa pisteitä: kulma, vauhti ja kesto ratkaisevat, ja puolelta toiselle heittäminen kasvattaa kerrointa. Talven ja kesän ennätykset näkyvät valikossa','Vuorokaudenaikoihin tuli kaamos: yö ilman kuuta, jossa näkee vain valojen verran','40 kilometrin lenkki: Itäpuolentietä pohjoiseen, Ossauskosken voimalaitoksen yli ja Nelostietä Louen kautta takaisin','Lenkin varrella on oikeat liikennemerkit, talot, pellot ja pysäkkikatokset, ja Rovaniemen rata kulkee Ossauksentien kaarevan sillan ali','Louessa Kuurnantietä pääsee joen rantaan: hiekkaranta ja kärrytie saareen','Kylästä pääsee Löylyvaarantietä metsien läpi Varejoen yli kahdelle maatilalle, 5 kilometriä soratietä','Kartalla näkyy koko seutu, ja punainen alue kertoo, missä ei voi ajaa','Peli latautuu kartan takana, ja kamera sukeltaa siitä pilvien läpi ajoneuvon taakse; ajamaan voi lähteä heti','Kartta täyttää koko valikon: siirrä sitä vetämällä ja lähennä rullalla tai kahdella sormella','Kun valitset paikan kartalta, kamera sukeltaa siihen','Pikkukartta näyttää sitä laajemmalta, mitä kovempaa ajat','Kaukaisten talojen ikkunat eivät enää välky','Kaikkiin parkissa oleviin autoihin ja kelkkoihin pääsee kyytiin: kävele viereen ja paina F','Ruohoa, kukkia ja pensaita kasvaa nyt kaikkialla, myös nurmikoilla, metsien pohjalla ja kaukana pelloilla','Nelostiellä on kolme nopeuskameraa, jotka välähtävät, jos ajaa yli 80 km/h','Kevyt grafiikka jättää pois kasvit ja varjot, jos peli pätkii','Kasvit ja metsät eivät enää katoa ja ilmesty takaisin kesken kovan vauhdin, eivätkä kasvit nouse maasta auton edessä','Kaasun voi pitää pohjassa, kun aika-ajon aloittaa alusta (T)','Maalissa voi kopioida ajastaan kuvan ja jakaa sen vaikka Discordissa','Ison sillan kävelytien ja ajoradan välissä on kaiteen tilalla matala reunakivi, kuten oikeasti','Klassiset äänet ja niiden valinta poistuivat valikosta'],
    en:['23 Dec: The Ossauskoski loop and speed cameras','Drifts score points for angle, speed and length, and swinging from side to side raises the multiplier. The best of winter and summer are in the menu','A third time of day, polar night: no moon, and you see only as far as the lights reach','A 40 km loop: north on Itäpuolentie, over the Ossauskoski power station and back down Nelostie through Loue','The loop has its real road signs, houses, fields and bus shelters, and the railway to Rovaniemi runs under Ossauksentie’s curved bridge','In Loue, Kuurnantie leads down to the river: a sandy beach, and a track out to the island','Löylyvaarantie leads from the village through the woods and over the Varejoki to two farms, 5 km of gravel road',"The map shows all the land around, with red over where you can't drive",'The game loads behind a map, and the camera dives from it through the clouds to your vehicle; start driving to skip it','The map fills the whole menu: drag to move it, and zoom with the wheel or two fingers','Pick a place on the map and the camera dives into it','The minimap shows more ground the faster you go','The windows of distant houses no longer flicker','Every parked car and snowmobile can be driven: walk up to one and press F','Grass, flowers and bushes now grow everywhere, on lawns, under the trees and far out in the fields too','Three speed cameras on Nelostie flash at anyone going over 80 km/h','Performance mode leaves out plants and shadows, for when the game stutters','Plants and woods no longer vanish and come back while you drive fast, and plants no longer grow out of the ground ahead of you','You can keep your foot down when you restart a time trial (T)','At the finish you can copy a picture of your time to share, on Discord for instance','A low kerb instead of a guard rail parts the walkway from the road on the big bridge, as it really does','The classic sounds and their setting are gone from the menu'],
  },
  {
    fi:['23.12. Loue, Kivalontie ja uusinnat','Nelostie jatkuu pohjoiseen Louelle, 9 kilometriä kahden joen yli Louen Salelle','Lehmikummuntie jatkuu kylän itäpuolelle ja Kivalontietä perille maatilalle, 12 kilometriä soratietä','Liikennemerkit, viitat ja katukyltit ovat kuten oikeasti, oikeilla paikoillaan','Pelloilla, niityillä, rannoilla ja metsissä kasvaa heinää, kukkia ja pensaita','Tienvarsilla on ojia, postilaatikoita, sähkölinjoja ja kaiteita, ja tiemerkinnät ovat kuten oikeasti','Kuksan risteys ja sen puinen torni','Aika-ajon ennätyksen ja sitä edellisen voi katsoa uusintana (valikosta)','Aika-ajo alkaa aina täydellä nitrolla','Paakkolantie jatkuu puoli kilometriä etelään','Mankka Felician takapenkille','Peli kertoo, kun siitä on uusi versio','Peli jatkuu siitä, mihin ajoneuvo viimeksi jäi'],
    en:['23 Dec: Loue, Kivalontie and replays','Nelostie goes on north to Loue, 9 km over two rivers to the Sale shop','Lehmikummuntie goes on east of the village and down Kivalontie to a farm, 12 km of gravel road','Road signs, signposts and street names look as they really do and stand where they really are','Grass, wildflowers and bushes in the fields, meadows and woods and along the shores','Ditches, mailboxes, power lines and guard rails along the roads, and road markings as they really are','The Kuksa junction and its wooden tower','Watch replays of your best time trial and the one before it (in the menu)','Time trials always start with full nitrous','Paakkolantie goes on half a kilometre further south','A boombox on the Felicia’s back seat','The game tells you when a new version is out','The game starts where you last left your vehicle'],
  },
  {
    fi:['23.12. Felicia ja näppäinohje','Škoda Felicia vuodelta 1996 talliin','Jokainen auto muistaa oman värinsä','Näppäinohje, jonka saa näkyviin ja piiloon (K)','Uutta-luettelo valikossa','Peli yrittää uudelleen, jos jonkin tiedoston lataus katkeaa'],
    en:['23 Dec: Felicia and a key guide','A 1996 Škoda Felicia in the garage','Each car remembers its own colour','A key guide you can show and hide (K)','This list, in the menu','The game tries again when a download fails'],
  },
  {
    fi:['22.12. Nitro ja jarrutusjäljet','Autoihin nitro (Shift), jonka säiliö täyttyy itsestään; se korvaa autojen keulimisen','Kytkin (Ctrl tai E), jarrutus vasemmalla jalalla ja ajotuntuman säätimet (J)','Oikeista renkaista äänitetyt luisuäänet ja renkaanjäljet tiehen','Turboäänet kaikkiin moottoreihin','Viiantieltä pääsee Lehmikummuntielle uuden asuinalueen läpi','Vanha puusilta Jurvanojan yli'],
    en:['22 Dec: Nitro and skid marks','Nitrous in the cars (Shift), with a bottle that refills itself; it replaces their wheelie','A clutch (Ctrl or E), left-foot braking and handling sliders (J)','Skid sounds recorded from real tyres, and marks on the road','Turbo sounds for every engine','Viiantie now leads to Lehmikummuntie through a new neighbourhood','The old timber bridge over Jurvanoja'],
  },
  {
    fi:['22.12. Päivänvalo ja kyläläiset','Päivän ja yön voi vaihtaa valikosta','Kyläläiset kävelevät, juttelevat ja odottavat bussia','Tervolahovi, Lapinniemen vanha koulu, Kaisajoen koulu, Tervakuksa ja Kaasilantien maatila','Sillat Kaisajoen yli ja kulkuväylä ison sillan alitse','R32, W124, moottorikelkat ja muu liikenne mallinnettu uudelleen','Uudet moottoriäänet ja selkeämpi valikko'],
    en:['22 Dec: Daylight and townspeople','Switch between day and night in the menu','People walk, chat and wait for the bus','Tervolahovi, the old Lapinniemi school, Kaisajoki school, Tervakuksa and the farm on Kaasilantie','Bridges over Kaisajoki, and a way under the big bridge','The R32, the W124, the snowmobiles and the traffic remodelled','New engine sounds and a clearer menu'],
  },
  {
    fi:['21.12. Pro-ajotuntuma ja talvisäät','Pro-ajotuntuma autoihin ja bussiin','Revontulet, lumimyräkät, sumu, lumivallit, aura-auto ja porot','Uusi aika-ajo, jossa voi ajaa omaa haamuaan vastaan','Kuvaustila (O) sekä suomen- ja englanninkielinen peli'],
    en:['21 Dec: Pro handling and winter weather','Pro handling for the cars and the bus','Northern lights, blizzards, fog, snowbanks, a snowplough and reindeer','A new time trial, raced against your own ghost','Photo mode (O), and the game in Finnish and English'],
  },
  {
    fi:['20.12. Lynx','Lynx Shredder RE toiseksi moottorikelkaksi'],
    en:['20 Dec: Lynx','The Lynx Shredder RE as a second snowmobile'],
  },
  {
    fi:['18.12. Talvi','Lumi, jäätynyt Kemijoki ja jäärata','Ski-Doo ja kopteri','Puut oikeilla paikoillaan','SEO, venesatama ja urheilukenttä'],
    en:['18 Dec: Winter','Snow, a frozen Kemijoki and an ice track','The Ski-Doo and the helicopter','Trees where they really stand','SEO, the boat harbour and the sports field'],
  },
  {
    fi:['17.12. Oikea Tervola','W124 ja jalan liikkuminen','Liikenneympyrä sekä keskustan rakennukset ja talot oikeiden mukaan'],
    en:['17 Dec: The real Tervola','The W124, and getting out to walk','The roundabout, and the centre’s buildings and houses modelled on the real ones'],
  },
  {
    fi:['16.12. Ensimmäinen julkaisu','Vapaata ajoa Tervolan yössä'],
    en:['16 Dec: First release','Free roam through the Tervola night'],
  },
]
export const news=(lang:Lang)=>updates.map(({[lang]:[title,...changes]})=>`<h3>${title}</h3><ul>${changes.map(c=>`<li>${c}</li>`).join('')}</ul>`).join('')
