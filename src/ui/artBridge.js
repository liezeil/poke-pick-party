// Defensive bridge to src/art (written by the ART agent). Every lookup falls back to null so the UI
// draws procedural placeholders until/unless the texture exists, and upgrades automatically.
const mods = import.meta.glob('../art/{keys,cards}.js', { eager: true });
const keysMod = mods['../art/keys.js'] || {};
const cardsMod = mods['../art/cards.js'] || {};
export const TEX = keysMod.TEX || {};

const has = (scene, key) => !!key && scene.textures.exists(key);


export const CARD_GEO = keysMod.CARD || { w: 240, h: 336, art: { x: 24, y: 64, w: 192, h: 192 }, name: { x: 16, y: 16, w: 160, h: 36 }, text: { x: 20, y: 268, w: 200, h: 52 }, iconPos: { x: 192, y: 20 } };

const call = (fn, ...a) => { try { return typeof fn === 'function' ? fn(...a) : null; } catch (e) { return null; } };

export const artBridge = {
  cardFrame(scene, rarity) { const k = call(TEX.cardFrame, rarity); return has(scene, k) ? k : null; },
  cardBack(scene) { return has(scene, TEX.cardBack) ? TEX.cardBack : null; },
  typeIcon(scene, type) { const k = call(TEX.typeBadge, type); return has(scene, k) ? k : null; },
  /** Texture key for a gift illustration, or null. */
  illustration(scene, gift) {
    try {
      if (cardsMod.ensureGiftIllustration) {
        const k = cardsMod.ensureGiftIllustration(scene, gift);
        if (has(scene, k)) return k;
      }
    } catch (e) { console.warn('[artBridge] illustration failed', e); }
    return null;
  },
};
