// qa.test.js: independent adversarial leak hunt (QA reviewer). Boots the FULL content-script stack in jsdom
// per hostname (manifest order, window.eval like Chrome's isolated world), injects hostile markup AFTER the page
// reached "ready" (closest jsdom model of parser/React insertion after document_start), and checks:
//   - flash: a secret visible right after the MutationObserver callback ran but before the debounced flush
//   - settle: a secret visible after processing settled
// "Visible" models the extension's own CSS (prehide.css/content.css): data-gm-pending, gm-hide, gm-blur,
// html[data-gm-state] pending/failed rules. Document CSS does NOT reach inside shadow roots, so holds set on
// elements inside a shadow tree are treated as not hiding anything (that is how Chrome renders it).
// Every case runs; a summary is printed; exit code is non-zero if any LEAK-severity case fails.
// RISK / OVERMASK failures are reported but do not change the exit code.
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const ROOT = path.join(__dirname, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));
// Every content_scripts entry, in manifest order, like Chrome injects them at document_start. jsdom has a single
// JS realm, so the MAIN-world entry (src/main-world.js) shares globals with the isolated-world files here. That is
// faithful for what matters (same DOM, page-visible prototype hooks, events crossing worlds); the one deviation:
// in Chrome the isolated world's own `el.value = ...` does NOT go through the MAIN-world setter hook, here it does.
const SCRIPT_FILES = manifest.content_scripts.flatMap((cs) => cs.js || []);
const SCRIPTS = SCRIPT_FILES.map((f) => [f, fs.readFileSync(path.join(ROOT, f), 'utf8')]);
const PREHIDE = fs.readFileSync(path.join(ROOT, 'prehide.css'), 'utf8');
const CSS = manifest.content_scripts.flatMap((cs) => cs.css || []).map((f) => fs.readFileSync(path.join(ROOT, f), 'utf8')).join('\n');
const ONLY = process.env.QA_ONLY ? new RegExp(process.env.QA_ONLY) : null;
const VERBOSE = !!process.env.QA_VERBOSE;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const tick = () => new Promise((r) => setImmediate(r)); // after MO microtasks, before the 120ms debounce
const SETTLE_MS = 550; // > DEBOUNCE_MS + IDLE_TIMEOUT_MS

// Selectors that prehide.css hides in the failed state (parsed from the file so the model tracks the CSS).
const FAILED_SELS = [];
{
  const rx = /html\[data-gm-state="failed"\]\s+([^,{]+)/g;
  let m;
  while ((m = rx.exec(PREHIDE))) FAILED_SELS.push(m[1].trim());
}

// ------------------------------------------------------------------ boot

async function boot(host, opts = {}) {
  const html = opts.initialHtml || '<!doctype html><html><head><title>Shop</title></head><body></body></html>';
  const dom = new JSDOM(html, { url: 'https://' + host + (opts.path || '/p'), runScripts: 'outside-only', pretendToBeVisual: true });
  const win = dom.window;
  const store = Object.assign({}, opts.storage || {});
  const changeListeners = [];
  const msgListeners = [];
  win.chrome = {
    runtime: { lastError: undefined, sendMessage: (_m, cb) => cb && cb(), onMessage: { addListener: (f) => msgListeners.push(f) } },
    storage: {
      sync: {
        get: opts.storageGate
          ? (keys) => opts.storageGate.then(() => Object.fromEntries((keys || []).filter((k) => k in store).map((k) => [k, store[k]])))
          : opts.hangStorage
          ? () => new Promise(() => {})
          : async (keys) => Object.fromEntries((keys || []).filter((k) => k in store).map((k) => [k, store[k]])),
        set: async (o) => Object.assign(store, o),
      },
      onChanged: { addListener: (f) => changeListeners.push(f), removeListener() {} },
    },
  };
  const st = win.document.createElement('style');
  st.setAttribute('data-ext-css', '');
  st.textContent = CSS;
  win.document.head.appendChild(st);
  let syncState = null;
  for (const [name, src] of SCRIPTS) {
    if (opts.omit && opts.omit.includes(name)) continue;
    win.eval(src + '\n//# sourceURL=' + name);
    if (opts.afterScript && opts.afterScript[name]) win.eval(opts.afterScript[name]);
    if (name === 'src/content.js') syncState = win.document.documentElement.getAttribute('data-gm-state');
  }
  const de = win.document.documentElement;
  if (!opts.noWait) for (let i = 0; i < 100 && de.getAttribute('data-gm-state') === 'pending'; i++) await sleep(10);
  const setSettings = async (patch) => {
    Object.assign(store, patch);
    const changes = Object.fromEntries(Object.keys(patch).map((k) => [k, { newValue: patch[k] }]));
    for (const f of changeListeners) f(changes, 'sync');
    await sleep(30);
  };
  const send = (msg) => new Promise((resolve) => { for (const f of msgListeners) f(msg, {}, resolve); setTimeout(resolve, 50); });
  return { dom, win, doc: win.document, GM: win.GM, store, setSettings, send, syncState };
}

// ------------------------------------------------------------------ visibility model

const NOT_RENDERED = /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|HEAD|TITLE)$/;

function hiddenByExtension(e, doc) {
  // inline !important hold (observer.js) works anywhere, including inside shadow trees
  if (e.style && (e.style.getPropertyValue('visibility') === 'hidden' || e.style.getPropertyValue('opacity') === '0')) return true;
  const root = e.getRootNode();
  if (root !== doc) {
    // document CSS does not reach shadow trees; only a hold rule injected into this root does
    const injected = (root.adoptedStyleSheets && root.adoptedStyleSheets.length) || (root.querySelector && root.querySelector('style[data-gm-style]'));
    return !!(injected && e.hasAttribute('data-gm-pending'));
  }
  const state = doc.documentElement.getAttribute('data-gm-state');
  if (e.hasAttribute('data-gm-pending')) return true;
  if (e.classList.contains('gm-hide') || e.classList.contains('gm-blur')) return true;
  if (state === 'pending' && (e.tagName === 'BODY' || e.tagName === 'HTML')) return true;
  if (state === 'failed') {
    for (const sel of FAILED_SELS) { try { if (e.matches(sel)) return true; } catch (_) { /* ignore */ } }
  }
  return false;
}

