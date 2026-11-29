// =============================================================
// feedback.js — the "💬 Feedback" popup.
//
// Players pick a type, write a message and send it. It is saved at
//   feedback/<id> = { uid, kind, message, name?, where, createdAt }
// Only the site owner can read it (see admin.html and the rules).
//
// To stop spam, every send also writes feedbackLimits/<uid> = now,
// and the rules refuse a second send from the same player within
// one minute.
// =============================================================

import { el, toast, showModal } from './ui.js';
import { load } from './storage.js';

export const FEEDBACK_KINDS = [
  { id: 'idea', label: '💡 Idea' },
  { id: 'bug', label: '🐞 Problem' },
  { id: 'game', label: '🎲 Game request' },
  { id: 'other', label: '💬 Other' },
];
export const FEEDBACK_MIN = 5;
export const FEEDBACK_MAX = 1000;

/** Open the feedback popup. Firebase loads only when someone sends. */
export function openFeedback() {
  let kind = 'idea';
  const kindButtons = FEEDBACK_KINDS.map(({ id, label }) => el('button', {
    class: `chip${id === kind ? ' selected' : ''}`,
    type: 'button',
    'aria-pressed': String(id === kind),
    onclick: () => {
      kind = id;
      kindButtons.forEach((button, i) => {
        const on = FEEDBACK_KINDS[i].id === id;
        button.classList.toggle('selected', on);
        button.setAttribute('aria-pressed', String(on));
      });
    },
  }, label));

  const message = el('textarea', {
    class: 'feedback-text',
    rows: 5,
    maxlength: FEEDBACK_MAX,
    placeholder: 'Tell us what you liked, what broke, or which game to add next…',
    'aria-label': 'Your feedback',
  });
  const counter = el('p', { class: 'muted small' }, `0 / ${FEEDBACK_MAX}`);

  const profileName = String(load('profile', {})?.name || '').slice(0, 16);
  const nameBox = el('input', { type: 'checkbox', checked: Boolean(profileName) });
  const nameRow = profileName
    ? el('label', { class: 'feedback-name' }, nameBox, ` Show my nickname (${profileName})`)
    : null;

  showModal({
    title: 'Send feedback',
    body: [
      el('p', { class: 'muted' }, 'Only the FlashGames team can read this.'),
      el('div', { class: 'chip-row' }, kindButtons),
      message,
      counter,
      nameRow,
    ],
    actions: [
      { label: 'Send', onClick: () => send() },
      { label: 'Cancel', style: 'secondary' },
    ],
  });
  // Keep Send switched off until the message is long enough, because
  // showModal closes on every button press.
  const sendBtn = document.querySelector('.overlay .modal .stack .btn');
  const refresh = () => {
    counter.textContent = `${message.value.length} / ${FEEDBACK_MAX}`;
    if (sendBtn) sendBtn.disabled = message.value.trim().length < FEEDBACK_MIN;
  };
  message.addEventListener('input', refresh);
  refresh();
  setTimeout(() => message.focus(), 0);

  async function send() {
    const text = message.value.trim();
    if (text.length < FEEDBACK_MIN) {
      toast(`Please write at least ${FEEDBACK_MIN} letters.`);
      return;
    }
    try {
      await sendFeedback({
        kind,
        message: text,
        name: nameBox.checked ? profileName : '',
      });
      toast('Thank you! Your feedback was sent 🙏', 3500);
    } catch (err) {
      console.warn('Feedback failed', err);
      const fb = await import('./firebase.js');
      toast(fb.isPermissionDenied(err)
        ? 'You just sent feedback. Please wait a minute and try again.'
        : 'Could not send. Check your internet and try again.', 4000);
    }
  }
}

/** Save one feedback message. Throws if Firebase refuses it. */
export async function sendFeedback({ kind, message, name = '' }) {
  const {
    db, signIn, ref, push, update, serverTimestamp,
  } = await import('./firebase.js');
  const uid = await signIn();
  const id = push(ref(db, 'feedback')).key;
  const where = new URLSearchParams(location.search).has('room') ? 'room' : 'home';
  const entry = {
    uid,
    kind: FEEDBACK_KINDS.some((k) => k.id === kind) ? kind : 'other',
    message: String(message).trim().slice(0, FEEDBACK_MAX),
    where,
    createdAt: serverTimestamp(),
  };
  const cleanName = String(name || '').trim().slice(0, 16);
  if (cleanName.length >= 2) entry.name = cleanName;
  // One atomic write: the message and the "last sent" time together.
  await update(ref(db), {
    [`feedback/${id}`]: entry,
    [`feedbackLimits/${uid}`]: serverTimestamp(),
  });
}

// index.html has a 💬 button in the top bar. Wire it here, so app.js
// does not need to know about feedback at all.
document.getElementById('feedback-btn')?.addEventListener('click', openFeedback);
