// Node tests for TradeSystem and ExportSystem. Usage: npm run test:trade
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { createTrade } from '../src/systems/TradeSystem.js';
import { buildPicksText, formatPrice, picksFileName } from '../src/systems/ExportSystem.js';

const read = (f) => JSON.parse(fs.readFileSync(new URL(`../src/data/${f}`, import.meta.url), 'utf8'));
const realGifts = read('gifts.json');
const realConfig = read('config.json');
let n = 0;
const test = (name, fn) => { fn(); n += 1; console.log(`ok   ${name}`); };

// Small synthetic set so numbers are easy to reason about.
const G = [
  { id: 'a', name: 'A', type: 'Normal', rarity: 'Common', cost: 1, price: 10 },
  { id: 'b', name: 'B', type: 'Normal', rarity: 'Rare', cost: 3, price: 265.05 },
  { id: 'c', name: 'C', type: 'Fire', rarity: 'Ultra Rare', cost: 5, price: null },
  { id: 'd', name: 'D', type: 'Fire', rarity: 'Secret Rare', cost: 8, price: 1234.5, notes: 'blue', url: 'https://x.test' },
];
const cfg = (mode, extra = {}) => ({ tradeIn: { mode, budget: 10, pickN: 2, ...extra } });
const ALL = ['a', 'b', 'c', 'd'];

