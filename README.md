# PokerNow Customizer

Themes for the PokerNow table, as a Chrome extension: a first-person 3D card room, anime, neon, a puppy that deals. It changes the look and never the game: PokerNow owns that, and the extension only draws what your own screen already shows.

**This is an independent, unofficial project. It is not affiliated with, endorsed by or made by PokerNow.** It is for play chips only: no real money is involved, and it gives no odds or advice. [Privacy policy](PRIVACY.md) · [What is new](CHANGELOG.md) · [If nothing changes](docs/TROUBLESHOOTING.md)

PokerNow can change its page at any time. The extension recognizes the table by what is on it, skips what it does not recognize, and takes itself off when it cannot read the table at all. The automatic tests run against a replica built from recordings of real tables, not against PokerNow's servers: see [the compatibility report](docs/COMPATIBILITY_REPORT.md).

## Run the studio

Requires Node.js 22+ and npm.

```sh
npm ci
npm run dev
```

Open the localhost URL printed by Vite. The studio runs independently of PokerNow and uses exactly the same registry, artwork, fragment system, timeline, and coordinator as the content script.

The first time it opens, the studio asks how you would like to start:

- **Just pick a theme** is a single page of ready-made tables. Each shows a still from its recording with its length in the corner, like a video thumbnail; rest the pointer on it (or focus it, or press **Watch** on a touch screen) and the recording plays in place, muted, with a progress bar: its flop and river on the table, with its own deck, effects, ambience and companion. Click one to use it, switch PokerNow on or off, or **Import a theme**. **Customize** (top right) opens the full studio.
- **Customize everything** is the full studio below. **Simple view** in its top bar goes back.

**Import a theme** takes a file someone exported, or theme code pasted from anywhere, including an AI assistant's whole answer (anything around the theme is ignored). **Make one with AI** copies a prompt that lists every field and allowed value; paste it into ChatGPT, Claude, Gemini or any assistant, add what you want ("a deep-sea table with glowing jellyfish colours"), and paste the answer back. The import is forgiving about form (short colours, a missing board, an effect that does not exist falls back to the house one) and strict about content: only colours, fixed choices and known effects, never code, links or images. A theme made this way takes one world, by its felt pattern, and gets the deck, back and moves that belong to it. A refusal names the field that is wrong.

The full studio is laid out like a game's cosmetics screen: a navigation rail on the left, the live table in the middle, and a panel for the page you are on. Drag the panel's edge to resize it (double-click resets), or hide it to give the table the whole width. The top bar shows the theme in use (click it for recent and all themes), search, undo and redo, the save state, and the **PokerNow** switch, which says whether your theme is *Live* on PokerNow, *Off*, or *Preview only* (the localhost studio, which cannot reach PokerNow).

- **Discover** opens with the same hand recorded on a plain table and with the Puppy theme, looping in step behind a divider you can drag, with chapters for the deal, each street and the win. Out of the box the plain side is the replica table in PokerNow's standard look, rebuilt from screenshots and a screen recording of live tables (felt, rim, cards in Abril Fatface, red backs, seat boxes that turn white for the player to act and lime for the winner, folded seats' X, outlined action buttons with their keyboard letters, pot pill, Mulish type) with PokerNow's own menu, buttons and chat around it on both sides, and is labelled *PokerNow · recreated*. `scripts/capture-compare.mjs` re-records it; see *Record the comparison on PokerNow* below to replace it with a real hand. Below it: the themes, featured cinematic effects and the companions. Returning visitors get a *Continue with…* bar instead of the getting-started steps. No live table runs on Discover.
- **Themes** is the gallery. Each card is drawn with the theme's own table, deck, card back and room light. Click a card to preview it on the table without applying it (the table says so; **Esc** goes back), then **Use** it. Built-in themes can be edited and restored to their original look but never deleted; your own themes can be renamed, duplicated, exported or deleted (with confirmation and an Undo). **Surprise me** makes a new theme in the Classic, Neon and Chrome family from a coordinated palette, a deck and a random set of effects.

What comes next on the rail follows the theme in use, so nothing is offered that the theme would not show (*What belongs to which theme*, below): **Appearance** and **Effects** for the flat tables, **Puppy** or **Cat** where one lives, and **Room** for The Salon.

