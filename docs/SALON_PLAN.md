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
 ├─ hud/       plates that follow the seats, control dock (PokerNow's own elements)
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

## Phases and what "done" means

1. **Environment and camera.** Room, table, light, atmosphere, seated head, quality tiers.
2. **Live game.** Seats, cards, chips, bets, pot, plates, controls; clean switch in and out; reconnect, spectator, 2–10 players.
3. **Your hands.** Reach, lift and peel your cards; fold, check and bet gestures.
4. **Dealer.** Shuffle, pitch, burn, board, collect, push the pot.
5. **Players.** Performances, gaze, chips and folds, arriving and leaving.
6. **Polish.** Spatial audio, performance, edge cases, live-table testing.

The theme stays marked as a preview until a real PokerNow table has been played on it.

## Known risks

- **Live PokerNow has never been available to this repository's tests.** Everything is
  checked against the replica, whose markup mirrors the site. Real-table testing needs a person.
- **No GPU here.** Frame rate is budgeted (draw calls, triangles, texture memory) and the
  governor adapts, but real numbers need a real graphics card.
- **Shared rig.** The avatars share one skeleton, which is what makes shared motion possible.
  Hands need inverse kinematics to land on chips and cards at any seat.