// ---------- tiered ----------
test('tiered: budget accounting and remaining label', () => {
  const t = createTrade(G, cfg('tiered'), ALL);
  assert.equal(t.remaining().label, 'Points left: 10 / 10');
  assert.ok(t.add('c').ok); assert.ok(t.add('b').ok);
  assert.deepEqual(t.remaining(), { used: 8, limit: 10, left: 2, unit: 'points', label: 'Points left: 2 / 10' });
});
test('tiered: over budget rejected with reason, state unchanged', () => {
  const t = createTrade(G, cfg('tiered'), ALL);
  t.add('d');
  const r = t.add('b');
  assert.equal(r.ok, false); assert.match(r.reason, /Costs 3 but you only have 2 points left/);
  assert.deepEqual(t.picks, ['d']);
});
test('tiered: exact budget is allowed (boundary)', () => {
  const t = createTrade(G, cfg('tiered'), ALL);
  assert.ok(t.add('d').ok); assert.equal(t.canAdd('a').ok, true); t.add('a');
  assert.equal(t.remaining().left, 1);
  const t2 = createTrade(G, cfg('tiered', { budget: 8 }), ALL);
  t2.add('d'); assert.equal(t2.remaining().left, 0); assert.equal(t2.canAdd('a').ok, false);
});
test('tiered: cost comes from gift.cost, not rarity name or price', () => {
  const t = createTrade(G, cfg('tiered'), ALL);
  assert.equal(t.costOf('c'), 5); assert.equal(t.costOf('d'), 8);
});
test('tiered: isComplete when nothing affordable remains', () => {
  const t = createTrade(G, cfg('tiered', { budget: 9 }), ALL);
  t.add('d'); // 1 left, 'a' costs 1
  assert.equal(t.isComplete(), false);
  t.add('a'); assert.equal(t.isComplete(), true);
});
test('tiered: budget larger than everything -> complete after picking all', () => {
  const t = createTrade(G, cfg('tiered', { budget: 100 }), ALL);
  ALL.forEach((id) => t.add(id)); assert.equal(t.isComplete(), true); assert.equal(t.remaining().left, 83);
});
// ---------- shared rules ----------
test('only collected cards can be added', () => {
  const t = createTrade(G, cfg('tiered'), ['a', 'b']);
  const r = t.add('c'); assert.equal(r.ok, false); assert.match(r.reason, /not found/);
  assert.equal(t.add('zzz').ok, false);
  assert.deepEqual(t.picks, []);
});
test('collected ids unknown to the data are ignored', () => {
  const t = createTrade(G, cfg('pickN', { pickN: 3 }), ['a', 'ghost']);
  assert.equal(t.limit, 1); // min(pickN, collected valid)
});
test('duplicates rejected', () => {
  const t = createTrade(G, cfg('tiered'), ALL);
  t.add('a'); const r = t.add('a'); assert.equal(r.ok, false); assert.match(r.reason, /Already/);
  assert.deepEqual(t.picks, ['a']);
});
test('remove: refunds and rejects unknown', () => {
  const t = createTrade(G, cfg('tiered'), ALL);
  t.add('d'); t.add('a'); assert.equal(t.remaining().left, 1);
  assert.equal(t.remove('d').ok, true); assert.equal(t.remaining().left, 9);
  assert.equal(t.remove('d').ok, false);
});
test('undo stack: add, remove, order restored', () => {
  const t = createTrade(G, cfg('tiered'), ALL);
  t.add('a'); t.add('b'); t.add('c');
  t.remove('b');
  assert.deepEqual(t.picks, ['a', 'c']);
  assert.deepEqual(t.undo(), { type: 'remove', id: 'b', index: 1 });
  assert.deepEqual(t.picks, ['a', 'b', 'c']);
  t.undo(); assert.deepEqual(t.picks, ['a', 'b']);
  t.undo(); t.undo(); assert.deepEqual(t.picks, []);
  assert.equal(t.undo(), null); assert.equal(t.canUndo, false);
});
test('failed add does not enter the undo stack', () => {
  const t = createTrade(G, cfg('tiered', { budget: 2 }), ALL);
  t.add('a'); t.add('d'); t.undo(); assert.deepEqual(t.picks, []);
});
test('isValid needs >=1 pick; confirm throws when empty', () => {
  const t = createTrade(G, cfg('tiered'), ALL);
  assert.equal(t.isValid(), false); assert.equal(t.isComplete(), false);
  assert.throws(() => t.confirm(), /at least one/);
});
test('confirm returns picks, then locks everything', () => {
  const t = createTrade(G, cfg('tiered'), ALL);
  t.add('b'); t.add('a');
  assert.deepEqual(t.confirm(), ['b', 'a']);
  assert.equal(t.confirmed, true);
  assert.equal(t.add('c').ok, false); assert.equal(t.remove('a').ok, false);
  assert.equal(t.undo(), null); assert.throws(() => t.confirm(), /already confirmed/);
});
test('summary exposes picks as gift objects', () => {
  const t = createTrade(G, cfg('tiered'), ALL); t.add('c');
  const s = t.summary(); assert.equal(s.count, 1); assert.equal(s.picks[0].name, 'C'); assert.equal(s.valid, true);
});
test('empty collection: nothing addable, not valid', () => {
  const t = createTrade(G, cfg('tiered'), []);
  assert.equal(t.add('a').ok, false); assert.equal(t.isValid(), false);
});
// ---------- pickN ----------
test('pickN: cost is irrelevant, N enforced', () => {
  const t = createTrade(G, cfg('pickN', { pickN: 2, budget: 1 }), ALL);
  assert.equal(t.remaining().label, 'Picks: 0 / 2');
  assert.ok(t.add('d').ok); assert.ok(t.add('c').ok);
  const r = t.add('a'); assert.equal(r.ok, false); assert.match(r.reason, /already picked 2/);
  assert.equal(t.remaining().label, 'Picks: 2 / 2'); assert.equal(t.isComplete(), true);
});
test('pickN: remove frees a slot; undo works', () => {
  const t = createTrade(G, cfg('pickN', { pickN: 2 }), ALL);
  t.add('a'); t.add('b'); t.remove('a'); assert.ok(t.add('c').ok);
  t.undo(); t.undo(); assert.deepEqual(t.picks, ['a', 'b']);
});
test('pickN: N larger than collected -> limit is collected count; complete when all picked', () => {
  const t = createTrade(G, cfg('pickN', { pickN: 5 }), ['a', 'b']);
  assert.equal(t.limit, 2); t.add('a'); assert.equal(t.isComplete(), false); t.add('b'); assert.equal(t.isComplete(), true);
});
test('pickN: N=1 boundary', () => {
  const t = createTrade(G, cfg('pickN', { pickN: 1 }), ALL);
  t.add('a'); assert.equal(t.canAdd('b').ok, false); assert.equal(t.remaining().label, 'Picks: 1 / 1');
});
// ---------- points ----------
test('points: behaves like a budget on gift.cost', () => {
  const t = createTrade(G, cfg('points', { budget: 6 }), ALL);
  assert.ok(t.add('c').ok); assert.equal(t.canAdd('b').ok, false); assert.ok(t.add('a').ok);
  assert.equal(t.remaining().label, 'Points left: 0 / 6'); assert.equal(t.isComplete(), true);
});
test('points: changing only config changes limits', () => {
  const a = createTrade(G, cfg('points', { budget: 3 }), ALL);
  const b = createTrade(G, cfg('points', { budget: 30 }), ALL);
  a.add('a'); b.add('a');
  assert.equal(a.canAdd('b').ok, false); assert.equal(b.canAdd('b').ok, true);
});
test('solo pick: a card above the budget is allowed only alone', () => {
  const t = createTrade(G, cfg('tiered', { budget: 4 }), ALL); // c (5) and d (8) cost more than 4
  assert.equal(t.isSolo('d'), true); assert.equal(t.isSolo('b'), false);
  assert.ok(t.add('d').ok);
  assert.equal(t.remaining().label, 'Big gift picked!'); assert.equal(t.remaining().left, 0);
  const r = t.canAdd('a'); assert.equal(r.ok, false); assert.match(r.reason, /solo pick/);
  assert.equal(t.isValid(), true); assert.equal(t.isComplete(), true);
  t.remove('d'); assert.ok(t.add('a').ok);
  const r2 = t.canAdd('c'); assert.equal(r2.ok, false); assert.match(r2.reason, /only be picked on its own/);
  t.undo(); assert.ok(t.add('c').ok); assert.deepEqual(t.picks, ['c']);
});
test('unknown mode throws', () => {
  assert.throws(() => createTrade(G, cfg('barter'), ALL), /unknown trade mode/);
});
test('real data: default config, collect all, a plausible trade', () => {
  const t = createTrade(realGifts, realConfig, realGifts.map((g) => g.id));
  const total = realGifts.reduce((s, g) => s + g.cost, 0);
  assert.ok(realConfig.tradeIn.budget < total);
  for (const g of realGifts) t.add(g.id);
  assert.equal(t.isComplete(), true); assert.ok(t.remaining().left >= 0);
});

