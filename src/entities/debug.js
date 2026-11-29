// QA helper, only loaded with ?debug=1 (see MapScene.create). Off by default; safe to leave in.
// Console API: __dbg.goto('lab'), __dbg.tp(tx, ty), __dbg.ball(i), __dbg.openAll(n), __dbg.unlockPost(), __dbg.party([giftIds]), __dbg.untrade(), __dbg.state()
import { SaveSystem } from '../systems/SaveSystem.js';
import { CardSystem } from '../systems/CardSystem.js';
import { EVT, SCENE, TILE } from '../config/constants.js';
import { bus } from '../systems/EventBus.js';
import { tileFeet } from './Player.js';

export function installDebug(scene) {
  const cfg = scene.cfg;
  window.__dbg = {
    scene,
    state: () => ({ map: scene.mapId, tile: scene.lastTile, opened: SaveSystem.get().openedBalls.length, busy: scene.busy, collected: CardSystem.getCollectedCount() }),
    /** Teleport within the current map. */
    tp(tx, ty) { const f = tileFeet(tx, ty); scene.player.teleport(f.x, f.y); scene.companion.x = f.x; scene.companion.y = f.y; scene.companion.trail = [{ x: f.x, y: f.y }]; },
    /** Switch map (village or an interior id). */
    goto(map, tx, ty) {
      const sp = map === 'village' ? { tx: 7, ty: 23 } : null;
      bus.emit(EVT.sceneGo, { key: map === 'village' ? SCENE.WORLD : SCENE.INTERIOR, data: { map, tx, ty, ...(sp && tx === undefined ? sp : {}) } });
    },
    /** Teleport next to ball i (index in config.balls); switches map if needed. */
    ball(i) { const b = cfg.balls[i]; if (b.map !== scene.mapId) this.goto(b.map, b.tx, b.ty + 1); else this.tp(b.tx, b.ty + 1); return b; },
    /** Mark the first n balls opened (and their cards collected) without animation. Reload the scene to see it. */
    openAll(n = cfg.balls.length) {
      cfg.balls.slice(0, n).forEach((b) => { CardSystem.collect(b.giftId); SaveSystem.update((s) => { if (!s.openedBalls.includes(b.id)) s.openedBalls.push(b.id); }); });
      return SaveSystem.get().openedBalls.length;
    },
    unlockPost() { cfg.unlockTradingPostEarly = true; },
    /** Undo the trade so the Trading Post can be tested again (also clears the party flags). Then walks you to its door. */
    untrade() {
      SaveSystem.update((s) => {
        s.trade = { picks: [], redeemed: false, redeemedAt: null };
        Object.keys(s.npcFlags).filter((k) => k.startsWith('party.')).forEach((k) => delete s.npcFlags[k]);
      });
      bus.emit(EVT.sceneGo, { key: SCENE.WORLD, data: { map: 'village', tx: 40, ty: 34, dir: 'up' } });
    },
    /** Skip to the party epilogue: open every ball, trade in `picks` (gift ids; default the first two), reload.
     *  fresh=true also resets the surprise/finale flags so the cutscene + candles play again. */
    party(picks, fresh = true) {
      this.openAll();
      const ids = picks || cfg.balls.slice(0, 2).map((b) => b.giftId);
      SaveSystem.update((s) => {
        s.trade = { picks: ids, redeemed: true, redeemedAt: new Date().toISOString() };
        if (fresh) Object.keys(s.npcFlags).filter((k) => k.startsWith('party.')).forEach((k) => delete s.npcFlags[k]);
      });
      bus.emit(EVT.sceneGo, { key: SCENE.WORLD, data: { map: 'village', tx: 40, ty: 34, dir: 'up' } });
    },
    reload() { bus.emit(EVT.sceneGo, { key: scene.scene.key, data: { map: scene.mapId } }); },
  };
  console.info('[WORLD debug] __dbg ready:', Object.keys(window.__dbg).join(', '));
}
