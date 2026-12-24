# Yöajo

Night-drive free roam through Tervola, Finland, in the browser: TypeScript, Vite, Three.js on the WebGPU renderer, props modelled in Sculta. Scripts live in `package.json`; `pnpm check` and `pnpm test` must pass before a commit.

## Rendering

- Import Three.js from `three/webgpu` and shader nodes from `three/tsl`. `vite.config.ts` aliases bare `three` to the WebGPU build so addons share the same classes; a second copy breaks the renderer's `instanceof` checks.
- Custom shading is TSL on node materials (`colorNode`, `emissiveNode`, `vertexNode`). `onBeforeCompile`, `ShaderMaterial` and GLSL strings do nothing under WebGPU.
- The page has no test hooks into the scene. To check a visual change, run `pnpm dev`, then in the page `import('/driving.ts')` and call `place(x, z)` to teleport the car.
- `graphics.ts` describes every graphics setting in one record, `settings`, and the screen (`graphicsScreen.ts`) lists them by itself. Read `graphics.<name>` where it is needed. The picture style and the bars are in `look`, and no preset changes them.
- `picture.ts` turns the scene into the screen's picture: scene, style (`look.ts`), FSR (`fsr.ts`), grain. With the game's own style, FSR off and nothing to mirror, only the renderer draws. Draw a picture on the side with `beside`, so that nothing compiles.
- `focus.ts` is the depth of field: `soften` blurs the scene for `look.ts`, and `main.ts` tells `focusOn` before each drawing what the player looks at. `FAR`, `NEAR` and `POSED` set how strong it is.
- The style "All effects" draws into another kind of target than the rest, so every shader is built twice; `keepReady` in `main.ts` does that in the background.
- A `ByLight` in `look.ts` has a value for a summer day, a winter day, night and evening.
- `lamplight.ts` lights with every point light and spotlight in one loop of the shader, and leaves out those that are off or reach nothing in the picture. At most 16 can reach it at once.
- A uniform that many objects read belongs in `renderGroup` (`uniform(0).setGroup(renderGroup)`). Without it three.js keeps a copy for each object and sends all of them anew whenever it changes.
- Loading draws the scene twice behind the bar (`main.ts`): the first time makes the shadows' pipelines side by side, and the second finds them ready.
- Each draw costs the processor about as much as any other, however small. What stands still and shares a material goes through `merged` in `merge.ts`, one mesh for each part of the town.
- Never change the size of the shadow map or `castShadow` while the game runs.

## Models

- `models/*.sculta` are the sources. `pnpm models` (run by `dev` and `build`) evaluates them into `public/models/*.glb`, which is gitignored. Re-run it after editing a model, then reload the page.
- Preview a model before wiring it in: `pnpm exec sculta eval --scene --render preview.png --view quad models/<name>.sculta`. The Sculta MCP server in `.mcp.json` does the same interactively; `pnpm exec sculta spec` prints the language.
- Sculta is Z-up and the `.glb` is Y-up: Sculta +Y becomes game −Z. Model vehicles with the front towards +Y.
- To add a modelled building, add `models/<name>.sculta` and one record keyed `<name>` in `landmarks.ts`: the footprint names it is placed by, the other footprints it draws, its lights, and `solids` for anything a car should hit outside those footprints. Origin is the footprint's first vertex, Sculta +Y along its first edge. Other props go in the `props` list in `models.ts`. Read either as `models.<name>`.
- `models.ts` merges each model into one geometry per material, so scenery can instance it. A material named `paint` is white in the model and tinted per instance (see `scenery.ts`).
- A first line `# uses parts/<name>.sculta` puts that file of shared definitions before the model, and may name several; preview such a model with `cat models/parts/car.sculta models/car-suv.sculta | pnpm exec sculta eval --scene --render preview.png --view quad -`.
- `parts/fittings.sculta` holds the wall and roof fittings of buildings without materials: gutters, pipes, ladders, hoods, vents.
- `parts/farm.sculta` serves the `fell-*` models too: `frame` and `lit` are theirs, and town farms use `cased` and `lamplit`.
- The sawmill's surfaces are bands of one strip of texture (`bands` in `sawmill.ts`).
- In `parts/car.sculta`, `bumper`, `arches`, `skirts`, `cowl`, `sideFrame`, `frit` and `seat` give a car's soft skin its edges. Only `glass` may be smoother than roughness .1, since the wipers find the screen by it.
- Traffic lights the lenses named `headglow` and `tailglow` (`traffic.ts`); parked vehicles leave them out.
- The player cars, `models/r32.sculta`, `w124.sculta` and `felicia.sculta`, keep their node trees instead: `car.ts` swaps their materials by name (`paint`, `glass`, lamp materials) and spins and steers the `wheel_*` groups, which are pivoted at the hubs. `models/tractor.sculta` does the same for `tractor.ts`, loader included, and the farm shows it baked like any prop. So do the cars of the parking bays (`parkedCar.ts`, wheels from `hub` in `parts/car.sculta`) and `parked-snowmobile.sculta` (`skidoo.ts`) once someone drives them.
- `models/w124.sculta`, `r32.sculta` and `felicia.sculta` are also in parts, for crashes: each door, lid, bumper, lamp and pane is a group of its own with its pivot at the hinge, and behind them are frames, an engine bay and a boot. Keep new parts closed or shells, since one sees them from all sides once they lie on the road, and give no mesh the name of a group, or the crash takes the mesh for the part.

