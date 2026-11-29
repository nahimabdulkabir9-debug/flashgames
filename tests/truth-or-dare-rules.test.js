// Rules tests for Truth or Dare and the shared turn-based game fields
// (turn, order, step, card, kind, counts, moves). Needs the emulator, like rules.test.js:
//   firebase emulators:start --project demo-flashgames
//   npm run test:rules
import test, { before, after, beforeEach } from 'node:test';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { ref, set, update } from 'firebase/database';

const ROOM = 'TRUTH';
const HOST = 'host-uid';
const A = 'player-a';
const B = 'player-b';
const OUTSIDER = 'outsider';
const rules = readFileSync(new URL('../firebase/database.rules.json', import.meta.url), 'utf8');
let env;

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-flashgames',
    database: { rules, host: '127.0.0.1', port: 9000 },
  });
});
after(async () => { await env?.cleanup(); });
beforeEach(async () => { await env.clearDatabase(); });

const dbAs = (uid) => env.authenticatedContext(uid).database();
const game = (sub = '') => `rooms/${ROOM}/game${sub}`;

async function seed(state = {}) {
  await env.withSecurityRulesDisabled(async (context) => {
    const db = context.database();
    const now = Date.now();
    await set(ref(db, `rooms/${ROOM}/meta`), {
      hostUid: HOST, createdAt: now, status: 'playing', public: false, gameId: 'truth-or-dare',
    });
    for (const [i, uid] of [HOST, A, B].entries()) {
      const slot = String(i + 1);
      await set(ref(db, `rooms/${ROOM}/players/${uid}`), {
        name: `Player ${i + 1}`, avatar: 'a1', joinedAt: now + i, slot, ready: false, online: true,
      });
      await set(ref(db, `rooms/${ROOM}/slots/${slot}`), uid);
    }
    await set(ref(db, game()), {
      phase: 'choose', round: 0, total: 2, order: { 0: A, 1: B, 2: HOST }, step: 0, turn: A,
      endsAt: now + 20000, scores: { [HOST]: 0, [A]: 0, [B]: 0 }, ...state,
    });
  });
}

test('the host can start Truth or Dare with the shared turn fields', async () => {
  await seed();
  await assertSucceeds(set(ref(dbAs(HOST), game()), {
    phase: 'choose', round: 0, total: 3, order: { 0: B, 1: A, 2: HOST }, step: 0, turn: B,
    endsAt: Date.now() + 20000, scores: { [HOST]: 0, [A]: 0, [B]: 0 },
  }));
  await assertSucceeds(update(ref(dbAs(HOST), game()), {
    phase: 'task', kind: 'dare', card: 12, moves: null,
  }));
  await assertSucceeds(update(ref(dbAs(HOST), game()), {
    phase: 'over', scores: { [B]: 20 }, counts: { [B]: { truth: 0, dare: 1, pass: 0 } }, gain: { [B]: 20 },
    [`moves/${B}`]: 'done', overAt: Date.now() + 5000,
  }));
});

test('players cannot write host fields', async () => {
  await seed();
  await assertFails(set(ref(dbAs(A), game('/phase')), 'final'));
  await assertFails(set(ref(dbAs(A), game('/turn')), B));
  await assertFails(set(ref(dbAs(A), game('/scores/player-a')), 999));
  await assertFails(set(ref(dbAs(A), game('/counts/player-a/dare')), 5));
});

test('a player writes only their own move', async () => {
  await seed();
  await assertSucceeds(set(ref(dbAs(A), game(`/moves/${A}`)), 'truth'));
  await assertSucceeds(set(ref(dbAs(A), game(`/moves/${A}`)), 'done'));
  await assertFails(set(ref(dbAs(A), game(`/moves/${B}`)), 'pass'));
  await assertFails(set(ref(dbAs(OUTSIDER), game(`/moves/${OUTSIDER}`)), 'truth'));
});

test('moves must be short plain words or numbers', async () => {
  await seed();
  await assertFails(set(ref(dbAs(A), game(`/moves/${A}`)), '<script>'));
  await assertFails(set(ref(dbAs(A), game(`/moves/${A}`)), 'x'.repeat(41)));
  await assertSucceeds(set(ref(dbAs(A), game(`/moves/${A}`)), 3));
});

test('turn and order must name players in the room', async () => {
  await seed();
  await assertFails(set(ref(dbAs(HOST), game('/turn')), OUTSIDER));
  await assertFails(set(ref(dbAs(HOST), game('/order/0')), OUTSIDER));
  await assertFails(set(ref(dbAs(HOST), game('/kind')), 'DARE!'));
  await assertFails(set(ref(dbAs(HOST), game('/card')), -1));
});

test('a kicked player loses their move', async () => {
  await seed();
  await env.withSecurityRulesDisabled(async (context) => {
    await set(ref(context.database(), `rooms/${ROOM}/kicked/${A}`), true);
  });
  await assertFails(set(ref(dbAs(A), game(`/moves/${A}`)), 'pass'));
});
