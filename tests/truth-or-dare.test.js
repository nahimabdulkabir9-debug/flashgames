import test from 'node:test';
import assert from 'node:assert/strict';
import {
  POINTS, PASS_PENALTY, buildOrder, resolveKind, pickCard, nextTurn, scoreTurn, awards,
} from '../js/games/truth-or-dare-rules.js';
import { TRUTHS, DARES } from '../js/games/truth-or-dare-data.js';

test('every card is a non-empty sentence and there are no duplicates', () => {
  for (const deck of [TRUTHS, DARES]) {
    assert.ok(deck.length >= 30);
    assert.equal(new Set(deck).size, deck.length);
    deck.forEach((card) => assert.ok(card.length > 10 && card.length < 200, card));
  }
});

test('buildOrder includes every player once', () => {
  const order = buildOrder(['a', 'b', 'c']);
  assert.deepEqual(Object.values(order).sort(), ['a', 'b', 'c']);
  assert.deepEqual(Object.keys(order), ['0', '1', '2']);
});

test('resolveKind keeps a real choice and randomises the rest', () => {
  assert.equal(resolveKind('truth'), 'truth');
  assert.equal(resolveKind('dare'), 'dare');
  assert.equal(resolveKind('random', () => 0.1), 'truth');
  assert.equal(resolveKind(undefined, () => 0.9), 'dare');
});

test('pickCard avoids used cards until the deck runs out', () => {
  assert.equal(pickCard(3, [0, 1], () => 0.99), 2);
  const again = pickCard(3, [0, 1, 2], () => 0);
  assert.ok(again >= 0 && again < 3);
});

test('nextTurn walks the lap and skips players who left', () => {
  const state = { order: { 0: 'a', 1: 'b', 2: 'c' }, step: 0, round: 0, total: 2 };
  assert.equal(nextTurn(state, ['a', 'b', 'c']).turn, 'b');
  assert.equal(nextTurn(state, ['a', 'c']).turn, 'c');
});

test('nextTurn starts a new lap with everyone present, then ends', () => {
  const end = { order: { 0: 'a', 1: 'b' }, step: 1, round: 0, total: 2 };
  const lap = nextTurn(end, ['a', 'b', 'late']);
  assert.equal(lap.round, 1);
  assert.equal(lap.step, 0);
  assert.deepEqual(Object.values(lap.order).sort(), ['a', 'b', 'late']);
  assert.equal(nextTurn({ ...end, round: 1 }, ['a', 'b']), null);
});

test('nextTurn works with the array form Firebase returns', () => {
  assert.equal(nextTurn({ order: ['a', 'b'], step: 0, round: 0, total: 1 }, ['a', 'b']).turn, 'b');
});

test('scoring: dare beats truth, pass costs a little', () => {
  let s = scoreTurn({}, 'a', 'dare', 'done');
  s = scoreTurn(s, 'b', 'truth', 'done');
  s = scoreTurn(s, 'c', 'dare', 'pass');
  assert.equal(s.scores.a, POINTS.dare);
  assert.equal(s.scores.b, POINTS.truth);
  assert.equal(s.scores.c, -PASS_PENALTY);
  assert.equal(s.counts.c.pass, 1);
  const prize = awards(['a', 'b', 'c'], s);
  assert.deepEqual(prize, { winners: ['a'], daredevils: ['a'], chickens: ['c'] });
});

test('ties are shared and timeouts are not chickening out', () => {
  let s = scoreTurn({}, 'a', 'dare', 'done');
  s = scoreTurn(s, 'b', 'dare', 'done');
  s = scoreTurn(s, 'c', 'truth', 'timeout');
  const prize = awards(['a', 'b', 'c'], s);
  assert.deepEqual(prize.winners, ['a', 'b']);
  assert.deepEqual(prize.chickens, []);
  assert.equal(s.counts.c.timeout, 1);
  assert.equal(s.scores.c, 0);
});

test('nobody goes twice in a row across laps', () => {
  for (let i = 0; i < 50; i += 1) {
    const next = nextTurn({ order: { 0: 'a', 1: 'b' }, step: 1, round: 0, total: 2 }, ['a', 'b']);
    assert.notEqual(next.turn, 'b');
  }
});
