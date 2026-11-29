// registry.js: the list of games. To add a game (full guide in GAMES.md):
//   1. Make js/games/<your-game>.js (copy truth-or-dare.js as a starting point).
//   2. Import it below and add it to the GAMES list. That's it: it appears on
//      the homepage, in the lobby's game picker and works with Play Now.
// A game is { id, name, emoji, blurb, minPlayers, maxPlayers, create(container, session, api) }
// where create() returns { update(room), destroy() }.
//
// Homepage card fields (category, shortName, players, time, accent, featured)
// can live in the game file itself, like truth-or-dare.js does. The DETAILS
// table below holds them for the older games.
import pictionary from './pictionary.js';
import wordCookies from './wordcookies.js';
import npat from './npat.js';
import spotTheLiar from './spot-the-liar.js';
import truthOrDare from './truth-or-dare.js';

const DETAILS = {
  pictionary: {
    category: 'Drawing', shortName: 'Pictionary', players: '2–16', time: '5–15 min',
    accent: 'violet', featured: true,
  },
  'word-cookies': {
    category: 'Word', shortName: 'Word Cookies', players: '1–16', time: '3–8 min',
    accent: 'amber', featured: false,
  },
  npat: {
    category: 'Party', shortName: 'NPAT', players: '1–16', time: '10–20 min',
    accent: 'coral', featured: true,
  },
  'spot-the-liar': {
    category: 'Party', shortName: 'Spot the Liar', players: '3–12', time: '5–15 min',
    accent: 'violet', featured: true,
  },
};

export const GAMES = [truthOrDare, pictionary, wordCookies, npat, spotTheLiar]
  .map((game) => ({ ...game, ...(DETAILS[game.id] || {}) }));

export const CATEGORIES = ['All', ...new Set(GAMES.map((game) => game.category))];
export const getGame = (id) => GAMES.find((g) => g.id === id);
