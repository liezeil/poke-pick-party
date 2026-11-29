// attrs.js tests: plain Node + jsdom, no framework. Exits non-zero on failure.
const assert = require('node:assert');
const { JSDOM } = require('jsdom');

const dom = new JSDOM('<!doctype html><html><head><title>Sneakers - $68.00 | Shop</title></head><body></body></html>', { url: 'https://shop.example/' });
const { window } = dom;
Object.assign(globalThis, {
  window, document: window.document, Node: window.Node, NodeFilter: window.NodeFilter,
  MutationObserver: window.MutationObserver, HTMLElement: window.HTMLElement,
});

require('../tiers.js');
require('../src/consts.js');
require('../src/tier.js');
require('../src/detect.js');
require('../src/attrs.js');
require('../src/observer.js');
const GM = globalThis.GM;
const C = GM.C;
const A = GM.attrs;
const realDetect = GM.detect;

// Deterministic fake detector: "$a-$b" range, "was $n" mask, "$n" price.
const fakeDetect = {
  normalize: (s) => String(s),
  looksLikePrice: (s) => /\$\s?\d/.test(String(s)),
  scan(s) {
    const out = [];
    // optional "was " context; $amount; optional "-$amount" upper bound of a range
    const rx = /(was\s+)?\$(\d+(?:\.\d\d)?)(?:\s*-\s*\$(\d+(?:\.\d\d)?))?/g;
    let m;
    while ((m = rx.exec(s))) {
      const start = m.index + (m[1] ? m[1].length : 0);
      const base = { start, end: rx.lastIndex, raw: s.slice(start, rx.lastIndex) };
      if (m[1]) out.push({ ...base, kind: 'mask', reason: 'compare-at' });
      else if (m[3]) out.push({ ...base, kind: 'range', low: Number(m[2]), high: Number(m[3]) });
      else out.push({ ...base, kind: 'price', amount: Number(m[2]) });
    }
    return out;
  },
  containerText: () => null,
};
GM.detect = fakeDetect;

const tick = () => new Promise((r) => setTimeout(r, 0));
const body = document.body;
let pass = 0;
let fail = 0;
const tests = [];
const t = (name, fn) => tests.push([name, fn]);

function fixture() {
  body.innerHTML = `
    <button id="b" aria-label="Add to cart, $68.00" value="$68">Add</button>
    <img id="img" alt="Bag on sale for $120" title="Range $40 - $160">
    <input id="search" placeholder="Under $25">
    <input id="sub" type="submit" value="Add to cart - $68.00">
    <input id="txt" type="text" value="$68">
    <div id="d" data-price="$499.99" data-sku="AB-12" data-gm-state="x" data-note="was $90"></div>
    <div id="sl" role="slider" aria-valuetext="$700"></div>
    <div id="plain" title="Free returns" aria-label="Tier 2"></div>
  `;
}
const $ = (id) => document.getElementById(id);

t('aria-label / alt / title / placeholder / data-* / aria-valuetext sanitized', () => {
  fixture();
  A.sanitizeSubtree(body);
  assert.strictEqual($('b').getAttribute('aria-label'), 'Add to cart, Tier 2');
  assert.strictEqual($('img').getAttribute('alt'), 'Bag on sale for Tier 3');
  assert.strictEqual($('img').getAttribute('title'), 'Range Tier 1-4');
  assert.strictEqual($('search').getAttribute('placeholder'), 'Under Tier 1');
  assert.strictEqual($('d').getAttribute('data-price'), 'Tier 7');
  assert.strictEqual($('d').getAttribute('data-note'), 'was ' + C.MASK_TEXT);
  assert.strictEqual($('d').getAttribute('data-sku'), 'AB-12');
  assert.strictEqual($('sl').getAttribute('aria-valuetext'), 'Over budget');
  assert.strictEqual($('plain').getAttribute('title'), 'Free returns');
});

t('input[type=submit] and <button value> sanitized; text inputs left alone', () => {
  fixture();
  A.sanitizeSubtree(document);
  assert.strictEqual($('sub').getAttribute('value'), 'Add to cart - Tier 2');
  assert.strictEqual($('sub').value, 'Add to cart - Tier 2');
  assert.strictEqual($('b').getAttribute('value'), 'Tier 2');
  assert.strictEqual($('txt').getAttribute('value'), '$68');
});