// ---------- ExportSystem ----------
test('formatPrice: thousands, cents, TBD', () => {
  assert.equal(formatPrice(1234.56), '$1,234.56'); assert.equal(formatPrice(265.05), '$265.05');
  assert.equal(formatPrice(70), '$70.00'); assert.equal(formatPrice(null), 'price TBD'); assert.equal(formatPrice(undefined), 'price TBD');
});
test('picksFileName from playerName', () => {
  assert.equal(picksFileName({ meta: { playerName: 'Christian' } }), 'christian-picks.md');
  assert.equal(picksFileName({}), 'my-picks.md');
});
test('buildPicksText: markdown fields, and never any price', () => {
  const txt = buildPicksText([G[3], G[2], G[1]], { meta: { playerName: 'Christian' } }, { date: new Date(2026, 11, 25) });
  assert.match(txt, /^# Christian's birthday picks$/m); assert.match(txt, /Traded in on 2026-12-25/);
  assert.match(txt, /^## Picks \(3\)$/m);
  assert.match(txt, /### 1\. D[\s\S]*\*\*Type \/ rarity:\*\* Fire \/ Secret Rare[\s\S]*\*\*Notes:\*\* blue[\s\S]*\*\*Details:\*\* \[open\]\(gift\.html\?id=d\)/);
  assert.match(txt, /### 2\. C[\s\S]*\*\*Notes:\*\* none[\s\S]*\*\*Details:\*\* none/);
  assert.doesNotMatch(txt, /price|\$/i);
});
test('buildPicksText: empty picks does not crash', () => {
  const txt = buildPicksText([], {}, { date: '2026-01-02T12:00:00' });
  assert.match(txt, /birthday picks/); assert.match(txt, /No picks yet/); assert.doesNotMatch(txt, /price|\$/i);
});
test('buildPicksText: tier table groups S..D, marks picks, lists unrated', () => {
  const txt = buildPicksText([G[1]], { meta: { playerName: 'Christian' } }, { date: new Date(2026, 11, 25), tiers: { [G[1].id]: 'S', [G[2].id]: 'D' }, gifts: [G[1], G[2], G[3]] });
  assert(txt.includes('## Tier list'), 'has tier section');
  assert(/^\| S \| .*$/m.exec(txt)[0].includes(`**${G[1].name}** (picked)`), 'S row has the picked S gift');
  assert(/^\| D \| .*$/m.exec(txt)[0].includes(G[2].name), 'D row has the D gift');
  assert(/^\| A \| – \|$/m.test(txt), 'empty tier shows a dash');
  assert(/^\*\*Not rated:\*\* .*$/m.exec(txt)[0].includes(G[3].name), 'unrated listed');
  assert(!buildPicksText([G[1]], {}, {}).includes('Tier list'), 'no section without tiers');
  assert.doesNotMatch(txt, /\$/);
});
test('buildPicksText: markdown-breaking characters are escaped', () => {
  const g = { id: 'x', name: 'A | B *C*', type: 'Normal', rarity: 'Common', url: 'https://x.test/a(b) c' };
  const txt = buildPicksText([g], {}, { tiers: { x: 'S' }, gifts: [g] });
  assert.match(txt, /A \\\| B \\\*C\\\*/);
  assert.match(txt, /\[open\]\(gift\.html\?id=x\)/);
  assert.doesNotMatch(txt, /x\.test/, 'store URL never exported (store pages show prices)');
});

test('buildPicksText real data all picks', () => {
  const txt = buildPicksText(realGifts, realConfig);
  assert.ok(txt.includes(realGifts[0].name));
  for (const g of realGifts) if (g.url) assert.ok(!txt.includes(g.url), `store URL leaked for ${g.id}`);
});
console.log(`test-trade: ${n} tests passed`);
