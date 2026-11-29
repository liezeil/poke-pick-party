import { SAVE_KEY, SAVE_VERSION, EVT } from '../config/constants.js';
import { bus } from './EventBus.js';

// Fresh-save factory. Always returns a new object so callers can't share references.
function freshSave() {
  return {
    version: SAVE_VERSION,
    player: { name: 'Christian', hairColor: null, hoodieColor: null, shoeColor: null, starter: null },
    intro: { done: false },
    openedBalls: [],
    collected: [],
    miniGamesDone: [],
    npcFlags: {},
    world: { map: null, x: null, y: null },
    settings: { muted: false },
    trade: { picks: [], redeemed: false, redeemedAt: null },
    tiers: {}, // giftId -> 'S'..'D', his ranking chosen on each card reveal (see TierSystem)
  };
}

// Shallow-per-section merge so saves missing newer keys still get defaults.
function normalize(raw) {
  const base = freshSave();
  for (const k of Object.keys(base)) {
    const v = raw[k];
    if (v === undefined || v === null) continue;
    const isObj = (x) => x && typeof x === 'object' && !Array.isArray(x);
    if (isObj(base[k]) && isObj(v)) base[k] = { ...base[k], ...v };
    else if (Array.isArray(base[k]) === Array.isArray(v) && typeof base[k] === typeof v) base[k] = v;
  }
  return base;
}

let state = null;
let storedOnDisk = false;

function persist() {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(state));
    storedOnDisk = true;
  } catch (e) {
    // Private mode / quota: the game keeps working from memory.
    console.warn('[SaveSystem] could not persist', e);
  }
}

export const SaveSystem = {
  /** Read from localStorage (or create a fresh save). Corrupt/old-version data -> fresh. */
  load() {
    state = null;
    storedOnDisk = false;
    try {
      const text = localStorage.getItem(SAVE_KEY);
      if (text) {
        const raw = JSON.parse(text);
        if (raw && typeof raw === 'object' && raw.version === SAVE_VERSION) {
          state = normalize(raw);
          storedOnDisk = true;
        }
      }
    } catch (e) {
      console.warn('[SaveSystem] corrupt save, starting fresh', e);
    }
    if (!state) state = freshSave();
    return state;
  },
  /** Live save object (loads on first use). Mutate only via update(). */
  get() {
    return state || this.load();
  },
  /** update(fn): fn(save) mutates; then persists and emits save:changed. */
  update(fn) {
    fn(this.get());
    persist();
    bus.emit(EVT.saveChanged, state);
    return state;
  },
  /** Wipe to a fresh save and persist it. */
  reset() {
    state = freshSave();
    persist();
    bus.emit(EVT.saveChanged, state);
    return state;
  },
  /** True when a real save exists on disk (a started game). */
  hasSave() {
    this.get();
    return storedOnDisk;
  },
};
