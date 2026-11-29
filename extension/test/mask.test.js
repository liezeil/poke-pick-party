// mask.js tests against jsdom. Plain Node, no framework.
const assert = require('node:assert');
const { JSDOM } = require('jsdom');
const { assertNoLeak } = require('./leak.js');

const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>');
const win = dom.window;
globalThis.window = win;
globalThis.document = win.document;
globalThis.Node = win.Node;
globalThis.NodeFilter = win.NodeFilter;
globalThis.getComputedStyle = win.getComputedStyle.bind(win);

require('../tiers.js');
require('../src/consts.js');
require('../src/tier.js');
require('../src/detect.js');
require('../src/mask.js');
require('../src/attrs.js'); // N12: formdata restore of textareas masked by mask.js
const GM = globalThis.GM;
const M = GM.mask;
const C = GM.C;
const doc = win.document;

let pass = 0;
let fail = 0;
function t(name, fn) {
  try {
    M.revealAll();
    M.reset();
    doc.body.innerHTML = '';
    fn();
    pass++;
  } catch (e) {
    fail++;
    console.error('FAIL mask:', name, '\n   ', e.stack.split('\n').slice(0, 3).join('\n    '));
  }
}
function run(html, cfg) {
  doc.body.innerHTML = html;
  M.processSubtree(doc, cfg || {});
  return doc.body;
}
const pills = () => Array.from(doc.querySelectorAll('.' + C.CLS_PILL)).map((p) => p.textContent);
const masks = () => doc.querySelectorAll('.' + C.CLS_MASK).length;
const text = () => doc.body.textContent.replace(/\s+/g, ' ').trim();

// ---- plain text
t('plain text price -> pill', () => {
  run('<p>Cozy sweater $68.00 today</p>');
  assert.deepStrictEqual(pills(), ['Tier 2']);
  assert.strictEqual(text(), 'Cozy sweater Tier 2 today');
  const p = doc.querySelector('.gm-pill');
  assert.ok(p.hasAttribute('data-gm-pill'));
  assertNoLeak(doc);
});
t('over budget pill gets gm-over', () => {
  run('<p>TV $1,299.00</p>');
  assert.deepStrictEqual(pills(), ['Over budget']);
  assert.ok(doc.querySelector('.gm-pill').classList.contains(C.CLS_OVER));
  assertNoLeak(doc);
});
t('tier 1 pill no over class', () => {
  run('<span>$12</span>');
  assert.deepStrictEqual(pills(), ['Tier 1']);
  assert.ok(!doc.querySelector('.gm-pill').classList.contains(C.CLS_OVER));
});
t('multiple prices in one node', () => {
  run('<p>Mug $12 and lamp $120</p>');
  assert.deepStrictEqual(pills(), ['Tier 1', 'Tier 3']);
  assertNoLeak(doc);
});
t('range spanning tiers', () => {
  run('<p>$68 - $120</p>');
  assert.deepStrictEqual(pills(), ['Tier 2-3']);
  assertNoLeak(doc);
});
t('range same tier', () => {
  run('<p>$68–$98</p>');
  assert.deepStrictEqual(pills(), ['Tier 2']);
});
t('range bare upper', () => {
  run('<p>$68-98</p>');
  assert.deepStrictEqual(pills(), ['Tier 2']);
  assertNoLeak(doc);
});
t('range into over budget', () => {
  run('<p>$500 - $700</p>');
  assert.deepStrictEqual(pills(), ['Tier 7-Over budget']);
  assertNoLeak(doc);
});