// Is node visible on screen (per the model)? Walks the composed ancestor chain (crosses shadow roots).
function isVisible(node, doc) {
  let e = node.nodeType === 1 ? node : node.parentNode;
  while (e) {
    if (e.nodeType === 11) { e = e.host; continue; } // shadow root -> host
    if (e.nodeType !== 1) break;
    if (NOT_RENDERED.test(e.tagName)) return false;
    if (e.hasAttribute('hidden')) return false;
    if (hiddenByExtension(e, doc)) return false;
    e = e.parentNode;
  }
  return true;
}

// Visible text pieces in composed-tree order. Pills are replaced by a "|" separator.
function visibleText(doc) {
  const out = [];
  const walk = (n) => {
    for (const c of Array.from(n.childNodes)) {
      if (c.nodeType === 3) { if (isVisible(c, doc)) out.push(c.data); continue; }
      if (c.nodeType !== 1) continue;
      if (c.hasAttribute('data-gm-pill')) { out.push('|'); continue; }
      if (c.tagName === 'TEXTAREA') { if (isVisible(c, doc)) out.push('|' + c.value + '|'); continue; }
      if (c.tagName === 'INPUT') {
        const t = (c.getAttribute('type') || 'text').toLowerCase();
        if (t !== 'hidden' && isVisible(c, doc)) out.push('|' + c.value + '|' + (c.getAttribute('placeholder') || '') + '|');
        continue;
      }
      if (c.shadowRoot) walk(c.shadowRoot); // light children without slots are not rendered
      else walk(c);
    }
  };
  if (doc.body) walk(doc.body);
  return out.join('');
}

// Attribute-borne exposure (tooltips, alt text, AT names) and document.title.
const EXPOSED_ATTRS = ['title', 'alt', 'aria-label', 'aria-valuetext', 'aria-description', 'placeholder', 'label'];
function exposedAttrs(doc, extra) {
  const out = [];
  const visit = (root) => {
    for (const el of root.querySelectorAll('*')) {
      for (const a of EXPOSED_ATTRS.concat(extra || [])) if (el.hasAttribute(a)) out.push(a + '=' + el.getAttribute(a));
      if (el.shadowRoot) visit(el.shadowRoot);
    }
  };
  visit(doc);
  out.push('document.title=' + doc.title);
  return out.join(' | ');
}

const canon = (s) => String(s).normalize('NFKC').replace(/[\s​-‍⁠﻿­]/g, '');
function findSecrets(text, secrets) {
  const t = canon(text);
  const hits = [];
  for (const s of secrets) {
    const esc = canon(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp('(?<![\\d])' + esc + '(?![\\d])').test(t)) hits.push(s);
  }
  return hits;
}

// ------------------------------------------------------------------ cases

const CASES = [];
// def: { id, sev, title, host?, html?, secrets, expect?, action?(ctx), check?(ctx) -> string|null, flash?:bool, attrs?:[] }
const add = (def) => CASES.push(Object.assign({ host: 'www.example-shop.com', flash: true }, def));

// ---- detector shapes (text inserted after ready) ----
add({ id: 'Q01', sev: 'LEAK', title: 'fr-CA suffix dollar "68,00 $"', html: '<p class="x">Prix : 68,00 $</p>', secrets: ['68,00', '68'] });
add({ id: 'Q02', sev: 'LEAK', title: 'suffix dollar "68 $"', html: '<span class="x">68 $</span>', secrets: ['68'] });
add({ id: 'Q03', sev: 'LEAK', title: 'templated whitespace "$\\n      68.00" (more than 2 spaces between $ and digits)', html: '<span class="product-price">\n      $\n      68.00\n    </span>', secrets: ['68.00', '68'] });
add({ id: 'Q04', sev: 'LEAK', title: 'negative after symbol "$-20.00" (refund/discount line)', html: '<table><tr><td>Refund</td><td>$-20.00</td></tr></table>', secrets: ['20.00', '20'] });
add({ id: 'Q05', sev: 'RISK', title: 'single text node "$ 68 . 00" leaves the cents visible', html: '<span class="x">$ 68 . 00</span>', secrets: ['68', '00'] });
add({ id: 'Q06', sev: 'LEAK', title: 'fullwidth "＄６８"', html: '<span>＄６８</span>', secrets: ['68'] });
add({ id: 'Q07', sev: 'LEAK', title: 'NBSP / thin space / narrow NBSP / ZWJ inside price', html: '<p>A $ 68 B $ 99.00 C $ 77 D $6‍5</p>', secrets: ['68', '99', '77', '65'] });
add({ id: 'Q08', sev: 'LEAK', title: 'USD$68, $68USD, 68 USD, US $68', html: '<p>USD$68</p><p>$69USD</p><p>70 USD</p><p>US $71</p>', secrets: ['68', '69', '70', '71'] });
add({ id: 'Q09', sev: 'LEAK', title: 'ranges: en dash, "From $68 to $1,200", "$68 - 98"', html: '<p>$68.00–$98.00</p><p>From $61 to $1,200</p><p>$62 - 97</p>', secrets: ['68', '98', '61', '1,200', '62', '97'] });
add({ id: 'Q10', sev: 'LEAK', title: 'Was/Now, Sale/Reg, ea, 2 for, $5 off, Spend/get, $0.99, $68K', html: '<p>Was $98 Now $68</p><p>Sale $67 Reg $97</p><p>$66 ea</p><p>2 for $100</p><p>$5 off</p><p>Spend $150 get $20</p><p>$0.99</p><p>$68K</p>', secrets: ['98', '68', '67', '97', '66', '100', '5', '150', '20', '0.99'] });
add({ id: 'Q11', sev: 'LEAK', title: 'price inside >2000-char paragraph', html: '<p>' + 'lorem ipsum '.repeat(120) + ' only $68.00 today ' + 'dolor sit '.repeat(120) + '</p>', secrets: ['68'] });
add({ id: 'Q12', sev: 'LEAK', title: 'checkout "Total: $1,299.00" and cart line "Qty 2 × $34.00 = $68.00"', html: '<div class="summary"><div>Total: $1,299.00</div></div><div class="line">Qty 2 × $34.00 = $68.00</div>', secrets: ['1,299', '34', '68'] });

