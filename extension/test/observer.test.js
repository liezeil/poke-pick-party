// observer.js tests: plain Node + jsdom, no framework. Exits non-zero on failure.
const assert = require('node:assert');
const { JSDOM } = require('jsdom');

const dom = new JSDOM('<!doctype html><html><head><title>Shop</title></head><body><main id="app"></main></body></html>', { url: 'https://shop.example/' });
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
const O = GM.observer;
const realDetect = GM.detect;

// Deterministic fake detector: "$<n>" is a price; "was $<n>" is a mask.
const fakeDetect = {
  normalize: (s) => String(s),
  looksLikePrice: (s) => /\$\s?\d/.test(String(s)),
  scan(s) {
    const out = [];
    const rx = /(was\s+)?\$(\d+(?:\.\d\d)?)/g; // optional "was " context, then $ and an amount
    let m;
    while ((m = rx.exec(s))) {
      const start = m.index + (m[1] ? m[1].length : 0);
      out.push(m[1] ? { start, end: rx.lastIndex, raw: s.slice(start, rx.lastIndex), kind: 'mask', reason: 'compare-at' }
        : { start, end: rx.lastIndex, raw: m[0], kind: 'price', amount: Number(m[2]) });
    }
    return out;
  },
  containerText: () => null,
};
GM.detect = fakeDetect;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const tick = () => new Promise((r) => setTimeout(r, 0)); // lets MO microtasks run
const html = document.documentElement;
const app = () => document.getElementById('app');
const PENDING = O.ATTR_PENDING;

let pass = 0;
let fail = 0;
const tests = [];
const t = (name, fn) => tests.push([name, fn]);

// Simple fake mask pass: replace "$n" in text nodes with a pill span (data-gm-pill), mark parent done.
function fakeProcess(root) {
  const r = root.nodeType === 9 ? root.body : root;
  const tw = document.createTreeWalker(r, NodeFilter.SHOW_TEXT);
  const texts = [];
  let n;
  while ((n = tw.nextNode())) texts.push(n);
  for (const tn of texts) {
    if (!tn.parentNode || tn.parentElement.closest('[' + C.ATTR_PILL + ']')) continue;
    if (!/\$\d/.test(tn.data)) continue;
    const pill = document.createElement('span');
    pill.className = C.CLS_PILL;
    pill.setAttribute(C.ATTR_PILL, '');
    pill.textContent = 'Tier 2';
    tn.parentNode.replaceChild(pill, tn);
    pill.parentElement.setAttribute(C.ATTR_DONE, '');
  }
}

function reset() {
  O.stop();
  app().innerHTML = '';
}

// ---------------- state machine ----------------
t('markPending sets pending synchronously; markReady/Off/Failed set state', () => {
  O.markPending();
  assert.strictEqual(html.getAttribute(C.ATTR_STATE), C.STATE_PENDING);
  O.markReady();
  assert.strictEqual(html.getAttribute(C.ATTR_STATE), C.STATE_READY);
  O.markOff();
  assert.strictEqual(html.getAttribute(C.ATTR_STATE), C.STATE_OFF);
  O.markFailed();
  assert.strictEqual(html.getAttribute(C.ATTR_STATE), C.STATE_FAILED);
});

t('safety timer moves pending -> failed (never ready)', () => {
  const realST = globalThis.setTimeout;
  let captured = null;
  let capturedMs = null;
  globalThis.setTimeout = (fn, ms) => { captured = fn; capturedMs = ms; return 1; };
  try { O.markPending(); } finally { globalThis.setTimeout = realST; }
  assert.strictEqual(capturedMs, C.PREHIDE_MAX_MS);
  captured();
  assert.strictEqual(html.getAttribute(C.ATTR_STATE), C.STATE_FAILED);
});

