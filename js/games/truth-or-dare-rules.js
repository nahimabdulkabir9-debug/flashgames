// truth-or-dare-rules.js: the pure logic of Truth or Dare (no Firebase, no screen),
// so it can be tested with `npm test`.

export const POINTS = { truth: 10, dare: 20 };
// Passing costs a little, so "always pick Dare and pass the hard ones" doesn't pay.
export const PASS_PENALTY = 5;

const shuffle = (list, rand = Math.random) => {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
};

/** A new random turn order for one lap, as { 0: uid, 1: uid, ... }. */
export function buildOrder(uids, rand = Math.random) {
  return Object.fromEntries(shuffle(uids, rand).map((uid, i) => [i, uid]));
}

/** 'truth' or 'dare' from a player's move. 'random' (or a missing move) picks one. */
export function resolveKind(move, rand = Math.random) {
  if (move === 'truth' || move === 'dare') return move;
  return rand() < 0.5 ? 'truth' : 'dare';
}

/**
 * A card position from a deck of `size` cards, avoiding the ones in `used`
 * until the whole deck has been played.
 */
export function pickCard(size, used = [], rand = Math.random) {
  const seen = new Set(used.filter((i) => Number.isInteger(i) && i >= 0 && i < size));
  const free = [];
  for (let i = 0; i < size; i += 1) if (!seen.has(i)) free.push(i);
  const pool = free.length ? free : Array.from({ length: size }, (_, i) => i);
  return pool[Math.floor(rand() * pool.length)];
}

/**
 * Who goes next. Players in `order` who have left (not in `present`) are skipped.
 * When a lap ends, a new lap starts with everyone present now (so friends who
 * joined late get a turn). Returns null when all laps are played.
 *   state:   { order: {0: uid, ...}, step, round, total }
 *   present: uids that are still in the room
 */
export function nextTurn({ order = {}, step = -1, round = 0, total = 1 }, present, rand = Math.random) {
  const lap = Object.keys(order).sort((a, b) => a - b).map((k) => order[k]);
  for (let i = step + 1; i < lap.length; i += 1) {
    if (present.includes(lap[i])) return { order, step: i, round, turn: lap[i] };
  }
  if (round + 1 >= total || !present.length) return null;
  const fresh = buildOrder(present, rand);
  // Nobody goes twice in a row across a lap boundary.
  const previous = lap[step];
  if (present.length > 1 && fresh[0] === previous) [fresh[0], fresh[1]] = [fresh[1], fresh[0]];
  return { order: fresh, step: 0, round: round + 1, turn: fresh[0] };
}

/** New scores and counts after a turn ends. result is 'done', 'pass' or 'timeout'.
 * A timeout scores nothing but is not counted as chickening out. */
export function scoreTurn({ scores = {}, counts = {} }, uid, kind, result) {
  const nextScores = { ...scores };
  const mine = { truth: 0, dare: 0, pass: 0, timeout: 0, ...(counts[uid] || {}) };
  nextScores[uid] = nextScores[uid] || 0;
  if (result === 'done') {
    nextScores[uid] += POINTS[kind] || 0;
    mine[kind] += 1;
  } else if (result === 'timeout') {
    mine.timeout += 1;
  } else {
    nextScores[uid] -= PASS_PENALTY;
    mine.pass += 1;
  }
  return { scores: nextScores, counts: { ...counts, [uid]: mine } };
}

/** End-of-game awards as lists of uids, so ties are shared: top score, most dares, most passes. */
export function awards(uids, { scores = {}, counts = {} }) {
  const best = (value) => {
    const top = Math.max(0, ...uids.map(value));
    return top > 0 ? uids.filter((uid) => value(uid) === top) : [];
  };
  return {
    winners: best((uid) => scores[uid] || 0),
    daredevils: best((uid) => counts[uid]?.dare || 0),
    chickens: best((uid) => counts[uid]?.pass || 0),
  };
}
