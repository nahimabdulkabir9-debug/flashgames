// =============================================================
// admin.js — the owner-only dashboard (admin.html).
//
// HOW IT IS LOCKED
// The page itself is public, but every number and message on it
// comes from Firebase, and the security rules only let an account
// listed at  admins/<uid> = true  read feedback and visitor counts.
// Nobody can add themselves to /admins: the rules allow no writes
// there, so it can only be set by hand in the Firebase console.
//
// The owner signs in with Google. We use a SEPARATE Firebase app
// instance ("flashgames-admin"), so this sign-in never replaces the
// anonymous player account the games use in the same browser.
// =============================================================

import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import {
  getAuth, GoogleAuthProvider, signInWithPopup, signInAnonymously, signOut,
  onAuthStateChanged, connectAuthEmulator,
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import {
  getDatabase, connectDatabaseEmulator, ref, get, onValue, remove,
  query, orderByKey, startAt, limitToLast,
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js';

import { firebaseConfig, EMULATOR } from './config.js';
import { el, mount, toast, showModal, copyText } from './ui.js';
import { load, save } from './storage.js';
import { FEEDBACK_KINDS } from './feedback.js';

const DAYS = 14;          // rows in the daily table
const FEEDBACK_SHOWN = 300; // newest messages loaded

const app = document.getElementById('app');

// ---------- Theme (same saved choice as the main site) ----------
function applyTheme(theme) { document.documentElement.dataset.theme = theme; }
applyTheme(load('theme') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
document.getElementById('theme-btn')?.addEventListener('click', () => {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  applyTheme(next);
  save('theme', next);
});

// ---------- Firebase (own app instance) ----------
const isLocalhost = ['localhost', '127.0.0.1'].includes(location.hostname);
const usingEmulator = isLocalhost && new URLSearchParams(location.search).get('emulator') === '1';
const config = usingEmulator
  ? { ...firebaseConfig, apiKey: 'demo-key', projectId: 'demo-flashgames',
      databaseURL: `http://${EMULATOR.host}:${EMULATOR.databasePort}?ns=demo-flashgames` }
  : firebaseConfig;
const fbApp = initializeApp(config, 'flashgames-admin');
const auth = getAuth(fbApp);
const db = getDatabase(fbApp);
if (usingEmulator) {
  connectAuthEmulator(auth, `http://${EMULATOR.host}:${EMULATOR.authPort}`, { disableWarnings: true });
  connectDatabaseEmulator(db, EMULATOR.host, EMULATOR.databasePort);
}

let serverOffset = 0;
onValue(ref(db, '.info/serverTimeOffset'), (snap) => { serverOffset = Number(snap.val()) || 0; });
const serverNow = () => Date.now() + serverOffset;

/** The last `n` UTC days, newest first, as 'YYYY-MM-DD'. */
function lastDays(n) {
  const out = [];
  const today = new Date(serverNow());
  for (let i = 0; i < n; i += 1) {
    const d = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - i));
    out.push(d.toISOString().slice(0, 10));
  }
  return out;
}

let stops = [];
function stopAll() { stops.forEach((stop) => stop()); stops = []; }

// ---------- Screens ----------
function showSignIn(message) {
  stopAll();
  mount(app, el('section', { class: 'card stack' },
    el('h1', {}, 'Owner sign-in'),
    el('p', { class: 'muted' }, 'This page shows player feedback and daily numbers. Only the site owner’s account can see them.'),
    message ? el('p', { class: 'muted' }, message) : null,
    el('button', { class: 'btn', type: 'button', onclick: googleSignIn }, 'Sign in with Google'),
    usingEmulator
      ? el('button', { class: 'btn secondary', type: 'button', onclick: () => signInAnonymously(auth) }, 'Test sign-in (emulator only)')
      : null));
}

async function googleSignIn() {
  try {
    await signInWithPopup(auth, new GoogleAuthProvider());
  } catch (err) {
    console.warn(err);
    const code = String(err?.code || '');
    if (code.includes('popup-closed') || code.includes('cancelled-popup')) return;
    if (code.includes('unauthorized-domain')) {
      showSignIn('Firebase does not allow sign-in from this website yet. Add this domain under Authentication → Settings → Authorized domains.');
    } else if (code.includes('operation-not-allowed')) {
      showSignIn('Google sign-in is switched off. Turn it on under Authentication → Sign-in method → Google.');
    } else if (code.includes('popup-blocked')) {
      showSignIn('Your browser blocked the sign-in window. Allow pop-ups for this site and try again.');
    } else {
      showSignIn('Sign-in did not work. Please try again.');
    }
  }
}

function showNotOwner(user) {
  stopAll();
  const uidBox = el('p', { class: 'admin-uid' }, user.uid);
  mount(app, el('section', { class: 'card stack' },
    el('h1', {}, 'Not the owner account'),
    el('p', {}, `You are signed in as ${user.email || 'this account'}, but it is not on the owner list.`),
    el('p', { class: 'muted' }, 'If this is your account, copy the ID below and add it in the Firebase console (PROGRESS.md, "Admin page", step 4). Then reload this page.'),
    uidBox,
    el('div', { class: 'admin-row' },
      el('button', { class: 'btn', type: 'button', onclick: async () => toast(await copyText(user.uid) ? 'ID copied' : 'Could not copy') }, 'Copy ID'),
      el('button', { class: 'btn secondary', type: 'button', onclick: () => location.reload() }, 'Reload'),
      el('button', { class: 'btn secondary', type: 'button', onclick: () => signOut(auth) }, 'Sign out'))));
}

async function gameNames() {
  try {
    const { GAMES } = await import('./games/registry.js');
    return Object.fromEntries(GAMES.map((g) => [g.id, g.shortName || g.name]));
  } catch {
    return {};
  }
}

function tile(label) {
  const num = el('span', { class: 'num' }, '…');
  return { node: el('div', { class: 'admin-tile' }, num, el('span', { class: 'label' }, label)), set: (v) => { num.textContent = String(v); } };
}

function formatTime(ms) {
  if (typeof ms !== 'number') return '';
  return new Date(ms).toLocaleString(undefined, {
    day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
  });
}

async function showDashboard(user) {
  stopAll();
  const names = await gameNames();
  const kindLabel = Object.fromEntries(FEEDBACK_KINDS.map((k) => [k.id, k.label]));

  const tOnline = tile('online now');
  const tVisitors = tile('visitors today');
  const tPlayers = tile('players today');
  const tWeek = tile('visitors, last 7 days');
  const tFeedback = tile('feedback messages');

  const tbody = el('tbody');
  const feedbackList = el('div', { class: 'fb-list' }, el('p', { class: 'muted' }, 'Loading…'));
  let filter = 'all';
  let feedbackRows = [];
  const filterButtons = [{ id: 'all', label: 'All' }, ...FEEDBACK_KINDS].map(({ id, label }) => el('button', {
    class: `chip${id === filter ? ' selected' : ''}`,
    type: 'button',
    onclick: () => {
      filter = id;
      filterButtons.forEach((b) => b.classList.toggle('selected', b.dataset.kind === id));
      drawFeedback();
    },
    'data-kind': id,
  }, label));

  mount(app,
    el('div', { class: 'admin-tiles' }, tOnline.node, tVisitors.node, tPlayers.node, tWeek.node, tFeedback.node),
    el('section', { class: 'card' },
      el('h2', {}, `Last ${DAYS} days`, el('span', { class: 'muted small' }, 'UTC days')),
      el('p', { class: 'muted small' }, 'Visitors: different browsers that opened the site. Players: different people who started a game. Top game: the game most players played last that day.'),
      el('div', { class: 'admin-table-wrap' },
        el('table', { class: 'admin-table' },
          el('thead', {}, el('tr', {},
            el('th', {}, 'Day'), el('th', { class: 'n' }, 'Visitors'), el('th', { class: 'n' }, 'Players'), el('th', {}, 'Top game'))),
          tbody))),
    el('section', { class: 'card' },
      el('h2', {}, 'Feedback'),
      el('div', { class: 'admin-filters' }, filterButtons),
      feedbackList),
    el('div', { class: 'admin-row' },
      el('span', { class: 'muted small' }, `Signed in as ${user.email || user.uid}`),
      el('button', { class: 'btn secondary', type: 'button', onclick: () => signOut(auth) }, 'Sign out')));

  // --- Online now (live) ---
  stops.push(onValue(ref(db, 'onlineUsers'), (snap) => {
    const users = snap.val() || {};
    tOnline.set(Object.values(users).filter((u) => u && u.tabs && Object.keys(u.tabs).length).length);
  }, (err) => console.warn('online', err)));

  // --- Daily numbers (live, last DAYS days only) ---
  const days = lastDays(DAYS);
  const oldest = days[days.length - 1];
  let visits = {};
  let plays = {};
  const drawDays = () => {
    const rows = days.map((day) => {
      const v = Object.keys(visits[day] || {}).length;
      const playersOfDay = plays[day] || {};
      const p = Object.keys(playersOfDay).length;
      const counts = {};
      Object.values(playersOfDay).forEach((row) => {
        const id = row && row.lastGame;
        if (id) counts[id] = (counts[id] || 0) + 1;
      });
      const top = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
      return el('tr', {},
        el('td', {}, day),
        el('td', { class: 'n' }, String(v)),
        el('td', { class: 'n' }, String(p)),
        el('td', {}, top ? `${names[top[0]] || top[0]} (${top[1]})` : '–'));
    });
    tbody.replaceChildren(...rows);
    tVisitors.set(Object.keys(visits[days[0]] || {}).length);
    tPlayers.set(Object.keys(plays[days[0]] || {}).length);
    tWeek.set(days.slice(0, 7).reduce((sum, d) => sum + Object.keys(visits[d] || {}).length, 0));
  };
  stops.push(onValue(query(ref(db, 'siteVisits'), orderByKey(), startAt(oldest)), (snap) => {
    visits = snap.val() || {};
    drawDays();
  }, (err) => console.warn('visits', err)));
  stops.push(onValue(query(ref(db, 'dailyPlayers'), orderByKey(), startAt(oldest)), (snap) => {
    plays = snap.val() || {};
    drawDays();
  }, (err) => console.warn('players', err)));

  // --- Feedback (live, newest first) ---
  function drawFeedback() {
    const shown = feedbackRows.filter((row) => filter === 'all' || row.kind === filter);
    if (!shown.length) {
      feedbackList.replaceChildren(el('p', { class: 'muted' }, feedbackRows.length ? 'Nothing of this type yet.' : 'No feedback yet.'));
      return;
    }
    feedbackList.replaceChildren(...shown.map((row) => el('article', { class: 'fb-item' },
      el('div', { class: 'fb-meta' },
        el('span', { class: 'fb-kind' }, kindLabel[row.kind] || row.kind || 'Other'),
        el('span', {}, formatTime(row.createdAt)),
        row.name ? el('span', {}, `from ${row.name}`) : el('span', {}, 'anonymous'),
        row.where === 'room' ? el('span', {}, 'sent from a room') : null,
        el('button', {
          class: 'btn secondary',
          type: 'button',
          onclick: () => showModal({
            title: 'Delete this feedback?',
            body: [el('p', { class: 'muted' }, 'It will be removed for good.')],
            actions: [
              { label: 'Delete', style: 'danger', onClick: () => remove(ref(db, `feedback/${row.id}`)).catch(() => toast('Could not delete')) },
              { label: 'Cancel', style: 'secondary' },
            ],
          }),
        }, 'Delete')),
      el('p', { class: 'fb-msg' }, row.message || ''))));
  }
  stops.push(onValue(query(ref(db, 'feedback'), orderByKey(), limitToLast(FEEDBACK_SHOWN)), (snap) => {
    const rows = [];
    snap.forEach((child) => { rows.push({ id: child.key, ...child.val() }); });
    feedbackRows = rows.reverse(); // push ids sort by time, so reverse = newest first
    tFeedback.set(feedbackRows.length >= FEEDBACK_SHOWN ? `${FEEDBACK_SHOWN}+` : feedbackRows.length);
    drawFeedback();
  }, (err) => {
    console.warn('feedback', err);
    feedbackList.replaceChildren(el('p', { class: 'muted' }, 'Could not load feedback. Are the latest rules published?'));
  }));
}

// ---------- Start ----------
onAuthStateChanged(auth, async (user) => {
  if (!user) { showSignIn(); return; }
  mount(app, el('p', { class: 'muted center' }, 'Checking your account…'));
  try {
    const owner = await get(ref(db, `admins/${user.uid}`));
    if (owner.val() === true) showDashboard(user);
    else showNotOwner(user);
  } catch (err) {
    console.warn(err);
    // The admins rule lets you read only your own entry. A refusal here
    // usually means the new rules have not been published yet.
    showNotOwner(user);
  }
});