t('safety timer does not override a ready state', () => {
  const realST = globalThis.setTimeout;
  let captured = null;
  globalThis.setTimeout = (fn) => { captured = fn; return 1; };
  try { O.markPending(); } finally { globalThis.setTimeout = realST; }
  O.markReady();
  captured(); // even if it fires late
  assert.strictEqual(html.getAttribute(C.ATTR_STATE), C.STATE_READY);
});

t('state attribute restored if the page strips it', async () => {
  O.markReady();
  html.removeAttribute(C.ATTR_STATE);
  await tick();
  assert.strictEqual(html.getAttribute(C.ATTR_STATE), C.STATE_READY);
});

// ---------------- debounce / queue ----------------
t('debounce batches multiple mutations into one onNodes call', async () => {
  reset();
  const calls = [];
  O.start((roots) => calls.push(roots));
  for (let i = 0; i < 5; i++) {
    const d = document.createElement('div');
    d.textContent = 'item ' + i;
    app().appendChild(d);
    await Promise.resolve();
  }
  await tick();
  assert.strictEqual(calls.length, 0, 'not processed before debounce');
  await sleep(C.DEBOUNCE_MS + 40);
  assert.strictEqual(calls.length, 1);
  assert.strictEqual(calls[0].length, 5);
  reset();
});

t('nested nodes collapse to the outermost; disconnected dropped', async () => {
  reset();
  const calls = [];
  O.start((roots) => calls.push(roots));
  const outer = document.createElement('section');
  app().appendChild(outer);
  await tick();
  const inner = document.createElement('p');
  inner.textContent = 'hello';
  outer.appendChild(inner);
  const gone = document.createElement('div');
  app().appendChild(gone);
  await tick();
  gone.remove();
  await tick();
  O.flush();
  assert.strictEqual(calls.length, 1);
  assert.deepStrictEqual(calls[0], [outer]);
  reset();
});

t('mutations of own pills are ignored', async () => {
  reset();
  const host = document.createElement('div');
  app().appendChild(host);
  const calls = [];
  O.start((roots) => calls.push(roots));
  const pill = document.createElement('span');
  pill.className = C.CLS_PILL;
  pill.setAttribute(C.ATTR_PILL, '');
  pill.textContent = 'Tier 2';
  host.appendChild(pill);
  await tick();
  pill.firstChild.data = 'Tier 3';
  pill.appendChild(document.createTextNode('x'));
  await tick();
  O.flush();
  assert.strictEqual(calls.length, 0);
  reset();
});

t('added ATTR_DONE subtree without price text is skipped', async () => {
  reset();
  const calls = [];
  O.start((roots) => calls.push(roots));
  const d = document.createElement('div');
  d.setAttribute(C.ATTR_DONE, '');
  d.innerHTML = '<span class="gm-pill" data-gm-pill>Tier 2</span>';
  app().appendChild(d);
  await tick();
  O.flush();
  assert.strictEqual(calls.length, 0);
  reset();
});

t('characterData change inside a done element is re-queued (done flag cleared)', async () => {
  reset();
  const box = document.createElement('div');
  box.setAttribute(C.ATTR_DONE, '');
  const span = document.createElement('span');
  span.textContent = 'Total';
  box.appendChild(span);
  app().appendChild(box);
  const calls = [];
  O.start((roots) => calls.push(roots));
  span.firstChild.data = '$70.00';
  await tick();
  assert.ok(span.hasAttribute(PENDING), 'price text held synchronously');
  O.flush();
  assert.strictEqual(calls.length, 1);
  assert.deepStrictEqual(calls[0], [box]);
  assert.ok(!box.hasAttribute(C.ATTR_DONE));
  assert.ok(!span.hasAttribute(PENDING), 'released after processing');
  reset();
});