// ---- split prices
t('split $ / 68 / sup 00', () => {
  run('<div><span class="price"><span>$</span><span>68</span><sup>00</sup></span> <b>Sweater</b></div>');
  assert.deepStrictEqual(pills(), ['Tier 2']);
  assert.ok(doc.querySelector('.price').hasAttribute(C.ATTR_DONE));
  assert.ok(text().includes('Sweater'));
  assertNoLeak(doc);
});
t('$68<sup>99</sup> = 68.99', () => {
  run('<div class="p">$68<sup>99</sup></div>');
  assert.deepStrictEqual(pills(), ['Tier 2']);
  assertNoLeak(doc);
});
t('$49<sup>99</sup> stays Tier 1 (cents joined, not 4999)', () => {
  run('<div class="p">$49<sup>99</sup></div>');
  assert.deepStrictEqual(pills(), ['Tier 1']);
});
t('sup cents with words in the same node are absorbed', () => {
  run('<div>Now $49<sup>99</sup> only</div>');
  assert.deepStrictEqual(pills(), ['Tier 1']);
  assert.ok(!/99/.test(text()), text());
  assertNoLeak(doc);
});
t('amazon a-price structure', () => {
  run('<div class="card"><span class="a-price"><span class="a-offscreen">$68.00</span><span aria-hidden="true"><span class="a-price-symbol">$</span><span class="a-price-whole">68<span class="a-price-decimal">.</span></span><span class="a-price-fraction">00</span></span></span><span>Free delivery</span></div>');
  assert.deepStrictEqual(pills(), ['Tier 2']);
  assert.ok(doc.querySelector('.a-price').hasAttribute(C.ATTR_DONE));
  assert.ok(!/68|00/.test(text()), text());
  assertNoLeak(doc);
});
t('amazon list price (data-a-strike) masks', () => {
  run('<div>List: <span class="a-price a-text-price" data-a-strike="true"><span class="a-offscreen">$89.99</span><span aria-hidden="true">$89.99</span></span></div>');
  assert.deepStrictEqual(pills(), []);
  assert.ok(masks() >= 1);
  assertNoLeak(doc);
});
t('lone $ adjacent to lone digits', () => {
  run('<div><span>$</span><span>68</span></div>');
  assert.deepStrictEqual(pills(), ['Tier 2']);
  assertNoLeak(doc);
});
t('lone $ next to number inside wordy container -> fragments masked', () => {
  run('<div>Our best cozy wool sweater <span>$</span><span>68</span> <i>4.5 stars</i></div>');
  assertNoLeak(doc);
  assert.ok(text().includes('4.5 stars'));
  assert.ok(text().includes('Our best cozy wool sweater'));
});
t('number then suffix currency in sibling', () => {
  run('<div><span>12,99</span><span>€</span></div>');
  assert.deepStrictEqual(pills(), []);
  assert.ok(masks() >= 1);
  assert.ok(!/12/.test(text()), text());
});
t('"Price: $" + number node', () => {
  run('<p>Price: $<b>68</b></p>');
  assertNoLeak(doc);
  assert.ok(!/68/.test(text()), text());
});
t('split $ 1 , 299', () => {
  run('<span class="money"><span>$</span><span>1</span>,<span>299</span></span>');
  assert.deepStrictEqual(pills(), ['Over budget']);
  assertNoLeak(doc);
});
t('bare numbers far from currency are untouched', () => {
  const html = '<ul><li>Size <span>10</span></li><li><span>4.5</span> stars</li><li><span>500</span> reviews</li><li>2024</li></ul>';
  run(html);
  assert.strictEqual(masks(), 0);
  assert.deepStrictEqual(pills(), []);
  assert.strictEqual(doc.body.innerHTML, html);
});
t('rating next to a price keeps rating', () => {
  run('<li><span>4.5</span> stars <span>$20</span></li>');
  assert.deepStrictEqual(pills(), ['Tier 1']);
  assert.ok(text().includes('4.5 stars'));
});
t('two prices side by side stay two prices', () => {
  run('<div><span>$68</span><span>$120</span></div>');
  assert.deepStrictEqual(pills(), ['Tier 2', 'Tier 3']);
});

t('lone $ directly under body masks following number', () => {
  run('<span>$</span>68');
  assertNoLeak(doc);
  assert.ok(!/68/.test(text()), text());
});
t('lone $ followed by mixed text masks only the leading number', () => {
  run('<p>Only <b>$</b> 68 left!</p>');
  assert.ok(!/68/.test(text()), text());
  assert.ok(text().includes('left!'));
});
t('uppercase badge words are not currency', () => {
  const html = '<div><span>NEW</span> <span>12</span> colors</div>';
  run(html);
  assert.strictEqual(doc.body.innerHTML, html);
});
t('React-style comment-split price', () => {
  run('<span>$<!-- -->68<!-- -->.<!-- -->00</span>');
  assert.deepStrictEqual(pills(), ['Tier 2']);
  assertNoLeak(doc);
});
t('table cells $ | 68', () => {
  run('<table><tr><td>$</td><td>68</td></tr></table>');
  assertNoLeak(doc);
  assert.ok(!/68/.test(text()), text());
});

