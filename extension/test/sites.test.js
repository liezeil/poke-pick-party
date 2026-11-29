// sites.test.js: loads each realistic fixture in jsdom under its real hostname, runs ALL content scripts in
// manifest order (window.eval, like Chrome's isolated world), then checks for leaks and per-site expectations.
// Exits non-zero on failure.
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const { assertNoLeak, LEAK_RX } = require('./leak.js');

const ROOT = path.join(__dirname, '..');
const FIX = path.join(__dirname, 'fixtures');
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));
const SCRIPTS = manifest.content_scripts[0].js.map((f) => [f, fs.readFileSync(path.join(ROOT, f), 'utf8')]);
const CSS = manifest.content_scripts[0].css.map((f) => fs.readFileSync(path.join(ROOT, f), 'utf8')).join('\n');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SETTLE_MS = 700; // > DEBOUNCE_MS + IDLE_TIMEOUT_MS

// Attributes that are shown to users (tooltips, screen readers, inputs) and must never carry a $ amount.
const CHECK_ATTRS = ['aria-label', 'aria-valuetext', 'aria-description', 'title', 'alt', 'placeholder', 'value', 'label'];

// ------------------------------------------------------------------ boot one page

async function boot(file, url, storage) {
  const html = fs.readFileSync(path.join(FIX, file), 'utf8');
  const dom = new JSDOM(html, { url, runScripts: 'outside-only', pretendToBeVisual: true });
  const win = dom.window;
  const store = Object.assign({}, storage || {});
  const changeListeners = [];
  win.chrome = {
    runtime: { lastError: undefined, sendMessage: (_m, cb) => cb && cb(), onMessage: { addListener() {} } },
    storage: {
      sync: {
        get: async (keys) => Object.fromEntries((keys || []).filter((k) => k in store).map((k) => [k, store[k]])),
        set: async (o) => Object.assign(store, o),
      },
      onChanged: { addListener: (f) => changeListeners.push(f), removeListener() {} },
    },
  };
  // the extension CSS, so computed-style checks behave like Chrome
  const st = win.document.createElement('style');
  st.textContent = CSS;
  win.document.head.appendChild(st);
  for (const [name, src] of SCRIPTS) {
    try { win.eval(src + '\n//# sourceURL=' + name); } catch (e) { throw new Error('script ' + name + ' threw: ' + e.message); }
  }
  const de = win.document.documentElement;
  for (let i = 0; i < 300 && de.getAttribute('data-gm-state') !== 'ready'; i++) await sleep(10);
  assert.strictEqual(de.getAttribute('data-gm-state'), 'ready', 'page reached ready');
  const setSettings = async (patch) => {
    Object.assign(store, patch);
    const changes = Object.fromEntries(Object.keys(patch).map((k) => [k, { newValue: patch[k] }]));
    for (const f of changeListeners) f(changes, 'sync');
    await sleep(30);
  };
  return { dom, win, doc: win.document, GM: win.GM, setSettings };
}

// ------------------------------------------------------------------ helpers

function helpers(doc, GM) {
  const C = GM.C;
  const $ = (sel) => {
    const el = doc.querySelector(sel);
    assert.ok(el, 'element exists: ' + sel);
    return el;
  };
  const pills = (el) => Array.from(el.querySelectorAll('.' + C.CLS_PILL)).map((p) => p.textContent);
  return {
    C, $,
    pills,
    // element shows exactly one tier pill with the expected label (and no raw digits around it)
    pill(sel, label) {
      const el = $(sel);
      const ps = el.matches('.' + C.CLS_PILL) ? [el.textContent] : pills(el);
      assert.deepStrictEqual(ps, [label], sel + ' pills ' + JSON.stringify(ps) + ' text ' + JSON.stringify(el.textContent));
    },
    masked(sel) {
      const el = $(sel);
      const isMask = el.matches('.' + C.CLS_MASK) || el.querySelector('.' + C.CLS_MASK);
      assert.ok(isMask, sel + ' is masked, text ' + JSON.stringify(el.textContent));
      assert.deepStrictEqual(pills(el), [], sel + ' has no tier pill');
      // counts like "4 payments" may stay; amounts (currency+digits, or d.dd) may not
      assert.ok(!LEAK_RX.test(el.textContent) && !/\d[.,]\d\d(?!\d)|\d{2,}/.test(el.textContent), sel + ' shows no amount: ' + JSON.stringify(el.textContent));
    },
    blurred(sel) {
      const el = $(sel);
      assert.ok(el.closest('.' + C.CLS_BLUR) || el.querySelector('.' + C.CLS_BLUR), sel + ' is blurred');
    },
    notBlurred(sel) {
      assert.ok(!$(sel).closest('.' + C.CLS_BLUR), sel + ' is not blurred (stays clickable)');
    },
    hidden(sel) {
      assert.ok($(sel).closest('.' + C.CLS_HIDE), sel + ' is hidden');
    },
    dimmed(sel, yes = true) {
      assert.strictEqual($(sel).classList.contains(C.CLS_DIM), yes, sel + (yes ? ' dimmed' : ' not dimmed'));
    },
  };
}