## The fell

- Pallastunturi is a second place, 5.12 km square, far south of the town in the game's coordinates (`fell` in `fell.ts`, which says how they follow from the real ones), and only in winter: `setSeason` in `main.ts` takes one home in summer. `onFell(x, z)` says whether a place is on it; there is no other state, so the map, the radar, `yoajo.place` and the rides ask that. `upland(z)` is the same for a map's middle.
- `openFell` in `main.ts` loads it all on the first visit and compiles it unseen; add what belongs there to `uplands`, which is hidden in the town. `fellWorker.ts` unpacks `public/fell.bin` off the page's thread. Until then `inside` keeps the fell closed. While one is there the town's traffic, trains, people and secrets stand still (`asleep` in `render`).
- `fellHeight` is the bare ground, and `groundHeight` gives it there on every surface. `fellWind`, `fellWoods`, `fellSlope`, `fellRoad` and `fellSnow` (how deep the snow lies) read the same data as the shaders do through `lookAt` and `roadAt` of `fellLand.ts`: change a formula in both.
- `fellLand.ts` draws the ground to the horizon as instances of one square, in sizes by distance, whose corners read the height in the shader. It has no mesh on the CPU to cast rays at or collide with.
- `fellWorker.ts` levels the ground under Pallas Gate, which is newer than the survey, and works out where the snow is groomed or trodden (`fellPacked`). `shaped` in `fell.ts` adds the kickers and the bowl, and `fellLand.ts` has the same formula.
- What lives on the fell goes into `uplands` in `buildFell`, before it compiles, and its `update(dt, eye)` into `fellLife`. Its solids are stamped there too, not in `placement.ts`, since their heights need the land.
- `fellRoads` and `fellYards` are its ploughed ground. What has no skis bogs down in the snow beside it and gets no farther than 6 m (`drifted` in `surfaces.ts`), and `suits` in `main.ts` gives the player a snowmobile for the rest. `ease` in `driving.ts` turns rides back softly at the land's edge.
- The haze there is `open` in the presets of `atmosphere.ts`, and `sea` lays clouds below the tops in fog.
- `fell-far.avif` and `fell-near.avif` in `public/space` are drawn from the elevation model, not photographed; the night darkens them by `DARK` in `startMap.ts`.

## Weather

