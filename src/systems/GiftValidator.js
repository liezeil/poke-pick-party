// Validates gifts.json (+ the config sections that depend on it) at Boot.
// Pure JS, no Phaser, so scripts/validate-gifts.mjs can run it under node.
// Throws ONE Error whose message lists every problem (capped) and names the bad entry by id/index and field.

export const TRADE_MODES = ['tiered', 'pickN', 'points'];
const REQUIRED_STRING_FIELDS = ['id', 'name', 'type', 'rarity', 'flavor'];
const MAX_ERRORS_SHOWN = 6; // keeps the red DataError screen readable
const keysOf = (obj) => Object.keys(obj || {}).filter((k) => !k.startsWith('_'));
const isPosInt = (n) => typeof n === 'number' && Number.isInteger(n) && n > 0;
const isNonEmptyString = (s) => typeof s === 'string' && s.trim().length > 0;

/** Label for an entry in messages: gifts[3] "pace-breaker" */
const label = (g, i) => `gifts[${i}]${g && isNonEmptyString(g.id) ? ` "${g.id}"` : ''}`;

/**
 * Collect problems without throwing. Returns { errors: string[], warnings: string[] }.
 */
export function collectProblems(gifts, config = {}) {
  const errors = [];
  const warnings = [];
  const types = keysOf(config.types);
  const rarities = keysOf(config.rarities);

  if (!Array.isArray(gifts)) {
    errors.push(`gifts.json must be an array of gift objects, got ${gifts === null ? 'null' : typeof gifts}.`);
    return { errors, warnings };
  }
  if (gifts.length === 0) errors.push('gifts.json is empty: add at least one gift.');

  const seen = new Map();
  gifts.forEach((g, i) => {
    if (!g || typeof g !== 'object' || Array.isArray(g)) { errors.push(`gifts[${i}] is not an object.`); return; }
    const L = label(g, i);
    for (const f of REQUIRED_STRING_FIELDS) {
      if (g[f] === undefined) errors.push(`${L}: missing required field "${f}".`);
      else if (!isNonEmptyString(g[f])) errors.push(`${L}: field "${f}" must be a non-empty string.`);
    }
    if (g.cost === undefined) errors.push(`${L}: missing required field "cost".`);
    else if (!isPosInt(g.cost)) errors.push(`${L}: field "cost" must be a positive integer, got ${JSON.stringify(g.cost)}.`);

    if (isNonEmptyString(g.id)) {
      if (seen.has(g.id)) errors.push(`${L}: duplicate id "${g.id}" (also at gifts[${seen.get(g.id)}]).`);
      else seen.set(g.id, i);
    }
    if (isNonEmptyString(g.type) && types.length && !types.includes(g.type)) {
      errors.push(`${L}: field "type" is "${g.type}", not in config.types (${types.join(', ')}).`);
    }
    if (isNonEmptyString(g.rarity) && rarities.length && !rarities.includes(g.rarity)) {
      errors.push(`${L}: field "rarity" is "${g.rarity}", not in config.rarities (${rarities.join(', ')}).`);
    }
    // price may be omitted/null (shown as "price TBD") but never a non-number.
    if (g.price !== undefined && g.price !== null && (typeof g.price !== 'number' || !Number.isFinite(g.price) || g.price < 0)) {
      errors.push(`${L}: field "price" must be a non-negative number or null, got ${JSON.stringify(g.price)}.`);
    }
    if (g.url !== undefined && g.url !== null && typeof g.url !== 'string') errors.push(`${L}: field "url" must be a string, got ${JSON.stringify(g.url)}.`);
    if (g.notes !== undefined && g.notes !== null && typeof g.notes !== 'string') errors.push(`${L}: field "notes" must be a string, got ${JSON.stringify(g.notes)}.`);
  });

  validateTradeIn(gifts, config, errors, warnings);
  validateBalls(gifts, config, errors, warnings);
  return { errors, warnings };
}