- **Appearance** has three tabs. *Cards*: the theme's own deck or PokerNow's (Classic, Neon and Chrome share six decks), shown as fanned A♠ K♥ 7♦, its card backs or your own image, then colours and advanced settings (corner radius, shadow, made-hand glow). *Table*: in Classic, Neon and Chrome, coordinated palettes, with *Mix your own colours* for the mood pad (drag across for colour, down for depth), each surface and the trim metal, then the felt pattern; every other theme keeps its own pattern and lets you change its colours one at a time, on a diagram that lights up the felt, rail, trim or highlights you are editing. Then the emblem and words on the felt. *Room*: room colour, a background image and the ambient particles. Colours you have changed show a reset button.
- **Effects** is one of two pages. Classic, Neon and Chrome share their effects: a tab for each moment (Deal, Flop, Turn, River) shows what each uses, cards show the effect mid-motion, cropped to where it happens, and play the recording on hover or keyboard focus. Click a card to try it on the table: the table says it is *not equipped* until you press **Equip**. **Shuffle** for a moment picks a different one each hand, or one of those you hearted. Every other theme has moves of its own: the page lists its deal, flop, turn and river, each to play and fine-tune, with a choice only where the theme has two (Anime's Thunder Drop and Final Strike). Both end with the **Win** steps (below).
- **Puppy** and **Cat** are the pages of the two themes one lives in: whether it stays at the table (off, it comes over only to deal and turn the cards, then leaves), its coat, size, energy and collar (the cat's has a bell), and **Try a trick** to see it celebrate, nap, bark or meow, tilt its head, scratch or groom, or stretch. The stage follows it in close-up, rendered at a higher resolution so it stays sharp; click it on the table to say hello.
- **Room** is The Salon's page: sound on or off, table sounds, fire and rain, keep my cards up, the *Hold to see your cards* hint, graphics, natural head movement, and what the mouse does at the table. They are the same settings as the room's own menu, kept in the same place (`src/storage/room.ts`): a change in one shows in the other, in the preview and on PokerNow at once. Effects, decks and colours would change nothing there, so they are not offered.
- **Settings** (bottom of the rail) holds the PokerNow switch and connection check, reduced motion, the animation speed used on PokerNow, a performance mode (High quality, Balanced, Lightweight) with each table effect switchable on its own, how big wins get (Quiet, Balanced, Loud) and whether other players' wins are celebrated, import and export, and a reset that keeps your own themes.

The player under the table plays, pauses, replays and resets, plays any moment or a whole hand, has a scrub bar (drag it and the effect holds on that moment; let go and it carries on), and has a preview speed (1×, ½×, ¼×) that is separate from the speed used on PokerNow and is never saved. **Players** sets 2–10 seats; hold **C** (or *Hold to compare*) to see the table without your theme; the expand button shows the table full screen. Everything on the stage is a simulated hand on the replica table.

Keys: **⌘K** or **/** search, **⌘Z** / **⇧⌘Z** undo and redo, **Space** play or pause, **1–4** play a moment, **[** and **]** try the previous or next effect, **H** a whole hand, **F** heart the effect on the table, **R** replay, **Esc** stop previewing a theme, **?** the full list.

Theme thumbnails behave the same way everywhere (the simple view, Discover and the Themes gallery; `src/studio/ThemeThumb.tsx`). Their recordings (`public/media/theme-*.webm`), stills (`theme-*.webp`) and lengths (`themes.json`) come from `scripts/capture-themes.mjs`: every built-in theme, and Classic in each colourway, playing its flop and river on the replica table (`--posters` rebuilds only the stills and lengths). A theme someone changed, made or imported has no recording, since it would show the wrong look: its still is drawn, and hovering plays it on the replica table itself, in a frame that exists only while it is watched. It says its length like the others: the effects it is about to play, plus the measured time around them (a street that shuffles settles on one effect first). Copies of The Salon use The Salon's recording, because that room brings its own cards and table. Effect posters and clips in `public/media/` are recorded from the replica table by `scripts/capture-media.mjs` (Playwright and ffmpeg), which hands the frames to `scripts/frame-media.py` (numpy, Pillow) to crop each one to its own motion and pick its poster. Run it again after changing a preset; each room's own effects are recorded in that room. The comparison clips are `public/media/compare-*.webm`.

### Record the comparison on PokerNow

`scripts/capture-pokernow.mjs` replaces the recreation with a real hand. It opens two ordinary, visible Chrome windows on a game you host or may watch, one plain and one with the built extension showing the theme you name, records both, and when you mark the start and end in the terminal, trims both to the same moment and writes `public/media/compare-real-*` and `compare.json`:

```sh
npm run build
node scripts/capture-pokernow.mjs https://www.pokernow.com/games/<your-game> room-puppy
npm run build
```

If PokerNow asks a window to confirm you are human, answer it yourself; the script never clicks or types on the table. Needs Playwright with Chromium and ffmpeg.

## Install in Chrome

```sh
npm ci
npm run build
```

1. Open `chrome://extensions` and enable **Developer mode**.
2. Choose **Load unpacked** and select this project's `dist` directory.
3. Click the extension's toolbar icon to open the full-page studio. Pin the icon if needed.
4. Choose a theme, customize it, and pick effects. Changes save automatically and apply to PokerNow at once; undo is one click away.
5. Reload an already open PokerNow game to load the content script. Hold'em and Omaha hands on one board get the full effects. On double boards and when a hand is run twice, The Salon deals both boards; the other themes dress the cards and leave the dealing to PokerNow.

The studio opens by itself the first time. There is no popup. **To see PokerNow's own table**, press <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>P</kbd> on the game (again to come back; change the keys at `chrome://extensions/shortcuts`), use the button in The Salon's menu, or the switch in the studio. The icon says *off* while it is. **Remove** in Chrome takes the extension and everything it saved away; refresh an open game afterwards.

### When it gets out of the way

- Reaching for one of PokerNow's buttons finishes whatever is playing at once, with the board in full view.
- Nothing is drawn over one of PokerNow's own windows (options, ledger, chat on a small screen) while it is open.
- If the table has not been found for 15 seconds on a page that has one, or five things go wrong within a minute, the theme takes itself off, leaves PokerNow's page as it was and says so. Refresh the page to try again.

## If nothing changes

See [troubleshooting](docs/TROUBLESHOOTING.md). In the installed studio, open **Settings → Check PokerNow connection**. The result distinguishes disabled settings, a missing content script, unsupported table/card markup, and missing uploaded assets. A localhost browser preview has separate settings and is now labeled explicitly.

## Room rehearsal

`preview.html` is a self-contained replica with authored layout CSS (the studio's live table embeds it). It runs the extension’s shared Runtime, skin, stage and adapter through a sample hand. Choose a room, play, or reset. This is an offline fixture, not a PokerNow connection.

Cards → Made-hand aura offers an on/off toggle, color and strength for a steady glow around your hole cards when they contribute to a pair or better. Only visible cards and revealed board cards are used; board-only hands, folded/hidden hands and multiple boards do not trigger it. Aura settings travel with the theme.

Table settings include metal trim, inscription and emblem; Settings independently controls moving chips, celebrations, action feedback and ambience. Four new house presets join the original eight: House Pitch, Silk Cascade, Velvet Turnover and River Squeeze. Existing saved assignments are preserved. Font attribution and licenses ship in [THIRD_PARTY_NOTICES](THIRD_PARTY_NOTICES.md).

## Rooms

Ten built-in themes, in the order every list shows them (the most elaborate first; `HOUSE_ORDER` in `src/themes/defaults.ts`):

| Theme | Look | Effects |
| --- | --- | --- |
| The Salon | Not a skin but a place: a private card room in first person and in 3D, with a dealer, players in the chairs and your own hands on the felt | The dealer shuffles, pitches, burns, turns and pushes the pot, cutting it into a pile for each winner when it is split; everyone bets, checks and folds by hand, turns their own cards over, and folds in one of two ways: picks the cards up and throws them in spinning, or, where nothing lies in the way, pushes them in flat without a turn |
| Anime | Dusk-violet felt with a manga screentone, a hot-pink rail, the Cel Hero deck (anime title-card ranks, cel-shaded suits, a dusk band; sunset-ray backs), drifting petals | 3D cinematic: Afterimage Deal, Skyfall, Thunder Drop, Final Strike |
| Puppy | Walnut and forest felt with paw prints, puppy deck, the 3D puppy | The puppy deals and reveals every street |
| Cat Café | Teal felt with cat paws and yarn, warm wood, a strand of yarn round the rail, cat deck, the 3D grey tabby | The cat deals and reveals every street |
| Chrome | Matte carbon-fibre felt with an inlaid chrome ring around the board and a stitched black leather rail. The Couture deck: chrome frames and foil in the suit's own colour (red or black, or four colours), pale chrome indices and a giant gold italic numeral across the foil; silver foil backs with a four-suit medallion. While nobody acts, light drifts slowly over the table and the board's cards catch a foil glint | Dealer Flick, then a surprise on each street (*Shuffle*, below), crystal effects included |
| Rain District | Wet asphalt felt with sign light pooled in puddles, scuffed chrome rail with hazard marks, holographic glass cards, foil backs with the room's own sigil, rain | Projected: Hologram Deal, Hologram Flop, Hologram Boot |
| Breach | Graphite felt with circuit traces, a data line around the rail, black dot-matrix cards with corner brackets, glyph-block backs, data packets | Encrypted: Packet Deal, Decrypt Flop, Decrypt |
| Neon | Night-city felt with a lit grid, a neon tube around the rail, glowing cards on black, circuit backs, flickering pixels | Dealer's Storm, then a surprise on each street, crystal effects included |
| Arcade | Dithered blue pixel felt, a marquee of gold and magenta bulbs, pixel cards in plain red and black, pixel-coin backs, twinkling pixels | Stepped, 12 frames a second: Pixel Deal, Pixel Flop, Pixel Drop |
| Classic | Green felt, a gold inlay and engraved serif cards. Four more palettes (**Obsidian**, **Claret**, **Midnight**, **Sakura**) are in the in-use panel while Classic is in use | A deal for each palette, then a surprise on each street, from the traditional card moves |

### The Salon: first-person 3D

You sit at the table. The game underneath is still PokerNow's: every button, the bet form, chat, the log and Sit are PokerNow's own elements laid over the 3D view, so a click or a shortcut goes to PokerNow exactly as before. The room only watches the table and acts it out. If the 3D view cannot run, or stops, the ordinary table comes straight back.

| Do this | To |
| --- | --- |
| Drag | Look around (the view also follows the cursor a little) |
| Wheel | Lean in |
| Click your cards, or press the key left of 1 (<kbd>`</kbd>) | Lift them; click again to put them down. Hold for a quick peek |
| Double-click, or Home | Look back at the table |
| The two buttons at the top | Mute, and settings: table sounds, fire and rain, graphics quality, keep my cards up, the hint beside them, natural head movement. The studio's **Room** page has the same ones |

- **Nothing waits for it.** Events are played as they happen, faster when they pile up, and laid out at once if the show falls more than about nine seconds behind. Your controls are never queued.
- **Players** are cast by name, so the same name gets the same person every time. The cast is assigned by chance and says nothing about who is playing.
- **The board** is drawn separately at your screen's full resolution, so it stays sharp when the room behind it is drawn at less to keep up.
- **Name plates** lie on the table's edge behind each player's chips, in the order people sit, and stay there when you look around; those you have turned away from wait at that side of the window. Two plates never lie over each other: who is left of or above whom does not change, so they give way smoothly when the view moves. They carry what PokerNow shows about a player: name, stack, status, badges, the emoji they wear and, once everyone is all in, their cards and chances. The button for your own emoji is on your plate.
- **A hand shown** at the end lies on a mat with its owner's name, so it is never taken for the board, and the five cards that win are edged in gold. It is read when its cards have been turned over on the table: the small copy beside the name, what it makes and the chances wait for that. PokerNow's own page underneath is not changed.
- **Whose turn it is** is an arrow of light on the cloth, with the seconds they have left. PokerNow gives a bar and no figure, so the seconds are measured from how fast the bar runs: they can take two or three seconds to appear the first time, and are there at once from then on. Extra time is counted from the moment it is switched on.
- **The hint** beside your cards says to hold them to look, and holding the hint does the same. *Don't show again* on it, or the setting, puts it away for good.
- **Results wait for the reveal.** A winner's plate lights up once the cards that won are face up on the table. Cards somebody shows after folding are not acted out: they slide out beside that player's name instead. When everyone else folds, the winner's cards go into the muck while the pot is pushed, so the next hand is not kept waiting.
- **Away:** somebody PokerNow marks as away gets up once their hand is over. Their chair is empty, their chips and name stay, and they walk back in when they return.
- **Watching a table**, you sit in an empty chair, or stand behind one when every seat is taken, high enough that nobody's head covers the board.
- **Sound** is generated on your computer and starts after your first click, as browsers require. Sound and graphics settings stay on that computer, apart from the theme library.
- **Graphics** are chosen from your graphics card and lower themselves if frames run slow. The room is about 22 MB, inside the extension, and is only read when this theme is on.

- **Double boards** and hands run twice are laid out as two rows, one above the other, for players and spectators alike.

How it is built, and what is still unproven: [the design notes](docs/SALON_PLAN.md).

### Chrome: idle motion

The Chrome table moves a little while nobody acts, and only with light. A glint runs around the chrome ring, a soft rake of light crosses the carbon weave, the prism hairline breathes and the light layer sways a fraction of a degree in 3D. The board's cards catch a foil glint one after another every few seconds. The light lives on the table's own `::before`: it is painted under every seat and card and is never hit-tested, so nothing PokerNow draws or listens to moves. It is compositor-driven, browsers pause it in background tabs, and reduced motion (the extension's setting or the system's) turns it off.

### Anime: 3D cinematic shots

The Anime room's flop, turn and river are real 3D shots, drawn by the cinema (`src/cinema`), a WebGL director that ships in the lazily loaded 3D module with the companions (so other themes never download it):

- **Skyfall** (flop): at dusk the camera dives through a field of rim-lit rock shards and petals as three cards tumble out of the sky, flip and lock into a row; two ribbons of light race after them; a double impact frame.
- **Thunder Drop** (turn): in a storm the card falls end over end through the clouds as lightning strikes twice.
- **Final Strike** (river): slow motion in crimson and gold; the camera circles the card as an aura pillar rises and ribbons spiral round it, the focus pulls onto the card, then a whip-zoom and a double impact.
- **Afterimage Deal**: drawn in the page; cards dash to each seat leaving anime afterimages and a smear of motion, and a slash streak cuts across each as it lands.

Each shot is rendered with bloom, depth of field and a film grade (colour grade, chromatic aberration, vignette, grain, anime speed lines, ink-and-paper impact frames, letterbox) in a frame over the board that irises open and melts into the table at its edges; the table dims a little behind it. A soft cut returns to the table, where the real-size cards slam into their slots with a shockwave and sparkles and come to rest exactly where the page shows them. Shots are pure functions of progress, so they scrub and record frame-exactly. One shot plays at a time, rendering is capped at 1.5×, and if the cinema has not loaded yet (or WebGL is unavailable) a regular showpiece plays instead. Reduced motion skips them, as it does every effect.

The main screen and the theme gallery show Classic alone. Its other palettes are a row of swatches in the studio's in-use panel while Classic is in use; one click dresses Classic in that palette.

Whenever a library loads, the built-in themes are put in that order with the owner's own after them, and a built-in nobody has changed becomes today's version of itself, so its look matches its recording.

Libraries gain new rooms once (version 8 adds Anime, version 9 moves an untouched Anime room onto its Cel Hero deck, version 10 adds Chrome, version 11 adds The Salon, version 12 tidies its description, version 13 lets Classic, Neon and Chrome surprise, version 14 gives every theme back what belongs to it, and version 15 gives Rain District its own deal); nothing its owner changed is replaced, a room deleted later stays deleted, and a library already holding 100 themes keeps all of them. Version 7 folds Obsidian, Rouge, Riviera and Sakura (separate rooms until then) into Classic: copies exactly as shipped go, and if one was in use, Classic takes over wearing that colourway so the table looks the same. Version 7 kept copies the owner had changed; version 10 removes those leftovers too (themes the owner made or duplicated have their own ids and are never touched), and an edited Classic keeps its edits. An untouched Cat Café gets the new grey tabby.

## Wins

A win is celebrated in steps that grow with what happened, and your own wins count most:

1. **Small pot:** the chips slide over and the name plate glows softly.
2. **Medium pot:** a sweep of light crosses the felt and the plate shines.
3. **Big pot:** the room dims and a spotlight finds the winner, chips fountain over, and the room's own flourish plays: gold leaf (Classic), a glitch (Neon), a gust of petals (Classic in Sakura), a pixel score counting up (Arcade), a WINNER sign buzzing on (Rain District), an ACCESS GRANTED stamp (Breach), the puppy's victory leap and dance, or the cat's pounce and a purring loaf by the chips.
4. **All-in won:** the cards PokerNow marks as the winning hand light up for a beat before the chips move.
5. **You won:** a banner under the board names your hand the way a dealer says it ("Full house, kings over sevens", "Two pair, aces and eights") and what you won. It reads only your own cards and the board, already face up on your screen.

**Settings → Wins** chooses the size: *Quiet* never goes past the sweep of light, *Balanced* follows the pot, *Loud* lifts every win a step. *Celebrate other players' wins* off keeps theirs to the chips sliding over. The **Win** tab in Effects plays each step on the preview table. Everything stays over the table, never over PokerNow's controls, and is gone within about two and a half seconds.

## Cat

Choose **Cat Café** in the theme switcher; the cat lives there. It is built on the same rig as the puppy and drawn the same way, as a kawaii sticker: a big round head with pointed ears (pink inside), forehead stripes, round eyes in the chosen colour round a big dark pupil, blush, whisker strokes and a little "ω" mouth, one soft body with a cream bib, cream mittens, and stripes painted over its back and round its tail:

- **Deal:** it sits up by the deck and flicks each card out to its player.
- **Flop:** it paws the three cards out face down, trots to the end of the row, crouches and bats a ball of yarn along it. Each card flips as the ball rolls over it, and the strand it trails fades.
- **Turn** (*Cat Push*): it pushes the card into place with one paw, slowly, staring at you, then flicks it over.
- **River** (*Pounce*): it slides the card in, backs off, crouches with a wiggle and pounces; the card flips under its paws.
- **Win:** a pounce for a real pot, then it curls up by the winner's chips, eyes half shut, purring.
- It grooms instead of scratching and meows instead of barking. When someone tanks (or on **Nap**) it curls up the way a real cat does: a round bun with its paws tucked in, its head resting down on its cheek, its tail wrapped round its side and its eyes shut as two soft curves. It wakes at the timer warning.

Coats: grey tabby (the default), black, tuxedo, calico and orange tabby; eyes amber, green or blue. Sent away on its page, it still drops in for its moves and leaves.

## Puppy skin

Choose **Puppy** in the theme switcher or under **Themes**. A 3D puppy drawn like a kawaii sticker (Three.js, rendered on a transparent, click-through canvas) lives on the table. Both companions use the same drawing kit (`src/puppy/sticker.ts`): flat fills with one soft shade lit from the screen's top left, a brown outline of constant pixel width (an inverted hull, about 2% of the character's height), faces drawn onto the surfaces, and one sculpted body with its bib, belly and stripes painted on. The puppy has long darker floppy ears, a cream muzzle, bib and mittens, small dark eyes with one highlight, brows, hatched blush and an open smile that widens when it's excited; asleep, both close their eyes to ^ ^:

- It rests where it covers no cards, chips or name plates, and idles: wagging, blinking, looking around, tilting its head, scratching an ear, play-bowing.
- It runs the card animations itself. It trots to the deck and paws each hole card out, noses the flop across the felt and paws the cards apart, fetches the turn in its mouth, and slides the river into place with a paw before celebrating. Cards and puppy sample one shared plan at the animation's own progress, so each card moves exactly when it is touched.
- It noses swept bets into the pot, bats folded cards away, glances at bets and whoever is to act, and celebrates wins (hops, spins, paw-print sparkles), scaled to the pot.
- The room has a matching paw-print deck, felt with paw prints and a paw emblem, paw chips and a paw dealer button.

Settings live on the studio's **Puppy** page while the theme is in use: whether it stays at the table, coat (Golden, Chocolate, Cream, Midnight, Silver), collar, size (Small / Medium / Large), energy (Calm / Lively / Playful) and whether it joins the action. The global **Reduced motion** setting keeps the puppy resting quietly. The 3D module (`puppy.js`, which also holds the cat) is downloaded only on a table with a companion, renders at a throttled rate when idle, stops while the tab is hidden, and is removed completely when you switch skins. Visual holds for the puppy (chips and folded cards it is about to touch) are capped at about 0.4 s and never delay the game.

## What belongs to which theme

One rule, in `src/themes/family.ts`, that the studio, Shuffle, imports, AI themes and saved libraries all follow:

| Themes | Effects | Decks, backs, patterns, emblems |
| --- | --- | --- |
| Classic, Neon, Chrome | Shared: any of the house's effects on any of the three, or Shuffle | Shared |
| Anime, Rain District, Breach, Arcade, Puppy, Cat Café | Only their own | Their own, or PokerNow's cards |
| The Salon | None: the dealer and the players do it by hand | None: the room has its own |

A theme's family comes from its felt pattern, or from the companion that lives there, so a theme you make or duplicate follows the one it came from. Themes saved before version 14 with something borrowed are put right once: borrowed effects become the theme's own, built-in themes also get their own deck, back, pattern and emblem back, and colours, words, pictures and tuning stay.

## Shuffle

On the **Effects** page of Classic, Neon or Chrome, pick a moment and switch on **Shuffle** (stored as `random`). Those three have no flop, turn or river of their own, so they start with it on for those streets. Each new event or replay chooses from the house's effects for that street, using the effect's default tuning, limited to your hearted effects when you have any for it. Choices can repeat. Each street has its own assignment; it saves and exports with your theme. Hearts are a library setting. Global speed and reduced-motion settings still apply.

## Included effects

| Event | Presets |
| --- | --- |
| Initial deal | Dealer Flick, Orbit Deal, House Pitch, Dealer's Storm, Pixel Deal, Hologram Deal, Packet Deal, Puppy Deal, Cat Deal |
| Flop | Triple Spread, Triple Orbit, Crystal Spread, Silk Cascade, Grand Flop, Pixel Flop, Hologram Flop, Decrypt Flop, Puppy Flop, Yarn Ball Flop |
| Turn and river, separately assigned | Slam / Impact, Fragment Assembly, Crystallization Reveal, Velvet Turnover, River Squeeze, Spotlight, Showdown, Pixel Drop, Hologram Boot, Decrypt, Puppy Fetch, Puppy Paw, Cat Push, Pounce |

Motion uses shared continuous trajectories and CSS 3D transforms. Physical construction clips real final card artwork into 20–40 polygons; semantic assembly separates actual ranks, suits, pips, and coherent illustrations. All motion objects are temporary. Reduced motion completes immediately at the canonical card state.

Studio features include street assignments, favourites, parameter controls, replay, pause/resume, slow motion, a whole-hand preview, hold-to-compare, search across themes, effects and pages, 2–10 preview players, card backs/faces, table and board colors, bounded raster uploads, theme create/rename/duplicate/delete/switch, portable import/export, and restore defaults. Live card spacing is deliberately preserved; spacing customization is preview-only until a safe site-specific strategy is verified.

## Reports

**Report a problem** is on the rail, in Settings, in the simple view's header, in search, and in The Salon's own menu at the table. It asks what happened, says first if something usual is the cause (customization off, a tab that needs a refresh), and adds technical details its author can read in full or leave out: version, theme, settings, browser, screen, graphics, the state of open PokerNow tabs and the extension's own recent errors. **Continue on GitHub** opens this repository's issue form with everything filled in; nothing is sent until its author submits it there. Without a GitHub account, **Copy the report** gives the same text to send any other way.

- The forms are `.github/ISSUE_TEMPLATE/problem.yml` and `idea.yml`. `src/support/report.ts` fills them in by file name and field id, and keeps the address short enough to survive GitHub's sign-in page.
- `src/support/problems.ts` keeps the last 20 faults of the extension's own code for 14 days in `chrome.storage.local`, with links, addresses and email addresses taken out. Errors of the site are never kept.
- Themes someone made are described ("their own, with a puppy"), never named. Player names, cards and game addresses are not collected in the first place.
- If the studio itself breaks, it says so and offers a reload and a report instead of an empty page.

## Storage and permissions

Extension configuration uses `chrome.storage.local`, while uploaded PNG/JPEG/WebP artwork uses IndexedDB. The localhost studio uses localStorage plus its own IndexedDB; it is a separate browser origin and does not share the installed extension's settings. Theme JSON exports include uploaded assets so they travel with the theme.

The only API permission is `storage`. Content scripts match PokerNow game URLs. There are no network hooks, analytics, backend, hidden-card reads, remote scripts, arbitrary imported code, or screenshot permissions. The overlay ignores pointer input and never changes betting or game data. Unknown layouts, missed streets, multiple boards, and ambiguous identities fall back to the original presentation.

Native face mode retains PokerNow's resting artwork. Animation objects use a local equivalent from already visible identities; current site artwork extraction remains unverified. A deck origin is a measured table-relative virtual origin, not observed server dealing timing. Events can start only after cards become observable.

## Validate

```sh
npm run typecheck
npm test
npm run build
npm run test:browser
npm run test:salon
npm run test:extension
npm run test:safety
```

`npm test` plays thousands of random hands by the rules of poker and checks that every action is noticed once and in order, and acted out to the last chip; `test:browser` plays more of them on the page itself.

`test:browser` uses an installed Chrome binary, native DevTools protocol over a debugging pipe, loopback HTTP fixtures, and no automation service. On macOS it finds `/Applications/Google Chrome.app`; elsewhere set `CHROME_PATH` to a Chrome/Chromium executable. Run `build` first. It writes the studio screenshot and verification results to ignored `artifacts/`. These tests prove local behavior, not live PokerNow compatibility or a universal 60 FPS guarantee.

`test:salon` drives the card room frame by frame, the same way: the dealer's hands never go into the deck, nobody's arms go through their own chips in any way they sit or move, folded cards never pass through anybody, plates do not overlap or jump while the view sways, people who are away are not in their chairs, and nobody's head covers the board. Name a check to run it alone (`npm run test:salon -- plates`).

`test:extension` installs the built extension in Playwright's Chromium and opens The Salon on a page served locally at a PokerNow address under a strict content policy: PokerNow's buttons take their own clicks, settings are remembered, a theme switch leaves nothing behind, a report opened from the room's menu is filled in correctly, and nothing is requested from any other site until its button is pressed.

`test:safety` checks on a replica that the extension gets out of the way: scrolling the chat leaves an effect alone, a hand on a button ends it, nothing lies over PokerNow's windows or its name and links, and a page that has changed or keeps failing is left as it was. `test:soak` is for before a release: every theme on five table sizes, every switch between themes, and memory over many hands (`npm run test:soak -- tables`, `switch` or `memory`).

## Release

```sh
node scripts/version.mjs 0.5.1   # manifest, package and app, together
npm run build
npm run package                  # checks dist and writes pokernow-customizer.zip
```

Write what is new in [CHANGELOG](CHANGELOG.md). `package` refuses a build with source maps, code from elsewhere, permissions beyond the ones listed above, versions that differ or a missing licence. Source maps go to the ignored `maps/`; `npm run build -- --debug` keeps them in `dist`.

See [TEST_PLAN](docs/TEST_PLAN.md) for live verification steps, performance profiling, and release gates. Current test evidence is in [VERIFICATION](docs/VERIFICATION.md).

## Architecture and contribution

- [Product specification](docs/PRODUCT_SPEC.md)
- [Eight animation specifications](docs/ANIMATION_SPEC.md)
- [Architecture](docs/ARCHITECTURE.md) and [module contracts](docs/INTERFACES.md)
- [PokerNow research](docs/POKERNOW_INTEGRATION.md)
- [Implementation plan](docs/V1_IMPLEMENTATION_PLAN.md)
- [Compatibility report](docs/COMPATIBILITY_REPORT.md)
- [Roadmap](docs/ROADMAP.md)
- [Contributing](CONTRIBUTING.md)

All rights reserved: see [LICENSE](LICENSE). Themes people make with it are theirs. Versions up to 0.5.0 were MIT licensed. This is an independent project, unaffiliated with PokerNow.
