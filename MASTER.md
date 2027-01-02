# Design system: Golden Hive

The single source of truth for the look and motion of this portfolio. Every colour, size and timing in `index.html` comes from the tokens below (the `:root` block at the top of the page's `<style>`), and the 3D hive is `hive.js`.

## Theses

**Subject.** APIS, the flagship project, defends a network the way a honeybee colony defends its hive (*apis* is Latin for bee). So the whole site lives in a hive: a realistic 3D honeycomb of brushed gold and amber glass, lit like a luxury product shot. Every cell is a host; light travelling between cells is traffic; a red cell is an attack; a gold cap is containment.

**Visual.** Black, honey gold and warm wax white. The comb is the one bold thing; everything around it is quiet: a high-contrast Didone for the name and headings, a plain grotesque for reading, thin gold hairlines, and panels cut with bevelled corners (an Art Deco cut that echoes the hexagon). Colour beyond gold appears only as light: each project has a gem colour (honey, amethyst, emerald, aquamarine, sunstone, sapphire, rose, peridot) that lights its own cell in the comb, its card's rim and its live sketch.

**Motion.** The camera, not the page, moves. Scrolling glides the camera between stations over the comb and racks focus into a soft gold haze behind the reading sections, then pulls back to the whole comb at Contact. In the hero the comb turns toward the pointer, a cell under the pointer lights up, and a click attacks from it. There is one orchestrated entrance (the intro film's hand-off, or the name rising on later visits); no fade-up on every section.
**Never:** bounce, scroll-jacking, parallax on text, flashing, motion that ignores reduced motion or Pause motion.

## Tokens

| Group | Token | Value | Use |
|---|---|---|---|
| Colour | `--propolis` | `#0D0905` | Page ground, the studio's darkness |
| | `--comb` / `--comb-2` | `#17100A` / `#21170D` | Dark panel bodies |
| | `--wax` | `#F3E8D2` | Headings, primary text |
| | `--wax-2` | `#CDBB9E` | Body text |
| | `--wax-3` | `#A99677` | Labels, captions |
| | `--gold` / `--gold-2` | `#E3B04B` / `#C4913A` | Hairlines, ranks, gold buttons |
| | `--honey` | `#FFB43F` | Light, focus ring, status |
| | `--ruby` | `#FF4D3D` | Attacks only |
| Gems | `--c-apis` `--c-mcp` `--c-animal` `--c-solar` | `#FFB43F` `#B38CFF` `#3FD69A` `#4FD3E6` | One colour per project: its cell in the comb, card rim, sketch, skill gems |
| | `--c-sos` `--c-scam` `--c-core` `--c-ai` | `#FF9466` `#6E9BFF` `#FF6FAE` `#B6E36A` | Rose is Core Defense's (Dec 2026); it was the phishing detector's before Hudward replaced it |
| | `--c-hud` `--c-rp` | `#F2CF5B` `#B9C7D6` | Hudward (hoopoe gold) and RightPart (steel) |
| Sketch | `--ch-host` `--ch-auth` `--ch-merge` `--lumen` | `#8EB0D6` `#FF4D3D` `#FFF2D8` `#FFD27A` | Neutral hosts, alerts, confirmed, observations and daylight inside the live sketches |
| Type | `--f-display` | Bodoni Moda (optical sizes) | Name, headings, numbers |
| | `--f-body` | Instrument Sans | Reading text, buttons, labels |
| | `--f-mono` | IBM Plex Mono | Code identifiers only (signal names) |
| Scale | | 13 / 14 / 15 / 17 / 24–30 / 46–92 / 64–176 px | Caption, label, small, body, card title, section title, name |
| Shape | `--cut` | 14 px bevel | Buttons; panels 20–28 px bevel; gems and markers are hexagons |
| Motion | `--d-micro` `--d-ui` | 140 / 240 ms | Hover, state changes |
| | `--e-out` / `--e-io` | `cubic-bezier(.16,1,.3,1)` / `(.65,0,.35,1)` | Enter / state to state |

No ALL-CAPS eyebrows, no middle-dot meta strings, no arrows appended to buttons; numbers appear only where the content is a sequence (the nine APIS layers).

## The hive (`hive.js`)

three.js (WebGL2) with a small film pipeline of its own, built from `hive/src/hive.js` with esbuild.

- **Comb**: about 280 hexagonal cells grown outward from the middle, with a gentle swell, small irregularities and walls still being built at the edge. Walls are anisotropic brushed gold; filled cells hold amber honey (refractive glass on desktops); a band of cells is sealed with gold caps.
- **Light**: a studio environment (soft boxes in a dark room), a warm key with soft shadows, an amber rim light, floating pollen motes, a dome with a warm pool behind the comb.
- **Pipeline**: HDR render, multisampled; bright-pass bloom; depth of field; a dual-filter "haze" for defocused backgrounds; AgX tone mapping with a warm grade, vignette and fine grain.
- **Events**: everything that moves is a function of time (waves, packets hopping cell to cell, glows, seals), so the film can render any frame exactly. The page drives persistent lights (each project's cell, the hovered cell) on top.
- **Quality**: `high` on desktops (refractive honey, shadows, MSAA), `low` on phones and touch screens. Frames that come slower than about 45 fps lower the render resolution, and it climbs back when there is room. The hive renders only when something moves: it rests under the haze.
- **Fallbacks**: no WebGL2, or only a software renderer: the page shows a still render of the hero (`hive-*.webp`), softened behind the reading sections, and a still of each project's world in its chapter. Reduced motion or Pause motion: still frames, one per section, no camera travel.

## Project worlds

APIS keeps the hive: the comb is its world and the page's home. Every other project has a world of its own (RightPart's and Core Defense's are still to come, and Hudward's plays in the intro film only for now), staged in the same dark studio and rendered through the same film pipeline, and each one shows how that project actually works. Reaching a project's chapter, the camera dives into the project's lit cell and the world opens out of the honeycomb, cell by cell behind a thin gold rim; leaving, it closes back into the cell; between two projects the honeycomb sweeps straight from one world to the next.

| Chapter | Gem | What the world shows |
|---|---|---|
| Hudward (intro film) | hoopoe gold | Three phones on three plinths hold three things to check: a text message, a post and a call. The hoopoe, a gold shield, flies to each one, reads it with a line of light and rings the signs where they are (a small fee and a look-alike link; an unknown number that pushes you to act now). The answer comes up over "Scam or real?" and the crest rises on each scam. The screens carry the app's own icon in their header with "On your device" beside it, and the scout's face is the icon's navy inside the gold. Then three gold tokens under "No AI, no internet needed". (Dec 2026: Hudward's new daily game is one message a day, so the world no longer counts three rounds.) A 13.2-second loop; the film plays it at double speed, so each answer lands on a beat. The world is hand-written in the worlds chunk, in the chunk's own names for three.js (`HUDW`), since its source is not in this repo. |
| MCP Security Proxy | amethyst | Three agents call six tools through a machined ring. Every call is written to a hash-chained audit log; one unusual signal is a gold observation, two correlated signals a red alert narrated to Telegram. Calls are never blocked. |
| Animal detection | emerald | A night road, from inside the car. The unit rides under the rear-view mirror: a Raspberry Pi 5 with a NoIR camera and two infrared lamps. Its night-vision view reaches past the headlights; YOLOv5s reads a horse by its shape (it knows dogs, horses, cows and sheep) and the driver hears the alert at once. The camera leaves through the side window as the car brakes, then rises over the road: the Pi's GPS fix goes up over MQTT/TLS on 4G LTE to AWS IoT Core, Lambda checks DynamoDB, the 1 km ring spreads around the car, and the cars on the same road, behind and ahead, get the alert and stop, hazard lamps blinking, while a car far outside the ring gets nothing. The horse crosses; they drive on. |
| Bio-inspired solar screen | aquamarine | A phone with its nature layers floating above it. One by one they come down into the screen and the office day's energy steps down in a glass column: 6,300, 4,530, 3,438, 2,530, 2,004 J; then the hive sends messages to the best-placed screen and 73 phone wake-ups become 3. |
| S.O.S | sunstone | A sweeper in low orbit nets a cluster of small debris and draws it in, and lasers a larger fragment down toward the atmosphere. |
| More builds | sapphire, peridot | One gold line through two stations; the camera moves to the card being read. ScamShield: a Matrix room, my Dendrite homeserver (with its Postgres), my client scanning each message before it shows and warning on likely scams, never blocking. Personal AI Assistant: the prompt built from every saved fact and the last 20 messages, the Claude API, and `save_memory` keeping a new fact in SQLite. (Dec 2026: the Phishing Detector's card and its station came out, since Hudward is its updated version and says so on its card; its station stays in the chunk, set far off stage at x 400 with its light off, so no shot ever finds it, and the line's beads take the two remaining colours. The stills are `world-relay-0` and `world-relay-1`, rendered from the page through `?hivemanual`.) |

- **Design**: the same studio as the hive (glossy dark floor with real reflections on desktops, warm key light, soft fog), gold and glass, the project's gem as light, hexagons where they belong. Text in the worlds is set in the page's own faces and stays in focus.
- **Honesty**: every number shown in a world is one the project states (its README or its card).
- **Loading**: the worlds are a separate chunk, built one at a time while the page is idle near them; three.js is shared with the hive. Each is a loop of 10 to 24 seconds, a pure function of time.
- **Screens**: worlds are composed beside the card on wide screens and above it on narrow ones, where the lens widens a little and steps back so the whole piece fits.
- **Fallbacks**: without the live 3D, each chapter cross-fades to a still of its world (`world-*.webp`, landscape and portrait). Reduced motion or Pause motion: the world appears as a still, cut in, with no dive.

## Components

- **Hero**: the name in Bodoni Moda, the thesis, the lede, actions and three credentials, left; the comb, right (on phones, above). A glass console narrates APIS's real layers while you attack: *The Queen* (baseline), *Alarm Broadcast* (one signal, watched), *Quorum Consensus* (the pattern repeats, confirmed), *Containment* (sealed for review).
- **Results**: five results in a gold-ruled ledger, each with its project gem: two from APIS's December 2026 re-test, one from Core Defense's lab tests, and two awards.
- **The flagship card**: the live sketch with **How I tested it** under it, the project beside it (on narrow screens the project comes first). Its numbers come from the December 2026 re-test on LANL's data, the weak spot is stated beside them, and a line under them says where the first, higher numbers are.
- **Store badge** (Hudward's card): the app's own icon, "Try Hudward on Anna", a line on where it lives and how long a try takes, and a gold Open Hudward; the whole badge is the link. Off the card for now (January 2027); its styles stay.
- **Glass cells** (project cards): dark smoked glass with a bevel, a gem-coloured rim that lights while the card is in view, the live sketch in a bevelled window with an Examine button.
- **Examine**: a dialog with a full-size live sketch, a colour legend and numbered steps.
- **Timeline, credentials, skills, contact**: the same panels and hairlines; validity bars fill like honey; skill gems light per project.
- **Print**: white, two columns, no 3D, link URLs printed.
- **404**: one empty cell over the hive, softened.

## Project websites

One address per project (January 2027), made so a search for a project leads to the project and not to its code. They share `project.css`, which takes its colours, type and bevels from the tokens above.

- **Opening**: the project's own world as a still (`world-*.webp`), full width, words beside it on wide screens and under it on phones. Animal detection and S.O.S have their subject on the left, so their words go right (`.hero.right`). Core Defense opens with its demo, a comb of four sensors around one machine. RightPart opens with its own 3D console and wears the app's blue and steel with Instrument Sans for its headings.
- **One working demo each**, with the rules and limits of the real code, checked against it: the MCP detector's signals and its hash chain, Core Defense's two-sensor rule, the animal alert's distance formula, the messenger's scanner, RightPart's codes, the assistant's briefing, the sweeper's two tools.
- **Then, in this order**: how it works, results, what it cannot do yet, how to run it, questions, the other projects. Plain words, first person, no claim that the project's read-me does not make.
- **The messenger** is called Scam-Checking Messenger on its website, because ScamShield is the name of Singapore's official anti-scam app; the page says so.
- **For search**: one `h1`, a title under 62 characters that starts with the project's name, a description under 165, a canonical address, a preview image in `og/`, structured data, and all text in the HTML.
- **Copyright**: the last line of each website says what the code allows, in the same words as the project's `LICENSE` and read-me, and links to `/copyright/`. Core Defense, RightPart and the portfolio: all rights reserved. MCP Security Proxy: AGPL-3.0. Animal detection and S.O.S: team projects, MIT. All others: PolyForm Strict 1.0.0. When a rule changes, change the license file, the read-me, the website and `/copyright/` together.

## Intro film

A 50-second film plays on a first visit, rendered live in the hive and the project worlds and cut to a hybrid orchestral trailer (`intro.mp3`, 120 BPM): power on (one cell lights in the dark), the thesis over traffic hopping across the comb, APIS, an attack moving laterally until the hive confirms and seals it (359 million real logons scored, 702 of them red-team attacks), the alerts flaring and almost all of them going dark once both sides have to agree (29,058 false alarms down to 306, drawn as 150 cells down to 2; about 85 times more precise), and a dive into Hudward's lit cell. From there each project plays in its own world for two bars, the honeycomb sweeping from one world to the next: Hudward reading a message, a post and a call and raising its crest at each scam (its title carries the app's icon, which nods with the hoopoe's call and catches the light once all three are read), the MCP proxy raising its alert, the in-car unit spotting a horse at night and the cars on the road warned, the solar screen's layers landing as the energy steps down, the sweeper netting debris and lasering a fragment, and the More builds world's two stations, ScamShield and the AI assistant, along their gold line. The comb closes back over the last world on "tested on real data.", the four credentials are sealed in gold on four bells, and the name rises on a swell that falls away to a hush before the trailer's big hit lands. The camera then glides onto the page's own hero shot and the name lands in the heading, so the film becomes the page. No timecode or HUD: a thin progress line, Skip and Sound.

- **Music** (Nov 2026): "Hybrid Epic Hollywood Trailer" by BFCMUSIC, from [Pixabay](https://pixabay.com/music/main-title-hybrid-epic-hollywood-trailer-247114/) under the Pixabay Content License (Pixabay shows it as Content ID registered, which only matters on YouTube): brass, strings and heavy percussion, 120 BPM, E minor ending on E major. The film was re-timed to it rather than the music stretched (the beat went from 0.6 s to 0.5 s, so the film runs 50 seconds), and it is cut on its own bar lines in two places. Its first 19 bars play as written, and they fit the film as if scored for it: a sub swell under the power-on, hits on the thesis, on APIS, on the seal and on the dive into Hudward, a quiet bar under the alerts, the groove entering with the MCP proxy, a chord change at every world. Then bars 24 to 29: a cymbal swell carries the last world back into the comb, the new phrase lands on "tested on real data.", the bells ring over a sparse bar, a swell under the rising name drops to a break (a hush, the bass gone, a riser), and the break's big hit is the hand-off. The drums stop as the film ends and the trailer's own E major ending rings out and stops, about 4 seconds more (the page's music waits for it). Joins are equal-power crossfades that end on the downbeat (40 ms, and 120 ms into the ending). The trailer is mastered very loud (-6 LUFS); the cut is levelled to -16.5 LUFS like the old score (true peak -6.5 dBTP) and encoded at 256 kbps CBR, sample-aligned with the master (checked by cross-correlation), so seeking stays exact.
- **Sound effects** (rebuilt for the trailer, synthesised, in its key, E): placed on the frames they belong to, taken from the film's own event schedule, and shaped by what moves. One cell lights with a glass tone on E6 and its neighbours flip on in tiny ticks; the traffic's hops are short pips on the E minor pentatonic, high (the white walks brighter), panned where they hop; the infection hops on in short digital crackles, left to right; the confirmation is a ripple of bright ticks and each seal clinks shut (E and B); the alerts flare in a crackle of 150 ticks and air, and go dark on a falling breath; the dive and the honeycomb sweeps are air crossing the stereo field from the side the next world comes from, with a ripple of cells flipping as they pass; the last world closes in from both sides onto a soft low impact; four gold bells rise left to right on the credentials (B5, E6, B6, E7) and ring out under the name. Every effect is held at least 6.5 dB under the music's short-term level, and a transient's peak at least 7 dB under the music's own peaks around it. Hudward's one sound of its own is the hoopoe's call: three soft hollow notes, "oop oop oop", on A (the chord there is E G B C; A is a pitch the music leaves free), on the eighth notes after its first catch, 8 dB under the music, a little left where its icon stands.
- **Touches**: the picture turns a little through each honeycomb sweep and the dive, the light flares a moment on the big hits, and the hive's shots breathe with a slow drift.
- **Worlds in the film**: each world runs on the film's clock, so its story lands on the beat (the worlds' clock speeds were set at 100 BPM; `CR` in `intro.js` scales them, so each story keeps its beats at any tempo). The film builds them in its own order from the gate on; a world that is not ready in time is played by the hive instead (a macro on the project's lit cell), never a pop.
- **Gate**: sound needs a click, so it opens on a dark studio with one breathing cell, **Play the intro** and **Skip to the portfolio**. Esc skips at any point; skipping dips the picture to black and opens on the hero.
- **Clock**: the music drives the picture (the film reads the audio position every frame); if sound is blocked it runs on its own clock.
- **Honesty**: every number in the film is one the site states.
- **Who sees it**: not with reduced motion, after Pause motion, on links to a section, for crawlers and test tools, without WebGL2, or twice in a session. `?intro=1` forces it, `?intro=0` turns it off. **Play intro** in the nav replays it.

## Background music

- **What**: "Daytime Smooth Jazz (2025) 2" by SenorMusica81 (Pixabay, Pixabay Content License; Pixabay marks it as AI-generated): bright, groovy smooth jazz with saxophone, about 4 minutes, looping. Softened 2 dB above 7 kHz (cymbals pull the ear while reading) and levelled quiet: -26 LUFS, about 10 dB under the film's score, true peak under -3 dBTP.
- **When it plays**: by itself only right after the intro film, when the film played with its sound on, once the film's own music has rung out (or a second after Skip). Otherwise the music button starts it. A visitor who switches it off is never started again on that browser (`ss-music`).
- **The notice**: when the music starts by itself, a small glass card opens under the music button for 12 seconds (the clock stops while it is hovered or focused). A gold arrow bobs from the card up to the button, and the button breathes a gold ring. "Music is on" in Bodoni; two short lines in Instrument Sans ("Smooth jazz plays softly while you read." / "Turn it off anytime with the music button above."); **Turn off music** and **Keep playing**; a gold line counts the time down. Screen readers hear it once through a polite status message; it never takes focus; Esc closes it; with reduced motion it fades in and the arrow and ring hold still.
- **The button**: in the navigation, next to Play intro: a note while the music is off, four soft bars that breathe while it plays (still with reduced motion or Pause motion); `aria-pressed` with the name "Background music".
- **It rests**: while the tab is hidden and while the film replays, and comes back after. Pausing it from the lock screen or headphones is followed by the button.
- **Behind it**: an audio element that loads nothing until it first plays; the film's Play click also unlocks it, so Safari and iOS allow it to start later on its own. Fades use the element's volume where the browser allows it; iOS keeps volume at 1, so there the music simply starts (the file is already quiet) and stops.

## Navigation on phones

- Up to 480 px the bar keeps the name, the music button, Pause motion and the menu; **Play the intro film** moves into the menu. The name steps down a size at 380 px and 340 px, so nothing overflows down to 320 px. From 1080 px down the links fold into the menu.

## Performance

- The page and its poster paint first; `hive.js` and three.js (~165 KB gzipped) load when the page is idle, or at once when the film plays. The project worlds (~50 KB gzipped, plus a few textures for S.O.S) load as you near them, or from the film's gate.
- A smooth start on every device. The render scale is found fast and remembered: after 8 frames a clearly slow start (median frame over 50 ms) jumps straight to the scale that should hold 60 fps, anything closer is judged after 24 frames, and from then on the scale only moves in small steps, at most every 2.5 s. The scale a device settles on is kept (`ss-scale` in localStorage), so a return visit starts at it; a first visit on a quad-core machine starts at 0.8. The film's gate measures during its own fade-in, so the film opens at the right size.
- Nothing heavy competes with the first frames: the worlds are prefetched from 2.5 s after the hive is ready, each building slice in an idle period (3 to 10 ms, or one short slice every 120 ms if the page is never idle); the gate starts the film's worlds 2.2 s after it opens, or at once on Play. The hive's seven post-processing shaders compile in the background with its own, before the first frame, each for the target it draws into; only the three small shadow shaders are left to that frame.
- The More builds world skips the frame work of its off-stage station (the phishing detector's, kept out of every shot since Hudward replaced it), which halves that world's per-frame update.
- Smooth scrolling: a world is built in small slices between frames, its textures go up to the GPU a few per frame and one small offscreen frame warms it before it first appears; in that frame nothing is culled and every mesh that holds no light is shown, so all of its buffers upload then, not on the frame an object first comes into view. Moving shadows redraw every other frame and floor reflections render at a quarter of the resolution. The world camera follows the reader eased, so a jumpy scroll still makes a smooth move.
- No shader is ever built mid-film or mid-scroll: a world's set of lights never changes once it is built (a car that leaves the road is parked out of sight, not hidden, since hiding a light would rebuild every lit shader on that frame), and the first frame after the render targets are made also builds what later frames need (the second world's target for a crossing, the haze pyramid and its blur). Checked frame by frame through the whole film: no new programs, textures or buffers after the first frame.
- Older browsers: the 3D bundle is built to ES2020 (Safari 14, Chrome 80, Firefox 74 and later); CSS that uses `color-mix()` or `svh` gets a plain fallback in front of it at build time.
- One `requestAnimationFrame` loop drives the hive and the sketches; sketches run only on screen; everything stops when the tab is hidden.
- Panels don't use backdrop blur over the 3D (it would re-blur every frame); only the nav, the hero console and dialogs do. `?glforce` forces WebGL on a software renderer for testing.