function assertAttrsClean(doc, label) {
  for (const el of doc.querySelectorAll('*')) {
    for (const a of Array.from(el.attributes)) {
      const n = a.name.toLowerCase();
      if (!(CHECK_ATTRS.includes(n) || n.startsWith('data-'))) continue;
      assert.ok(!LEAK_RX.test(a.value), `${label}: <${el.tagName.toLowerCase()} ${n}="${a.value}">`);
    }
  }
  assert.ok(!LEAK_RX.test(doc.title), `${label}: document.title "${doc.title}"`);
}

function assertNoNestedDim(doc, C) {
  assert.strictEqual(doc.querySelectorAll('.' + C.CLS_DIM + ' .' + C.CLS_DIM).length, 0, 'no nested dimming');
}

// Shopify-style cart drawer dropped in after load (the "cart drawer opening" case).
const DRAWER = `
<div class="cart-drawer drawer is-open" id="t-drawer" role="dialog" aria-label="Your cart, subtotal $166.00">
  <div class="drawer__header"><h2>Your cart</h2></div>
  <div class="cart-item"><span class="cart-item__name">Gift A</span>
    <div class="cart-item__price-wrapper"><span class="price price--end" id="t-drawer-line">$98.00</span></div></div>
  <div class="cart-item"><span class="cart-item__name">Gift B</span>
    <div class="cart-item__price-wrapper"><s class="cart-item__old-price">$90.00</s> <span class="price price--end">$68.00</span></div></div>
  <div class="drawer__footer">
    <div class="totals"><h2 class="totals__subtotal">Subtotal</h2><p class="totals__subtotal-value" id="t-drawer-sub">$166.00 USD</p></div>
    <div class="cart-drawer__shipping"><span>Shipping</span> <span id="t-drawer-ship">$9.95</span></div>
    <div class="totals"><h2 class="totals__total">Estimated total</h2><p class="totals__total-value" id="t-drawer-total">$175.95 USD</p></div>
    <div class="free-shipping-bar">Spend $34.00 more for free shipping</div>
    <shopify-payment-terms>Pay in 4 interest-free installments of $43.98</shopify-payment-terms>
    <button type="submit" name="checkout" aria-label="Check out - $175.95">Check out</button>
  </div>
</div>`;

async function dynamicChecks(ctx, spec) {
  const { doc, GM } = ctx;
  const h = helpers(doc, GM);
  // simulated infinite scroll: a new card appended into the grid
  if (spec.scroll) {
    const host = h.$(spec.scroll.into);
    const tmp = doc.createElement('div');
    tmp.innerHTML = spec.scroll.html;
    while (tmp.firstChild) host.appendChild(tmp.firstChild);
  }
  // cart drawer opens
  const d = doc.createElement('div');
  d.innerHTML = DRAWER;
  doc.body.appendChild(d.firstElementChild);
  await sleep(SETTLE_MS);
  assertNoLeak(doc, spec.name + ' after dynamic nodes');
  assertAttrsClean(doc, spec.name + ' after dynamic nodes');
  h.pill('#t-drawer-line', 'Tier 2');
  h.masked('#t-drawer-sub');
  h.masked('#t-drawer-ship');
  h.pill('#t-drawer-total', 'Tier 4');
  h.hidden('#t-drawer shopify-payment-terms');
  if (spec.scroll) {
    h.dimmed(spec.scroll.card, true);
    assertNoNestedDim(doc, h.C);
  }
  // a price that changes in place (variant switch) is re-masked
  if (spec.mutate) {
    const el = h.$(spec.mutate.sel);
    el.textContent = spec.mutate.text;
    await sleep(SETTLE_MS);
    assertNoLeak(doc, spec.name + ' after in-place price change');
    h.pill(spec.mutate.sel, spec.mutate.label);
  }
}