// ---------------- no-flash hold ----------------
t('data-gm-pending applied in MO callback (before debounce) and released after processing', async () => {
  reset();
  let seenHeld = null;
  O.start((roots) => {
    seenHeld = roots[0].hasAttribute(PENDING);
    roots.forEach(fakeProcess);
  });
  const card = document.createElement('div');
  card.innerHTML = '<b>Shoes</b> <span>$68.00</span>';
  const plain = document.createElement('div');
  plain.textContent = 'no price here';
  app().appendChild(card);
  app().appendChild(plain);
  await Promise.resolve(); await Promise.resolve();
  assert.ok(card.hasAttribute(PENDING), 'price-bearing node held right after the MO microtask');
  assert.ok(!plain.hasAttribute(PENDING), 'non-price node not held');
  await sleep(C.DEBOUNCE_MS + 40);
  assert.strictEqual(seenHeld, true, 'still hidden while being processed');
  assert.ok(!card.hasAttribute(PENDING), 'released');
  assert.ok(!card.textContent.includes('$'), 'price was replaced');
  reset();
});

t('added text node with price holds its parent', async () => {
  reset();
  const p = document.createElement('p');
  app().appendChild(p);
  O.start((roots) => roots.forEach(fakeProcess));
  p.appendChild(document.createTextNode('Now $12'));
  await tick();
  assert.ok(p.hasAttribute(PENDING));
  O.flush();
  assert.ok(!p.hasAttribute(PENDING));
  reset();
});

t('onNodes throwing keeps price-bearing elements hidden (fail-safe)', async () => {
  reset();
  O.start(() => { throw new Error('boom'); });
  const card = document.createElement('div');
  card.textContent = '$99';
  app().appendChild(card);
  await tick();
  O.flush();
  assert.ok(card.hasAttribute(PENDING), 'kept hidden after a failed pass');
  O.stop();
  assert.ok(!card.hasAttribute(PENDING), 'stop() (off/peek) releases holds');
  reset();
});

t('own processing mutations do not loop', async () => {
  reset();
  let n = 0;
  O.start((roots) => { n++; roots.forEach(fakeProcess); });
  const d = document.createElement('div');
  d.innerHTML = '<span>$5</span>';
  app().appendChild(d);
  await tick();
  O.flush();
  await sleep(C.IDLE_TIMEOUT_MS + 60);
  assert.ok(n <= 2, 'at most one follow-up pass, got ' + n);
  const before = n;
  await sleep(C.IDLE_TIMEOUT_MS + 60);
  assert.strictEqual(n, before, 'settles');
  reset();
});

t('attribute mutation with price queues element; visible attr holds it', async () => {
  reset();
  const input = document.createElement('input');
  app().appendChild(input);
  const calls = [];
  O.start((roots) => calls.push(roots));
  input.setAttribute('placeholder', 'Max $500');
  input.setAttribute('title', 'Tier 2'); // non-price: ignored
  await tick();
  assert.ok(input.hasAttribute(PENDING));
  O.flush();
  assert.deepStrictEqual(calls, [[input]]);
  reset();
});

t('queue > MAX_QUEUE collapses to body', async () => {
  reset();
  const calls = [];
  O.start((roots) => calls.push(roots));
  const frag = document.createDocumentFragment();
  for (let i = 0; i <= C.MAX_QUEUE; i++) frag.appendChild(document.createElement('i'));
  app().appendChild(frag);
  await tick();
  O.flush();
  assert.strictEqual(calls.length, 1);
  assert.deepStrictEqual(calls[0], [document.body]);
  reset();
});

t('open shadow roots are observed and passed to onNodes', async () => {
  reset();
  const host = document.createElement('div');
  const sr = host.attachShadow({ mode: 'open' });
  sr.innerHTML = '<span>$40</span>';
  app().appendChild(host);
  const calls = [];
  O.start((roots) => calls.push(roots));
  assert.ok(calls.some((rs) => rs.includes(sr)), 'existing shadow root processed synchronously at start');
  calls.length = 0;
  const s2 = document.createElement('b');
  s2.textContent = '$41';
  sr.appendChild(s2);
  await tick();
  assert.ok(s2.hasAttribute(PENDING), 'mutation inside shadow root observed');
  O.flush();
  assert.ok(calls.length === 1 && calls[0].includes(s2));
  reset();
});