// ---- split prices ----
add({ id: 'Q13', sev: 'LEAK', title: 'React comment split "$<!-- -->68"', html: '<span>$<!-- -->68</span>', secrets: ['68'] });
add({ id: 'Q14', sev: 'LEAK', title: '"$" + "68" + "." + "00" each in its own span', html: '<span class="pp"><span>$</span><span>68</span><span>.</span><span>00</span></span>', secrets: ['68'] });
add({ id: 'Q15', sev: 'LEAK', title: '"$" and digits 2+ levels apart', html: '<div><span><b>$</b></span><span><em><i>68</i></em></span></div>', secrets: ['68'] });
add({ id: 'Q16', sev: 'LEAK', title: 'superscript cents "$68<sup>99</sup>"', html: '<span>$68<sup>99</sup></span>', secrets: ['68', '99'] });

// ---- element / attribute surfaces ----
add({ id: 'Q17', sev: 'LEAK', title: '<option> text, <option label>, <optgroup label>', html: '<select><optgroup label="Under $50"><option>$68.00</option><option label="$98">x</option></optgroup></select>', secrets: ['68', '98', '50'] });
add({ id: 'Q18', sev: 'LEAK', title: '<label>, <dl>, <table> order history, <output>', html: '<label>Gift wrap $6.00<input type="checkbox"></label><dl><dt>Total</dt><dd>$68.00</dd></dl><table><tr><td>Order #12</td><td>$1,299.00</td></tr></table><output>$97.00</output>', secrets: ['6.00', '68', '1,299', '97'] });
add({ id: 'Q19', sev: 'LEAK', title: 'tooltip/alt/aria-valuetext/placeholder/abbr/meter attrs', html: '<abbr title="$68.00">Price</abbr><img alt="Gift $98" src="x.png"><meter min="0" max="100" value="68" aria-valuetext="$68 of $100"></meter><input placeholder="$75.00"><span data-tooltip="Only $66">i</span>', secrets: ['68', '98', '75', '66', '100'], attrs: ['data-tooltip'] });
add({ id: 'Q20', sev: 'LEAK', title: '<input type=submit value>, <button> text', html: '<input type="submit" value="Pay $68.00"><button value="68">Buy for $98</button>', secrets: ['68', '98'] });
add({ id: 'Q21', sev: 'LEAK', title: '<input readonly value="$68.00"> (text input showing a price)', html: '<input class="amount" readonly value="$68.00">', secrets: ['68'] });
add({ id: 'Q22', sev: 'LEAK', title: 'input.value set by script (property, no attribute)', html: '<input id="q22" readonly>', action: async (c) => { c.doc.getElementById('q22').value = '$68.00'; }, secrets: ['68'] });
add({ id: 'Q23', sev: 'LEAK', title: '<textarea readonly> with a price', html: '<textarea readonly>Order total $68.00</textarea>', secrets: ['68'] });
add({ id: 'Q24', sev: 'LEAK', title: '<pre> receipt with a price', html: '<pre>Item      $68.00\nTotal     $98.00</pre>', secrets: ['68', '98'] });
add({ id: 'Q25', sev: 'LEAK', title: '<code> with a price', html: '<p>Use code <code>$68</code></p>', secrets: ['68'] });
add({ id: 'Q26', sev: 'RISK', title: 'contenteditable region with a price', html: '<div contenteditable="true">Gift note: budget $68.00</div>', secrets: ['68'] });
add({ id: 'Q27', sev: 'LEAK', title: 'price inside <svg><text>', html: '<svg><text x="0" y="10">$68.00</text></svg>', secrets: ['68'] });
add({ id: 'Q28', sev: 'LEAK', title: 'link text vs href query', html: '<a href="/s?max=68">Shop gifts $68 and under</a><a href="/p?price=98">View</a>', secrets: ['68'] });
add({ id: 'Q29', sev: 'LEAK', title: 'CSS ::before supplies "$", DOM holds only "68.00"', html: '<style>.amt::before{content:"$"}</style><span class="amt">68.00</span>', secrets: ['68'] });
add({ id: 'Q30', sev: 'RISK', title: 'data-* rendered by CSS attr(), changed after load (attribute not in OBSERVED_ATTRS)', html: '<style>.b::after{content:attr(data-amount)}</style><span class="b" id="q30" data-amount="">x</span>', action: async (c) => { await sleep(SETTLE_MS); c.doc.getElementById('q30').setAttribute('data-amount', '$68.00'); }, secrets: ['68'], attrs: ['data-amount'] });