t('no original price anywhere in the DOM after sanitize', () => {
  fixture();
  A.sanitizeSubtree(body);
  for (const el of body.querySelectorAll('*')) {
    for (const a of el.attributes) {
      if (el.id === 'txt') continue;
      assert.ok(!/\$\d/.test(a.value), `${el.id} ${a.name}=${a.value}`);
    }
  }
});

t('idempotent: second pass changes nothing', () => {
  fixture();
  A.sanitizeSubtree(body);
  const snap = body.innerHTML;
  A.sanitizeSubtree(body);
  assert.strictEqual(body.innerHTML, snap);
});

t('detect throwing -> whole attribute becomes MASK_TEXT', () => {
  fixture();
  GM.detect = { ...fakeDetect, scan() { throw new Error('boom'); } };
  try {
    A.sanitizeSubtree(body);
    assert.strictEqual($('b').getAttribute('aria-label'), C.MASK_TEXT);
  } finally { GM.detect = fakeDetect; }
});

t('malformed scan output -> MASK_TEXT', () => {
  GM.detect = { ...fakeDetect, scan: () => [{ start: 5, end: 2, kind: 'price', amount: 1 }] };
  try {
    assert.strictEqual(A.sanitizeValue('abc $5 def'), C.MASK_TEXT);
  } finally { GM.detect = fakeDetect; }
});

t('tier returning null -> MASK_TEXT for that match', () => {
  const orig = GM.tier.label;
  GM.tier.label = () => null;
  try {
    assert.strictEqual(A.sanitizeValue('only $5 left'), 'only ' + C.MASK_TEXT + ' left');
  } finally { GM.tier.label = orig; }
});

t('reveal / remask round trip; page edits during reveal are respected', () => {
  A.reset();
  fixture();
  A.sanitizeSubtree(body);
  A.revealAll();
  assert.strictEqual($('b').getAttribute('aria-label'), 'Add to cart, $68.00');
  assert.strictEqual($('d').getAttribute('data-price'), '$499.99');
  assert.strictEqual($('sub').getAttribute('value'), 'Add to cart - $68.00');
  $('search').setAttribute('placeholder', 'Under $30'); // page change while revealed
  A.remaskAll();
  assert.strictEqual($('b').getAttribute('aria-label'), 'Add to cart, Tier 2');
  assert.strictEqual($('d').getAttribute('data-price'), 'Tier 7');
  assert.strictEqual($('search').getAttribute('placeholder'), 'Under Tier 1');
  A.revealAll();
  assert.strictEqual($('search').getAttribute('placeholder'), 'Under $30');
  A.remaskAll();
});

t('page re-sets attribute to a new price after sanitize -> re-sanitized, new original kept', () => {
  A.reset();
  fixture();
  A.sanitizeSubtree(body);
  $('img').setAttribute('alt', 'Now $55');
  A.sanitizeSubtree($('img'));
  assert.strictEqual($('img').getAttribute('alt'), 'Now Tier 2');
  A.revealAll();
  assert.strictEqual($('img').getAttribute('alt'), 'Now $55');
  A.remaskAll();
});

t('document.title sanitized + SPA title change re-sanitized immediately', async () => {
  A.reset();
  A.sanitizeTitle();
  assert.strictEqual(document.title, 'Sneakers - Tier 2 | Shop');
  document.title = 'Watch - $250 | Shop'; // SPA updates <title> text
  await tick();
  assert.strictEqual(document.title, 'Watch - Tier 5 | Shop');
  // <title> element replaced entirely
  document.querySelector('title').remove();
  const nt = document.createElement('title');
  nt.textContent = 'Ring $1,000? no: $900';
  document.head.appendChild(nt);
  await tick();
  assert.ok(!/\$\d/.test(document.title), document.title);
});

t('title reveal/remask; observer does not re-mask while revealed', async () => {
  A.reset();
  document.title = 'Bag $120';
  A.sanitizeTitle();
  assert.strictEqual(document.title, 'Bag Tier 3');
  A.revealAll();
  await tick();
  assert.strictEqual(document.title, 'Bag $120');
  A.remaskAll();
  assert.strictEqual(document.title, 'Bag Tier 3');
});

t('shadow root subtree accepted', () => {
  A.reset();
  body.innerHTML = '<div id="h"></div>';
  const sr = $('h').attachShadow({ mode: 'open' });
  sr.innerHTML = '<span title="$10">x</span>';
  A.sanitizeSubtree(sr);
  assert.strictEqual(sr.querySelector('span').getAttribute('title'), 'Tier 1');
});

