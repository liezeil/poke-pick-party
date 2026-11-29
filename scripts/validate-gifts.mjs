// Runs GiftValidator against the real data, then against deliberately broken fixtures.
// Usage: npm run validate:gifts
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { validateGifts } from '../src/systems/GiftValidator.js';

const read = (f) => JSON.parse(fs.readFileSync(new URL(`../src/data/${f}`, import.meta.url), 'utf8'));
const gifts = read('gifts.json');
const config = read('config.json');
const clone = (o) => JSON.parse(JSON.stringify(o));

// 1. Real data must pass.
validateGifts(gifts, config);
console.log(`ok   real data valid (${gifts.length} gifts, tradeIn ${JSON.stringify({ mode: config.tradeIn.mode, budget: config.tradeIn.budget })})`);

// 2. Broken fixtures must fail and name the bad entry + field.
const fixtures = [
  ['not an array', (g) => ({ gifts: { a: 1 } }), /must be an array/],
  ['missing name', (g) => { delete g[2].name; return { gifts: g }; }, new RegExp(`gifts\\[2\\] "${gifts[2].id}".*"name"`)],
  ['missing flavor', (g) => { delete g[0].flavor; return { gifts: g }; }, /gifts\[0\].*"flavor"/],
  ['duplicate id', (g) => { g[4].id = g[1].id; return { gifts: g }; }, /gifts\[4\].*duplicate id/],
  ['bad type', (g) => { g[3].type = 'Dragon'; return { gifts: g }; }, /gifts\[3\].*"type".*Dragon/],
  ['bad rarity', (g) => { g[5].rarity = 'Mythic'; return { gifts: g }; }, /gifts\[5\].*"rarity".*Mythic/],
  ['cost zero', (g) => { g[1].cost = 0; return { gifts: g }; }, /gifts\[1\].*"cost"/],
  ['cost fractional', (g) => { g[1].cost = 1.5; return { gifts: g }; }, /gifts\[1\].*"cost"/],
  ['cost string', (g) => { g[1].cost = '3'; return { gifts: g }; }, /gifts\[1\].*"cost"/],
  ['price string', (g) => { g[6].price = '$20'; return { gifts: g }; }, /gifts\[6\].*"price"/],
  ['url number', (g) => { g[7].url = 5; return { gifts: g }; }, /gifts\[7\].*"url"/],
  ['bad mode', (g, c) => { c.tradeIn.mode = 'barter'; return { gifts: g, config: c }; }, /tradeIn\.mode/],
  ['bad budget', (g, c) => { c.tradeIn.budget = -2; return { gifts: g, config: c }; }, /tradeIn\.budget/],
  ['budget below cheapest', (g, c) => { c.tradeIn.budget = 0; return { gifts: g, config: c }; }, /tradeIn\.budget/],
  ['bad pickN', (g, c) => { c.tradeIn.mode = 'pickN'; c.tradeIn.pickN = 0; return { gifts: g, config: c }; }, /tradeIn\.pickN/],
  ['ball unknown gift', (g, c) => { c.balls = g.map((x, i) => ({ id: `b${i}`, giftId: x.id })); c.balls[2].giftId = 'nope'; return { gifts: g, config: c }; }, /balls\[2\].*"nope"/],
  ['ball missing for gift', (g, c) => { c.balls = g.slice(1).map((x, i) => ({ id: `b${i}`, giftId: x.id })); return { gifts: g, config: c }; }, new RegExp(`no ball for gift: ${gifts[0].id}`)],
  ['ball duplicate gift', (g, c) => { c.balls = g.map((x, i) => ({ id: `b${i}`, giftId: x.id })); c.balls[1].giftId = g[0].id; return { gifts: g, config: c }; }, /balls\[1\].*already used/],
];
for (const [name, build, re] of fixtures) {
  const { gifts: g, config: c = clone(config) } = build(clone(gifts), clone(config));
  let msg = null;
  try { validateGifts(g, c); } catch (e) { msg = e.message; }
  assert.ok(msg, `fixture "${name}" should have thrown`);
  assert.match(msg, re, `fixture "${name}" message should name the entry/field. Got: ${msg}`);
  console.log(`ok   rejects: ${name}`);
}

// 3. Valid balls pass; many errors are capped for the error screen.
{ const c = clone(config); c.balls = gifts.map((x, i) => ({ id: `b${i}`, giftId: x.id })); validateGifts(gifts, c); console.log('ok   accepts one ball per gift'); }
{
  const g = clone(gifts).map((x) => ({ ...x, rarity: 'Nope' }));
  try { validateGifts(g, config); assert.fail('should throw'); } catch (e) { assert.match(e.message, /\(\+\d+ more\)/); console.log('ok   caps long error lists'); }
}
console.log('validate-gifts: all checks passed');
