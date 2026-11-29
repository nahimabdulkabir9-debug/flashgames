// truth-or-dare.js: Truth or Dare. Players take turns. On your turn you pick Truth, Dare or
// Random, everyone sees the card, you answer out loud or do the dare, then tap Done or Pass.
// Truth done = 10 points, Dare done = 20, Pass = -5, running out of time = 0. Works in the same room or on a video call.
//
// Who writes what (see firebase/database.rules.json, rooms/$code/game):
//   host:              phase, round (lap), total (laps), order, step, turn, kind, card,
//                      endsAt, overAt, scores, counts, gain
//   each player:       moves/<own uid>  ('truth' | 'dare' | 'random' | 'done' | 'pass')
// The host only accepts the move of the player whose turn it is.
import { db, ref, set, update, serverNow, isPermissionDenied } from '../firebase.js';
import { el, mount, toast } from '../ui.js';
import { avatarEl } from '../avatars.js';
import { DECKS } from './truth-or-dare-data.js';
import {
  POINTS, PASS_PENALTY, buildOrder, resolveKind, pickCard, nextTurn, scoreTurn, awards,
} from './truth-or-dare-rules.js';

const CHOOSE_MS = 20000;
const TASK_MS = { truth: 60000, dare: 90000 };
const OVER_MS = 5000;
const MAX_TURNS = 30; // keeps a game around 15-25 minutes

