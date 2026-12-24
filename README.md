# Whisker Watch

[Play Whisker Watch](https://lzinga.github.io/whisker-watch/)

> Yes, I made Whisker Watch entirely with AI. I used these tools to make a game quickly and cheaply in time for Christmas. I just wanted to get the whole family together around the TV and have fun playing as our own cats.

A living-room ghost hunt for 2–8 players. The computer connected to the TV runs the match. Every player needs a separate phone. This build includes a museum with two floor plans, Wild Waves at night, Lantern Bay, thirteen playable cats and one ghost. Multiplayer uses phones. **Practice** also works on a single computer or phone without a room.

If **Host on TV** reports a download problem, choose **Try again** or **Load latest version**. If the TV still can’t start 3D, choose **Host with 2D map**. The TV shows a live overhead map with cat badges and lantern beams. Keeper School and the draw use cards. To try 3D on the TV again, close the room and host a new one.

Phones can join and pick a cat without downloading the 3D scene. Keepers play with the phone controller and watch the TV. The ghost gets a private map while 3D loads. If the download fails or WebGL is unavailable, the map stays playable with lantern beams, pounce range, and touch targets for tricks.

### Practice

Select **Practice** from the main menu. The lantern uses oil at the same rate as in a hunt and shows the seconds left for the selected beam. Tap **Refill oil** to fill it instantly or **Unlimited** to explore freely. Choose a cat and switch between the Museum, Grand Gallery and Wild Waves. Use the two thumb sticks on a phone. On a computer, move with WASD or the arrow keys, aim with the mouse, toggle focus with Space and switch the lantern with F. Use the target button (Z) for a close-up, **Meow** (M) for the call for help and **Scare** (R) to hear one of six frightened yowls and see the reaction. Press **Pounce** (P) to see the ghost grab your cat. After the grab you can move your spirit and meow until you wake automatically three seconds later. Press Escape or the back arrow to leave.

Turn on **Follow** (G) to practice a chase. The ring around your cat marks the ghost’s 1.52-unit pounce range. Keep the ghost in your beam to block the attack. If it has a clear path and enters the ring unlit, it pounces automatically. The grab shows the distance at takeoff. The ghost starts following again when you wake up. **Hold** (H) freezes the chase so you can walk around, test the beam or press **Pounce** when in range. Press H again to resume or tap Follow to dismiss the ghost.

## Play on the same Wi-Fi

1. On the computer connected to the TV, double-click **Play.cmd**. The first run needs Node.js 22.18 or later and internet access to install dependencies. With the files already built, the local mode works without PeerJS Cloud.
2. Open the printed Wi-Fi address on the computer. Use the address with your LAN IP so the QR code is reachable from phones. Keep the server window and the TV tab open.
3. Have each player scan the QR code and tap **Join lobby**. A player can also open the same address, tap **Join on Phone** and enter the six-character code. Hold the phone sideways from the first menu. If the browser stays upright, the game turns its own screen and controls automatically.
4. Tap a free cat. The row above the portraits shows everyone's picks. Tap **Meow**, **Boo** or **Ding** to play a sound on the TV. Each phone gets a turn every 2.2 seconds. Use **Volunteer as ghost** to enter the draw. The game picks randomly from the volunteers, or from everyone if nobody volunteers. Choices carry over between rounds.
5. Choose **Museum**, **Wild Waves** or **Lantern Bay** on the TV. Start from the TV or first connected phone. The first round opens with six short lessons on the TV. Watch the cats walk, aim and catch the ghost, see how the ghost escapes and pounces, then learn to wake a friend and refill a lantern. With two players, the lesson shows the cat waking up automatically. Select **Skip introduction** on the TV. Phones go dark during the introduction, draw, role reveal and pauses. The cats run onto the stage for the ghost draw. The round clock starts after the reveal.
6. Watch the whole map on the TV. Press **P** to pause or resume. **Play again** starts a fresh draw. Change your volunteer choice on your phone between rounds or return to the lobby to change cats.

The local server shares the built site and PeerJS signaling on port 3714. Use it on a trusted network where devices can reach each other. If phones cannot open the page, check the Wi-Fi address, guest network isolation and private-network firewall access. Stop the server with Ctrl+C. Refreshing the TV closes the room.

## Lights Out

The ghost wins by stealing a collar bell for every player in the starting lineup, including the ghost, or putting all the keepers to sleep at once. Bells count even if the cat wakes up. The keepers win by draining all 100 HP or surviving until sunrise.

The ghost always starts at 100 HP. Beam time is the total contact needed for one ordinary, full-strength lantern to drain all 100 HP. Starting party size determines this rate for the entire round. At six players, grazing hits start doing less damage, so a direct hit is slightly stronger than it is at five.

| Players | Beam time | Bells needed | Pounce | Time until sunrise |
| --- | --- | --- | --- | --- |
| 2 | 2.2 s | 2 | 2.5 s | 2 min |
| 3 | 4.9 s | 3 | 2.0 s | 3 min |
| 4 | 11.5 s | 4 | 1.8 s | 3 min |
| 5 | 16.5 s | 5 | 1.6 s | 3 min |
| 6 | 15.5 s | 6 | 1.4 s | 4 min |
| 7 | 20.5 s | 7 | 1.4 s | 4 min |
| 8 | 28 s | 8 | 1.4 s | 4 min |

### Ghost

Your phone shows every cat, beam and oil level. A red bar means oil is running low. The ring around the ghost shows your reach. Get behind a keeper and tap **Pounce** when it glows. A beam on you blocks Pounce. The grab continues automatically and the TV marks the captured cat for rescue. Another keeper can break the grab with a beam. **Dash** cancels the grab and sends you gliding in the direction you’re pointing for about a third of a second. You can pass through thin barriers. Steer or pounce again when you land. Pounce recharges after three seconds and Dash after five.

You move about 36% faster while caught in a beam. Steer sideways or behind cover to escape. Your phone highlights **Blackout** or **Dash** if either can help. Use **Blackout** to cut the lights and nearby flashlights for three seconds. Its cooldown is twenty seconds. Tap a purple marker to rattle an exhibit or haunt an attraction and send false warnings to nearby cats. Tap an orange gate to block a passage and the light shining through it for four seconds. These tricks share a seven-second cooldown.

### Keepers

Match your phone’s color to your cat’s scarf, sweater and floor ring. On the TV, turn on **Settings → Cat symbols on TV** for matching shapes above the cats. The TV remembers this choice. Names appear during rescues, when oil is low or when you tap **Find me**. The highlight lasts two seconds and can be used every three seconds, even during a nap.

Drag on the left half of the phone to move. Your lantern stays on and follows your movement. Drag on the right to aim separately. Tap the middle of **Aim** to keep the beam facing the same way while sidestepping or backing up. Drag again to choose a new direction. Tap the middle again to go back to facing where you walk. Running away from a nearby ghost in the open with a wide beam gives you a 0.7-second sprint, available every 4.5 seconds.

Slide your aiming thumb to the gold ring for a longer, narrower beam. Ease back or lift your thumb to go wide. Hold **Focus** for a burst or tap it to lock the beam and **Wide** to unlock. Focus reaches about 46% farther and narrows the beam by 37%. In three-player hunts a focused hit boosts the team's damage by 25%. A Golden Lantern takes priority over that bonus. Both beams revive friends at the same rate.

A full lantern lasts 30 seconds on wide or 15 seconds on Focus. The TV shows an amber countdown beside your cat when you have ten seconds of wide light or five seconds of Focus left. It turns red when the beam dims. Even at zero oil, a dim beam can reveal and hurt the ghost and wake sleeping friends. Blackout interrupts the beam for three seconds. To restore full range and Focus, stand inside a brass pump’s green ring for a moment. Friends who’ve used at least four seconds of oil on wide or two on Focus refill together before the pump moves.

Light drains health continuously. Damage never pauses at the quarter marks, which play a glass chime. With six or more players, the brightest beam sets the damage rate from 40% at the edge to 100% at full strength. Keep the ghost close to the bright center. Even a dim hit blocks Pounce and breaks a grab. A second and third beam each add 20% damage. The TV shows everyone’s beams. Overlapping beams make the ghost brighter. Watch the HP count above the ghost drop as you hold it in the light. When the ghost leaves the light, it vanishes. Lightning can briefly show a faint outline. A grab alone only reveals the cat in trouble. A beam hit draws sparks back to each lantern shining on the ghost and makes a sharp magical swish, followed by a rising bell melody. Watch for a yellow **?** on TV when something is nearby, an orange **!** when it’s close and red **!!** at pounce distance with a clear path. Red means close enough, even when your light is blocking Pounce.

Hunt anywhere on the map. There are no checkpoints. Gold arrows are optional moving platforms. Walk onto the center for a ride and step off whenever you like. The ghost floats over them.

Shine on a sleeping cat for three seconds to wake it. If the ghost has just grabbed them, sweep your beam around them to break its grip. If you fall asleep, steer your cat spirit nearby and tap **Meow** to call your team. You can meow every four seconds. A sleeping cat wakes automatically after 18 seconds if the round is still going. A revived cat is protected for five seconds. With one keeper, the first bell triggers an automatic wake-up after three seconds. In a two-player match the second bell ends the round.

### Golden Lantern

Once per hunt with at least two keepers, the first cat left awake can run over a floating Golden Lantern nearby. The pickup disappears if a friend wakes first. Grab it for eight seconds of wider, brighter light, 50% more damage and 1.5-second rescues. Even an empty lantern works at full power without using oil. Blackout can interrupt the beam. The bonus stays with you after a rescue until it expires or you fall asleep. Listen for the rising bell theme and watch the gold countdown by your name.

### TV and phones

When two calm cats pass one another, they can trade glances, nod and slow-blink. Listen for a soft pair of chirps on the TV. Each pair must separate before greeting again, and the room gets at most one exchange every seven seconds.

The TV shows the winner immediately. Phones stay dark for four seconds, then show rematch controls. Choose **Watch replay** on the TV to see the final moments with the ghost visible, then **Skip** or Escape to return to results. Phones go dark again during playback and return to voting when it ends. Only the TV keeps the short history in memory, and it clears it when the next round starts or you return to the lobby.

Each keeper's face follows the same five warning levels as the phone. As the warning grows, pupils widen, ears flatten and whiskers pull back. Cats glance toward a nearby meow, a rattling display, a slamming gate or a passing ride. Thunder makes them blink. The direction of a hidden ghost never guides their gaze. Focusing the lantern reduces distractions, and the head turn leaves the beam on target. Reduced motion keeps the expression steady at each warning level.

The museum casts moonlight through the window panes and lights the display cases. Wild Waves has moving reflections, mist, ride lights and fireflies. All maps project shadows from the modeled scenery. The game drops optional atmospheric effects on slow devices. If frames keep stalling, it reduces the resolution of the 3D scene separately from the controls and names.

The TV runs the hunt and decides collisions, reveals, grabs and damage. Each phone keeps a short history of its own inputs. TV updates acknowledge the command and time already simulated for that phone. The ghost’s phone replays up to 200 ms of movement against the same walls and gates and smooths small corrections. When snapshots stop for 350 ms, it falls back to the last confirmed positions.

The TV times updates separately for each phone. To smooth uneven Wi-Fi delivery, the ghost’s phone draws other players between confirmed positions using the TV’s round clock. The buffer adjusts between 38 and 108 ms. It never delays your own controls or keeps a hidden ghost on screen. Holding a stick steady sends fewer updates. The phone sends starts, releases and button presses directly from touch events. The TV processes new inputs before drawing the next frame.

Settings allow swapping the thumb controls, turning off warnings, and reducing the graphics load. The game also scales down graphics automatically when rendering falls behind. Step on a brass shuttle to ride it in Practice or a hunt. The ghost floats freely over the shuttles.

### Lantern Bay

In **Practice**, choose **Lantern Bay** and move right onto the brass sun below the tower. Open **Map** to see the full sweep. During a hunt, any awake, free cat can step on the sun. The beam makes one turn in 14 seconds, then the switch takes 18 seconds to recharge. It reveals the ghost, interrupts grabs and prevents pounces. Only a cat’s lantern drains health. The ghost can duck into the cottage, use Blackout, or wait for the beam to pass.

With three or more players on this map, the ghost takes a little longer to drain and steals a bell 10% faster. Duels keep their usual timing.

The rope bridge connects the western cliffs to the keeper’s cottage. Both ends of the pier lead back to land. Try shutting a side gate while the cats search the cottage. They can still escape through the front and back doors.

### Wild Waves at night

Select **Wild Waves** in the TV lobby. The full 48 × 30 park is available to groups of 2–8 and stays selected across rematches. Return to the lobby to change maps. The paths and distances are condensed for the game. Follow the curved flagstone paths, or cut across the grass. The raised gardens, lily pond, lake and ride fences block movement and flashlight beams. The three shuttles follow the bends in their rails. This is a family tribute to the Federal Way park.

The ghost can haunt Wild Thing, the wave pool, the Ferris wheel or the water slides. A haunted ride moves and sends false warnings to keepers within 2.7 units of its fence. Ride fences block movement and light. Use the hedges to break sight lines and the carousel to change direction. One oil pump stays active in each half of the park. The same bell, rescue and sunrise rules apply.

### Grand Gallery

In the museum with **5–8 players**, including the ghost, the TV opens the 48 × 30 Grand Gallery. Groups of **2–4** use the 30 × 20 gallery. The floor plan stays fixed through the round and updates at the next draw.

In a seven-player hunt, six keepers start in pairs in the west and central halls. The ghost starts in the east. Use the velvet screens to block flashlight beams, then Dash through one to double back. Try calling out the globe in the middle or the crystal cases along the outer paths. One oil pump stays active in each half, rotating among five locations per side.

Join during a hunt to enter as another keeper. The starting difficulty stays fixed until the next draw. If your phone loses the TV, keep the tab open. Check your cat and room code on the reconnect screen. Tap **Try now** to skip the wait or restart after six automatic attempts. If the TV shows a new room code, scan its new QR code. Refreshing the same phone tab also tries to reclaim its seat. Tap once to enable audio again. Losing the ghost or every keeper pauses the game until reconnection. Return to the lobby if a player cannot get back in.

### Sound and warnings

The home screen loops **Glowing Ghouls**. If your browser needs a gesture to start music, tap the music note or click the title. **Mute music** and the Music switch in Settings share a saved preference. Hosting continues the song on the TV. Joining on a phone stops the menu music.

On the home screen choose **Sound room** for a 36-second tour of the live TV mix. It works on a single device, respects your music and effects settings, and starts without connecting to a room. Choose any chapter to listen from that point.

| Time | Listen for |
| --- | --- |
| 0:00 | Window drafts, rain, a creak and a display rattling in the museum |
| 0:06 | The new song fades in over insects on the left and the pool on the right |
| 0:12 | A Wild Thing train rushes past |
| 0:18 | The music accelerates and a heartbeat warns of a nearby ghost |
| 0:24 | Blackout muffles the score until a shimmer signals the return of power |
| 0:30 | Silas meows, two notes mark rescue progress and chimes celebrate the revival |

Choose **Sound room → Chase mixes** for six 12-second scenes. Tap a title to jump straight to it.

| Time | Mix | Listen for |
| --- | --- | --- |
| 0:00 | Clockwork · Glowing Ghouls | Plucked strings and little bells, then a ghost slipping out of the light |
| 0:12 | Undertow · Sparkly Spooky Mansion | Low drums and soft swells, followed by a glass chime at a health milestone |
| 0:24 | Tiptoe · Sparkly Spook Manor | Quick strings and doubling drums in the final seconds of a rescue |
| 0:36 | Velvet Paws | A soft whistle answers the museum's plucked strings at 78 BPM |
| 0:48 | Moonlit Pier | A swaying 72 BPM melody over water and crickets at Wild Waves |
| 1:00 | Tiptoe Hall · Tiptoe Through the Hall | The ghost approaches, gets caught in the light and escapes |

Choose **Sound room → Lantern Bay** for a 36-second tour of *The Bell at Lantern Bay*. The island has its own music every round. The game follows the same 80 BPM pulse through five passages of a 96-second recording. The strings grow restless as the ghost approaches. A lantern hit or a grab starts the chase, an escape brings a quieter answer and the last 12 seconds bring in the full band. When a cat lights the tower, the TV sounds one low foghorn. It follows the **Effects** switch and plays even with music off. A separate bell in the music moves across the stereo field with the beam for 14 seconds. Blackout silences the bell until the beam returns.

In the museum and at Wild Waves, the first hunt and every other hunt after it use *Tiptoe Through the Hall*. Practice uses it too. Each map starts with its own quiet tune played live in Web Audio. Four passages from *Tiptoe Through the Hall* take over as the ghost approaches, gets lit or grabs a cat, slips away, or reaches the last stand or final 30 seconds. The original three songs and their arrangements play on alternating hunts.

Listen for the whistle and bells speeding up as the ghost approaches. They slow back down after an escape. During a chase, the music changes on a bar line and keeps its place in the tune. You hear a lantern hit right away, even when the next bar is a couple of beats away.

The new instruments follow the playback clock of each song. They fade in as danger rises, leave room for the cats during a scare and build again for the last keeper or final 30 seconds. Catching the ghost plays one of three short musical replies. Under **Settings**, the **Music** switch controls these parts and the original songs. The **Effects** switch controls the lantern impact, escape, recovery notes, heartbeat and clock. Museum hauntings alternate between rattling frames, whispered footsteps and an echo of breaking glass.

In a live match the public keepers affect the water level in the mix and bring the train within earshot. Haunting a ride triggers its own sound. The stereo effects never give away the ghost's direction. The TV plays the full mix. Each phone keeps local alerts and controls.

Choosing Wild Waves in the lobby crossfades to Sparkly Spooky Mansion. The museum opens with Glowing Ghouls. All three original songs rotate on the TV as the family plays. The chase music responds to active keepers, Pounce, Dash, Blackout, stolen bells, falling ghost health, the last keeper and the final 30 seconds. The music slows to 78% speed during the draw and stays soft while the ghost hangs back. Tricks and close calls bring the music up to chase speed, peaking at 120% and easing back when everyone gets away. A close encounter adds a heartbeat. Thunder, tremors, whispers and power cuts complicate the search.

A keeper hears two falling notes on their phone when danger is close. Phone warnings build from a spaced tap to a double heartbeat and then three rapid buzzes just before pounce range. A grab has its own long, short, long pattern. Open **Settings → Try warning** before a round to feel the triple buzz. Pounce, rescues, heart loss and storms have distinct patterns. Sound can be muted separately. Stale proximity warnings stop after 650 ms. Phones without browser vibration show visual pulses and play earlier proximity alerts when effects are on. Reduced-motion mode uses a steady danger ring. Actual vibrations depend on the device and browser.

## Development

- `npm ci` installs the locked dependencies.
- `npm test` runs the rules, map, asset and session checks in Node.js.
- `npm run playtest -- 8 8` runs eight rotations of eight players, or 192 offline matches across three maps. Each player takes a turn as ghost on each map. For five-player groups, use `npm run playtest -- 24 5 2` and `npm run playtest -- 24 5 3` to compare two beginners with three. Beginners react more slowly, aim less accurately and use abilities less often. All keepers use TV sightings. The groups vary how far experienced keepers travel to rescue a friend. Results compare simulated strategies, without testing real devices or predicting family win rates.
- `npm run build` type-checks TypeScript and creates the static site in `dist/`. Run this again after source edits before using the launcher.
- `npm start` serves the last build, building it first if missing. It uses the local PeerJS server.
- `npm run dev` uses Vite with live reload and PeerJS Cloud.
- `npm run test:host` checks TV startup after incomplete downloads, a missing model and an outdated script. It also plays all three maps with two phones and WebGL blocked on the TV. Run the build first.
- `npm run test:phones` tests the production build with a TV and two phone-sized Edge contexts, local signaling and real WebRTC. Run the build first. The script uses installed Microsoft Edge by default. Set BROWSER_CHANNEL to another installed Playwright Chromium channel if needed. Screenshots go in `.test/`.

- `npm run test:latency` runs a TV and seven PeerJS players in one Edge browser on local port 3722. It adds 50–70 ms of delay each way and checks movement prediction, Focus, hidden ghost positions and pause behavior.

- `npm run test:grand` runs a seven-player room in Edge, checks the touch controls, and switches back to a two-player game. Run browser tests one at a time since they share the local signaling port.

- `npm run test:expressions` renders the 3D faces of Plum, Mittens, Oregano, Mochi, Snickers, Lucky, Frisky and Pippin and checks that each face changes independently of head rotation.
- `npm run test:cats` renders all thirteen cats, checks color edits and resets, and tests the lantern and sleeping pose in both venues. It saves previews to `.test/`. For a fast single portrait from the latest Blender export, run `npm run test:cats -- --cat=Oregano`. When changing the roster or models, run `npm run test:cats -- --export-picker` after the Blender export and before building to refresh the small phone images in `src/portraits/`.
- `npm run test:music` checks the menu audio output with autoplay allowed and blocked, mute persistence, and the return from phone entry.
- `npm run test:beauty` captures all three environments and the sound tour in headless Edge. The test records the game output to `.test/tour.webm` without accessing the microphone.
- `npm run test:waves` runs a seven-player park hunt in Edge, haunts the wave pool, slams a gate and starts a two-player museum rematch. `node tests/park-views.mjs` renders a park overview and five close-ups to `.test/`.

- `npm run test:rescue` runs a close encounter with a local TV simulation, a helper keeper and two phone-sized browsers. This test uses the same port as the phone test, so run them separately.

## Art and audio

The playable world uses Babylon.js meshes. The title illustration is limited to menus. [make.py](models/make.py) generates the editable Blender scene `models/gallery.blend` and exports [gallery.mesh](public/gallery.mesh) with per-part indexed triangles, millimetre positions, normals and colors. Edit the generator before rebuilding, since the build regenerates the entire Blender scene. Use Blender 4.5's Python or an isolated Python 3.11 with `bpy==4.5.4` and `numpy<2`. Run `python models/make.py`, then `npm run build`. Normal builds and Pages deployments use the committed mesh directly.

Run `python models/bay.py` to regenerate the Lantern Bay Blender scene, [island models](public/bay.mesh) and [map data](src/bay.json). The renderer and simulation share the same shore, obstacles and lighthouse coordinates. Run `npm run playtest -- 6 5 2 bay` to simulate six rotations of five players including two beginners.

[waves.py](models/waves.py) generates the editable park scene `models/waves.blend`. The park generator also uses Shapely 2.1.2 in the Blender Python environment for path offsets and triangulation. Install it with `python -m pip install shapely==2.1.2`, then run `python models/waves.py` and rebuild. This regenerates the scene, [park meshes](public/waves.mesh), [train path](src/coaster.json) and [walking boundaries](src/landscape.json). Change the shoreline, gardens and trails in [landscape.py](models/landscape.py). The browser uses those same exported outlines for steps, sliding, flashlight rays, proximity cues, the radar and the three shuttle routes. Shapely is only needed to regenerate the models. The generator writes both rails and the banked train frames from the same curve. [park.ts](src/park.ts) moves the train, gondolas, carousel and pool floats. [lighting.ts](src/lighting.ts) animates the water and lighting. The Blender files show the models at rest. The game runs the animations.

[hall.json](src/hall.json), [grand.json](src/grand.json) and [waves.json](src/waves.json) define each floor’s spawns, displays, gates, shuttles, lamps and oil pumps. The simulation and Blender use the same coordinates. [cats.json](src/cats.json) holds names, palettes and the optional shoulder drop for shorter cats. Plum and Bluebell are modeled after the original game portraits. Marley is the orange tabby. Mochi has pale green eyes, charcoal stripes over peach and gray fur, a cream ruff and one apricot front paw. Snickers has green eyes, a black tuxedo coat with white socks, a white blaze and a black spot next to a pink nose. Snickers naps with both paws stretched forward.

Lucky, Frisky and Pippin are modeled after their Copycats portraits. Lucky has sleepy gold eyes, copper streaks in a dark ruff and a berry cable-knit sweater. Frisky has one dark eye patch, a pink tongue and a gold polka-dot sweater. Pippin has bright green eyes, a white blaze, worried eyebrows and a mint sweater with dark green stripes.

Sushi is a short-legged Siamese shorthair with a striped face, a bobtail and a teal sweater embroidered with a gold fish. Bramble is a fluffy black boy with a plumed tail. He wears a strawberry collar and sleeps on his back with his paws tucked up. Butternut has a full golden ruff, a ginger streak through her tabby stripes, one dark paw and one cinnamon paw. Her round tag bears a silver B. Mittens shares Bramble’s fluffy black coat. She has four white paws, full cheeks and a round belly. A swept curl, tilted ear and pink nose distinguish her from Bramble. Her wider stance leaves movement, collision and lantern range unchanged. Oregano is an older silver tabby with clipped ear tips, blue-gray eyes and long white whiskers. He wears a moss-green sweater embroidered with an oregano sprig. Portraits in the picker are rendered from the 3D models in the browser.

The [cat generator](models/felines.py) models the standing and sleeping poses, sculpted ears, curved tails, sweater collars and hand lanterns. The face markings are painted on the same surface in each pose. The game uses [a dedicated shader](src/velvet.ts) for the fur, eye reflections, wool and brass. Turning off a keeper’s light darkens that cat’s lantern. The light starts at the center of the glass on the animated paw. Each camera projects it onto the ground, keeping the far end aligned to the joystick. A small amber glow follows the keeper's feet and goes out with the lantern. Only a beam can damage a ghost or revive another keeper. The glow around your feet does not use extra oil.

Open **Meet the cats** to rotate the models and change colors in Cat Studio. A reference photo is optional and stays in that browser. **Save portrait** downloads a PNG. **Export all colors** saves a new cats.json with all thirteen names and palettes. To apply the colors to the playable models, replace the file in src, run the Blender generator and rebuild. The preview is temporary and does not change the running game.

The original music and recordings come from [Midnight Museum](https://github.com/lzinga/midnight-museum/tree/def9f63). See [audio credits and park references](CREDITS.md) and the [title art prompt](models/title-prompt.md). Fraunces and Nunito are bundled with their SIL Open Font Licenses. No private family photos are included.

## Room privacy

Share the QR code or invite link with the people you want to play with. Anyone with the code can still join an open seat. New links use `#join=`, so the browser leaves the room code out of the page request. Older `?room=` links still work and switch to the new format after the initial request. The code is visible to anyone who sees the full link or QR code.

The phone keeps a random seat token in that tab's session storage. It sends the token to the TV in the first message over the encrypted WebRTC data channel. The signaling service still handles the room ID and network connection details. Refreshing the same phone tab can reclaim a seat. Leaving intentionally clears its token.

The TV checks message sizes, fields and controls against each player's role. A short burst after a Wi-Fi hiccup is allowed. Repeated invalid or excessive messages can disconnect that device. These checks also run when hosting on local Wi-Fi. When upgrading from an earlier version, refresh the TV and phones and start a new room so they use the same connection format.

## GitHub Pages

On a push to `main`, [the Pages workflow](.github/workflows/pages.yml) runs the tests, builds the game and publishes only `dist/`. A manual run is also available. Assets use paths relative to the site so a project subdirectory works.

The hosted version uses the default PeerJS Cloud signaling service. WebRTC carries inputs and per-phone snapshots directly between the TV and phones. Network isolation, unavailable signaling or restrictive NAT can prevent connections. No dedicated TURN service is configured. There is no Node.js server running on Pages.