// ---- dynamic / timing ----
add({ id: 'Q31', sev: 'LEAK', title: 'skeleton "$ --" then amount text node data -> "68.00" (characterData, digits only)', html: '<div class="pdp"><span class="cur">$</span><span class="amt" id="q31">--</span></div>', action: async (c) => { await sleep(SETTLE_MS); c.doc.getElementById('q31').firstChild.data = '68.00'; }, secrets: ['68'] });
add({ id: 'Q32', sev: 'LEAK', title: 'lone "$" rendered first, amount span appended later', html: '<div class="pdp" id="q32"><span class="cur">$</span></div>', action: async (c) => { await sleep(SETTLE_MS); const s = c.doc.createElement('span'); s.textContent = '68'; c.doc.getElementById('q32').appendChild(s); }, secrets: ['68'] });
add({ id: 'Q33', sev: 'LEAK', title: 'lone "USD" code rendered first, amount span appended later', html: '<div class="pdp" id="q33"><span class="cur">USD</span></div>', action: async (c) => { await sleep(SETTLE_MS); const s = c.doc.createElement('span'); s.textContent = '68.00'; c.doc.getElementById('q33').appendChild(s); }, secrets: ['68'] });
add({ id: 'Q57', sev: 'LEAK', title: 'digits-only text inserted where "$" sits in a sibling text node (no hold -> flash until debounce)', html: '<p class="tot">Total in $ <span id="q57">--</span></p>', action: async (c) => { await sleep(SETTLE_MS); c.doc.getElementById('q57').textContent = '68.00'; }, secrets: ['68'] });
add({ id: 'Q34', sev: 'LEAK', title: 'React re-render: textContent replaced 5x quickly', html: '<span class="money-x" id="q34">$10.00</span>', action: async (c) => { const el = c.doc.getElementById('q34'); for (const v of ['$68.00', '$98.00', '$120.00', '$68.00', '$77.00']) { el.textContent = v; await tick(); } }, secrets: ['10.00', '68', '98', '120', '77'] });
add({ id: 'Q35', sev: 'LEAK', title: 'textNode.data mutation on a plain label', html: '<span id="q35">Loading</span>', action: async (c) => { c.doc.getElementById('q35').firstChild.data = 'Now $68.00'; }, secrets: ['68'] });
add({ id: 'Q36', sev: 'LEAK', title: 'aria-live region update', html: '<div aria-live="polite" id="q36"></div>', action: async (c) => { c.doc.getElementById('q36').textContent = 'Cart total updated: $68.00'; }, secrets: ['68'] });
add({ id: 'Q37', sev: 'LEAK', title: 'document.title changes to include a price', html: '<p>x</p>', action: async (c) => { c.doc.title = 'Cart ($68.00) | Shop'; await tick(); }, check: (c) => (/68/.test(c.doc.title) ? 'title = ' + c.doc.title : null), secrets: [] });
add({ id: 'Q38', sev: 'LEAK', title: 'title attribute set dynamically', html: '<span id="q38">i</span>', action: async (c) => { c.doc.getElementById('q38').setAttribute('title', 'Only $68'); }, secrets: ['68'] });
add({ id: 'Q39', sev: 'LEAK', title: 'mutation storm: 1000 price nodes in 1 batch + 50 batches', html: '<div id="q39"></div>', action: async (c) => { const h = c.doc.getElementById('q39'); let s = ''; for (let i = 0; i < 1000; i++) s += '<div class="card"><span>$' + (68 + (i % 3)) + '.00</span></div>'; h.innerHTML = s; for (let i = 0; i < 50; i++) { const d = c.doc.createElement('div'); d.textContent = 'Deal $' + (68 + (i % 3)); h.appendChild(d); } }, secrets: ['68', '69', '70'] });
add({ id: 'Q40', sev: 'LEAK', title: 'removal and re-insertion of processed nodes; cloneNode of processed node', html: '<div id="q40"><p class="pr">Only $68.00</p></div>', action: async (c) => { await sleep(SETTLE_MS); const p = c.doc.querySelector('#q40 .pr'); p.remove(); await tick(); c.doc.getElementById('q40').appendChild(p); c.doc.getElementById('q40').appendChild(p.cloneNode(true)); }, secrets: ['68'] });
add({ id: 'Q41', sev: 'LEAK', title: 'shadow root attached AFTER host insertion (no mutation fired)', html: '<div id="q41"></div>', action: async (c) => { await sleep(SETTLE_MS); const sr = c.doc.getElementById('q41').attachShadow({ mode: 'open' }); sr.innerHTML = '<span>$68.00</span>'; }, secrets: ['68'] });
add({ id: 'Q42', sev: 'LEAK', title: 'content added inside an observed open shadow root (hold CSS cannot reach shadow tree)', html: '<div id="q42"></div>', setup: (c) => { c.doc.getElementById('q42').attachShadow({ mode: 'open' }).innerHTML = '<p>hello</p>'; }, action: async (c) => { await sleep(SETTLE_MS); c.doc.getElementById('q42').shadowRoot.querySelector('p').innerHTML = '<span>Only $68.00</span>'; }, secrets: ['68'] });
add({ id: 'Q43', sev: 'LEAK', title: 'host + open shadow root inserted together', html: '', action: async (c) => { const d = c.doc.createElement('div'); d.attachShadow({ mode: 'open' }).innerHTML = '<b>$68.00</b>'; c.doc.body.appendChild(d); }, secrets: ['68'] });

// ---- storefront locales ----
add({ id: 'Q44', sev: 'RISK', title: 'amazon.ca "$68.00" is CAD but gets a USD tier pill (expected •••)', host: 'www.amazon.ca', html: '<span class="a-price"><span class="a-offscreen">$68.00</span><span aria-hidden="true"><span class="a-price-symbol">$</span><span class="a-price-whole">68<span class="a-price-decimal">.</span></span><span class="a-price-fraction">00</span></span></span>', secrets: ['68'], check: (c) => (c.doc.querySelector('.gm-pill') ? 'tier pill shown for CAD price: ' + c.doc.querySelector('.gm-pill').textContent : null) });
add({ id: 'Q45', sev: 'RISK', title: 'amazon.com.au "$68.00" is AUD but gets a USD tier pill', host: 'www.amazon.com.au', html: '<span class="price">$68.00</span>', secrets: ['68'], check: (c) => (c.doc.querySelector('.gm-pill') ? 'tier pill shown for AUD price: ' + c.doc.querySelector('.gm-pill').textContent : null) });
add({ id: 'Q46', sev: 'LEAK', title: 'amazon.co.uk "£68.00", amazon.ca "CDN$ 68.00"', host: 'www.amazon.co.uk', html: '<span>£68.00</span><span>CDN$ 98.00</span>', secrets: ['68', '98'] });
add({ id: 'Q47', sev: 'LEAK', title: 'lululemon.ca/fr style "128,00 $"', host: 'shop.lululemon.com', html: '<span class="price-1jnQj">128,00 $</span>', secrets: ['128'] });

