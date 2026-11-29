// detect.js tests: plain Node, no framework.
const assert = require('node:assert');
require('../tiers.js');
require('../src/consts.js');
require('../src/tier.js');
require('../src/detect.js');
const GM = globalThis.GM;
const D = GM.detect;

let pass = 0;
let fail = 0;
function t(name, fn) {
  try {
    fn();
    pass++;
  } catch (e) {
    fail++;
    console.error('FAIL detect:', name, '\n   ', e.message);
  }
}
const one = (s) => {
  const ms = D.scan(s);
  assert.strictEqual(ms.length, 1, `expected 1 match in ${JSON.stringify(s)}, got ${JSON.stringify(ms)}`);
  return ms[0];
};
const price = (s, amount) => t(`price ${s}`, () => {
  const m = one(s);
  assert.strictEqual(m.kind, 'price', JSON.stringify(m));
  assert.ok(Math.abs(m.amount - amount) < 1e-9, `amount ${m.amount} != ${amount}`);
  assert.strictEqual(s.slice(m.start, m.end), m.raw);
});
const range = (s, lo, hi) => t(`range ${s}`, () => {
  const m = one(s);
  assert.strictEqual(m.kind, 'range', JSON.stringify(m));
  assert.strictEqual(m.low, lo);
  assert.strictEqual(m.high, hi);
});
// Every match in the string must be a mask, at least one match, and every digit near a currency covered.
const mask = (s, reason) => t(`mask ${s}`, () => {
  const ms = D.scan(s);
  assert.ok(ms.length >= 1, `expected a match in ${JSON.stringify(s)}`);
  for (const m of ms) assert.strictEqual(m.kind, 'mask', `${JSON.stringify(s)} -> ${JSON.stringify(m)}`);
  if (reason) assert.ok(ms.some((m) => m.reason === reason), `reason ${reason} not in ${JSON.stringify(ms.map((m) => m.reason))}`);
});
const none = (s) => t(`no-match ${s}`, () => {
  assert.deepStrictEqual(D.scan(s), [], `${JSON.stringify(s)} should not match`);
});
const tierOf = (s, label) => t(`tier ${s} -> ${label}`, () => {
  const m = one(s);
  assert.strictEqual(m.kind, 'price');
  assert.strictEqual(GM.tier.label(m.amount), label);
});

// ---- USD forms
price('$12', 12);
price('$1,299.00', 1299);
price('$ 12.99', 12.99);
price('USD 475', 475);
price('475 USD', 475);
price('US$475', 475);
price('US $475', 475);
price('$475 USD', 475);
price('12.99 dollars', 12.99);
price('from $68', 68);
price('starting at $68', 68);
price('Starting at $1,050', 1050);
price('$.99', 0.99);
price('99¢', 0.99);
price('Price: $68.', 68);
price('Sale $59.99', 59.99);
price('Sweater – $68', 68);
price('$68 + tax', 68);
price('$68 + shipping', 68);
price('Total: $1,234.56', 1234.56);
price('$12.9', 12.9);
price('$0', 0);
// normalization: NBSP, thin/narrow spaces, zero-width, fullwidth
price('$\u00A012.99', 12.99);
price('$\u202F12.99', 12.99);
price('$\u200912.99', 12.99);
price('$1\u200B,299', 1299);
price('＄６８', 68);
price('$６８.00', 68);

// ---- ranges
range('$68 - $98', 68, 98);
range('$68 – $98', 68, 98);
range('$68 — $98', 68, 98);
range('$68 to $98', 68, 98);
range('$68-98', 68, 98);
range('$68.00-$98.00', 68, 98);
range('USD 68 - USD 98', 68, 98);
mask('$98 - $68', 'unparseable'); // inverted