t('stop() disconnects: no further callbacks', async () => {
  reset();
  const calls = [];
  O.start((roots) => calls.push(roots));
  O.stop();
  const d = document.createElement('div');
  d.textContent = '$1';
  app().appendChild(d);
  await sleep(C.DEBOUNCE_MS + 40);
  assert.strictEqual(calls.length, 0);
  assert.ok(!d.hasAttribute(PENDING));
  reset();
});

// ---------------- FIXER-B additions ----------------
t('split price: digits inserted next to a "$" sibling are held (currency context)', async () => {
  reset();
  const p = document.createElement('p');
  p.innerHTML = 'Total in $ <span>--</span>';
  app().appendChild(p);
  O.start(() => {});
  await tick();
  O.flush();
  const span = p.querySelector('span');
  span.textContent = '68.00';
  await tick();
  assert.ok(span.hasAttribute(PENDING), 'held before debounce');
  assert.strictEqual(span.style.getPropertyValue('visibility'), 'hidden', 'inline !important hold');
  assert.strictEqual(span.style.getPropertyPriority('visibility'), 'important');
  O.flush();
  assert.ok(!span.hasAttribute(PENDING));
  assert.strictEqual(span.style.getPropertyValue('visibility'), '', 'inline hold restored');
  reset();
});

t('digits with no currency context are not held', async () => {
  reset();
  const p = document.createElement('p');
  p.innerHTML = 'Comments <span>--</span>';
  app().appendChild(p);
  O.start(() => {});
  await tick();
  O.flush();
  p.querySelector('span').textContent = '12';
  await tick();
  assert.ok(!p.querySelector('span').hasAttribute(PENDING));
  reset();
});

t('inline hold restores a pre-existing inline style', async () => {
  reset();
  const d = document.createElement('div');
  d.style.setProperty('opacity', '0.5');
  app().appendChild(d);
  O.start(() => {});
  d.textContent = '$12';
  await tick();
  assert.strictEqual(d.style.getPropertyValue('opacity'), '0');
  O.flush();
  assert.strictEqual(d.style.getPropertyValue('opacity'), '0.5');
  reset();
});

t('shadow: hold CSS injected into observed roots; host held for price added inside', async () => {
  reset();
  const host = document.createElement('div');
  host.attachShadow({ mode: 'open' }).innerHTML = '<p>hi</p>';
  app().appendChild(host);
  O.start(() => {});
  const sr = host.shadowRoot;
  const hasStyle = sr.querySelector('style[data-gm-style]') || (sr.adoptedStyleSheets && sr.adoptedStyleSheets.length);
  assert.ok(hasStyle, 'hold rule injected');
  sr.innerHTML = '<b>$9</b>'; // wipes our <style>: must be re-injected
  await tick();
  assert.ok(sr.querySelector('b').hasAttribute(PENDING));
  assert.ok(host.hasAttribute(PENDING), 'light-DOM host held');
  assert.ok(sr.querySelector('style[data-gm-style]') || (sr.adoptedStyleSheets && sr.adoptedStyleSheets.length), 're-injected');
  O.flush();
  assert.ok(!host.hasAttribute(PENDING));
  reset();
});

t('gm:shadow event: late attachShadow root is observed and queued', async () => {
  reset();
  const host = document.createElement('div');
  app().appendChild(host);
  const calls = [];
  O.start((roots) => calls.push(roots));
  await tick();
  O.flush();
  calls.length = 0;
  const sr = host.attachShadow({ mode: 'open' });
  host.dispatchEvent(new window.CustomEvent(O.EVT_SHADOW, { composed: true }));
  sr.innerHTML = '<span>$7</span>';
  await tick();
  assert.ok(host.hasAttribute(PENDING), 'host held via observed root');
  O.flush();
  assert.ok(calls.some((rs) => rs.includes(sr)));
  reset();
});