function validateTradeIn(gifts, config, errors, warnings) {
  const t = config.tradeIn;
  if (t === undefined) { warnings.push('config.tradeIn is missing; the Trading Post needs it.'); return; }
  if (!t || typeof t !== 'object') { errors.push('config.tradeIn must be an object.'); return; }
  if (!TRADE_MODES.includes(t.mode)) {
    errors.push(`config.tradeIn.mode is ${JSON.stringify(t.mode)}, must be one of ${TRADE_MODES.join(', ')}.`);
    return;
  }
  const total = gifts.reduce((s, g) => s + (isPosInt(g && g.cost) ? g.cost : 0), 0);
  if (t.mode === 'tiered' || t.mode === 'points') {
    if (!isPosInt(t.budget)) errors.push(`config.tradeIn.budget must be a positive integer for mode "${t.mode}", got ${JSON.stringify(t.budget)}.`);
    else {
      const cheapest = Math.min(...gifts.map((g) => (isPosInt(g && g.cost) ? g.cost : Infinity)));
      if (gifts.length && t.budget < cheapest) errors.push(`config.tradeIn.budget (${t.budget}) is below the cheapest card (${cheapest}): nothing could be picked.`);
      if (t.budget > total) warnings.push(`config.tradeIn.budget (${t.budget}) exceeds the total cost of all cards (${total}); every card can be picked.`);
    }
  } else if (!isPosInt(t.pickN)) {
    errors.push(`config.tradeIn.pickN must be a positive integer for mode "pickN", got ${JSON.stringify(t.pickN)}.`);
  } else if (t.pickN > gifts.length) {
    warnings.push(`config.tradeIn.pickN (${t.pickN}) exceeds the number of cards (${gifts.length}); every card can be picked.`);
  }
}

function validateBalls(gifts, config, errors) {
  const balls = config.balls;
  if (balls === undefined || (Array.isArray(balls) && balls.length === 0)) return; // WORLD fills this later
  if (!Array.isArray(balls)) { errors.push('config.balls must be an array.'); return; }
  const giftIds = new Set(gifts.map((g) => g && g.id));
  const used = new Map();
  const ballIds = new Set();
  balls.forEach((b, i) => {
    const L = `config.balls[${i}]${b && b.id ? ` "${b.id}"` : ''}`;
    if (!b || typeof b !== 'object') { errors.push(`${L} is not an object.`); return; }
    if (!isNonEmptyString(b.id)) errors.push(`${L}: missing field "id".`);
    else if (ballIds.has(b.id)) errors.push(`${L}: duplicate ball id.`);
    else ballIds.add(b.id);
    if (!isNonEmptyString(b.giftId)) errors.push(`${L}: missing field "giftId".`);
    else if (!giftIds.has(b.giftId)) errors.push(`${L}: field "giftId" "${b.giftId}" does not match any gift id.`);
    else if (used.has(b.giftId)) errors.push(`${L}: giftId "${b.giftId}" is already used by config.balls[${used.get(b.giftId)}] (one ball per gift).`);
    else used.set(b.giftId, i);
  });
  const missing = gifts.filter((g) => g && g.id && !used.has(g.id)).map((g) => g.id);
  if (missing.length) errors.push(`config.balls has no ball for gift${missing.length > 1 ? 's' : ''}: ${missing.join(', ')}.`);
}

/** Boot entry point. Throws Error(message) on any problem; logs warnings. */
export function validateGifts(gifts, config) {
  const { errors, warnings } = collectProblems(gifts, config);
  warnings.forEach((w) => console.warn(`[GiftValidator] ${w}`));
  if (errors.length) {
    const shown = errors.slice(0, MAX_ERRORS_SHOWN);
    const more = errors.length - shown.length;
    throw new Error(`${errors.length} problem${errors.length > 1 ? 's' : ''} in the game data:\n\n${shown.map((e) => `- ${e}`).join('\n')}${more > 0 ? `\n\n(+${more} more)` : ''}`);
  }
  return { warnings };
}

export default validateGifts;
