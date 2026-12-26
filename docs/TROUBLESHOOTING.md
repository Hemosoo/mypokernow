# If nothing changes on PokerNow

Still stuck after this page? **Report a problem** in the studio writes the details for you.

## The usual three

1. **Refresh the PokerNow tab.** A game that was open before the extension was added or updated needs it once.
2. **Look at the extension's icon.** If it says *off*, press <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>P</kbd> on the game, or switch **PokerNow** on in the studio.
3. **Settings → Check PokerNow connection** in the studio says what it found on the page.

Open the studio from the extension's icon. A page opened with `npm run dev` is only a preview, with settings of its own; it does not change the installed extension. Export and import a theme to move a look between the two.

## What the connection check says

| Result | What to do |
| --- | --- |
| No content script responded | Refresh the game. Check that it is a PokerNow game page and that Chrome allows the extension on it: right-click the icon, *This can read and change site data*. |
| Disabled | Switch **PokerNow** on in the studio, or press <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>P</kbd>. |
| No supported table element | PokerNow may have changed its page. Please report it: the report carries what is needed to fix it. |
| Table appearance active, board or cards unsupported | The colours apply and effects wait until the cards can be read. Please report it if it stays that way. |
| Connected | All is well. Cards that were on the table when the page opened are not played again; the next ones are. |
| Uploaded image could not load | Everything else carries on with a card back of ours. Choose the picture again in the studio. |
| Saved settings could not be loaded | Use **Restore local defaults** in the studio. Nothing is overwritten until you do. |

The check keeps only a status and the number of tables, seats and cards found: no cards, names or addresses.

## The theme took itself off

It does that when it cannot find the table, or when something keeps going wrong, so that you can play on. Refresh the page to try again. If it happens again, report it and play on PokerNow's own table meanwhile.

## The Salon shows a flat table

The room needs 3D graphics. In Chrome, open **Settings → System**, switch on *Use graphics acceleration when available* and restart Chrome. If the room is slow, choose *Low* under **Graphics** in its menu or on the studio's **Room** page.

## PokerNow asks whether you are human

That question is PokerNow's own. Answer it yourself, and the game carries on. The extension never answers it and never presses anything for you.