// ---- always-mask: compare-at
mask('was $90', 'compare-at');
mask('Was: $90.00', 'compare-at');
mask('Reg. $90', 'compare-at');
mask('Regular price $90', 'compare-at');
mask('Originally $90', 'compare-at');
mask('Compare at $120', 'compare-at');
mask('List Price: $120', 'compare-at');
mask('MSRP $120', 'compare-at');
mask('$120 value', 'compare-at');
// savings / percent
mask('Save $20', 'savings');
mask('You save $20', 'savings');
mask('$20 off', 'savings');
mask('-$20', 'savings');
mask('30% off', 'percent-off');
mask('Save 30%', 'percent-off');
mask('-30%', 'percent-off');
mask('25% savings', 'percent-off');
mask('Up to 40% off sitewide', 'percent-off');
// installments / per month
mask('$12/mo', 'installment');
mask('$12.99 / month', 'installment');
mask('$12 per month', 'installment');
mask('4 payments of $17', 'installment');
mask('or 4 interest-free payments of $17.00 by Afterpay', 'installment');
mask('Pay in 4 with Klarna: $17.00', 'installment');
mask('As low as $25/mo with Affirm', 'installment');
mask('$25 with Sezzle', 'installment');
mask('4 x $25', 'installment');
// gift cards
mask('$25 Gift Card', 'giftcard');
mask('Gift card amount: $25 $50 $100', 'giftcard');
mask('eGift $50', 'giftcard');
// shipping / tax / fee
mask('Shipping: $5.99', 'shipping');
mask('$5.99 shipping', 'shipping');
mask('Free shipping over $75', 'shipping');
mask('Free shipping on orders $75+');
mask('Estimated tax $3.40', 'tax');
mask('Service fee $2', 'fee');
// thresholds
mask('Under $100', 'threshold');
mask('Gifts under $50', 'threshold');
mask('$50 and under', 'threshold');
mask('$100+', 'threshold');
mask('$25 or less', 'threshold');
// price match
mask('Price match guarantee: found it for $5 less?', 'price-match');
// foreign currency
mask('€12', 'foreign-currency');
mask('12,99 €', 'foreign-currency');
mask('£45.00', 'foreign-currency');
mask('¥1200', 'foreign-currency');
mask('₹999', 'foreign-currency');
mask('₩50,000', 'foreign-currency');
mask('C$12', 'foreign-currency');
mask('CA$12', 'foreign-currency');
mask('A$12', 'foreign-currency');
mask('AU$12', 'foreign-currency');
mask('NZ$12', 'foreign-currency');
mask('HK$120', 'foreign-currency');
mask('S$12', 'foreign-currency');
mask('MX$250', 'foreign-currency');
mask('CAD 12', 'foreign-currency');
mask('EUR 12', 'foreign-currency');
mask('12 GBP', 'foreign-currency');
mask('1200 JPY', 'foreign-currency');
mask('$68 CAD', 'foreign-currency');
mask('5 Canadian dollars', 'foreign-currency');
mask('Rs. 500', 'foreign-currency');
mask('€12 - €20', 'foreign-currency');
mask('10-20 EUR', 'foreign-currency');
mask('1 299 €', 'foreign-currency');
mask('￥45', 'foreign-currency');
// unparseable
mask('$1.2K', 'unparseable');
mask('$3M', 'unparseable');
mask('$2 million', 'unparseable');
mask('$12.999', 'unparseable');
mask('$1,23', 'unparseable');
mask('$1.299,00', 'unparseable');
mask('$1 299', 'unparseable');
mask('$5.99/lb', 'unparseable');

// ---- not prices
none('4.5 stars');
none('Size 10');
none('2024');
none('500 reviews');
none('Only 3 left in stock');
none('Ships in 2-3 days');
none('1-800-555-1234');
none('#1 Best Seller');
none('100% cotton');
none('Rated 4.8 out of 5');
none('');
none('$');
none('USD');

// ---- multiple matches / offsets
t('mixed compare + now', () => {
  const s = 'Compare at $120 Now $68';
  const ms = D.scan(s);
  assert.strictEqual(ms.length, 2);
  assert.strictEqual(ms[0].kind, 'mask');
  assert.strictEqual(ms[1].kind, 'price');
  assert.strictEqual(ms[1].amount, 68);
  assert.strictEqual(s.slice(ms[1].start, ms[1].end), '$68');
});
t('offsets map back to original with zero-width chars', () => {
  const s = 'Now \u200B$\u00A068.00\u200B today';
  const m = one(s);
  assert.strictEqual(m.kind, 'price');
  assert.ok(s.slice(m.start, m.end).startsWith('$'));
  assert.ok(s.slice(m.start, m.end).includes('68.00'));
});

// ---- looksLikePrice
t('looksLikePrice positives', () => {
  for (const s of ['$12', '12 USD', '€5', '30% off', 'CA$12', '＄１', '12.99 dollars', '99¢']) assert.ok(D.looksLikePrice(s), s);
});
t('looksLikePrice negatives', () => {
  for (const s of ['hello', 'Size 10', '$', '4.5 stars']) assert.ok(!D.looksLikePrice(s), s);
});
t('looksLikePrice agrees with scan (no scan match is missed by the pre-filter)', () => {
  const samples = ['$12', 'USD 475', '475 USD', '12.99 dollars', '€12', '12,99 €', 'Rs. 500', '30% off', '$1.2K', '99¢', '5 Canadian dollars'];
  for (const s of samples) if (D.scan(s).length) assert.ok(D.looksLikePrice(s), s);
});

// ---- normalize
t('normalize', () => {
  assert.strictEqual(D.normalize('$\u00A01\u200B2\u2009.９９'), '$ 12 .99');
});

