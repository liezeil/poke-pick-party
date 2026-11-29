// Party epilogue data helpers. Pure (no Phaser) so scripts/validate-world.mjs can use them too.
// After the trade (save.trade.redeemed) the village turns into a surprise birthday party: the guests in
// config.party.guests gather in the plaza, the Pokemon in config.party.pokemon dance around the cake, and the
// finale guest (Liezeil) delivers the birthday message and the candle wish. See DECISIONS.md D29.

/** True when the epilogue is on: the trade is done and config.party is not switched off. */
export function isPartyOn(cfg, save) {
  return !!(save && save.trade && save.trade.redeemed && cfg.party && cfg.party.enabled !== false);
}

/**
 * Party guests as full NPC records (same shape as config.npcs) on the village map.
 * A guest with an `id` from config.npcs inherits its name + sprite; `from: "tradingPost"` takes the
 * Trading Post clerk's name + sprite; otherwise the guest gives its own `name` and `sprite`.
 */
export function partyGuests(cfg) {
  const tp = cfg.tradingPost || {};
  return ((cfg.party && cfg.party.guests) || []).map((g) => {
    const base = cfg.npcs.find((n) => n.id === g.id) || {};
    const from = g.from === 'tradingPost' ? { name: tp.clerkName || 'Clerk', sprite: tp.clerkSprite || 'clerk' } : {};
    return {
      ...base, ...from, ...g,
      name: g.name || from.name || base.name || g.id,
      sprite: g.sprite || from.sprite || base.sprite,
      map: 'village',
      dialogueId: `party.${g.id}`,
      hintFor: [], hintZone: null,
      homeMap: base.map || null, homeTx: base.tx, homeTy: base.ty,
    };
  });
}

/** Party Pokemon spots: [{id, tx, ty, name?}] (the partner is skipped at spawn time: it follows the player). */
export function partyPokemon(cfg) { return (cfg.party && cfg.party.pokemon) || []; }

/** Lines for a guest's party chat: first visit = base + the first matching pick reaction, then `.again`. */
export function partyLines(dialogue, guestId, picks, talkedBefore) {
  const again = dialogue[`party.${guestId}.again`];
  if (talkedBefore && again) return again.slice();
  const lines = (dialogue[`party.${guestId}`] || ['...']).slice();
  const reaction = (picks || []).map((id) => dialogue[`party.${guestId}.pick.${id}`]).find(Array.isArray);
  return reaction ? lines.concat(reaction) : lines;
}
