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

After 0.3.4 they found that some checks were never acted out and that a hand checked down had no
showdown. Both had one cause, which is worth keeping in mind: the first tests ran against a page of
our own that shows every step by itself and always writes "check". The real one does neither.

After 0.3.5 they found the dealer's hands inside the deck, two name plates fighting over one
place, and every fold looking like a push. The deck now lies on the palm of the left hand and
every gesture touches its real surface (`solid` in `people/crowd.ts`); there are two folds and
no more, a flat push and a spinning throw (a push needs a clear way to the discards, so the seats
left of the dealer always throw, and so does yours once there is a board); and `npm run test:salon` measures all of it.

### Following a hand

`stage/follow.ts` works out what happened from the rules, and uses what the page draws only as
evidence. What the live page does, seen in recordings of it:

- The clock is taken away the moment somebody acts. Whoever closes a street stays lit for about
  1.2 seconds; then bets, labels and pot change together.
- A big blind who checks still has "1BB" in front of them and no word is written. The last check of
  a street is not always written either.
- What nobody called goes back in the same change as the bets go in.
- At a showdown the last action, the cards, the winner and the prize can all come in one change, and
  the winner's stack does not grow until the next hand. The pot's plate goes away.
- Facing a bet, Check is there and switched off.

So a turn that ends with nothing paid and nobody folded is a check; a street that ends has been
called by everybody still in; and a pot that is won with two hands left was shown down. A reading
can be missing altogether (a slow computer, a hidden tab): then nothing is made up, and the chips
still end up where they belong.

`tests/poker.ts` is a small rules engine that plays random hands (2 to 10 players, hold'em and Omaha,
blinds, straddles, antes, bomb pots, double boards, side pots, all-ins, ties, rabbit cards, pauses, people
coming, going and buying in) with every one of those habits, and knows what truly happened.
`follow.test.ts` compares each action, `director.test.ts` everything the room acts out, down to the last
chip in each pile, and `hands-harness.ts` the page itself, in Chrome, bare and in our themes.

### At a showdown

A shown hand lies on a mat with its owner's name, clear of the cloth the board lies on, and its cards
do not overlap. PokerNow fades a hole card that the best five do without to 20 %; here, in every theme,
both stay readable. The five that win have a gold edge, on the board and in the hand (`Card.mark`);
the board's other cards are toned down. Your own cards are turned over if you win, if you lose and the page does not
offer to keep them hidden, when everybody is all in, or when you press PokerNow's Show.

### Where plates lie

Each has a home on the table's edge behind its owner's chips. Those whose edge cannot be seen
from your chair are brought in along the line to their seat until they can. Homes are worked
out for the resting view only, and again only when somebody comes or goes, a plate outgrows its
room or the window changes. Room for the cards somebody may show is kept from the start, on the
side towards the middle; PokerNow's badges hang under the plate and count as part of it.

The view is never quite still, so what matters is how plates give way. Until 0.3.5 each looked
for a free place anew every frame, and two neighbours jumped to and fro between two equally good
answers. Now any two keep to how they lie at home (`part` in `hud/spread.ts`): the left one
stays left, the upper one stays above, and the same goes for PokerNow's own controls. There is
one nearest way to satisfy all of that, and it moves no faster than the view does. When you
really turn your head, a plate that would leave the window goes out and comes back in a column
at that side, once its place there is free; it never slides through the others.

### Arms and chips

Chips stand at a player's right hand, and arms have to stay out of them. People push cards and
knock with the other hand (`pushes` and `check` in `people/crowd.ts`), let go of what they push
before their hand reaches the stack, and draw a hand back up high before it goes to rest. The
animation library's `relaxed` pose is not used: it lays an arm where the chips are.

### Who is at the table

`Sitter.away` follows PokerNow's "Away", also when it says "Away (Offline)"; somebody who is only
offline is still dealt in and stays. Nobody leaves a hand they are in: `census` in
`people/crowd.ts` lets them go once their cards, their bet and the pot are settled and the word
has stood for more than a second, and calls them back when it is gone.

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
- What the page does was seen in recordings and in its stylesheet, not in its own code, which cannot be read from here. A habit nobody has recorded yet could still surprise the reader.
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
