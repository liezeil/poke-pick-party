import gifts from '../data/gifts.json';
import config from '../data/config.json';
import { EVT } from '../config/constants.js';
import { bus } from './EventBus.js';
import { SaveSystem } from './SaveSystem.js';

// Gift data + collection state. Does NOT validate (GiftValidator does).
// Totals are always derived from gifts.json. Price/notes/url are never exposed for display here.
const RARITY_ORDER = Object.keys(config.rarities).filter((k) => !k.startsWith('_'));
const TYPE_ORDER = Object.keys(config.types).filter((k) => !k.startsWith('_'));

export const CardSystem = {
  getAllGifts() { return gifts.slice(); },
  getGift(id) { return gifts.find((g) => g.id === id) || null; },
  isCollected(id) { return SaveSystem.get().collected.includes(id); },
  /** Collected gift objects, in gifts.json order. */
  getCollected() { const c = SaveSystem.get().collected; return gifts.filter((g) => c.includes(g.id)); },
  getTotal() { return gifts.length; },
  getCollectedCount() { return this.getCollected().length; },

  /** Idempotent. Returns true only the first time. Emits EVT.cardCollected {giftId}. */
  collect(giftId) {
    if (!this.getGift(giftId)) { console.warn('[CardSystem] unknown gift', giftId); return false; }
    if (this.isCollected(giftId)) return false;
    SaveSystem.update((s) => { if (!s.collected.includes(giftId)) s.collected.push(giftId); });
    bus.emit(EVT.cardCollected, { giftId });
    return true;
  },

  /** Types present in the data, in config.types order. */
  getTypes() { return TYPE_ORDER.filter((t) => gifts.some((g) => g.type === t)); },
  /** [{type,total,collected}] for each type present. */
  countsByType() {
    return this.getTypes().map((type) => {
      const list = gifts.filter((g) => g.type === type);
      return { type, total: list.length, collected: list.filter((g) => this.isCollected(g.id)).length };
    });
  },
  typeInfo(type) { return config.types[type] || { color: '#cccccc', dark: '#666666', icon: 'circle' }; },
  rarityInfo(rarity) { return config.rarities[rarity] || { border: '#8a8a8a', shimmer: false, revealTier: 0 }; },
  rarityTier(rarity) { return this.rarityInfo(rarity).revealTier || 0; },
  getRarities() { return RARITY_ORDER.slice(); },

  filterByType(list, type) { return !type || type === 'All' ? list.slice() : list.filter((g) => g.type === type); },
  /** key: 'rarity' (rarest first) | 'rarityAsc' (Common first) | 'type' | 'name' | 'cost' | 'default' (gifts.json order). Returns a new array. */
  sortBy(list, key = 'default') {
    const idx = (g) => gifts.indexOf(g);
    const cmp = {
      default: (a, b) => idx(a) - idx(b),
      rarity: (a, b) => RARITY_ORDER.indexOf(b.rarity) - RARITY_ORDER.indexOf(a.rarity) || idx(a) - idx(b),
      rarityAsc: (a, b) => RARITY_ORDER.indexOf(a.rarity) - RARITY_ORDER.indexOf(b.rarity) || idx(a) - idx(b),
      type: (a, b) => TYPE_ORDER.indexOf(a.type) - TYPE_ORDER.indexOf(b.type) || idx(a) - idx(b),
      name: (a, b) => a.name.localeCompare(b.name),
      cost: (a, b) => b.cost - a.cost || idx(a) - idx(b),
    }[key] || ((a, b) => idx(a) - idx(b));
    return list.slice().sort(cmp);
  },
};
