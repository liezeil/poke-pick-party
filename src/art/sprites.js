// Sprites facade: characters (player, NPCs), creatures (starters, wild), emotes, balls.
import { makeNpcTextures, makePlayerTextures, charFrame, NPC_LOOKS, playerLook } from './characters.js';
import { generateCreatures } from './creatures.js';

export { makePlayerTextures, charFrame, NPC_LOOKS, playerLook };
export function generateSprites(scene, playerOpts) {
  makePlayerTextures(scene, playerOpts);
  makeNpcTextures(scene);
  generateCreatures(scene);
}
