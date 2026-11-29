import { SaveSystem } from './SaveSystem.js';
import { TIER_LIST } from '../config/constants.js';

// Christian's personal tier list: one S-D rank per gift, chosen when the card is revealed.
// It is information for the author only (shown in the exported picks), it never affects trading.

export const TierSystem = {
  /** ['S','A','B','C','D'] */
  ids() { return TIER_LIST.map((t) => t.id); },
  info(id) { return TIER_LIST.find((t) => t.id === id) || null; },
  get(giftId) { return SaveSystem.get().tiers[giftId] || null; },
  set(giftId, tier) {
    if (!this.info(tier)) throw new Error(`Unknown tier "${tier}"`);
    SaveSystem.update((s) => { s.tiers[giftId] = tier; });
  },
  /** Plain {giftId: tier} copy for export. */
  all() { return { ...SaveSystem.get().tiers }; },
};
