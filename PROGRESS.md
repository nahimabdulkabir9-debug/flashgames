# FlashGames progress

This file is the hand-over note. Anyone (or any new Claude session) picking up the work should read it first.

## Working rules

- Build one milestone at a time. After each one: commit, then stop and give exact two-tab / two-phone test steps.
- Manual steps (Firebase console, GitHub settings) get exact step-by-step instructions, then wait for the owner.
- Whot and Ayo: list the planned rules and get the owner's confirmation before coding.
- Drawing games are allowed (Pictionary). No song lyrics. No secrets in the repo.
- User text is only ever displayed with `textContent`.

## Milestones

- [x] **(a) Project setup and Firebase connection.** Static page, theme, Firebase SDK from CDN, anonymous sign-in, live connection check, server time, emulator support, setup check screen.
- [x] **(b) Home, rooms and lobby.** Nickname + emoji avatar, nickname filter, create/join with 5-letter code, `?room=` links, copy/WhatsApp/native share, live player list, ready status, kick (kicked players can't rejoin), presence, host promotion after 6 s offline, rejoin after refresh, room rules.
- [x] **(b2) Public rooms.** Private or public choice, public list, Quick play, host can switch type. Needs `publicRooms` rules published.
- [x] **(b3) Private rooms only (2026-11-29).** Removed the public rooms list, Quick play, the Private/Public switch and Play Now matchmaking. Play Now now opens a private room with that game picked; nobody joins unless a player shares the code or link, and games never auto-start (the host taps Start). The `publicRooms` rules stay so old listings can still be cleaned up; hosts delete their room's old listing when they open it.
- [x] **Truth or Dare (2026-11-29).** `js/games/truth-or-dare.js` (+ `-data.js` cards, `-rules.js` logic, tests). Turn-based: pick Truth/Dare/Random (20 s), do it (60 s truth / 90 s dare), tap Done or Pass. Truth 10 pts, Dare 20, Pass −5 (owner's choice), timeout 0. 1–3 laps (max ~30 turns), late joiners get a turn from the next lap, the host can mark a turn done/passed for someone. Added generic turn-based game fields to the rules (see GAMES.md) so future games need no rules change. **Rules must be republished.**
- [x] **(c, first part) Game system + Pictionary.** `js/games/registry.js`, host game picker, `rooms/<CODE>/game` node, Pictionary (hashed secret word, shared canvas, timer, scores). Still to do: how-to-play popup, sound toggle, play again.
- [ ] **(c, rest)** `games/registry.js`, game interface, game picker with categories, host-referee engine, shared timer, scoreboard, winner screen, play again, sound toggle, how-to-play popup.
- [ ] **(d) Game 1: Herd Mentality.** 60+ questions in JSON, answer normalising and fuzzy matching.
- [ ] **(e) Solo mode and bots.**
- [ ] **(f) Security rules and cleanup.** Full rules, room-creation rate limit, inactive room deletion, profanity filter.
  - [x] **(f, integrity pass)** Host-authoritative game writes, per-player subtrees, strict validation, drawer-validated Pictionary guesses and secrets, fair NPAT stop/votes, reconnect handling, room/public-listing cleanup, emulator-verified rules regression tests. Still later: creation rate limit and full TTL cleanup.
- [ ] **(g) PWA and polish.** Manifest, service worker under a subpath, PNG icons.
- [ ] **(h) Deploy to GitHub Pages.** README deploy + redeploy steps, live link.
- [ ] **(i) Remaining games**, 2 or 3 at a time (see list below).

## Game list (in order)

1. Herd Mentality
2. Most Likely To
3. Guess the Emoji (no song lyrics)
4. Imposter
5. Name, Place, Animal, Thing
6. Typing Race
7. Who Said It?
8. Bluff
9. Word Chain
10. Hangman, Would You Rather, Trivia Battle, Speed Math Race, Category Rush
11. Tic-Tac-Toe, Connect 4
12. Whot (confirm rules first)
13. Ludo
14. Ayo (confirm rules first)
15. Word Cookies (solo levels and race mode), Memory Match

## Notes for whoever continues

- Data model: `rooms/<CODE>/meta` (hostUid, createdAt, status, gameId, settings), `rooms/<CODE>/slots/1..16` (claimed slot per player, so the cap is enforced by rules), `rooms/<CODE>/players/<uid>` (includes its slot), `rooms/<CODE>/kicked/<uid>`. Only room members can read a room; only the host can change meta.
- Game state is host-authoritative: the host writes phases/timers/scores; players write only their own answers, votes, checks, guesses and stop requests; the current Pictionary drawer writes strokes/hints, secret words and solved marks. The word lives in `gameSecrets/<CODE>/<round>` so guessers cannot read it during a round.
- Host promotion is client-side: the earliest-joined online human takes over when the host has been offline for 6 s (`HOST_GRACE_MS` in room.js); the rules allow taking over only when the host is offline or gone.
- Firebase project: `flashgames-5b774` (database in europe-west1). Rules must be re-published in the console every time `firebase/database.rules.json` changes.
- Daily visitors are counted at `siteVisits/<YYYY-MM-DD>/<uid>` (UTC). `recordVisit()` in firebase.js writes the current anonymous uid once per loaded day; rules allow writing only your own uid and no app reads. Read counts in Firebase Console → Realtime Database → Data.
- The homepage also shows live counters from `stats.js`: `onlineUsers/<uid>/tabs/<tabId>` (unique connected browsers; removed on disconnect) and `dailyPlayers/<YYYY-MM-DD>/<uid>` (unique players whose game started that UTC day). Both are signed-in readable, own-uid writable only, and contain no personal text. Game cards' Play Now calls `onCreate(profile, { gameId })`, which opens a private room with that game preselected; the host starts it.
- Spot the Liar is live in `js/games/spot-the-liar.js`. The host writes `liarSecrets/<CODE>/<round>` with the word; rules hide it from that round's liar until `phase === 'reveal'`. The host clock moves through setup → clue (20 s each) → discuss (40 s) → vote (20 s) → reveal (15 s guess if caught) → over → next round/final. Up to six rounds. Scoring is pure in `spot-the-liar-rules.js`: liar escapes +200, caught + correct guess +150, caught + wrong guess +100 per correct voter. `minPlayers: 3`, `maxPlayers: 12`; lobby and Play Now respect both.
- Adding a game: see `GAMES.md`.
- Repo: `nahimabdulkabir9-debug/flashgames`, work happens on branch `main`.
- Live site: `https://nahimabdulkabir9-debug.github.io/flashgames/`.
- Firebase SDK version is pinned in `js/firebase.js` (10.12.2). Change all three import URLs together.
- Local emulator: `firebase emulators:start --project demo-flashgames`, then open `http://localhost:8000/?emulator=1`.

## Feedback and admin page

- **Feedback:** the 💬 button in the top bar opens a popup (`js/feedback.js`, styles in `css/feedback.css`). Each message is saved at `feedback/<pushId>` = `{ uid, kind (idea|bug|game|other), message (5–1000 chars), name? (only if the player ticks "show my nickname"), where (home|room), createdAt }`. The same write stamps `feedbackLimits/<uid>`, and the rules refuse a second message from the same player within 60 s. Players can create feedback but never read, edit or delete it.
- **Admin page:** `admin.html` + `js/admin.js`, at `<site>/admin.html`. It shows online now, visitors and players per UTC day for the last 14 days (with the top game), and all feedback (filter by type, delete). Live updates, no Firebase console needed.
- **How it is locked:** the page address is public, but the data is not. Only an account with `admins/<uid> = true` can read `feedback` and `siteVisits` (rules). Nobody can write to `admins` from the app; it can only be set by hand in the Firebase console. The owner signs in with Google in a separate Firebase app instance, so the anonymous player account in the same browser is untouched.
- `js/admin.js` imports the Firebase SDK itself (same version as `js/firebase.js`). When upgrading the SDK, change the URLs in both files.
- Fixed: `recordVisit()` in firebase.js used `set`/`serverTimestamp` without importing them, so daily visits were never saved before this change. Visitor numbers start counting from the day this is deployed.

### One-time setup for the admin page (owner)

1. Firebase console → project flashgames-5b774 → **Authentication** → **Sign-in method** → **Add new provider** → **Google** → switch **Enable** on, pick your support email → **Save**.
2. Still in Authentication → **Settings** → **Authorized domains** → **Add domain** → `nahimabdulkabir9-debug.github.io` → **Add** (skip if it is already listed).
3. **Realtime Database** → **Rules** → paste the whole of `firebase/database.rules.json` → **Publish**.
4. Open `https://nahimabdulkabir9-debug.github.io/flashgames/admin.html`, tap **Sign in with Google**. It will say "Not the owner account" and show your ID. Tap **Copy ID**.
5. Firebase console → **Realtime Database** → **Data**. Hover the top line (the database URL) → **+**. Key: `admins`. Then hover `admins` → **+** → Key: paste your ID, Value: `true` → **Add**. (Value must be the word true without quotes.)
6. Back on the admin page tap **Reload**. You now see the dashboard. To add a second owner later, repeat steps 4 and 5 with their Google account.