// ---- strikethrough / compare-at
t('<s> forces mask', () => {
  run('<p><s>$90.00</s> $68.00</p>');
  assert.deepStrictEqual(pills(), ['Tier 2']);
  assert.strictEqual(masks(), 1);
  assertNoLeak(doc);
});
t('<del> forces mask', () => {
  run('<p><del>$90</del></p>');
  assert.strictEqual(masks(), 1);
});
t('compare class forces mask', () => {
  run('<div><span class="price price--compare">$90.00</span><span class="price">$68.00</span></div>');
  assert.deepStrictEqual(pills(), ['Tier 2']);
  assert.strictEqual(masks(), 1);
  assertNoLeak(doc);
});
t('computed line-through forces mask', () => {
  run('<style>.old{text-decoration:line-through}</style><div class="old"><span>$90</span></div>');
  assert.deepStrictEqual(pills(), []);
  assert.strictEqual(masks(), 1);
});
t('font-regular class does not force mask', () => {
  run('<span class="font-regular">$68</span>');
  assert.deepStrictEqual(pills(), ['Tier 2']);
});
t('split price inside <s>', () => {
  run('<s class="x"><span>$</span><span>90</span></s>');
  assert.deepStrictEqual(pills(), []);
  assertNoLeak(doc);
});

// ---- context masks
t('installment text masks', () => {
  run('<p>or 4 interest-free payments of $17.00 with Afterpay</p>');
  assert.deepStrictEqual(pills(), []);
  assert.strictEqual(masks(), 1);
  assertNoLeak(doc);
});
t('per month masks', () => {
  run('<p>$12.99/mo</p>');
  assert.deepStrictEqual(pills(), []);
  assertNoLeak(doc);
});
t('foreign currency masks', () => {
  run('<p>€45,00 · £30 · C$12 · CA$15 · ¥1200</p>');
  assert.deepStrictEqual(pills(), []);
  assert.strictEqual(masks(), 5);
  assertNoLeak(doc);
});
t('percent off masks', () => {
  run('<span class="badge">30% off</span>');
  assert.strictEqual(masks(), 1);
  assert.ok(!/30/.test(text()));
});
t('save + compare + current', () => {
  run('<div>Was $90 Now $68 Save $22</div>');
  assert.deepStrictEqual(pills(), ['Tier 2']);
  assert.strictEqual(masks(), 2);
  assertNoLeak(doc);
});
t('unparseable masks', () => {
  run('<p>Raised $1.2K so far</p>');
  assert.strictEqual(masks(), 1);
  assertNoLeak(doc);
});

// ---- skip zones
t('skips script and editable textarea; contenteditable text untouched (blurred); code scanned', () => {
  run('<script>var p="$68"</script><textarea>$68</textarea><div contenteditable="true">$68</div><code>$68</code><p>$68</p>');
  assert.deepStrictEqual(pills(), ['Tier 2', 'Tier 2']);
  assert.strictEqual(doc.querySelector('script').textContent, 'var p="$68"');
  assert.strictEqual(doc.querySelector('textarea').value, '$68'); // the user types here: never modified
  const ce = doc.querySelector('div[contenteditable]');
  assert.strictEqual(ce.textContent, '$68'); // app-owned DOM is never rewritten
  assert.ok(ce.classList.contains(C.CLS_BLUR));
});

// ---- siteCfg
t('priceSelectors collapse element', () => {
  run('<div class="pp"><span class="cur">USD</span> <span class="amt">475</span><span class="c">.00</span></div>', { priceSelectors: ['.pp'] });
  assert.deepStrictEqual(pills(), ['Tier 7']);
  assertNoLeak(doc);
});
t('priceSelectors unreadable digits -> mask', () => {
  run('<div class="pp">68 / 99</div>', { priceSelectors: ['.pp'] });
  assert.strictEqual(masks(), 1);
});
t('maskSelectors always mask', () => {
  run('<div class="ship">Free shipping</div><div class="inst">$68</div>', { maskSelectors: ['.inst'] });
  assert.deepStrictEqual(pills(), []);
  assert.strictEqual(masks(), 1);
  assert.ok(text().includes('Free shipping'));
});
t('splitPrice container + parts', () => {
  run('<div class="sp"><i class="icon"></i><span class="d">$68</span><span class="cts">99</span><span class="note">each</span></div>',
    { splitPrice: [{ container: '.sp', parts: '.d, .cts' }] });
  assert.strictEqual(pills().length + masks(), 1);
  assertNoLeak(doc);
});
t('bad selector is ignored, page still masked', () => {
  run('<p>$68</p>', { priceSelectors: ['[[[bad'], maskSelectors: [':::'] });
  assert.deepStrictEqual(pills(), ['Tier 2']);
});

