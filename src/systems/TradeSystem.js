// TradeSystem: pure trade logic. No Phaser, node-testable (see scripts/test-trade.mjs).
//
// Modes (config.tradeIn.mode):
//   tiered : budget points; each card costs gift.cost (derived from rarity in the data, authoritative).
//   points : budget points; each card costs gift.cost. Same maths as tiered, kept as a separate
//            mode name so the intent can be changed in config without code edits.
//   pickN  : choose up to N cards; cost is irrelevant.
// Solo picks (tiered/points): a card whose cost is above the whole budget can still be taken, but only as the
// single pick (it then uses the whole budget). This is how "one big gift instead of several small ones" works.
// Only collected cards can be traded. A trade can never be put in an invalid state through this API.

export const MODES = { TIERED: 'tiered', PICK_N: 'pickN', POINTS: 'points' };

export function createTrade(gifts, config, collectedIds = []) {
  const t = (config && config.tradeIn) || {};
  const mode = t.mode;
  if (!Object.values(MODES).includes(mode)) throw new Error(`TradeSystem: unknown trade mode ${JSON.stringify(mode)}`);

  const byId = new Map(gifts.map((g) => [g.id, g]));
  const collected = new Set(collectedIds.filter((id) => byId.has(id)));
  const pointsMode = mode !== MODES.PICK_N;
  const limit = pointsMode ? t.budget : Math.min(t.pickN, collected.size);
  if (!Number.isInteger(limit) || limit < 0) throw new Error(`TradeSystem: invalid limit for mode "${mode}"`);

  const picks = []; // ordered ids
  const history = []; // undo stack of {type:'add'|'remove', id, index}
  let confirmed = false;

  const costOf = (id) => (pointsMode ? byId.get(id).cost : 1); // pickN: every card counts as 1 pick
  const isSolo = (id) => pointsMode && byId.get(id).cost > limit;
  const hasSolo = () => picks.some(isSolo);
  const used = () => (hasSolo() ? limit : picks.reduce((s, id) => s + costOf(id), 0)); // a solo pick uses the whole budget

  const state = {
    mode,
    limit,
    get confirmed() { return confirmed; },
    get picks() { return picks.slice(); },
    get canUndo() { return history.length > 0 && !confirmed; },

    isCollected: (id) => collected.has(id),
    isPicked: (id) => picks.includes(id),
    /** Points (or pick slots) the card would use. */
    costOf: (id) => costOf(id),
    /** True for cards that cost more than the whole budget: allowed only as the single pick. */
    isSolo: (id) => byId.has(id) && isSolo(id),

    /** {ok, reason}. reason is a short human sentence when not ok (also explains why picked cards can't be re-added). */
    canAdd(id) {
      if (confirmed) return { ok: false, reason: 'This trade is already final.' };
      if (!byId.has(id)) return { ok: false, reason: 'Unknown card.' };
      if (!collected.has(id)) return { ok: false, reason: 'You have not found this card yet.' };
      if (picks.includes(id)) return { ok: false, reason: 'Already in your picks.' };
      if (pointsMode && hasSolo()) return { ok: false, reason: 'Your big gift is a solo pick. Take it back to choose others.' };
      if (pointsMode && isSolo(id)) return picks.length ? { ok: false, reason: 'Big gift: it can only be picked on its own. Clear your picks first.' } : { ok: true, reason: '' };
      if (pointsMode) {
        const cost = costOf(id); const left = limit - used();
        if (cost > left) return { ok: false, reason: `Costs ${cost} but you only have ${left} point${left === 1 ? '' : 's'} left.` };
      } else if (picks.length >= limit) {
        return { ok: false, reason: `You already picked ${limit} card${limit === 1 ? '' : 's'}.` };
      }
      return { ok: true, reason: '' };
    },

    add(id) {
      const r = state.canAdd(id);
      if (!r.ok) return r;
      picks.push(id);
      history.push({ type: 'add', id });
      return r;
    },

    remove(id) {
      if (confirmed) return { ok: false, reason: 'This trade is already final.' };
      const index = picks.indexOf(id);
      if (index < 0) return { ok: false, reason: 'That card is not in your picks.' };
      picks.splice(index, 1);
      history.push({ type: 'remove', id, index });
      return { ok: true, reason: '' };
    },

    /** Reverse the last add/remove. Returns the undone action or null. */
    undo() {
      if (confirmed || !history.length) return null;
      const a = history.pop();
      if (a.type === 'add') picks.splice(picks.lastIndexOf(a.id), 1);
      else picks.splice(Math.min(a.index, picks.length), 0, a.id);
      return a;
    },

    /** Budget readout for UI: {used, limit, left, unit, label}. */
    remaining() {
      const u = used(); const left = limit - u;
      const label = pointsMode ? (hasSolo() ? 'Big gift picked!' : `Points left: ${left} / ${limit}`) : `Picks: ${picks.length} / ${limit}`;
      return { used: u, limit, left, unit: pointsMode ? 'points' : 'picks', label };
    },

    /** Everything the UI/export needs in one object. */
    summary() {
      const r = state.remaining();
      return { mode, ...r, count: picks.length, picks: picks.map((id) => byId.get(id)), complete: state.isComplete(), valid: state.isValid() };
    },

    /** Valid = at least one pick and within limits (always true by construction, re-checked defensively). */
    isValid() {
      if (!picks.length) return false;
      if (new Set(picks).size !== picks.length) return false;
      if (!picks.every((id) => collected.has(id))) return false;
      if (pointsMode && hasSolo()) return picks.length === 1;
      return pointsMode ? used() <= limit : picks.length <= limit;
    },

    /** Complete = nothing more could be added (budget used up / N reached / no affordable card left). */
    isComplete() {
      if (!state.isValid()) return false;
      return ![...collected].some((id) => state.canAdd(id).ok);
    },

    /** Lock the trade and return the picked ids. Throws unless valid. */
    confirm() {
      if (confirmed) throw new Error('TradeSystem: trade already confirmed');
      if (!state.isValid()) throw new Error('TradeSystem: pick at least one card first');
      confirmed = true;
      return picks.slice();
    },
  };
  return state;
}