// ---- modes: peek, off/on ----
add({ id: 'Q48', sev: 'LEAK', title: 'peek reveal -> auto re-mask -> new content masked', html: '<p class="pr">Only $68.00</p>', flash: false, action: async (c) => {
  await sleep(SETTLE_MS);
  await c.send({ type: 'gm:peek' });
  if (!/\$68\.00/.test(visibleText(c.doc))) c.notes.push('peek did not reveal the price (functional)');
  const p = c.doc.createElement('p'); p.textContent = 'During peek $98.00'; c.doc.body.appendChild(p);
  await sleep(c.GM.C.PEEK_MS + 300);
  const p2 = c.doc.createElement('p'); p2.textContent = 'After peek $77.00'; c.doc.body.appendChild(p2);
}, secrets: ['68', '98', '77'] });
add({ id: 'Q49', sev: 'LEAK', title: 'settings off -> on -> new content', html: '<p>Only $68.00</p>', flash: false, action: async (c) => {
  await sleep(SETTLE_MS);
  await c.setSettings({ enabled: false });
  const p = c.doc.createElement('p'); p.textContent = 'While off $98.00'; c.doc.body.appendChild(p);
  await c.setSettings({ enabled: true });
  const p2 = c.doc.createElement('p'); p2.textContent = 'After on $77.00'; c.doc.body.appendChild(p2);
}, secrets: ['68', '98', '77'] });
add({ id: 'Q50', sev: 'LEAK', title: 'page strips html[data-gm-state] / sets it to "off"', html: '<p>Only $68.00</p>', action: async (c) => { c.doc.documentElement.removeAttribute('data-gm-state'); await tick(); c.doc.documentElement.setAttribute('data-gm-state', 'off'); await tick(); }, check: (c) => { const s = c.doc.documentElement.getAttribute('data-gm-state'); return s === 'ready' ? null : 'state not restored: ' + s; }, secrets: ['68'] });

// ---- pre-hide state machine ----
add({ id: 'Q51', sev: 'LEAK', title: 'pending set synchronously at script evaluation; prehide hides body while pending', html: null, custom: async () => {
  const c = await boot('www.example-shop.com', { hangStorage: true, noWait: true, initialHtml: '<!doctype html><html><head></head><body><p>Only $68.00</p></body></html>' });
  const errs = [];
  if (c.syncState !== 'pending') errs.push('state right after content.js = ' + c.syncState);
  const cs = c.win.getComputedStyle(c.doc.body);
  if (cs.visibility !== 'hidden' && cs.opacity !== '0') errs.push('body computed visibility=' + cs.visibility + ' opacity=' + cs.opacity);
  if (findSecrets(visibleText(c.doc), ['68']).length) errs.push('price visible while pending');
  c.win.close();
  return errs;
} });
add({ id: 'Q52', sev: 'RISK', title: 'settings hang > PREHIDE_MAX_MS -> failed: plain-text prices outside price-ish classes become visible', html: null, custom: async () => {
  const c = await boot('www.example-shop.com', { hangStorage: true, noWait: true, initialHtml: '<!doctype html><html><head></head><body><p>Only $68.00 today</p><span class="price">$98.00</span></body></html>' });
  await sleep(c.GM.C.PREHIDE_MAX_MS + 200);
  const errs = [];
  const st = c.doc.documentElement.getAttribute('data-gm-state');
  if (st !== 'failed') errs.push('state after timeout = ' + st + ' (expected failed)');
  const hits = findSecrets(visibleText(c.doc), ['68', '98']);
  if (hits.length) errs.push('visible in failed state: ' + hits.join(','));
  c.win.close();
  return errs;
} });
add({ id: 'Q53', sev: 'LEAK', title: 'thrown error in startMasking ends in "failed" (not "ready"); price classes hidden', html: null, custom: async () => {
  const c = await boot('www.example-shop.com', { afterScript: { 'src/sites.js': 'GM.sites.configFor = () => { throw new Error("boom"); };' }, initialHtml: '<!doctype html><html><head></head><body><span class="price">$98.00</span></body></html>' });
  await sleep(100);
  const errs = [];
  const st = c.doc.documentElement.getAttribute('data-gm-state');
  if (st !== 'failed') errs.push('state = ' + st + ' (expected failed)');
  const hits = findSecrets(visibleText(c.doc), ['98']);
  if (hits.length) errs.push('price-class element visible in failed state');
  c.win.close();
  return errs;
} });
add({ id: 'Q54', sev: 'RISK', title: 'after a thrown error (failed), later plain-text prices are never masked (observer never started)', html: null, custom: async () => {
  const c = await boot('www.example-shop.com', { afterScript: { 'src/sites.js': 'GM.sites.configFor = () => { throw new Error("boom"); };' } });
  await sleep(100);
  const p = c.doc.createElement('p'); p.textContent = 'Only $68.00 today'; c.doc.body.appendChild(p);
  await sleep(SETTLE_MS);
  const errs = [];
  if (findSecrets(visibleText(c.doc), ['68']).length) errs.push('plain-text price visible in failed state');
  c.win.close();
  return errs;
} });
add({ id: 'Q55', sev: 'LEAK', title: 'a content-script module failing to load (mask.js) must not end in "ready" with prices visible', html: null, custom: async () => {
  const c = await boot('www.example-shop.com', { omit: ['src/mask.js'], initialHtml: '<!doctype html><html><head></head><body><p>Only $68.00 today</p></body></html>' });
  await sleep(SETTLE_MS);
  const errs = [];
  const st = c.doc.documentElement.getAttribute('data-gm-state');
  if (findSecrets(visibleText(c.doc), ['68']).length) errs.push('price visible, state = ' + st);
  c.win.close();
  return errs;
} });
add({ id: 'Q56', sev: 'LEAK', title: 'static page (content present before the first full pass)', html: null, custom: async () => {
  const body = '<p>Was $98 Now $68</p><span class="product-price">\n      $\n      58.00\n    </span><input readonly value="$48.00"><pre>Total $38.00</pre>';
  const c = await boot('www.example-shop.com', { initialHtml: '<!doctype html><html><head><title>Gift $28.00</title></head><body>' + body + '</body></html>' });
  await sleep(SETTLE_MS);
  const errs = [];
  const hits = findSecrets(visibleText(c.doc) + ' ' + exposedAttrs(c.doc), ['98', '68', '58', '48', '38', '28']);
  if (hits.length) errs.push('visible: ' + hits.join(','));
  c.win.close();
  return errs;
} });

