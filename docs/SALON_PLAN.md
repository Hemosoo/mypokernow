# The Salon: first-person 3D poker

The flagship theme. It replaces the top-down table with a private high-roller room
seen from your own chair: a walnut-panelled salon at night, rain on the windows, a
fire going, a lit bar behind the dealer. PokerNow keeps running underneath and stays
the only source of truth.

## What the codebase already gives us

| Need | Reused as is |
| --- | --- |
| Reading the game | `PokerNowAdapter` → `TableState` (`src/adapter/pokernow`): seats, stacks, bets, pot, board, turn, folds, winners, clock |
| What just happened | `diffTable` (`src/stage/actions.ts`): a pure differ giving bet, check, fold, all-in, collect, award, new hand |
| Lazy 3D | `loadCompanion()` pattern: a separate ES module the content script imports only when a theme asks |
| Themes | Library, migrations, studio, recordings. The Salon is one more theme with a `scene` field |
| Card art | `rendering/cards.ts` draws any face to SVG, so it can be printed on a 3D card |
| Testing | The replica table: PokerNow's markup driven by a scripted hand |

What it cannot reuse: `Stage` and the card coordinator (2D overlays, positioned from
page rectangles). Both stay off while the Salon is showing.

## The rule that shapes everything: PokerNow's own controls stay

The Salon never presses PokerNow's buttons, never synthesises a click or key, and never
sends anything. Fold, Check, Call, Raise, the bet form, Sit, chat, options and every
dialog are **PokerNow's own elements**, restyled and laid over the 3D view. A person's
real click lands on the real control. So:

- every feature PokerNow has keeps working, including ones this theme knows nothing about;
- its keyboard shortcuts keep working;
- an animation can never delay an action, because actions do not pass through us;
- nothing here can get around PokerNow's checks.

The 3D canvas sits *behind* the page's controls. Only the flat table (felt, cards, pot,
seat boxes) is made invisible, and stays laid out so the adapter still reads it.

## Layers

```text
PokerNow DOM ──► PokerNowAdapter ──► TableState ──► Runtime
                                                      │ (theme.scene === 'salon')
                                                      ▼
 dist/salon.js     Salon.table(state)
 ├─ game/      model      TableState → Hand model + ordered events (pure, unit-tested)
 │             seating    PokerNow positions → chairs, always relative to you (pure)
 │             director   events → timed actions; may skip ahead, never blocks (pure clock)
 ├─ engine/    renderer   WebGL2, post chain, quality tiers, frame governor, context loss
 │             head       seated camera: look, limits, lean, breathing, reset
 │             assets     fetch → GPU, shared and disposed as one unit
 ├─ world/     room, table, fire, rain, dust, light rig
 ├─ props/     cards, chips (instanced)
 ├─ people/    avatar rig, performances, IK, gaze; dealer; first-person hands
 ├─ hud/       plates laid on the table's edge (PokerNow's own elements), the countdown read from its bar
 └─ audio/     positional one-shots and room tone
```

`game/` has no Three.js and no DOM, so the rules about what happens when are tested
without a GPU. Everything downstream can be rebuilt from the model at any moment:
**snap-to-state**. A reconnect, a mid-hand join, a tab coming back, or simply falling
too far behind all do the same thing: drop the queue and lay the table out as it is now.

## Keeping up

The director holds a queue of beats, each with a natural length. Its clock speeds up as
the queue grows (1× to 4×) and past a limit it snaps. The board card PokerNow has shown
is always on the felt within a bounded time, and your cards and controls are never queued.

## Assets and licences

| Asset | Source | Licence |
| --- | --- | --- |
| Players, dealer, seated and walking motion capture | Microsoft Rocketbox | MIT |
| Furniture, props, wood, leather and fabric scans | Poly Haven | CC0 |
| Room, table, lamp, bar, fireplace, chips, cards | Modelled for this project (`art/salon`) | this repo |
| Lightmaps | Path-traced from that scene in Blender Cycles | this repo |

The room's light is **baked**: Cycles traces every bounce offline and the result ships as
lightmaps, so walls, floor and furniture cost almost nothing at run time. The lamp over
the table is real-time with shadows, because everything that moves is under it.

Scripts live in `art/salon`, so every shipped file can be regenerated.

## Phases and where they stand