t('idle sweep finds a shadow root attached without any event', async () => {
  reset();
  const host = document.createElement('div');
  app().appendChild(host);
  const calls = [];
  O.start((roots) => calls.push(roots));
  const sr = host.attachShadow({ mode: 'open' });
  sr.innerHTML = '<span>$7</span>';
  await sleep(700);
  assert.ok(calls.some((rs) => rs.includes(sr)), 'processed by the sweep');
  reset();
});

t('idle sweep queues a data-* price changed after load (no attributeFilter entry)', async () => {
  reset();
  const el = document.createElement('span');
  app().appendChild(el);
  const calls = [];
  O.start((roots) => calls.push(roots));
  el.setAttribute('data-amount', '$68.00');
  await sleep(700);
  assert.ok(calls.some((rs) => rs.includes(el)));
  const n = calls.length;
  await sleep(700);
  assert.strictEqual(calls.length, n, 'same value is not re-queued');
  reset();
});

t('readonly input value set by script is held on gm:value and re-checked on flush', async () => {
  reset();
  const inp = document.createElement('input');
  inp.readOnly = true;
  app().appendChild(inp);
  const calls = [];
  O.start((roots) => calls.push(roots));
  await tick(); O.flush(); calls.length = 0;
  inp.value = '$68.00';
  inp.dispatchEvent(new window.CustomEvent(O.EVT_VALUE, { composed: true }));
  assert.ok(inp.hasAttribute(PENDING), 'held synchronously');
  O.flush();
  assert.ok(calls.some((rs) => rs.includes(inp)));
  // editable field: never held
  const ed = document.createElement('input');
  app().appendChild(ed);
  await tick(); O.flush();
  ed.value = '$5';
  ed.dispatchEvent(new window.Event('input'));
  assert.ok(!ed.hasAttribute(PENDING));
  reset();
});

t('onNodes returning failed roots quarantines them until stop()', async () => {
  reset();
  O.start((roots) => roots);
  const d = document.createElement('div');
  d.textContent = '$5';
  app().appendChild(d);
  await tick();
  O.flush();
  await sleep(C.DEBOUNCE_MS + 40);
  assert.ok(d.hasAttribute(PENDING), 'kept hidden');
  O.stop();
  assert.ok(!d.hasAttribute(PENDING));
  reset();
});

t('markFailed outside a flush (degraded state) does not stick later holds', async () => {
  reset();
  O.markFailed();
  O.start((roots) => roots.forEach(fakeProcess));
  const d = document.createElement('div');
  d.textContent = '$5';
  app().appendChild(d);
  await tick();
  O.flush();
  assert.ok(!d.hasAttribute(PENDING));
  O.markReady();
  reset();
});

// Full stack + MAIN-world hook in one jsdom window (Chrome runs them in two worlds sharing DOM events).
async function bootFull(withMain) {
  const fs = require('fs');
  const path = require('path');
  const root = path.join(__dirname, '..');
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
  const d = new JSDOM('<!doctype html><html><head></head><body></body></html>', { url: 'https://www.example-shop.com/', runScripts: 'outside-only', pretendToBeVisual: true });
  const w = d.window;
  w.chrome = {
    runtime: { lastError: undefined, sendMessage: (_m, cb) => cb && cb(), onMessage: { addListener() {} } },
    storage: { sync: { get: async () => ({}), set: async () => {} }, onChanged: { addListener() {}, removeListener() {} } },
  };
  const files = [];
  for (const cs of manifest.content_scripts) if (cs.world === 'MAIN' ? withMain : true) files.push(...cs.js);
  // MAIN world first is not guaranteed in Chrome; either order works (listeners are on window).
  for (const f of files) w.eval(fs.readFileSync(path.join(root, f), 'utf8'));
  for (let i = 0; i < 100 && w.document.documentElement.getAttribute('data-gm-state') !== 'ready'; i++) await sleep(10);
  return w;
}
const shown = (w, el) => { for (let e = el; e; e = e.parentNode && e.parentNode.nodeType === 11 ? e.parentNode.host : e.parentElement) if (e.hasAttribute && e.hasAttribute(PENDING)) return false; return true; };