// ---- overmask probes (expected: text unchanged / tier rather than •••) ----
const OVER = [
  ['O01', 'Size US 8 · 100% cotton · Pack of 2 · Model RX100', 'Size US 8 · 100% cotton · Pack of 2 · Model RX100'],
  ['O02', 'Rated 4.8 out of 5 (1,299 reviews)', 'Rated 4.8 out of 5 (1,299 reviews)'],
  ['O03', 'Ships in 2-3 business days', 'Ships in 2-3 business days'],
  ['O04', 'EU 42 / UK 8', 'EU 42 / UK 8'],
];
for (const [id, text, want] of OVER) {
  add({ id, sev: 'OVERMASK', title: 'non-price text untouched: "' + text + '"', html: '<p class="o">' + text + '</p>', secrets: [], flash: false, check: (c) => { const got = c.doc.querySelector('.o').textContent; return got === want ? null : 'changed to ' + JSON.stringify(got); } });
}
add({ id: 'O05', sev: 'OVERMASK', title: '"Qty 2 × $34.00 = $68.00": unit price masked as installment (expected tier)', html: '<div class="o">Qty 2 × $34.00 = $68.00</div>', secrets: ['34', '68'], flash: false, check: (c) => { const n = c.doc.querySelectorAll('.o .gm-pill').length; return n === 2 ? null : n + ' tier pill(s); unit price shown as •••'; } });
add({ id: 'O06', sev: 'RISK', title: '"Spend $150 get $20": reward amount gets a tier pill (expected •••)', html: '<div class="o">Spend $150 get $20</div>', secrets: [], flash: false, check: (c) => (c.doc.querySelector('.o .gm-pill') ? 'reward shown as ' + c.doc.querySelector('.o .gm-pill').textContent : null) });
add({ id: 'O07', sev: 'OVERMASK', title: 'data-price="$68" on a JS hook is rewritten (may break site JS)', html: '<button class="o" data-price="$68.00">Add</button>', secrets: [], flash: false, check: (c) => { const v = c.doc.querySelector('.o').getAttribute('data-price'); return v === '$68.00' ? null : 'data-price rewritten to ' + JSON.stringify(v); } });

// ---- static checks on popup / manifest / passcode ----
add({ id: 'S01', sev: 'LEAK', title: 'popup.html does not load tiers.js; manifest has no web_accessible_resources', html: null, custom: async () => {
  const errs = [];
  const ph = fs.readFileSync(path.join(ROOT, 'popup/popup.html'), 'utf8');
  if (/tiers\.js/.test(ph)) errs.push('popup.html references tiers.js');
  if (/\$\s*\d/.test(ph)) errs.push('popup.html contains a $ amount');
  if (manifest.web_accessible_resources) errs.push('manifest exposes web_accessible_resources');
  return errs;
} });
add({ id: 'S02', sev: 'LEAK', title: 'passcode stored only as salted SHA-256 hex', html: null, custom: async () => {
  const errs = [];
  const store = {};
  const sandbox = { chrome: { storage: { sync: { get: async (k) => Object.fromEntries(k.filter((x) => x in store).map((x) => [x, store[x]])), set: async (o) => Object.assign(store, o) }, onChanged: { addListener() {} } } }, crypto: globalThis.crypto, TextEncoder };
  const vm = require('vm');
  vm.createContext(sandbox);
  sandbox.globalThis = sandbox;
  for (const f of ['src/consts.js', 'src/settings.js']) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), sandbox);
  await sandbox.GM.settings.setPasscode('hunter2pass');
  const dump = JSON.stringify(store);
  if (dump.includes('hunter2pass')) errs.push('plaintext passcode in storage');
  if (!/^[0-9a-f]{64}$/.test(store.passHash || '')) errs.push('passHash not 64 hex: ' + store.passHash);
  if (!/^[0-9a-f]{32}$/.test(store.passSalt || '')) errs.push('passSalt not 32 hex');
  if (!(await sandbox.GM.settings.verifyPasscode('hunter2pass'))) errs.push('verify failed for correct pass');
  if (await sandbox.GM.settings.verifyPasscode('hunter2pasS')) errs.push('verify accepted wrong pass');
  return errs;
} });
add({ id: 'S03', sev: 'RISK', title: 'about:blank / srcdoc iframes get the content script (manifest match_about_blank / match_origin_as_fallback)', html: null, custom: async () => {
  const cs = manifest.content_scripts[0];
  return cs.match_about_blank || cs.match_origin_as_fallback ? [] : ['content_scripts lacks match_about_blank/match_origin_as_fallback: srcdoc/about:blank/document.write iframes are never masked'];
} });