| Phase | State | Checked by |
| --- | --- | --- |
| 1. Environment and camera | Done | Frames filmed on the replica from every direction, 760×900 to 1600×900 |
| 2. Live game | Done on the replica | `tests/salon.test.ts` (seating, events, order of a hand, spectators, labels); filmed with 2, 6, 8 and 10 players, a spectator, players joining and leaving, the bet form open |
| 3. Your hands | Done | The lift filmed frame by frame, two and four cards, resting, betting, folding |
| 4. Dealer | Done | Shuffle, deal, burn, board, sweep, award and split pots filmed |
| 5. Players | Done | Nine people and a dealer; bets, checks, folds, arrivals, departures, gaze |
| 6. Polish | Sound, settings, quality tiers and clean-up done | `npm run test:extension`; 0.4 ms of script per frame with ten players; memory level over repeated switches |

Its owner has since played it on real tables. What they reported is fixed and covered by tests
or measurements: double boards were not drawn, hands dipped into the table, the dealer's hands
jumped between two shuffles, and cards turned over before the dealer's hand reached them.

After version 0.3.3 they asked for more, and it is in: the board drawn at the window's own
resolution over a room that may be drawn at less (`focus` in `engine/post.ts`); bets gathered,
pots pushed and the board taken in under hands that have hold of them (`game/slide.ts`); folds
that are picked up and thrown, or pushed where the way is clear (`game/folds.ts`); the turn and
river burned, brought and turned in one movement (`SNAP`); hands turned over by their owners
before anything says what they are; plates that lie on the table (`hud/settle.ts`); and the
arrow and seconds on the cloth (`props/pointer.ts`, `hud/clock.ts`).

### Where plates lie

Each has a home on the table's edge behind its owner's chips. Those whose edge cannot be seen
from your chair are brought in along the line to their seat until they can. Homes are worked
out for the resting view only, and again only when somebody comes or goes or the window
changes, so looking around moves them with the table and never past one another. Room for the
cards somebody may show is kept from the start, on the side towards the middle.

### What may be read, and when

PokerNow writes a shown hand, what it makes and the chances all at once; the room reads the
page up to 45 ms later and then takes two seconds to act it out. So every frame, before
anything is painted, the plates compare what lies face up on the page with what the room has
read (`unread` in `hud/plates.ts`), and nothing is written on a plate until its cards have been
turned over on the table. If the room should ever fail to read something, the page is taken at
its word after 0.9 seconds: information is late at most, never lost.

### How hands are checked

A scripted hand is stepped at 60 frames a second and every wrist and fingertip is recorded.
Three things are read from it, for every person at tables of 6 and 10: how deep anything goes
into the table (under 1 cm), how far each wrist is from where its gesture wants it (under 4 cm
at the furthest card on the board, usually nothing), and any sudden change of speed.

People reach by leaning from the hips, turning the reaching shoulder forward, and only then
letting the arm give a little. The lean starts a moment ahead of the hand (`Grip.soon`), and
cards moved by a hand share its timing (`STREET` and `SNAP` in `game/seating.ts`, `game/slide.ts`, `game/folds.ts`,
`game/riffle.ts`), so the two cannot drift apart. A wrist is held to what one can do
(`WRIST` in `people/body.ts`), and the arm makes up the rest.

## Not done, or not known

- **Measured frame rates on real graphics cards are still missing.** The balance of the sounds and
  PokerNow markup the replica does not know are unproven too.
- **The second board's markup is inferred** from PokerNow's stylesheet, not copied from a live double-board hand.
- **The countdown's seconds are worked out**, not read: PokerNow's bar has no figure. How often a live bar moves is not known here;
  bars that move ten times a second and once a second are both tested.
- PokerNow's full list of keyboard shortcuts could not be confirmed, so the Salon uses none of the letters:
  only the key left of 1, Home and Escape, and it never stops a key from reaching PokerNow.
- A side pot is not kept apart from the main pot while the hand is played, because PokerNow shows one total. It is divided when the winners are named.
- The deck is always the Salon's own; a theme's card and felt choices do not carry in.
- Two people pushing past one another on the way to their chairs can walk through each other.

## Known risks

- **Live PokerNow is not available to this repository's tests.** Everything automated is
  checked against the replica, whose markup mirrors the site. Real-table testing needs a person.
- **No GPU here.** Frame rate is budgeted (draw calls, triangles, texture memory) and the
  governor adapts, but real numbers need a real graphics card.
- **Shared rig.** The avatars share one skeleton, which is what makes shared motion possible.
  Hands need inverse kinematics to land on chips and cards at any seat.