// Turning masking off removes every site class (blur/hide/dim) and restores prices; on again re-applies.
async function offOnToggle(ctx, overSel, name) {
  const { doc } = ctx;
  const C = ctx.GM.C;
  const blurBefore = doc.querySelectorAll('.' + C.CLS_BLUR).length;
  assert.ok(blurBefore > 0, name + ': something is blurred');
  await ctx.setSettings({ enabled: false });
  for (const cls of [C.CLS_BLUR, C.CLS_HIDE, C.CLS_DIM, C.CLS_PILL, C.CLS_MASK]) {
    assert.strictEqual(doc.querySelectorAll('.' + cls).length, 0, name + ': off removes .' + cls);
  }
  await ctx.setSettings({ enabled: true });
  assert.strictEqual(doc.querySelectorAll('.' + C.CLS_BLUR).length, blurBefore, name + ': on restores blur');
  assert.ok(doc.querySelector(overSel).classList.contains(C.CLS_DIM), name + ': on restores dim');
  assertNoLeak(doc, name + ' after off/on');
}

async function dimToggle(ctx, overSel, name) {
  const h = helpers(ctx.doc, ctx.GM);
  h.dimmed(overSel, true);
  await ctx.setSettings({ dimOverBudget: false });
  assert.strictEqual(ctx.doc.querySelectorAll('.' + h.C.CLS_DIM).length, 0, name + ': dim off removes all dimming');
  await ctx.setSettings({ dimOverBudget: true });
  h.dimmed(overSel, true);
}

// ------------------------------------------------------------------ cases

const CASES = require('./fixtures/cases.js');

// ------------------------------------------------------------------ run

let pass = 0;
let fail = 0;