// ---- round 2: new code paths (MAIN-world hook, idle sweep, regional currency, editable blur, readonly rewrite) ----
const pageScript = (c, fn) => fn(c.win, c.doc); // stands in for a page script (same realm as main-world.js)
add({ id: 'N01', sev: 'LEAK', title: 'page swallows gm:shadow / gm:value / input / change (window capture + stopImmediatePropagation) then attaches a shadow root and sets a readonly value', html: '<div id="n01h"></div><input id="n01i" readonly>', action: async (c) => {
  pageScript(c, (w) => { for (const t of ['gm:shadow', 'gm:value', 'input', 'change']) w.addEventListener(t, (e) => e.stopImmediatePropagation(), true); });
  await sleep(SETTLE_MS);
  c.doc.getElementById('n01h').attachShadow({ mode: 'open' }).innerHTML = '<span>$68.00</span>';
  c.doc.getElementById('n01i').value = '$98.00';
  await sleep(800);
}, secrets: ['68', '98'] });
add({ id: 'N02', sev: 'RISK', title: 'hook bypass: native attachShadow from another realm (iframe) on a connected host; only the idle sweep can find it (time visible measured)', html: null, custom: async () => {
  const c = await boot('www.example-shop.com', {});
  const f = c.doc.createElement('iframe'); c.doc.body.appendChild(f);
  const h = c.doc.createElement('div'); c.doc.body.appendChild(h);
  await sleep(SETTLE_MS);
  const t0 = Date.now();
  f.contentWindow.Element.prototype.attachShadow.call(h, { mode: 'open' });
  h.shadowRoot.innerHTML = '<b>$68.00</b>';
  let ms = null;
  while (Date.now() - t0 < 6000) { await sleep(10); if (!findSecrets(visibleText(c.doc), ['68']).length) { ms = Date.now() - t0; break; } }
  c.win.close();
  if (ms == null) return ['still visible after 6 s'];
  return { errs: ms > 50 ? ['visible for ~' + ms + ' ms until the idle sweep masked it'] : [], notes: ['masked after ' + ms + ' ms'] };
} });
add({ id: 'N03', sev: 'RISK', title: 'contenteditable price: page-driven focus() (autofocus editors) removes the blur with no user action', html: '<div contenteditable="true" tabindex="0" id="n03">Gift budget $68.00</div>', flash: false, action: async (c) => { await sleep(SETTLE_MS); if (findSecrets(visibleText(c.doc), ['68']).length) c.notes.push('not blurred before focus'); pageScript(c, () => c.doc.getElementById('n03').focus()); await tick(); }, secrets: ['68'] });
add({ id: 'N04', sev: 'OVERMASK', title: 'readonly field rewrite: page script reading input.value gets the label (breaks client-side totals/validation)', html: '<form><input id="n04" name="amt" readonly value="$68.00"></form>', secrets: ['68'], flash: false, check: (c) => { const v = c.doc.getElementById('n04').value; return v === '$68.00' ? null : 'page now reads input.value = ' + JSON.stringify(v); } });
add({ id: 'N05', sev: 'RISK', title: 'Canadian store on a .ca domain, <html lang="en">, no currency meta: bare "$" treated as USD', host: 'www.maplegifts.ca', html: '<span class="money-x">$68.00</span>', secrets: ['68'], flash: false, check: (c) => (c.doc.querySelector('.gm-pill') ? 'CAD price shown as ' + c.doc.querySelector('.gm-pill').textContent : null) });
add({ id: 'N06', sev: 'RISK', title: 'currency declared only in JSON-LD (priceCurrency CAD): bare "$" treated as USD', html: '<script type="application/ld+json">{"@type":"Product","offers":{"price":"68.00","priceCurrency":"CAD"}}</script><span class="money-x">$68.00</span>', secrets: ['68'], flash: false, check: (c) => (c.doc.querySelector('.gm-pill') ? 'CAD price shown as ' + c.doc.querySelector('.gm-pill').textContent : null) });
add({ id: 'N07', sev: 'LEAK', title: 'regional signals honoured: lang=en-CA / og:price:currency=CAD / path /en-au/ -> •••, not a tier', html: null, custom: async () => {
  const errs = [];
  const variants = [
    ['lang', { initialHtml: '<!doctype html><html lang="en-CA"><head></head><body></body></html>' }],
    ['og meta', { initialHtml: '<!doctype html><html lang="en"><head><meta property="og:price:currency" content="CAD"></head><body></body></html>' }],
    ['path', { path: '/en-au/p/1' }],
  ];
  for (const [name, o] of variants) {
    const c = await boot('www.example-shop.com', o);
    const d = c.doc.createElement('div'); d.innerHTML = '<span>$68.00</span>'; c.doc.body.appendChild(d);
    await sleep(SETTLE_MS);
    if (c.doc.querySelector('.gm-pill')) errs.push(name + ': tier pill shown');
    if (findSecrets(visibleText(c.doc), ['68']).length) errs.push(name + ': visible');
    c.win.close();
  }
  return errs;
} });
add({ id: 'N08', sev: 'LEAK', title: 'price-ish element, whole-dollar amount, currency drawn by an icon (no $ text, no cents)', html: '<span class="product-price"><svg class="icon-dollar" width="8" height="8"></svg>68</span>', secrets: ['68'] });
add({ id: 'N09', sev: 'LEAK', title: 'CSS ::before "$" on a SIBLING element, amount in a plain span', html: '<style>.cur::before{content:"$"}</style><span class="cur"></span><span class="amt">68.00</span>', secrets: ['68'] });
add({ id: 'N10', sev: 'LEAK', title: 'previous fixes hold for content present at the first full pass (fr-CA, whitespace, $-20, readonly, pre, textarea)', html: null, custom: async () => {
  const body = '<p>68,00 $</p><span>\n      $\n      58.00\n</span><p>Refund $-27.00</p><input readonly value="$48.00"><pre>Total $38.00</pre><textarea readonly>Due $18.00</textarea>';
  const c = await boot('www.example-shop.com', { initialHtml: '<!doctype html><html><head></head><body>' + body + '</body></html>' });
  await sleep(SETTLE_MS);
  const hits = findSecrets(visibleText(c.doc) + ' ' + exposedAttrs(c.doc), ['68', '58', '27', '48', '38', '18']);
  c.win.close();
  return hits.length ? ['visible: ' + hits.join(',')] : [];
} });
add({ id: 'N11', sev: 'LEAK', title: 'storage hang: defaults applied after timeout (masked, state failed/degraded), late real settings then clear it', html: null, custom: async () => {
  let release;
  const c = await boot('www.example-shop.com', { noWait: true, initialHtml: '<!doctype html><html><head></head><body><p>Only $68.00 today</p></body></html>', storageGate: new Promise((r) => { release = r; }) });
  await sleep(1800);
  const errs = [];
  if (findSecrets(visibleText(c.doc), ['68']).length) errs.push('price visible after settings timeout');
  const st1 = c.doc.documentElement.getAttribute('data-gm-state');
  release();
  await sleep(300);
  const st2 = c.doc.documentElement.getAttribute('data-gm-state');
  if (findSecrets(visibleText(c.doc), ['68']).length) errs.push('price visible after late settings');
  c.win.close();
  return { errs, notes: ['state after timeout = ' + st1 + ', after late settings = ' + st2] };
} });