- `weather.ts` holds the weather as uniforms, 0 to 1: `rain`, `wet`, `mist`, `wind`, `gloom` (dark clouds) and `flash`. `atmosphere.ts` sets them every frame from its presets, by night (`PRESETS`, `NIGHTS`) and by day (`DAY`, `DAYS`), and `evening` in it makes the evening's looks from the day's, so a new weather needs none of its own; `lightning.ts` sets `flash`. All else only reads them, so the parts agree. An effect stays in the scene and scales with them, and one that is at 0 is hidden or skips its work in an `If`.
- The menu's weather is `pickWeather` in `atmosphere.ts`, which remembers it; a new player starts on a rainy summer night; a kind the season lacks leaves the weather changing by itself. `?weather=storm` picks one for the visit, and `setWeather('storm')` in the page holds one over the pick: clear, breeze, rain, storm or mist in summer; clear, snow, blizzard or fog in winter.
- Weather adds no lights. What flies in the air takes its light from `airlight(p)` in `lights.ts`: the sky's, the headlights' and the street lamps'. Particles go through `puffs.ts`; blotches come from `noiseAt`, or from `relief` in `wetness.ts` where scripts must read the same ones.
- `mist.ts` owns `scene.fogNode`, the fog of every material: the even haze of `scene.fog` and the mist that lies low, from a map of the land's height and dampness. A material with `fog:false` has neither.
- `wetness.ts`: a new road surface goes through `soak`, grass and bare land multiply their colour by `dim`, and paint or stone laid on a road goes through `rinse`. `puddle` tells scripts where water stands.
- `mirror.ts` makes the reflections on wet roads and water, and `setMirror` picks the kind live. It draws nothing extra when `wet` is 0. A ground material that should not appear in the mirror goes in `flat`.
- `rain.ts` keeps rain out from under bridge decks and the roofs on posts that `landmarks.ts` lists. `windborne.ts` is what the wind carries: leaves, pollen, dust and blowing snow. `spray.ts` is the water off the tyres.
- `gust(p)` in `weather.ts` is how hard it blows at a place just now (`gustAt` for scripts), and all that the wind moves reads it. `cloth.ts` has the flags, shop banners, wires and moored boats, `water.ts` the waves. `people.ts` sends people home from rain and storm; the rest carry umbrellas or put up their hoods.
- How far a lamp's light shows beside it in thick air is `murk` in `lights.ts`. A material cut out by its picture's alpha takes `cutout` from `stage.ts`.
- `wipers.ts` holds every vehicle's wipers in `screens`; a new vehicle needs a record there and a `fitWipers` call. `snowing` in `weather.ts` is how thickly it snows. Fixed blades in a traffic model use the material `wiper`, whose colour must differ from `trim`, or the build merges the two.
- `tyres.ts` says how tyres sound on each ground, `footing` in `surfaces.ts` what a wheel is on, and `samples.ts` plays it, each side by itself. In winter every road is packed snow.
- `weatherSound.ts` plays the summer's weather; the winter's wind is in `samples.ts` and `audio.ts`.

## Deep snow

- `snowpack.ts` holds the winter's loose snow without the scene: `fallen` metres came down, three times as many in the town if the player wants (`thick` in `season.ts`, which `scale` applies and the film moves, so nothing is worked out anew), `depthAt` are left, and `press` takes them away. The snow's top is `groundHeight(x,z,y,false)+depthAt(x,z,y)`. The depth is worked out on posts 0.4 m apart in tiles of 12.8 m, a millisecond or more each, when somebody first asks: ask only near the player, and after all solids are stamped. Tracks are cells of 0.1 m, which last until the snow is gone.
- Land with a snow of its own adds a function to `lands`. Roads, ice, walls and trunks thin that too. `shovelled` keeps vehicles, lanterns, signs, whoever stands about and the ways to doors clear, near and far off alike: `placement.ts` fills it, with `walks` in `buildings.ts` for the doors, and `signs.ts`, `townProps.ts` and `people.ts` add theirs before any snow is asked for. What walks stands at `wading`, and what lies on top at `snowTop`.
- `snowfield.ts` draws it as six squares of triangles within each other, from maps that wrap round as the camera moves, and sinks it into the land from about 110 m on. The land under it is lowered nearby, and both show tracks far off from the coarse map. It must come before whatever reads `floor.land`'s nodes, as it adds to them. `clad` makes the squares' material for a land and `dress` puts it on: the fell's comes from `surface` in `fellLand.ts`, which colours the ground beyond the squares too, so that no ring shows.
- `trails.ts` presses the snow where it is deep, from how high `v.pos.y` is over the ground, and lays its marks only on packed snow, banks and ice.

## Time-lapse