// ---- registry: reveal / remask / idempotency
t('revealAll restores exact original, remaskAll re-applies', () => {
  const html = '<p>Cozy sweater $68.00 <s>$90</s></p><div class="price"><span>$</span><span>68</span><sup>00</sup></div>';
  run(html);
  assert.strictEqual(doc.querySelectorAll('[data-gm-pill]').length, 3);
  M.revealAll();
  assert.strictEqual(doc.body.innerHTML, html);
  assert.strictEqual(doc.querySelectorAll('[data-gm-pill]').length, 0);
  M.remaskAll();
  assert.strictEqual(doc.querySelectorAll('[data-gm-pill]').length, 3);
  assertNoLeak(doc);
  M.revealAll();
  M.revealAll(); // double reveal is harmless
  assert.strictEqual(doc.body.innerHTML, html);
  M.remaskAll();
  M.remaskAll(); // double remask adds nothing
  assert.strictEqual(doc.querySelectorAll('[data-gm-pill]').length, 3);
});
t('amazon reveal round trip', () => {
  const html = '<span class="a-price"><span class="a-offscreen">$68.00</span><span aria-hidden="true"><span class="a-price-symbol">$</span><span class="a-price-whole">68<span class="a-price-decimal">.</span></span><span class="a-price-fraction">00</span></span></span>';
  run(html);
  M.revealAll();
  assert.strictEqual(doc.body.innerHTML, html);
  M.remaskAll();
  assertNoLeak(doc);
});
t('idempotent: second pass adds nothing', () => {
  run('<p>A $12</p><div class="price"><span>$</span><span>68</span><sup>00</sup></div><p>$12/mo</p>');
  const before = doc.body.innerHTML;
  const s1 = M.stats();
  M.processSubtree(doc, {});
  M.processSubtree(doc.body, {});
  assert.strictEqual(doc.body.innerHTML, before);
  assert.deepStrictEqual(M.stats(), s1);
  assert.strictEqual(s1.pills, 2);
  assert.strictEqual(s1.masks, 1);
});
t('no original prices in DOM attributes', () => {
  run('<p>$68</p><div class="price"><span>$</span><span>68</span></div>');
  for (const el of doc.body.querySelectorAll('*')) {
    for (const a of el.attributes) assert.ok(!/\d/.test(a.value), `attr ${a.name}=${a.value}`);
  }
});
t('changed text inside a done container is re-masked', () => {
  run('<div class="price"><span>$</span><span>68</span><sup>00</sup></div>');
  const box = doc.querySelector('.price');
  assert.ok(box.hasAttribute(C.ATTR_DONE));
  box.textContent = '$478.00'; // variant selector re-render
  M.processSubtree(box.firstChild, {}); // observer passes the changed text node
  assert.deepStrictEqual(pills(), ['Tier 7']);
  assertNoLeak(doc);
});
t('new text node appended next to a pill is handled', () => {
  run('<p>$68</p>');
  const p = doc.querySelector('p');
  const tn = doc.createTextNode(' or $120');
  p.appendChild(tn);
  M.processSubtree(tn, {});
  assert.deepStrictEqual(pills(), ['Tier 2', 'Tier 3']);
  assertNoLeak(doc);
});
t('characterData change on a plain text node', () => {
  run('<p><span id="v">Size 10</span></p>');
  const tn = doc.getElementById('v').firstChild;
  tn.data = '$700';
  M.processSubtree(tn, {});
  assert.deepStrictEqual(pills(), ['Over budget']);
});
t('stats counts and pruning', () => {
  run('<p>$12</p><p>$12/mo</p>');
  assert.deepStrictEqual(M.stats(), { pills: 1, masks: 1, errors: 0, fatal: false });
  doc.body.innerHTML = '';
  assert.deepStrictEqual(M.stats(), { pills: 0, masks: 0, errors: 0, fatal: false });
});