t('[full stack + main-world.js] script-set readonly value never visible, then sanitized', async () => {
  const w = await bootFull(true);
  try {
    const inp = w.document.createElement('input');
    inp.readOnly = true;
    w.document.body.appendChild(inp);
    await sleep(C.DEBOUNCE_MS + 40);
    inp.value = '$68.00';
    assert.ok(!shown(w, inp), 'held synchronously by the value hook');
    await sleep(600);
    assert.ok(!/68/.test(inp.value), 'value sanitized: ' + inp.value);
    assert.ok(shown(w, inp), 'released');
  } finally { w.close(); }
});

t('[full stack + main-world.js] attachShadow after insertion: content held then masked', async () => {
  const w = await bootFull(true);
  try {
    const host = w.document.createElement('div');
    w.document.body.appendChild(host);
    await sleep(C.DEBOUNCE_MS + 40);
    const sr = host.attachShadow({ mode: 'open' });
    sr.innerHTML = '<span>$68.00</span>';
    await new Promise((r) => setImmediate(r));
    assert.ok(!shown(w, sr.querySelector('span')), 'held before debounce');
    await sleep(600);
    assert.ok(!/68/.test(sr.textContent), 'masked: ' + sr.textContent);
    assert.strictEqual(w.Element.prototype.attachShadow.name, 'attachShadow', 'wrapper keeps native name');
  } finally { w.close(); }
});

// LAST: integration with the real detect.js (may fail while detect.js is still being written).
t('[REAL detect.js] added price is held, attrs sanitized via observer flush', async () => {
  GM.detect = realDetect;
  try {
    reset();
    O.start((roots) => roots.forEach((r) => GM.attrs.sanitizeSubtree(r)));
    const b = document.createElement('input');
    b.type = 'submit';
    b.setAttribute('value', 'Add to cart - $68.00');
    app().appendChild(b);
    await tick();
    assert.ok(b.hasAttribute(PENDING));
    O.flush();
    assert.strictEqual(b.getAttribute('value'), 'Add to cart - Tier 2');
    assert.ok(!b.hasAttribute(PENDING));
  } finally {
    GM.detect = fakeDetect;
    reset();
  }
});

t('N08 digits added inside a short price-ish element are held (currency drawn by an icon)', async () => {
  reset();
  O.start(() => {});
  await tick();
  O.flush();
  const w = document.createElement('div');
  w.innerHTML = '<span class="product-price"><svg></svg>68</span>';
  app().appendChild(w);
  await tick();
  assert.ok(w.hasAttribute(PENDING), 'added subtree with a short price-ish element held');
  O.flush();
  assert.ok(!w.hasAttribute(PENDING));
  const sp = w.querySelector('.product-price');
  sp.lastChild.data = '72';
  await tick();
  assert.ok(sp.hasAttribute(PENDING), 'characterData digits in a price-ish element held');
  O.flush();
  sp.appendChild(document.createTextNode('9'));
  await tick();
  assert.ok(sp.hasAttribute(PENDING), 'added digit text in a price-ish element held');
  O.flush();
  const long = document.createElement('div');
  long.className = 'price-section';
  long.textContent = 'Rated by 1200 shoppers this season, see all the reviews here';
  app().appendChild(long);
  await tick();
  assert.ok(!long.hasAttribute(PENDING), 'long price-ish text is not held');
  reset();
});

(async () => {
  for (const [name, fn] of tests) {
    try {
      await fn();
      pass++;
    } catch (e) {
      fail++;
      console.error('FAIL observer:', name, '\n   ', e && e.message);
    }
  }
  console.log(`observer: ${pass} passed, ${fail} failed`);
  O.stop();
  window.close();
  process.exit(fail ? 1 : 0);
})();
