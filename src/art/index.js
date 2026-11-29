// ART entry point. Boot calls generateAllTextures(scene) once; the player sheet is re-made after customization.
import { TEX, TILE_ANIM } from './keys.js';
import { generateTileset } from './tiles.js';
import { generateObjects } from './objects.js';
import { generateSprites } from './sprites.js';
import { generateParticleTextures } from './particles.js';
import { generateCards, ensureGiftIllustration } from './cards.js';
import { makePlayerTextures } from './characters.js';
import { SaveSystem } from '../systems/SaveSystem.js';

export { PALETTE } from './palettes.js';
export * from './keys.js';
export { makePlayerTextures, ensureGiftIllustration };
export { createSnowEmitter, createSparkleBurst, createConfetti } from './particles.js';
export { typeInfo } from './cards.js';

export async function generateAllTextures(scene) {
  const save = SaveSystem.get && SaveSystem.get();
  generateTileset(scene);
  generateObjects(scene);
  generateSprites(scene, save && save.player ? { hairColor: save.player.hairColor, hoodieColor: save.player.hoodieColor, shoeColor: save.player.shoeColor } : undefined);
  generateParticleTextures(scene);
  generateCards(scene);
  (scene.registry.get('gifts') || []).forEach((g) => ensureGiftIllustration(scene, g));
}

// Cycles animated tiles (water) on a tilemap layer. Returns the timer; destroy it on scene shutdown (or it dies with the scene).
export function animateTilemapLayer(scene, layer) {
  const groups = Object.values(TILE_ANIM);
  const timers = groups.map((g) => {
    let step = 0;
    return scene.time.addEvent({ delay: g.ms, loop: true, callback: () => {
      const from = g.frames[step % g.frames.length], to = g.frames[(step + 1) % g.frames.length];
      step++;
      layer.replaceByIndex(from, to);
    } });
  });
  return { destroy: () => timers.forEach((t) => t.remove()) };
}
export { TEX };