// ---- fail safe
t('exception while handling candidate -> mask, not leak', () => {
  const orig = GM.tier.label;
  GM.tier.label = () => { throw new Error('boom'); };
  try {
    run('<p>Sweater $68</p><div class="price"><span>$</span><span>68</span></div>');
  } finally {
    GM.tier.label = orig;
  }
  assert.deepStrictEqual(pills(), []);
  assert.ok(masks() >= 2);
  assert.ok(M.stats().errors >= 1);
  assertNoLeak(doc);
});

// ---- shadow DOM
t('open shadow root is processed', () => {
  run('<div id="host"></div>');
  const host = doc.getElementById('host');
  const sr = host.attachShadow({ mode: 'open' });
  sr.innerHTML = '<span>$68</span>';
  M.processSubtree(doc, {});
  assert.strictEqual(sr.querySelectorAll('.gm-pill').length, 1);
});

// ---- dimming
t('dimCards dims over-budget cards only', () => {
  run('<div class="card" id="a"><span class="pr">$900</span></div><div class="card" id="b"><span class="pr">$68</span></div>');
  const cfg = { cardSelector: '.card', cardPriceSelector: '.pr' };
  M.dimCards(doc, cfg, true);
  assert.ok(doc.getElementById('a').classList.contains(C.CLS_DIM));
  assert.ok(!doc.getElementById('b').classList.contains(C.CLS_DIM));
  M.dimCards(doc, cfg, false);
  assert.ok(!doc.getElementById('a').classList.contains(C.CLS_DIM));
});

// ---- big leak sweep: a messy product page
t('product page leak sweep', () => {
  run(`
    <header><nav>Gifts under $50 | Gifts $50 and under | Free shipping over $75</nav></header>
    <main>
      <div class="product">
        <h1>Wool Throw Blanket</h1>
        <div class="price"><span class="sale">$</span><span>129</span><sup>95</sup></div>
        <div class="compare-at-price">$179.00</div>
        <p>You save $49.05 (27%)</p>
        <p>or 4 interest-free payments of $32.49 with Klarna</p>
        <p>Ships to Canada for C$15.00. EU price €119,00.</p>
        <p>Price range: $68 – $98 · Bundle: $1.2K · Gift card $25 $50 $100</p>
        <table><tr><td>Subtotal</td><td>$129.95</td></tr><tr><td>Shipping</td><td>$5.99</td></tr><tr><td>Tax</td><td>USD 10.40</td></tr><tr><td>Total</td><td>145.34 USD</td></tr></table>
        <span>4.8 stars · 1,203 reviews · Size 10</span>
      </div>
    </main>`);
  assertNoLeak(doc);
  assert.ok(text().includes('4.8 stars'));
  assert.ok(text().includes('1,203 reviews'));
  assert.ok(pills().includes('Tier 3'));
});