// LAST: real detect.js (may fail while detect.js is still being written).
t('[REAL detect.js] submit value, aria-label, title', async () => {
  GM.detect = realDetect;
  try {
    A.reset();
    body.innerHTML = '<input id="s" type="submit" value="Add to cart - $68.00"><a id="a" aria-label="Was $90, now $68">x</a>';
    A.sanitizeSubtree(body);
    assert.strictEqual($('s').getAttribute('value'), 'Add to cart - Tier 2');
    const al = $('a').getAttribute('aria-label');
    assert.ok(!/\$|90|68/.test(al), al);
    document.title = 'Shoes - $68 | Store';
    A.sanitizeTitle();
    assert.strictEqual(document.title, 'Shoes - Tier 2 | Store');
  } finally { GM.detect = fakeDetect; }
});

// ---------------- FIXER-B: readonly / disabled field values ----------------
t('readonly/disabled text inputs: value attribute and script-set .value sanitized; editable untouched', () => {
  A.reset();
  body.innerHTML = '<input id="ro" readonly value="$68.00"><input id="dis" disabled><fieldset disabled><input id="fs"></fieldset><input id="ed" value="$5"><textarea id="ta" readonly></textarea>';
  const $ = (id) => document.getElementById(id);
  $('dis').value = '$70';
  $('fs').value = '$71';
  $('ta').value = 'Total $72';
  $('ed').value = '$6';
  A.sanitizeSubtree(body);
  assert.strictEqual($('ro').value, 'Tier 2');
  assert.strictEqual($('dis').value, 'Tier 2');
  assert.strictEqual($('fs').value, 'Tier 2', 'disabled through a fieldset');
  assert.strictEqual($('ta').value, 'Total Tier 2');
  assert.strictEqual($('ed').value, '$6', 'user-editable field never touched');
  assert.strictEqual($('ed').getAttribute('value'), '$5');
  A.revealAll();
  assert.strictEqual($('ro').value, '$68.00');
  assert.strictEqual($('dis').value, '$70');
  assert.strictEqual($('ta').value, 'Total $72');
  A.remaskAll();
  assert.strictEqual($('ro').value, 'Tier 2');
  assert.strictEqual($('dis').value, 'Tier 2');
  A.sanitizeSubtree(body); // idempotent
  assert.strictEqual($('dis').value, 'Tier 2');
});

t('readonly field originals are restored in the submitted form data (formdata event)', () => {
  A.reset();
  body.innerHTML = '<form id="f"><input name="amt" readonly value="$68.00"><input name="q" value="2"></form>';
  const f = document.getElementById('f');
  A.sanitizeSubtree(body);
  assert.strictEqual(f.elements.amt.value, 'Tier 2');
  const fd = new window.FormData(f);
  if (typeof window.FormDataEvent !== 'function') {
    // jsdom has no FormDataEvent: dispatch what Chrome dispatches when it builds the entry list.
    const ev = new window.Event('formdata', { bubbles: true });
    ev.formData = fd;
    f.dispatchEvent(ev);
  }
  assert.strictEqual(fd.get('amt'), '$68.00');
  assert.strictEqual(fd.get('q'), '2');
  assert.strictEqual(f.elements.amt.value, 'Tier 2', 'display stays masked');
});

t('N12 formdata also restores textareas masked by mask.js (GM.mask.originalValue)', () => {
  A.reset();
  body.innerHTML = '<form id="f2"><textarea name="note" readonly>Tier 2</textarea><input name="x" readonly value="$5"></form>';
  const f = document.getElementById('f2');
  const ta = f.elements.note;
  const prevMask = GM.mask;
  GM.mask = { originalValue: (el) => (el === ta ? { orig: 'Due $68.00', masked: 'Tier 2' } : null) };
  try {
    A.hookForms();
    A.sanitizeSubtree(body); // the readonly input is masked by attrs itself
    const fd = new window.FormData(f);
    const ev = new window.Event('formdata', { bubbles: true });
    ev.formData = fd;
    f.dispatchEvent(ev);
    assert.strictEqual(fd.get('note'), 'Due $68.00');
    assert.strictEqual(fd.get('x'), '$5');
    assert.strictEqual(ta.value, 'Tier 2', 'display stays masked');
  } finally { GM.mask = prevMask; }
});

(async () => {
  for (const [name, fn] of tests) {
    try {
      await fn();
      pass++;
    } catch (e) {
      fail++;
      console.error('FAIL attrs:', name, '\n   ', e && e.message);
    }
  }
  console.log(`attrs: ${pass} passed, ${fail} failed`);
  A.reset();
  window.close();
  process.exit(fail ? 1 : 0);
})();