- `timelapse.ts` is the film that takes the world from one season, time of day or weather to the next. `roll(seconds)` before `setWinter`, `setTime` or `pickWeather` starts it, as the menu does, and `cut()` ends it; without a film all three are there at once, as for tests, `?weather=`, trials, a dive to another place and `prefers-reduced-motion`. It runs only while the game draws, so it plays once the menu closes. What changes goes there with `onward`, never with a timer of its own.
- `winter` in `season.ts` is the season picked, which handling and collision follow at once. What is seen follows `snow`, which passes through all values between 0 and 1: never use it as an index or a switch without saying what happens on the way. `lying` and `patchy` are how much snow or ice lies at a place, in patches as it melts, and `turning` is 1 halfway. `only` shows an object in one season, and sinks it into the ground or swaps it halfway.
- `clock` in `daytime.ts` always runs forwards, night 0, day 1, evening 2, and `path` in `atmosphere.ts` moves the sun and the moon by it. `burning` is `night` for lamps and windows that stand still, which go on and off one after another.

## Player rides

- `rides.ts` describes every ride without models or the page: footprint, handling, engine, snow spray and hint wording. The vehicle carries it as `v.ride`; read a fact from there instead of asking which ride it is. `voice` names the engine in `audio.ts` it sounds like. `box.tall` is a ride's height for whoever jumps over it.
- The visible half is a `RideModel` (`rideModel.ts`), built in `car.ts` (cars and trike), `bus.ts`, `heli.ts`, `skidoo.ts`, `potkuri.ts`, `tractor.ts` and `parkedCar.ts`. `main.ts` picks the builder; its comment lists what a new ride needs.
- `sledding.ts` is how a snowmobile rides, on the flat, on slopes and in the air, and `sledTune` in it is its share of the panel on J. It works in body axes: `x` along the sled and `y` to its right, in m/s along the ground. It tilts the body itself (`v.pitch`, `v.roll`); all other rides are tilted by `attitude` in `main.ts`.
- `moving.ts` moves every ride on wheels, runners or a track: `snowAhead` feels the snow in front of it, never under it, since that is its own track, and `advance` lets it sink in and float up. In snow `v.pos.y` is the snow's top less `v.sink`. Only the top `LOOSE` metres are soft, and a `Bed`'s `firm` metres never give way, however much snow there is or how often one goes there. `v.ramp` tips a ride that climbs in the snow or digs itself down to a road. On a road the snow's edge only tugs (`clip` in `rides.ts`). `wade` in `rides.ts` is how loose snow bogs down a car; no depth stops one for good.
- The sleds (`skidoo.ts`): `models/skidoo.sculta` and `lynx.sculta` hold only the right one of the parts named `ski`, `leg`, `arms` and `shock`, and `pair` mirrors it. Skis, upright and A-arms follow the snow each by itself, the `skid` group rocks under the tunnel, and the belt is laid round its corners again whenever they move. `animate` reads `v.lean`, `v.sink` and `v.spin`, and turns the body only by the rider's lean and a wheelie; `v.pitch` and `v.roll` are on the group's parent.
- The sleds' rider is the `rider` group of `skidoo.sculta`: limbs that hang straight down from their joints, right ones only, which `createRider` poses by `reach` (`driver.ts`), so change a posture there and not in the model.
- `snowfx.ts` throws the snow. In deep snow `powder` does it, by `depthAt` ahead of the nose, speed and `v.spin`, for sleds and cars alike; elsewhere it is the light spray that `spray` in `rides.ts` describes. The last number of a puff is how heavy it is, from dust that hangs in the wind to clods.
- `tune` in `pro.ts` holds the multipliers that the panel on J (`tuning.ts`) sets while driving. To keep values someone copied from it, multiply them into the constants they scale and leave `tune` at 1.

- `drift.ts` scores slides without the page. `driftHud.ts` shows the score beside the car, keeps each season's best and is off in trials.
- `network.ts` holds the lanes traffic drives, its trips and their gaps, and `stops`, the points where it must wait. `traffic.ts` drives and draws every vehicle, in town and out.
- `train.ts` moves the trains without a scene. Its `crossings` says which level crossings are closed, and it tells the traffic through `stops`. `trainModel.ts` draws the trains and barriers, and `trainSound.ts` makes their sound.
- Every vehicle standing in the town can be driven. The module that draws it states a `Spot` (`parked.ts`), and adds to its `drawn` what hides that copy; `placement.ts` lists it in `vehicles`. A `Parked` is that vehicle, or a garage ride, wherever it stands: `take`, `leave` and `putBack` move it, its obstacle and the town's copy together. `current` in `main.ts` is the one the player has.
- Only a `GarageName` has a button in the garage and is remembered as the player's own ride. Vehicles from the town are back in their places after a reload, or once the garage gives another ride.