// ---- QA fixes (FIXER-A)
t('Q01/Q02 suffix dollar "68,00 $" / "68 $" -> mask', () => {
  run('<p>Prix : 68,00 $</p><span>68 $</span>');
  assert.deepStrictEqual(pills(), []);
  assert.strictEqual(masks(), 2);
  assertNoLeak(doc);
  assert.ok(!/68/.test(text()));
});
t('Q01 split suffix dollar: number node before a lone "$" node -> masked', () => {
  run('<div><span>128,00</span><span>$</span></div><div><b>Price</b> <i>99</i><i>$</i> <em>today and more words here</em></div>');
  assert.ok(!/128|99/.test(text()), text());
});
t('Q03 templated whitespace between "$" and digits -> tier', () => {
  run('<span class="product-price">\n      $\n      68.00\n    </span>');
  assert.deepStrictEqual(pills(), ['Tier 2']);
  assertNoLeak(doc);
});
t('Q04 "$-20.00" / "-$20.00" / "−$20" -> mask', () => {
  run('<table><tr><td>Refund</td><td>$-20.00</td></tr></table><p>-$21.00</p><p>−$22</p>');
  assert.deepStrictEqual(pills(), []);
  assert.ok(!/2[012]/.test(text()), text());
});
t('Q05 "$ 68 . 00" in one text node: no cents left', () => {
  run('<span class="x">$ 68 . 00</span>');
  assert.deepStrictEqual(pills(), ['Tier 2']);
  assert.ok(!/00|68/.test(text()), text());
});
t('Q23 readonly/disabled textarea value masked; restored on reveal', () => {
  run('<textarea readonly>Order total $68.00</textarea><textarea disabled>Ship $5.00</textarea>');
  const [a, b] = doc.querySelectorAll('textarea');
  assert.strictEqual(a.value, 'Order total Tier 2');
  assert.ok(!/5/.test(b.value), b.value);
  M.revealAll();
  assert.strictEqual(a.value, 'Order total $68.00');
  assert.strictEqual(b.value, 'Ship $5.00');
});
t('Q23 readonly textarea with a script-set value (dirty) masked', () => {
  run('<textarea readonly id="ta"></textarea>');
  const ta = doc.getElementById('ta');
  ta.value = 'Total $68.00';
  M.processSubtree(ta, {});
  assert.ok(!/68/.test(ta.value), ta.value);
});
t('Q24/Q25 pre and code are scanned', () => {
  run('<pre>Item      $68.00\nTotal     $98.00</pre><p>Use code <code>$68</code></p>');
  assert.deepStrictEqual(pills(), ['Tier 2', 'Tier 2', 'Tier 2']);
  assertNoLeak(doc);
});
t('Q26/N03 contenteditable: blurred; page focus() keeps it blurred; trusted pointerdown + focus unblurs', () => {
  run('<div contenteditable="true" id="ce">Gift note: budget $68.00</div><button id="b">x</button>');
  const ce = doc.getElementById('ce');
  assert.ok(ce.classList.contains(C.CLS_BLUR));
  assert.strictEqual(ce.style.getPropertyValue('pointer-events'), 'auto'); // a click can still focus it
  ce.focus(); // page-driven (no user action)
  assert.ok(ce.classList.contains(C.CLS_BLUR), 'programmatic focus must not unblur');
  ce.dispatchEvent(new win.FocusEvent('focusin', { bubbles: true })); // synthetic, untrusted
  assert.ok(ce.classList.contains(C.CLS_BLUR));
  M.processSubtree(ce, {}); // focused but not unlocked: still blurred
  assert.ok(ce.classList.contains(C.CLS_BLUR));
  ce.blur();
  M.setTrustForTests(() => true);
  try {
    ce.dispatchEvent(new win.MouseEvent('mousedown', { bubbles: true }));
    ce.focus();
  } finally { M.setTrustForTests(null); }
  assert.ok(!ce.classList.contains(C.CLS_BLUR));
  M.processSubtree(ce, {}); // a mutation while focused must not re-blur or rewrite
  assert.ok(!ce.classList.contains(C.CLS_BLUR));
  assert.strictEqual(ce.textContent, 'Gift note: budget $68.00');
});
t('Q29 CSS ::before "$" + digits-only text -> mask', () => {
  doc.head.innerHTML = '<style>.amt::before{content:"$"}</style>';
  try {
    run('<span class="amt">68.00</span><span class="qty">2</span>');
    assert.ok(!/68/.test(text()), text());
    assert.ok(text().includes('2'));
  } finally { doc.head.innerHTML = ''; }
});
t('Q29 price-ish element: bare amount without currency -> mask; non-amounts kept', () => {
  run('<div class="product-price"><span>68.00</span></div><span itemprop="price">Sale 98,50</span><p class="product-price">Qty 3</p><p>Rated 4.80</p>');
  assert.ok(!/68|98/.test(text()), text());
  assert.ok(text().includes('Qty 3'));
  assert.ok(text().includes('4.80'));
});
t('Q31/Q32/Q33 lone marker masked first, digits arrive later -> masked', () => {
  run('<div class="pdp"><span class="cur">$</span><span class="amt" id="a">--</span></div><div id="b"><span>$</span></div><div id="c"><span>USD</span></div>');
  doc.getElementById('a').firstChild.data = '68.00';
  M.processSubtree(doc.getElementById('a').firstChild, {});
  const s1 = doc.createElement('span'); s1.textContent = '69'; doc.getElementById('b').appendChild(s1);
  M.processSubtree(s1, {});
  const s2 = doc.createElement('span'); s2.textContent = '70.00'; doc.getElementById('c').appendChild(s2);
  M.processSubtree(s2, {});
  assert.ok(!/68|69|70/.test(text()), text());
});
t('O05/O06 qty unit price tiered; spend/get reward masked', () => {
  run('<div>Qty 2 × $34.00 = $68.00</div><div>Spend $150 get $20</div><div>or 4 payments of $17.00</div>');
  assert.deepStrictEqual(pills(), ['Tier 1', 'Tier 2']);
  assert.strictEqual(masks(), 3);
  assertNoLeak(doc);
});
t('Q44 siteCfg.currency CAD: bare "$" -> mask; US$ still tier', () => {
  run('<p>$68.00</p><p>US$98.00</p><span class="a-price"><span class="a-offscreen">$68.00</span></span>', { currency: 'CAD', splitPrice: [{ container: '.a-price', parts: '.a-offscreen' }] });
  assert.deepStrictEqual(pills(), ['Tier 2']);
  assertNoLeak(doc);
});
t('page currency (meta og:price:currency / html lang) makes bare "$" foreign', () => {
  const d1 = new JSDOM('<!doctype html><html><head><meta property="og:price:currency" content="AUD"></head><body><p>$68.00</p><p>68 USD</p></body></html>').window.document;
  M.processSubtree(d1, {});
  assert.strictEqual(d1.querySelectorAll('.' + C.CLS_PILL).length, 1); // explicit USD still tiered
  assert.ok(!/68\.00/.test(d1.body.textContent));
  const d2 = new JSDOM('<!doctype html><html lang="en-CA"><body><p>$68.00</p></body></html>').window.document;
  M.processSubtree(d2, {});
  assert.strictEqual(d2.querySelectorAll('.' + C.CLS_PILL).length, 0);
  assert.ok(!/68/.test(d2.body.textContent));
  const d3 = new JSDOM('<!doctype html><html lang="en-US"><body><p>$68.00</p></body></html>').window.document;
  M.processSubtree(d3, {});
  assert.strictEqual(d3.querySelectorAll('.' + C.CLS_PILL).length, 1);
});
t('walk failure -> brute pass masks price text, stats().fatal set', () => {
  const realCreate = doc.createTreeWalker;
  let calls = 0;
  doc.createTreeWalker = function (...a) { if (calls++ === 0) throw new Error('boom'); return realCreate.apply(this, a); };
  try {
    run('<p>Sweater $68</p><p>Plain text</p>');
  } finally { doc.createTreeWalker = realCreate; }
  assert.strictEqual(M.stats().fatal, true);
  assert.ok(!/68/.test(text()), text());
  assert.ok(text().includes('Plain text'));
  M.revealAll();
  assert.ok(text().includes('$68'));
});

