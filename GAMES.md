# Adding a game to FlashGames

Truth or Dare (`js/games/truth-or-dare.js`) is the reference example. Copy it when you start a new game.

## The three steps

1. **Make the game file**: `js/games/<your-game>.js`. It exports one object:

   ```js
   export default {
     id: 'your-game',            // short, lowercase, unique
     name: 'Your Game',
     emoji: '🎯',
     blurb: 'One line that sells it.',
     minPlayers: 2,
     maxPlayers: 16,
     // Homepage card:
     category: 'Party',          // makes a filter chip on the homepage
     shortName: 'Your Game',
     players: '2–16',
     time: '5–10 min',
     accent: 'violet',           // violet | coral | amber
     featured: false,            // true = also shown under "Featured games"
     create(container, session) {
       // Draw into `container`. Return:
       return {
         update(room) { /* called on every change; room.game is the game state */ },
         destroy() { /* clear timers */ },
       };
     },
   };
   ```

2. **Register it** in `js/games/registry.js`: one `import` line and add it to the `GAMES` list.
   It then shows on the homepage, in the lobby's "Change game" list, and works with Play Now.

3. **Cards or questions** go in their own data file (like `truth-or-dare-data.js`), and pure logic
   (scoring, whose turn) in a `-rules.js` file with a test in `tests/` (`npm test`).

## Saving game state (no rules change needed for turn-based games)

The host's phone runs the game: it writes the state to `rooms/<CODE>/game`, and players only
write their own moves. These fields are already allowed by `firebase/database.rules.json`, so most
new games need **no rules change** and nothing to republish in the Firebase console:

| Field | Who writes | What |
| --- | --- | --- |
| `phase` | host | any lowercase word, e.g. `choose`, `play`, `over`, `final` |
| `round`, `total`, `step` | host | numbers |
| `turn` | host | uid of the player whose turn it is |
| `order/<n>` | host | turn order, uids |
| `kind` | host | a lowercase word (e.g. `truth`) |
| `card` | host | a card number (position in your data file) |
| `endsAt`, `overAt` | host | timer end times (`serverNow()` based) |
| `scores/<uid>`, `gain/<uid>` | host | numbers |
| `counts/<uid>/<word>` | host | numbers, e.g. dares done |
| `moves/<uid>` | that player only | a short word (letters, digits, `-`, `_`, max 40) or a number |

Typed text (answers, guesses) and secret words need their own rules: see how NPAT (`answers`) and
Spot the Liar (`liarSecrets`) do it, then republish the rules in the Firebase console.

## Rules of thumb

- Only the host advances the game. Players write `moves/<their uid>`; the host checks the move is
  allowed (right player, right phase) before acting on it.
- Show user text with `el()` / `textContent` only, never `innerHTML`.
- Handle players leaving mid-game (skip them) and the host refreshing (state lives in the database).
- Rooms are private: games never start by themselves; the host taps Start.
