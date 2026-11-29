// Standalone "gift details" page (gift.html?id=<giftId>). The game's "Open link" buttons point here
// instead of the store sites, so he can read about a gift without ever seeing a price.
// Only gifts already collected in this browser's save are shown, so the page can't spoil unfound ones.
import './giftPage.css';
import gifts from './data/gifts.json';
import details from './data/giftDetails.json';
import config from './data/config.json';
import { SAVE_KEY } from './config/constants.js';

// Same photo files the cards use (not imported from ui/giftPhotos.js, which would pull Phaser into this page).
const photos = import.meta.glob('./assets/gifts/*.{png,jpg,jpeg,webp}', { eager: true, query: '?url', import: 'default' });
const giftPhotoUrl = (g) => (g && g.image && photos[`./assets/gifts/${g.image}`]) || null;

const root = document.getElementById('page');
const id = new URLSearchParams(location.search).get('id');
const gift = gifts.find((g) => g.id === id);

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
};

/** Gift ids collected in this browser, or null when the save can't be read (then nothing is hidden). */
function collectedIds() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return new Set();
    const save = JSON.parse(raw);
    return new Set(Array.isArray(save.collected) ? save.collected : []);
  } catch { return null; }
}

function message(title, body) {
  document.title = title;
  const box = el('section', 'card card--empty');
  box.append(el('h1', 'empty-title', title), el('p', 'empty-body', body));
  root.replaceChildren(box);
}

function render() {
  if (!gift) return message('Gift not found', 'This link does not point at a gift. Head back to the game and open one from a card.');
  const owned = collectedIds();
  if (owned && !owned.has(gift.id)) return message('Not found yet!', 'You haven\'t caught this gift yet. Keep exploring the world to find it.');

  const d = details[gift.id] || {};
  const type = config.types[gift.type] || config.types.Normal;
  const rarity = config.rarities[gift.rarity] || config.rarities.Common;
  document.title = gift.name;
  document.documentElement.style.setProperty('--type', type.color);
  document.documentElement.style.setProperty('--type-dark', type.dark);
  document.documentElement.style.setProperty('--rarity', rarity.border);

  const card = el('article', 'card');

  const media = el('div', 'media');
  const src = giftPhotoUrl(gift);
  if (src) {
    const img = el('img', 'photo');
    img.src = src; img.alt = gift.item || gift.name;
    media.append(img);
  } else media.append(el('div', 'photo photo--none', 'No photo'));
  card.append(media);

  const body = el('div', 'body');
  const chips = el('div', 'chips');
  chips.append(el('span', 'chip chip--type', gift.type), el('span', 'chip chip--rarity', gift.rarity));
  body.append(chips);
  body.append(el('h1', 'name', gift.name));
  const sub = [gift.brand, gift.item].filter(Boolean).join(' · ');
  if (sub) body.append(el('p', 'sub', sub));
  if (d.tagline) body.append(el('p', 'tagline', d.tagline));
  if (d.about) body.append(el('p', 'about', d.about));

  if (Array.isArray(d.highlights) && d.highlights.length) {
    body.append(el('h2', 'label', 'Highlights'));
    const ul = el('ul', 'highlights');
    for (const h of d.highlights) ul.append(el('li', '', h));
    body.append(ul);
  }

  const specs = { ...(d.specs || {}) };
  // Show her notes unless every part of them is already in the specs (e.g. "Men's, Medium, Solitude / Void").
  const specText = Object.values(specs).join(' ').toLowerCase();
  const noteParts = String(gift.notes || '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
  if (noteParts.length && !noteParts.every((x) => specText.includes(x.replace(/^men's$/, 'men')))) specs.Notes = gift.notes;
  if (d.store) specs['Sold by'] = d.store;
  if (Object.keys(specs).length) {
    body.append(el('h2', 'label', 'Details'));
    const dl = el('dl', 'specs');
    for (const [k, v] of Object.entries(specs)) dl.append(el('dt', '', k), el('dd', '', v));
    body.append(dl);
  }

  if (gift.flavor) body.append(el('blockquote', 'flavor', gift.flavor));
  card.append(body);

  const back = el('a', 'back', '< Back to the game');
  back.href = './';
  back.addEventListener('click', (e) => {
    // Opened from the game in a new tab: closing returns him to the game where he left off.
    if (window.opener) { e.preventDefault(); window.close(); }
  });

  root.replaceChildren(card, back);
}

render();