// ---- QA round 2 (N03 / N06 / N08 / N09 / N12)
t('N08 short price-ish element: whole-dollar amount with an icon currency -> mask; long/lettered text kept', () => {
  run('<span class="product-price"><svg class="icon-dollar" width="8" height="8"></svg>68</span>'
    + '<span class="price"><img alt="">1,299</span>'
    + '<p class="product-price">Qty 3</p>'
    + '<div class="price-section">Rated by 1200 shoppers this season, see all the reviews here</div>');
  assert.ok(!/68|1,299/.test(text()), text());
  assert.ok(text().includes('Qty 3'));
  assert.ok(text().includes('1200'), 'long price-ish container is not a price display');
  M.revealAll();
  assert.ok(text().includes('68'));
});
t('N09 ::before "$" on a digit-free SIBLING -> mask; a sibling holding its own amount does not count', () => {
  doc.head.innerHTML = '<style>.cur::before{content:"$"} .amt2::before{content:"$"}</style>';
  try {
    run('<div><span class="cur"></span><span class="amt">68.00</span></div>'
      + '<div><span class="cur"></span>58.00</div>'
      + '<div><span class="wrap"><i class="cur"></i></span><b>48</b></div>'
      + '<div><span class="amt2">98.00</span><span class="qty">2</span></div>');
    assert.ok(!/68|58|48|98/.test(text()), text());
    assert.ok(text().includes('2'));
  } finally { doc.head.innerHTML = ''; }
});
t('N03 contenteditable: page-focused (autofocus) host is blurred; trusted typing in it unblurs', () => {
  doc.body.innerHTML = '<div contenteditable="true" tabindex="0" id="ce">Budget $68.00</div>';
  const ce = doc.getElementById('ce');
  ce.focus(); // autofocus before our first pass
  M.processSubtree(doc, {});
  assert.ok(ce.classList.contains(C.CLS_BLUR), 'focused by the page: still blurred');
  ce.dispatchEvent(new win.KeyboardEvent('keydown', { bubbles: true, key: 'a' })); // untrusted
  assert.ok(ce.classList.contains(C.CLS_BLUR));
  M.setTrustForTests(() => true);
  try { ce.dispatchEvent(new win.KeyboardEvent('keydown', { bubbles: true, key: 'a' })); } finally { M.setTrustForTests(null); }
  assert.ok(!ce.classList.contains(C.CLS_BLUR));
  ce.blur();
});
t('N03 trusted keydown that does not move focus into the host (plain letter elsewhere) does not arm', () => {
  doc.body.innerHTML = '<input id="i"><div contenteditable="true" tabindex="0" id="ce">Budget $68.00</div>';
  M.processSubtree(doc, {});
  const ce = doc.getElementById('ce');
  M.setTrustForTests(() => true);
  try {
    doc.getElementById('i').dispatchEvent(new win.KeyboardEvent('keydown', { bubbles: true, key: 'x' }));
    ce.focus(); // the page moves focus right after a keystroke
  } finally { M.setTrustForTests(null); }
  assert.ok(ce.classList.contains(C.CLS_BLUR));
  ce.blur();
});
t('N06 JSON-LD priceCurrency CAD makes bare "$" foreign; USD JSON-LD / malformed JSON keep tiers', () => {
  const mk = (ld) => new JSDOM('<!doctype html><html lang="en"><head><script type="application/ld+json">' + ld + '</script></head><body><p>$68.00</p><p>US$ 58.00</p></body></html>').window.document;
  const d1 = mk('{"@context":"https://schema.org","@graph":[{"@type":"Product","offers":[{"@type":"Offer","price":"68.00","priceCurrency":"CAD"}]}]}');
  M.processSubtree(d1, {});
  assert.strictEqual(d1.querySelectorAll('.' + C.CLS_PILL).length, 1, 'explicit US$ still tiered');
  assert.ok(!/68/.test(d1.body.textContent), d1.body.textContent);
  const d2 = mk('{"@type":"Product","offers":{"price":"68.00","priceCurrency":"USD"}}');
  M.processSubtree(d2, {});
  assert.strictEqual(d2.querySelectorAll('.' + C.CLS_PILL).length, 2);
  const d3 = mk('{"@type":"Product", priceCurrency: CAD');
  M.processSubtree(d3, {});
  assert.strictEqual(d3.querySelectorAll('.' + C.CLS_PILL).length, 2);
});
t('N12 readonly textarea masked by mask.js: submitted form data carries the original (CRLF-safe)', () => {
  run('<form id="f"><textarea readonly name="note">Line one\nDue $68.00</textarea><textarea name="free">x</textarea></form>');
  const f = doc.getElementById('f');
  const ta = f.elements.note;
  assert.ok(!/68/.test(ta.value), ta.value);
  assert.deepStrictEqual(M.originalValue(ta), { orig: 'Line one\nDue $68.00', masked: ta.value });
  const fd = new win.FormData(f);
  fd.set('note', ta.value.replace(/\n/g, '\r\n')); // entry-list newline normalization
  const ev = new win.Event('formdata', { bubbles: true });
  ev.formData = fd;
  f.dispatchEvent(ev);
  assert.strictEqual(fd.get('note'), 'Line one\nDue $68.00');
  assert.strictEqual(fd.get('free'), 'x');
  assert.ok(!/68/.test(ta.value), 'display stays masked');
  M.revealAll();
  assert.strictEqual(M.originalValue(ta), null);
  assert.strictEqual(ta.value, 'Line one\nDue $68.00');
});

console.log(`mask.test.js: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