// ---- performance (informational: never fails; timings printed as notes) ----
function cardsHtml(n) { let s = ''; for (let i = 0; i < n; i++) s += '<div class="product-card"><a href="/p/' + i + '">Gift ' + i + '</a><span class="price"><s>$' + (90 + (i % 50)) + '.00</s> $' + (40 + (i % 700)) + '.00</span><span class="installment">or 4 payments of $' + (10 + (i % 9)) + '.00</span></div>'; return s; }
add({ id: 'P01', sev: 'INFO', title: 'perf: 2000-card listing present at first full pass (script eval -> ready)', html: null, custom: async () => {
  const t0 = Date.now();
  const c = await boot('www.example-shop.com', { initialHtml: '<!doctype html><html><head></head><body><div id="grid">' + cardsHtml(2000) + '</div></body></html>' });
  const t = Date.now() - t0;
  const leak = findSecrets(visibleText(c.doc), ['40.00', '41.00', '90.00']).length;
  c.win.close();
  return { errs: leak ? ['prices visible'] : [], notes: ['boot+first pass ' + t + ' ms (jsdom)'] };
} });
add({ id: 'P02', sev: 'INFO', title: 'perf: 1000-card mutation storm (insert -> fully masked and released) + idle sweep overhead over 3 s on 3000 cards', html: null, custom: async () => {
  const c = await boot('www.example-shop.com', {});
  const g = c.doc.createElement('div'); c.doc.body.appendChild(g);
  const t0 = Date.now();
  g.innerHTML = cardsHtml(1000);
  let ms = null;
  while (Date.now() - t0 < 20000) { await sleep(5); if (!c.doc.querySelector('[data-gm-pending]') && !findSecrets(visibleText(c.doc), ['40.00', '41.00']).length) { ms = Date.now() - t0; break; } }
  const g2 = c.doc.createElement('div'); g2.innerHTML = cardsHtml(2000); c.doc.body.appendChild(g2);
  const t1 = Date.now();
  let ms2 = null;
  while (Date.now() - t1 < 30000) { await sleep(10); if (!c.doc.querySelector('[data-gm-pending]') && !findSecrets(visibleText(c.doc), ['40.00', '41.00']).length) { ms2 = Date.now() - t1; break; } }
  await sleep(1000);
  const cpu0 = process.cpuUsage();
  let maxLag = 0; let last = Date.now();
  const iv = setInterval(() => { const n = Date.now(); maxLag = Math.max(maxLag, n - last - 10); last = n; }, 10);
  await sleep(3000);
  clearInterval(iv);
  const cpu = process.cpuUsage(cpu0);
  c.win.close();
  return { errs: ms == null ? ['storm never settled'] : [], notes: ['1000-card storm settled in ' + ms + ' ms', '2000-card append settled in ' + ms2 + ' ms', 'then idle 3 s on 3000 cards: CPU ' + Math.round((cpu.user + cpu.system) / 1000) + ' ms, max timer lag ' + maxLag + ' ms'] };
} });

// ------------------------------------------------------------------ runner

async function runCase(def) {
  if (def.custom) { const r = await def.custom(); return Array.isArray(r) ? { errs: r, notes: [] } : r; }
  const errs = [];
  const notes = [];
  const c = await boot(def.host, {});
  c.notes = notes;
  try {
    if (c.doc.documentElement.getAttribute('data-gm-state') !== 'ready') errs.push('boot state ' + c.doc.documentElement.getAttribute('data-gm-state'));
    const wrap = c.doc.createElement('div');
    wrap.id = 'qa-root';
    if (def.html) wrap.innerHTML = def.html;
    if (def.setup) { c.doc.body.appendChild(wrap); def.setup(c); }
    else c.doc.body.appendChild(wrap);
    const secrets = def.secrets || [];
    const scan = (when) => {
      const hits = findSecrets(visibleText(c.doc), secrets);
      if (hits.length) errs.push(when + ': visible ' + hits.join(',') + (VERBOSE ? ' :: ' + JSON.stringify(visibleText(c.doc).slice(0, 300)) : ''));
      // tooltips / alt / AT names need a hover or AT within the debounce window: only checked once settled
      if (when.startsWith('flash')) return;
      const ah = findSecrets(exposedAttrs(c.doc, def.attrs), secrets);
      if (ah.length) errs.push(when + ': exposed in attribute/title ' + ah.join(','));
    };
    if (def.flash) { await tick(); scan('flash(after insert, before debounce)'); }
    if (def.action) {
      // watch for a flash during the action: sample right after each MO round
      const watchFlash = def.flash;
      const p = def.action(c);
      if (watchFlash) {
        let done = false;
        p.then(() => { done = true; }, () => { done = true; });
        let flashed = null;
        while (!done) {
          await tick();
          const hits = findSecrets(visibleText(c.doc), secrets);
          if (hits.length && !flashed) flashed = hits.join(',');
          await sleep(5);
        }
        await tick();
        const hits = findSecrets(visibleText(c.doc), secrets);
        if (hits.length && !flashed) flashed = hits.join(',');
        if (flashed) errs.push('flash(during/after action, before debounce): visible ' + flashed);
      } else await p;
    }
    await sleep(SETTLE_MS);
    scan('settled');
    if (def.check) { const r = def.check(c); if (r) errs.push(r); }
    if (VERBOSE) notes.push('text=' + JSON.stringify(visibleText(c.doc).slice(0, 200)));
  } catch (e) {
    errs.push('exception: ' + e.message);
  } finally {
    c.win.close();
  }
  return { errs: Array.from(new Set(errs)), notes };
}

(async () => {
  const results = [];
  for (const def of CASES) {
    if (ONLY && !ONLY.test(def.id)) continue;
    let r;
    try { r = await runCase(def); } catch (e) { r = { errs: ['harness exception: ' + e.message], notes: [] }; }
    const ok = r.errs.length === 0;
    results.push({ def, ok, r });
    const tag = ok ? 'pass' : 'FAIL';
    console.log(`${tag.padEnd(4)} ${def.id} [${def.sev}] ${def.title}`);
    for (const e of r.errs) console.log('       - ' + e);
    for (const n of r.notes) console.log('       note: ' + n);
  }
  const by = (sev, ok) => results.filter((x) => x.def.sev === sev && x.ok === ok).length;
  console.log('\nqa.test.js summary:');
  for (const sev of ['LEAK', 'RISK', 'OVERMASK', 'INFO']) console.log(`  ${sev.padEnd(8)} ${by(sev, true)} passed, ${by(sev, false)} failed`);
  const leakFails = results.filter((x) => x.def.sev === 'LEAK' && !x.ok).map((x) => x.def.id);
  if (leakFails.length) console.log('  LEAK failures: ' + leakFails.join(', '));
  process.exit(leakFails.length ? 1 : 0);
})();