## Crashes

- `advance` in `moving.ts` leaves a hit in `v.crash`: where, which way and how much speed it took. The model shows it and clears it. Handling stays the same until the car is a wreck, `v.broken`, which only limps (`LIMP` in `rides.ts`).
- `damage.ts` sorts a hit without the page: `damaged` lists a car's parts, where they are and what they stand in m/s before they hang (`loose`) and come off (`off`), and `suffer` adds hits up. One hit of `WRECK` or more goes through the whole car. To make another car break, put its parts in groups and add its record there; the size of the car for `crash.ts` comes from the record too.
- `crash.ts` shows it: `dent` moves the vertices near the hit, `wear` is how scratched each one is, panes crack, lamps go dark and chips fly. Everything it shows is on the car, hidden, from the start, so that it is compiled by the first crash.
- `loose.ts` has the parts that hang or have come off in PhysX (`physx-js-webidl`), and nothing else. It loads when the car first drives, and until then a crash only dents. The land is a height field in tiles of 6 m under each part, with boxes from `solidsNear`.
- `repair` of a `RideModel` makes it whole, parts on the road included. The garage, `move` in `main.ts` (back to the road, a trial, the map) and changing the ride call it. Damage is not saved.

## Camera

- `startMap.ts` is the map the page opens on while the game loads. `loading.ts` opens it before the main bundle is there, so it may import nothing heavy, and `index.html` preloads its first, small picture (`<season>-<time>-start.avif`, the last satellite square at 640 px). Its roads are `public/models/roads.json`, which `pnpm models` writes from `town.json`. `takeOff` hands the view it has come to over to the dive. The first dive waits under the loading bar until it has been drawn once unseen (`STEPS` in `arrival.ts`), since what is new to the GPU stops the screen.
- `arrival.ts` is the dive from a map to the vehicle: from the start's, or from the menu's when the player picks a place on it. Its pictures are layers in `#space` that Web Animations move, so they keep gliding while the game loads; the town itself takes over from 800 m. It draws in place of `draw` and hands the camera back as the game left it.
- `public/space/` holds its pictures: three satellite squares per season for the day and for the night. The evening is the day's under a tint, `DUSK` in `startMap.ts`, matched to the game's ground where the dive hands over. They have the colours the game's own ground has from above, so a clear change to the ground's or the light's colours calls for new ones; and grey tiles (`<i>_<j>.avif`, 2048 m) of the aerial photo's brightness, which the satellite picture colours. New land needs its tiles, and `ROWS` in `arrival.ts` lists them.
- `land.ts` draws the land under the menu's map and the radar from the same pictures. Where a leg has no grey tiles yet, its strip of `strips.avif` stands in for them. The red over closed land follows `open` in `surfaces.ts` and `openings` in `strips.ts`, and `land.test.ts` holds it to `inside`.
- `nearby.ts` attaches what stands within 731 m (1.7 times `sight` in `graphics.ts`). It cuts meshes that span the map into squares, and works out no places under a hidden object. During the fall it sends 1.5 MB a frame, since a whole new place in one frame stops the screen for half a second; while the first fall is held back unseen (`arrival.held`), eight times that.
- Land that repeats along the roads (strip ground, side roads, woods) goes to `later` in `nearby.ts` as plots, whose `build` generator yields every millisecond or so and makes the meshes when the camera comes near. Put first the plot that has every material of its kind: it is built at the start to compile the shaders.
- Depth is reversed (`main.ts`), 1 at the camera and 0 far away. A `vertexNode` that pins something to the far plane must follow `renderer.reversedDepthBuffer`, as the sky does.

## Time of day

- `daytime.ts` holds the three times of day, night, evening and day, and `clock`, which passes through them. Shaders and scripts ask for one of its uniforms: `daylight`, 1 while the sky is the sun's (day and evening), or `night`, how much of a lamp or a glow is left to see (1 at night, 0.75 in the evening, 0 by day). What gives off moonlit colour of its own multiplies it by `moonlight`, the other half of `daylight`. `share` says how much of each time there is during a switch.