// ---- containerText
t('containerText split dollars/cents', () => {
  const r = D.containerText('$ 68 . 00');
  assert.strictEqual(r.kind, 'price');
  assert.strictEqual(r.amount, 68);
  assert.strictEqual(r.start, 0);
});
t('containerText amazon duplicate', () => {
  const r = D.containerText('$68.00 $ 68 . 00');
  assert.strictEqual(r.kind, 'price');
  assert.strictEqual(r.amount, 68);
});
t('containerText "From $ 68" filler words ok', () => {
  assert.strictEqual(D.containerText('From $ 68').kind, 'price');
});
t('containerText stray digits -> mask', () => {
  assert.strictEqual(D.containerText('$ 68 99').kind, 'mask');
});
t('containerText with product words -> null', () => {
  assert.strictEqual(D.containerText('Cozy sweater $ 68'), null);
});
t('containerText no price -> null', () => {
  assert.strictEqual(D.containerText('68 00'), null);
});
t('containerText compare-at -> mask', () => {
  const r = D.containerText('Was $ 90');
  assert.strictEqual(r.kind, 'mask');
});
t('containerText differing prices -> mask', () => {
  assert.strictEqual(D.containerText('$68 $98').kind, 'mask');
});

// ---- tier boundaries end-to-end
tierOf('$0', 'Tier 1');
tierOf('$49.99', 'Tier 1');
tierOf('$50.00', 'Tier 2');
tierOf('$68.00', 'Tier 2');
tierOf('$99.99', 'Tier 2');
tierOf('$100', 'Tier 3');
tierOf('$449.99', 'Tier 6');
tierOf('$450.00', 'Tier 7');
tierOf('$649.99', 'Tier 7');
tierOf('$650.00', 'Over budget');
tierOf('$1,299.00', 'Over budget');
t('range label Tier 2-3', () => {
  const m = one('$68 - $120');
  assert.strictEqual(GM.tier.rangeLabel(m.low, m.high), 'Tier 2-3');
});


// ---- QA fixes (FIXER-A)
// Q01/Q02/Q47 suffix "$" (fr-CA): foreign
mask('Prix : 68,00 $', 'foreign-currency');
mask('68 $', 'foreign-currency');
mask('128,00 $', 'foreign-currency');
mask('128 CA$', 'foreign-currency');
t('suffix "$" never swallows the next prefix price ("Qty 2 $34")', () => {
  const m = one('Qty 2 $34');
  assert.strictEqual(m.kind, 'price');
  assert.strictEqual(m.amount, 34);
});
price('68 US$', 68);
// Q03/Q56 whitespace runs between marker and digits
price('\n      $\n      68.00\n    ', 68);
price('$\t\t\t68', 68);
price('USD     475', 475);
t('whitespace collapse keeps original offsets', () => {
  const s = 'Now   $      68.00   today';
  const m = one(s);
  assert.strictEqual(s.slice(m.start, m.end), m.raw);
  assert.ok(m.raw.startsWith('$') && m.raw.endsWith('68.00'), m.raw);
});
// Q04 negative amounts: savings / refund
mask('$-20.00', 'savings');
mask('-$20.00', 'savings');
mask('−$20', 'savings');
mask('Refund:-$20', 'savings');
mask('USD -5.00', 'savings');
range('$10-$20', 10, 20);
// Q05 spaces around the decimal separator inside one string
t('"$ 68 . 00" covers the cents', () => {
  const s = '$ 68 . 00';
  const m = one(s);
  assert.strictEqual(m.kind, 'price');
  assert.strictEqual(m.amount, 68);
  assert.strictEqual(m.end, s.length);
});
price('$68 .99', 68.99);
price('$68. 99', 68.99);
t('"$98. 68 people" does not glue a following number', () => {
  const m = one('$98. 68 people');
  assert.strictEqual(m.amount, 98);
});
// O05 / O06
t('"Qty 2 × $34.00 = $68.00" -> two prices', () => {
  const ms = D.scan('Qty 2 × $34.00 = $68.00');
  assert.deepStrictEqual(ms.map((m) => m.kind + ':' + m.amount), ['price:34', 'price:68']);
});
mask('4 × $17.00', 'installment');
mask('or 4 payments of $17', 'installment');
t('"Spend $150 get $20" -> both masked', () => {
  const ms = D.scan('Spend $150 get $20');
  assert.deepStrictEqual(ms.map((m) => m.kind), ['mask', 'mask']);
});
mask('Earn $5', 'savings');
// Q44/Q45 dollarForeign option
t('dollarForeign: bare "$" / "dollars" foreign; explicit US$ / USD stay USD', () => {
  const o = { dollarForeign: true };
  for (const s of ['$68.00', '68 dollars', '$68 - $98', '99¢']) {
    const ms = D.scan(s, o);
    assert.ok(ms.length && ms.every((m) => m.kind === 'mask'), s + ' ' + JSON.stringify(ms));
  }
  for (const s of ['US$68', '68 USD', '$68 USD', 'USD 68', 'US $68']) assert.strictEqual(one.call(null, s).kind, 'price', s);
  for (const s of ['US$68', '68 USD', '$68 USD', 'USD 68', 'US $68']) assert.strictEqual(D.scan(s, o)[0].kind, 'price', s);
  assert.strictEqual(D.containerText('$ 68 . 00', o).kind, 'mask');
  assert.strictEqual(D.containerText('$ 68 . 00').kind, 'price');
});

console.log(`detect.test.js: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
