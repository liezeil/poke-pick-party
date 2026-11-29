import { EVT, FADE_MS, UI_SCENE_KEY } from '../config/constants.js';
import { bus } from './EventBus.js';

// Listens for EVT.sceneGo {key, data} and swaps scenes with a quick fade.
// Overlay scenes (Binder etc.) may be launched by their owners directly; this is for full swaps.
let busy = false;

export function installSceneRouter(game) {
  bus.on(EVT.sceneGo, ({ key, data } = {}) => {
    if (!key || busy) return;
    const active = game.scene.getScenes(true);
    // Fade the content scene (not the UiLayer overlay, which is always the top-most active scene).
    const content = active.filter((x) => x.scene.key !== UI_SCENE_KEY && x.cameras && x.cameras.main);
    const from = content[content.length - 1];
    const start = () => {
      busy = false;
      // Stop every running, paused or sleeping scene so nothing lingers (a paused World left behind by the
      // pause menu would otherwise be resumed later and draw over the target), then start the target.
      const alive = game.scene.getScenes(false).filter((s) => s.sys.isActive() || s.sys.isPaused() || s.sys.isSleeping());
      for (const s of alive) if (s.scene.key !== key) game.scene.stop(s.scene.key);
      game.scene.start(key, data);
      // Fade in once the target has finished create().
      game.scene.getScene(key).events.once('create', (s) => s.cameras.main.fadeIn(FADE_MS, 0, 0, 0));
    };
    if (!from) return start();
    busy = true;
    // Dim every active scene (world + HUD overlay) together; continue when the content scene is fully black.
    for (const sc of active) if (sc !== from && sc.cameras && sc.cameras.main) sc.cameras.main.fadeOut(FADE_MS, 0, 0, 0);
    // The fade-complete event fires in the middle of the scene's own update; swap scenes after the frame ends.
    from.cameras.main.once('camerafadeoutcomplete', () => game.events.once('poststep', start));
    from.cameras.main.fadeOut(FADE_MS, 0, 0, 0);
  });
}

/** Optional manual fade-in (the router already fades in routed scenes). */
export function fadeInScene(scene) {
  scene.cameras.main.fadeIn(FADE_MS, 0, 0, 0);
}
