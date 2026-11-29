import Phaser from 'phaser';

// Real product photos for the back of each card. Files live in src/assets/gifts/<gift.image>
// (copied from gifts_info/ and resized to 720px max). Vite fingerprints and bundles them.
const urls = import.meta.glob('../assets/gifts/*.{png,jpg,jpeg,webp}', { eager: true, query: '?url', import: 'default' });
const byFile = Object.fromEntries(Object.entries(urls).map(([path, url]) => [path.split('/').pop(), url]));

export const photoKey = (gift) => `gift-photo-${gift.id}`;

/** Bundled URL of the gift's photo file, or null. */
export const giftPhotoUrl = (gift) => (gift && gift.image && byFile[gift.image]) || null;

/** Texture key of the gift's photo, or null when it has none / it failed to load. */
export function giftPhoto(scene, gift) {
  const key = gift && gift.image ? photoKey(gift) : null;
  return key && scene.textures.exists(key) ? key : null;
}

/** Queue every gift photo on `scene`'s loader and resolve when done (missing files are skipped, never fatal). */
export function loadGiftPhotos(scene, gifts) {
  return new Promise((resolve) => {
    let queued = 0;
    for (const g of gifts) {
      const url = g.image && byFile[g.image];
      if (!url) { if (g.image) console.warn(`[giftPhotos] no file src/assets/gifts/${g.image} for "${g.id}"`); continue; }
      if (scene.textures.exists(photoKey(g))) continue;
      scene.load.image(photoKey(g), url);
      queued += 1;
    }
    if (!queued) { resolve(); return; }
    scene.load.on('loaderror', (file) => console.warn('[giftPhotos] failed to load', file.key));
    scene.load.once('complete', () => {
      // The game runs with pixelArt (nearest) filtering; photos look better smoothed when scaled down.
      for (const g of gifts) {
        if (scene.textures.exists(photoKey(g))) scene.textures.get(photoKey(g)).setFilter(Phaser.Textures.FilterMode.LINEAR);
      }
      resolve();
    });
    scene.load.start();
  });
}