// More players means fewer laps, so a big group still finishes in time.
const plural = (n = 0, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const lapsFor = (count) => Math.max(1, Math.min(3, Math.floor(MAX_TURNS / Math.max(1, count))));

export default {
  id: 'truth-or-dare',
  name: 'Truth or Dare',
  emoji: '🔥',
  blurb: 'Answer honestly or take the dare. Chickens score nothing!',
  minPlayers: 2,
  maxPlayers: 16,
  // Homepage card details (see registry.js).
  category: 'Party',
  shortName: 'Truth or Dare',
  players: '2–16',
  time: '10–25 min',
  accent: 'coral',
  featured: true,

  create(container, session) {
    const gref = (sub = '') => ref(db, `rooms/${session.code}/game${sub}`);
    let g = null; let panelKey = ''; let acting = false; let actKey = '';
    const used = { truth: [], dare: [] }; // cards this host already dealt

    const nameOf = (uid) => session.room.players[uid]?.name || 'Player';
    const avatarOf = (uid) => session.room.players[uid]?.avatar || '🙂';
    const present = () => session.playerList().filter((p) => !p.isBot).map((p) => p.uid);
    const myTurn = () => g?.turn === session.uid;
    const cardText = () => DECKS[g?.kind]?.[g?.card] || '';

    function write(promise, label) {
      Promise.resolve(promise).catch((err) => {
        console.warn(label, err);
        toast(isPermissionDenied(err) ? 'The game changed. Refresh the page.' : 'Could not save. Check your connection.');
      });
      return promise;
    }

    const head = el('section', { class: 'card center' });
    const panel = el('section', { class: 'card stack' });
    const board = el('section', { class: 'card' });
    const timer = el('span', { class: 'tod-timer' });
    const endBtn = el('button', {
      class: 'btn secondary', type: 'button', hidden: true,
      onclick: () => { if (confirm('End the game for everyone?')) session.endGame().catch(() => toast('Could not end the game. Try again.')); },
    }, 'End game');
    mount(container, head, panel, board, endBtn);

    const move = (value, uid = session.uid) => write(set(gref(`/moves/${uid}`), value), 'Could not save your move');

    // ----- Host referee -----
    const act = (fn) => {
      if (acting) return;
      acting = true;
      Promise.resolve().then(fn).catch((err) => {
        console.warn('Host action failed', err);
        acting = false;
      });
    };

    function freshGame() {
      const uids = present();
      const order = buildOrder(uids);
      const first = nextTurn({ order, step: -1, round: 0, total: lapsFor(uids.length) }, uids);
      return set(gref(), {
        phase: 'choose', round: 0, total: lapsFor(uids.length), order, step: first.step, turn: first.turn,
        endsAt: serverNow() + CHOOSE_MS, scores: Object.fromEntries(uids.map((uid) => [uid, 0])),
      });
    }

    function goNext() {
      const next = nextTurn(g, present());
      if (!next) return update(gref(), { phase: 'final', moves: null, endsAt: null, overAt: null });
      return update(gref(), {
        phase: 'choose', step: next.step, round: next.round, turn: next.turn,
        ...(next.order !== g.order ? { order: next.order } : {}),
        kind: null, card: null, gain: null, moves: null, overAt: null,
        endsAt: serverNow() + CHOOSE_MS,
      });
    }

    function dealCard(choice) {
      const kind = resolveKind(choice);
      const card = pickCard(DECKS[kind].length, used[kind]);
      used[kind].push(card);
      return update(gref(), {
        phase: 'task', kind, card, moves: null, endsAt: serverNow() + TASK_MS[kind],
      });
    }

    function finishTurn(result) {
      const scored = scoreTurn(g, g.turn, g.kind, result);
      return update(gref(), {
        phase: 'over', scores: scored.scores, counts: scored.counts,
        gain: { [g.turn]: scored.scores[g.turn] - (g.scores?.[g.turn] || 0) },
        [`moves/${g.turn}`]: result,
        endsAt: null, overAt: serverNow() + OVER_MS,
      });
    }

    function tick() {
      if (!g || !session.isHost) return;
      const now = serverNow();
      const turnPlayer = session.room.players[g.turn];
      const theirMove = g.moves?.[g.turn];
      if (g.phase === 'choose') {
        if (!turnPlayer) act(goNext); // they left the room: skip them
        else if (['truth', 'dare', 'random'].includes(theirMove)) act(() => dealCard(theirMove));
        else if (now >= g.endsAt) {
          // Offline when time ran out: skip without penalty. Online: pick for them.
          act(turnPlayer.online === false ? goNext : () => dealCard('random'));
        }
      } else if (g.phase === 'task') {
        if (!turnPlayer) act(goNext);
        else if (theirMove === 'done' || theirMove === 'pass') act(() => finishTurn(theirMove));
        else if (now >= g.endsAt) act(() => finishTurn('timeout'));
      } else if (g.phase === 'over' && now >= g.overAt) {
        act(goNext);
      }
    }

    const clock = setInterval(() => {
      const until = g?.phase === 'choose' || g?.phase === 'task' ? g.endsAt : null;
      timer.textContent = until ? `⏱ ${Math.max(0, Math.ceil((until - serverNow()) / 1000))}s` : '';
      tick();
    }, 250);

    // ----- Screens -----
    const bigButton = (label, cls, onclick) => el('button', { class: `btn ${cls}`, type: 'button', onclick }, label);

    function buildChoose() {
      if (myTurn()) {
        const pick = (choice) => () => {
          panel.querySelectorAll('button').forEach((b) => { b.disabled = true; });
          move(choice);
        };
        mount(panel,
          el('h2', { class: 'center' }, 'Your turn! Pick one'),
          el('div', { class: 'tod-choices' },
            bigButton('🤔 Truth', 'tod-truth', pick('truth')),
            bigButton('🔥 Dare', 'tod-dare', pick('dare'))),
          bigButton('🎲 Random', 'secondary', pick('random')),
          el('p', { class: 'muted center' }, `Truth = ${POINTS.truth} points, Dare = ${POINTS.dare}, Pass = −${PASS_PENALTY}. If time runs out, it's random.`));
      } else {
        mount(panel,
          el('div', { class: 'tod-waiting' }, avatarEl(avatarOf(g.turn), 64)),
          el('h2', { class: 'center' }, `${nameOf(g.turn)} is choosing…`),
          el('p', { class: 'muted center' }, 'Truth or Dare? Get ready to watch.'));
      }
    }

    function buildTask() {
      const isDare = g.kind === 'dare';
      const card = el('div', { class: `tod-card ${isDare ? 'dare' : 'truth'}` },
        el('p', { class: 'tod-kind' }, isDare ? '🔥 DARE' : '🤔 TRUTH'),
        el('p', { class: 'tod-text' }, cardText()));
      const parts = [card];
      if (myTurn()) {
        const answer = (value) => () => {
          panel.querySelectorAll('button').forEach((b) => { b.disabled = true; });
          move(value);
        };
        parts.push(
          el('p', { class: 'muted center' }, isDare ? 'Do the dare, then tap Done.' : 'Answer out loud, then tap Done.'),
          bigButton(`✅ Done (+${POINTS[g.kind]})`, '', answer('done')),
          bigButton(`🐔 Pass (−${PASS_PENALTY})`, 'secondary', answer('pass')));
      } else {
        parts.push(el('p', { class: 'muted center' },
          `${nameOf(g.turn)} ${isDare ? 'has to do this dare' : 'has to answer this'}. Make sure they really do it!`));
        // The host can settle a turn for someone whose phone is out of reach.
        if (session.isHost) {
          parts.push(el('div', { class: 'share-row' },
            bigButton('✅ They did it', 'secondary', () => move('done', g.turn)),
            bigButton('🐔 They passed', 'secondary', () => move('pass', g.turn))));
        }
      }
      mount(panel, parts);
    }

    function buildOver() {
      const result = g.moves?.[g.turn];
      const who = nameOf(g.turn);
      const line = result === 'done'
        ? `${who} ${g.kind === 'dare' ? 'did the dare' : 'told the truth'}! +${g.gain?.[g.turn] || 0}`
        : result === 'timeout' ? `⏰ Time's up for ${who}. No points.` : `🐔 ${who} chickened out. −${PASS_PENALTY} points.`;
      mount(panel,
        el('div', { class: 'tod-waiting' }, avatarEl(avatarOf(g.turn), 64)),
        el('h2', { class: 'center' }, line),
        el('p', { class: 'muted center' }, 'Next player coming up…'));
    }

    function buildFinal() {
      const prize = awards(session.playerList().map((p) => p.uid), g);
      const names = (uids) => uids.map(nameOf).join(' & ');
      const row = (emoji, title, uids, detail) => (uids.length ? el('li', { class: 'player' },
        el('span', { class: 'player-avatar', 'aria-hidden': 'true' }, avatarEl(avatarOf(uids[0]), 44)),
        el('span', { class: 'player-name' }, `${emoji} ${title}: ${names(uids)}`),
        el('span', { class: 'player-status ready' }, detail)) : null);
      const title = !prize.winners.length ? 'Game over'
        : prize.winners.length > 1 ? `🤝 It's a tie: ${names(prize.winners)}!` : `🏆 ${nameOf(prize.winners[0])} wins!`;
      mount(panel,
        el('h2', { class: 'center' }, title),
        el('ul', { class: 'player-list' },
          row('🔥', 'Daredevil', prize.daredevils, plural(g.counts?.[prize.daredevils[0]]?.dare, 'dare')),
          row('🐔', 'Biggest chicken', prize.chickens, plural(g.counts?.[prize.chickens[0]]?.pass, 'pass', 'passes'))),
        session.isHost
          ? [
            bigButton('🔁 Play again', '', () => { used.truth = []; used.dare = []; write(freshGame(), 'Could not restart'); }),
            bigButton('Back to lobby', 'secondary', () => session.endGame().catch(() => toast('Could not return to the lobby. Try again.'))),
          ]
          : el('p', { class: 'muted center' }, 'Waiting for the host…'));
    }

    return {
      update(room) {
        g = room.game || null;
        if (!g) {
          if (session.isHost) write(freshGame(), 'Could not start Truth or Dare');
          return;
        }
        // Remember the dealt card, so a refreshed or new host avoids repeats too.
        if (g.kind && Number.isInteger(g.card) && !used[g.kind]?.includes(g.card)) used[g.kind].push(g.card);

        const actionKey = `${g.round}|${g.step}|${g.phase}`;
        if (actKey !== actionKey) { actKey = actionKey; acting = false; }
        // Redraw the panel when the phase changes, or when the result arrives.
        // isHost: a player promoted to host mid-turn gets the host buttons straight away.
        const key = `${actionKey}|${session.isHost}|${g.phase === 'over' ? g.moves?.[g.turn] : ''}`;
        if (key !== panelKey) {
          panelKey = key;
          if (g.phase === 'choose') buildChoose();
          else if (g.phase === 'task') buildTask();
          else if (g.phase === 'over') buildOver();
          else buildFinal();
        }

        const turnLine = g.phase === 'final' ? 'Final scores'
          : myTurn() ? 'Your turn' : `${nameOf(g.turn)}'s turn`;
        mount(head,
          el('p', { class: 'eyebrow' }, '🔥 Truth or Dare'),
          el('h2', {}, `Lap ${Math.min(g.round + 1, g.total)} of ${g.total} `, timer),
          el('p', { class: 'muted' }, turnLine));
        mount(board, el('h2', {}, 'Scores'), el('ul', { class: 'player-list' }, session.playerList()
          .sort((a, b) => (g.scores?.[b.uid] || 0) - (g.scores?.[a.uid] || 0))
          .map((p) => el('li', { class: `player${p.uid === g.turn && g.phase !== 'final' ? ' tod-current' : ''}` },
            el('span', { class: 'player-avatar', 'aria-hidden': 'true' }, avatarEl(p.avatar, 44)),
            el('span', { class: 'player-name' }, p.name),
            el('span', { class: 'player-status ready' }, `${g.scores?.[p.uid] || 0} pts`)))));
        endBtn.hidden = !(session.isHost && g.phase !== 'final');
      },
      destroy() { clearInterval(clock); },
    };
  },
};