(async () => {
  // config sanity
  {
    const ctx = await boot('shopify-product.html', 'https://www.cozyknitgoods.com/products/x');
    const S = ctx.GM.sites;
    try {
      assert.strictEqual(S.configFor('shop.lululemon.com').id, 'lululemon');
      assert.strictEqual(S.configFor('www.amazon.com').id, 'amazon');
      assert.strictEqual(S.configFor('amazon.com').id, 'amazon');
      assert.strictEqual(S.configFor('www.on.com').id, 'on');
      assert.strictEqual(S.configFor('www.on-running.com').id, 'on');
      assert.strictEqual(S.configFor('arcteryx.com').id, 'arcteryx');
      assert.strictEqual(S.configFor('notamazon.com').id, 'generic');
      assert.strictEqual(S.configFor('lemon.com').id, 'generic');
      assert.strictEqual(S.configFor('').id, 'generic');
      const cfg = S.configFor('www.amazon.com');
      for (const k of ['priceSelectors', 'maskSelectors', 'blurSelectors', 'hideSelectors', 'softMaskSelectors', 'softBlurSelectors', 'summaryRowSelectors', 'facetGroupSelectors', 'facetHeadingSelectors']) {
        for (const sel of cfg[k]) ctx.doc.querySelectorAll(sel); // throws on a selector jsdom/Chrome cannot parse
      }
      ctx.doc.querySelectorAll(cfg.cardSelector);
      ctx.doc.querySelectorAll(cfg.cardPriceSelector);
      for (const sp of cfg.splitPrice) ctx.doc.querySelectorAll(sp.container + ',' + (sp.parts || '*'));
      assert.ok(cfg.priceSelectors.includes('.grand-total-price'), 'cartTotalSelectors merged into priceSelectors');
      assert.ok(cfg.maskSelectors.includes('#sc-subtotal-amount-activecart'), 'cartMaskSelectors merged into maskSelectors');
      pass++;
    } catch (e) {
      fail++;
      console.error('FAIL sites: config', '\n   ', e.stack.split('\n').slice(0, 4).join('\n    '));
    }
    ctx.win.close();
  }

  // regional currency: bare "$" on non-US storefronts is never tiered (QA Q44/Q45)
  {
    let ctx = null;
    try {
      ctx = await boot('amazon-product.html', 'https://www.amazon.ca/dp/B000TEST');
      const S = ctx.GM.sites;
      assert.strictEqual(S.configFor('www.amazon.com').currency, 'USD');
      assert.strictEqual(S.configFor('www.amazon.ca').currency, 'CAD');
      assert.strictEqual(S.configFor('www.amazon.ca').id, 'amazon'); // selectors still amazon's
      assert.strictEqual(S.configFor('www.amazon.com.au').currency, 'AUD');
      assert.strictEqual(S.configFor('www.amazon.com.mx').currency, 'MXN');
      assert.strictEqual(S.configFor('shop.lululemon.com').currency, 'USD');
      assert.strictEqual(S.configFor('shop.lululemon.ca').currency, 'CAD');
      assert.strictEqual(S.configFor('www.lululemon.co.nz').currency, 'NZD');
      assert.strictEqual(S.configFor('www.lululemon.co.nz').id, 'lululemon');
      assert.strictEqual(S.configFor('www.example.com').currency, 'USD');
      // N05: generic dollar-country ccTLD rule (no per-site entry needed)
      assert.strictEqual(S.configFor('www.maplegifts.ca').currency, 'CAD');
      assert.strictEqual(S.configFor('shop.example.com.au').currency, 'AUD');
      assert.strictEqual(S.configFor('gifts.co.nz').currency, 'NZD');
      assert.strictEqual(S.configFor('tienda.com.mx').currency, 'MXN');
      assert.strictEqual(S.configFor('www.shop.sg').currency, 'SGD');
      assert.strictEqual(S.configFor('www.store.com.hk').currency, 'HKD');
      assert.strictEqual(S.configFor('www.example.co').currency, 'USD'); // generic .co is not Colombia
      assert.strictEqual(S.configFor('www.example.co.uk').currency, 'USD'); // non-dollar ccTLD: "$" may be USD
      assert.strictEqual(S.configFor('localhost').currency, 'USD');
      assertNoLeak(ctx.doc);
      const tiers = Array.from(ctx.doc.querySelectorAll('.' + ctx.GM.C.CLS_PILL)).map((p) => p.textContent);
      assert.deepStrictEqual(tiers, [], 'amazon.ca must not show USD tiers: ' + tiers.join(','));
      assert.ok(ctx.doc.querySelectorAll('.' + ctx.GM.C.CLS_MASK).length > 0);
      pass++;
    } catch (e) {
      fail++;
      console.error('FAIL sites: regional currency', '\n   ', e.stack.split('\n').slice(0, 4).join('\n    '));
    } finally {
      if (ctx) ctx.win.close();
    }
  }

  for (const c of CASES) {
    let ctx = null;
    try {
      ctx = await boot(c.file, c.url, c.storage);
      const h = helpers(ctx.doc, ctx.GM);
      assertNoLeak(ctx.doc, c.name);
      assertAttrsClean(ctx.doc, c.name);
      c.checks(h, ctx.doc, ctx);
      if (c.after) c.after(ctx);
      assertNoNestedDim(ctx.doc, h.C);
      if (c.over) await dimToggle(ctx, c.over, c.name);
      if (c.over) await offOnToggle(ctx, c.over, c.name);
      await dynamicChecks(ctx, Object.assign({ name: c.name }, c.dynamic || {}));
      pass++;
    } catch (e) {
      fail++;
      console.error('FAIL sites:', c.name, '\n   ', e.stack.split('\n').slice(0, 4).join('\n    '));
    } finally {
      if (ctx) ctx.win.close();
    }
  }
  console.log(`sites.test.js: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
