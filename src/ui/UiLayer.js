import Phaser from 'phaser';
import { UI_SCENE_KEY, UI, EVT } from '../config/constants.js';
import { bus } from '../systems/EventBus.js';
import { InputSystem } from '../systems/InputSystem.js';

// Screen-space overlay scene. World scenes run a zoomed camera (WORLD_ZOOM), so every UI piece
// (Hud, dialogue, card reveal, menus, toasts) is drawn here at plain 1280x720 instead.
// Modals form a stack; only the top modal receives input, which prevents double-handling of Esc/E.

let instance = null;
let waiters = [];

export class UiLayer extends Phaser.Scene {
  constructor() { super({ key: UI_SCENE_KEY }); }

  create() {
    instance = this;
    this.inp = new InputSystem(this);
    this.modals = [];
    this.updaters = new Set(); // non-modal things needing per-frame ticks (Hud)
    this._lastTop = null;
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      instance = null;
      for (const m of this.modals.slice()) m.onUiShutdown && m.onUiShutdown();
      this.modals = [];
    });
    const w = waiters; waiters = [];
    w.forEach((fn) => fn(this));
  }

  pushModal(m) { this.modals.push(m); }
  removeModal(m) { const i = this.modals.indexOf(m); if (i >= 0) this.modals.splice(i, 1); }
  get busy() { return this.modals.length > 0; }

  update(_t, dt) {
    for (const u of this.updaters) u.update && u.update(dt);
    const top = this.modals[this.modals.length - 1] || null;
    if (top !== this._lastTop) {
      // A modal just opened/closed: drop the key press that caused it so it is not seen twice.
      this._lastTop = top;
      this.inp.unlock();
      return;
    }
    if (top && top.update) top.update(this.inp, dt);
  }
}

/** Resolve with the running UiLayer, launching it if needed. */
export function ensureUi(scene) {
  return new Promise((resolve) => {
    const mgr = scene.game.scene;
    const done = (ui) => { mgr.bringToTop(UI_SCENE_KEY); resolve(ui); };
    if (instance && mgr.isActive(UI_SCENE_KEY)) return done(instance);
    waiters.push(done);
    // Several callers (Hud, Weather) can ask in the same frame: only the first one may add/start the scene.
    if (waiters.length > 1) return;
    if (!mgr.getScene(UI_SCENE_KEY)) mgr.add(UI_SCENE_KEY, UiLayer, true);
    else if (!mgr.isActive(UI_SCENE_KEY)) mgr.start(UI_SCENE_KEY);
  });
}

/** Synchronous accessor; null if not running. */
export function getUi() { return instance; }

// ---- Caller input locking (refcounted) ----
function findInput(scene) {
  if (scene.__uiInput) return scene.__uiInput;
  for (const v of Object.values(scene)) if (v instanceof InputSystem) { scene.__uiInput = v; return v; }
  return null;
}
/** Lock the caller's InputSystem; returns a release fn (unlocks after a short delay when count hits 0). */
export function lockCaller(scene, explicit) {
  const inp = explicit || (scene && findInput(scene));
  if (!inp) return () => {};
  inp.__uiLocks = (inp.__uiLocks || 0) + 1;
  inp.lock();
  let released = false;
  return () => {
    if (released) return;
    released = true;
    window.setTimeout(() => { inp.__uiLocks -= 1; if (inp.__uiLocks <= 0) { inp.__uiLocks = 0; inp.unlock(); } }, UI.UNLOCK_DELAY_MS);
  };
}

export function sfx(name) { bus.emit(EVT.sfx, { name }); }