## Player mode

- `mode.ts` owns which overlay is open (garage, map or photo), the held keys and the horn. Ask `mode.open` and `mode.held()`, never the DOM, and open or close through it, so every transition cleans up alike.

## People

- `people.ts` builds the network of footways, kerbside paths and road edges that the townspeople walk, and moves them without a scene; `peopleModel.ts` draws them. A carriageway is crossed only on a link marked `cross`. A new zebra on a side road goes in `zebras` in `townProps.ts`, which both the paint and the walkers read.
- Nobody is ever hurt: people leap clear, or tumble, get up and walk on, and they never slow a vehicle.

## Secrets

- `eggs.ts` runs the hidden extras, one module each, and says what they are given every frame; the tub (`bath.ts`) and the kick-sled and tractor rides are wired in `main.ts`, where `unlocked` names the secret that puts a ride in the garage. `secrets.ts` keeps which are found: call `find`, which only chimes (no messages on screen), and unlock with `whenFound`.
- To see Joulupukki at once, open the page with `?joulupukki` on a winter night. Clear `yoajo.secrets` in localStorage to start over.
- Secrets add no lights to the scene, since that recompiles every material: use emissive or additive materials. Keep them away from the churchyard.

## World data

- Roads, buildings, river and parking come from OpenStreetMap through `town.json`; terrain is the NLS 10 m elevation model embedded in `elevation.ts` and `strips.json`, refined by the 2 m one in `detail.ts`. All carry attribution in `public/credits.txt`, so keep it current when adding data or assets.
- `town.json` holds one entry per line. A building's last element is its id, which keys the looks in `houses.ts`: never renumber or reuse one, and give a new building the next unused id. Delete the look of a house that gets a model. Houses seen only from the air are listed in `roofs.json` by kind and roof colour instead, and `houses.ts` invents their walls.
- `buildings.ts` makes every house without a model: `blocks` cuts an outline into roofs, and `doorways` says where the doors are, for the drawing and for the shovelled `walks`. `bar` parts show only near, `piece` and `block` always. `houseSurfaces.ts` draws the walls, roofs and whole windows, and the last field of a look in `houses.ts` (`Own`) holds what a photograph shows.
- `signs.json` holds the road signs, a post per line, and `signs.ts` explains its format and draws them. A post finds its own spot beside the road. Signs that belong to a structure, like a zebra or a gantry, are put up with `signpost` where that is built.
- `roadside.json` holds what runs along the roads: `marks` (a centre line's kind at a point, painted by `sideroads.ts`), `rails` (guard rails) and `power` (power lines), both placed by `townProps.ts`, `dark` (stretches without street lamps) and `across` (lamps on the other side of the road).
- `detail.ts` adds to both 10 m surveys what the 2 m model has besides: embankments, cuttings, ditches and river banks, on posts 4 m apart in the squares that `detail.json` lists (a new leg needs its own). `altitude` is that ground with every road graded into it: only the carriageway and its shoulders follow the road's smooth profile (`smooth.ts`), and all beside them is the survey's, so never dig or bank up a road's side by hand. The legs' roads take their profile from `strips.json`, other roads out there work theirs out in `strips.ts`, and the town's in `elevation.ts`.
- `ditches.ts` says where a ditch's bank is, beside the roads whose profile in `roads.ts` has `ditch`, for the plants and the mowing, and digs the ground out for the railway. `kuksa.ts` draws the Kuksa junction. `crossings` in `ditches.ts` are the level crossings, where the railway lies flush with the road.
- `kuurna.ts` holds what stands loose at the end of Kuurnantie, its bare ground and its tree belts.
- `fellPlaces.ts` holds what people have built on Pallastunturi: `places` lists the buildings with their solids and lamps, and `fellPlaces.json` the lines from OpenStreetMap (lifts, fences, groomed trails). `fellTracks`, `fellPistes`, `fellYardsTrodden` and `fellPlay` (made-up kickers and a bowl) are plain data for the snow and the land. Its models (`fell-*`) load by `loadFellPlaces`, never at the start, and have +Y to the north or their front to -Y, with the winter's snow modelled on their roofs.
- `fellNature.ts` grows what stands on Pallastunturi in winter, and only for whoever goes there: every tree of the canopy model, stones, crags, drifts, the brook and the reindeer. `fell-nature.bin` says where they are; what is not in it (young trees, stones, sastrugi, heath) comes from a number that belongs to the place, `own`, and is the same each time. `fellTrees.ts` makes the shapes, each finely and roughly from the same random numbers. Round the camera they are copied anew as it moves, and past `RANGE` a tree is a speck. The wind blows towards +x there too, so a drift's lip and lee are on its east. `driftAt` is the height that the drifts add to the snow: `main.ts` counts them in with the fell's `lands`, so near the camera the snow's squares draw them and one rides through them, and their own mesh takes over from about 50 m. `solids(x,z)` hands out the trunks a square at a time, which `wooded` stamps before the snow there is laid. Nothing grows where `free` says that somebody has built, ploughed or groomed.
- `crossings.ts` holds every small bridge and, in `dams`, the two decks at Ossauskoski. `Deck.walk` is the part of a deck raised as a walkway.
- `speedCameras.ts` places Nelostie's speed cameras and flashes them. A flash borrows `main.ts`'s `softbox` lamp for a moment, since a light of its own would cost every frame.
- `speedPicture.ts` takes the speed camera's picture in one extra frame and `album.ts` keeps the latest 24. `driver.ts` seats the driver: a new car with a cabin gives `createDriver` its hips and wheel. `policeVan.ts` lists the van's spots, each on a straight stretch, and `?van=2` picks one.
- `plants.ts` sows the grass, flowers and bushes on all green ground around the camera, the same ones each time, and coarser rows of them out to the haze. `vegetation.json` says what grows where, an area per line: its kind (a key of `thick`) and its outline, a later area on top of an earlier one. Ground outside them is a yard, the floor of a wood or rough grass. Short grass is not plants: `turf.ts` grows it as blades near the camera, coloured by `under` in `stage.ts`, and farther off `blades` there draws it. `care` in `turf.ts` says how well each kind of land is kept, and `tended` in `plants.ts` which lawns are `kept`.
- `hedges.ts` draws the clipped hedges, a core and the sprigs that stand out of it near the camera, and `inHedge` keeps the grass off them.
- `strips.ts` holds the land along the roads out of the town (`strips.json`, `strips.avif`), in legs that `legs` in it lists: Lehmikummuntie and Kivalontie, the loop over the dam at Ossauskoski, Kuurnantie in Loue, and Löylyvaarantie north over Varejoki with Forssellintie beside it. `sheet` and `shut` in it follow the order of the legs in `strips.json`, so add new ones to the end of all three. A leg's `base` is the middle of its data and its road, unless `road.line` states the road apart, as Kuurnantie's does to leave room for the island. Ground, woods and photo are measured along each road instead of on the town's grids. `altitude`, `inside` and `trees` hand over to it past `EDGE` in the east and `TOP` in the north.
- Read the map through `town.ts`, which types the JSON's tuples.
- Driving collides against a canvas raster of the map (`surfaces.ts`), which is why `driving.test.ts` runs in headless Chromium.
- `placement.ts` places everything that stands on top of the map (trees, lamps, guard rails, parked cars, yard clutter) in one order and completes the collision world on import, before anything is drawn. A test that drives or walks through town imports it.
- To add a solid prop, state its position and its box once, as plain data (`Solid` in `collide.ts`) in the module that draws it, and stamp it in `placement.ts`. Drawing code reads that data and never calls `obstacle()`. A `Solid` states its height above the ground, taken from what is drawn; `heights` in `landmarks.ts` does it for roofs. A line that follows the ground is a `fence` in `surfaces.ts`. `perch` in `surfaces.ts` says what holds up whoever comes down on a solid. A vehicle is a `Spot` instead, whose `movableObstacle` leaves with it. Parts of a modelled building go in `landmarks.ts` instead.
- Modules that `placement.ts` imports take the loaded `models` as a parameter and import only their type: importing `models.ts` starts the downloads and needs the loading screen. Import cycles are bugs; `placement.test.ts` imports the once cyclic modules first.

## Style

Match the surrounding code: dense expressions, short names, semicolons only between statements on one line. Annotate parameters and let inference do the rest; there is no `any`.
