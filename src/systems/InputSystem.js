import Phaser from 'phaser';
import { INPUT_ACTIONS, MOVE_KEYS, EVT } from '../config/constants.js';
import { bus } from './EventBus.js';

// Per-scene input helper. Create with `new InputSystem(scene)` in create().
// Key objects are cleaned up automatically on scene shutdown.
export class InputSystem {
  constructor(scene) {
    this.scene = scene;
    this.locked = false;
    this._pressed = new Set(); // actions pressed since last polled
    const kb = scene.input.keyboard;
    const KC = Phaser.Input.Keyboard.KeyCodes;

    // Tab would move browser focus out of the canvas; capture it.
    kb.addCapture('TAB,SPACE,UP,DOWN,LEFT,RIGHT');

    this.keys = {};
    const names = new Set([...Object.values(INPUT_ACTIONS).flat(), ...Object.values(MOVE_KEYS).flat()]);
    for (const name of names) {
      const key = kb.addKey(KC[name], false);
      this.keys[name] = key;
      key.on('down', () => {
        if (this.locked) return;
        for (const [action, list] of Object.entries(INPUT_ACTIONS)) if (list.includes(name)) this._pressed.add(action);
      });
    }

    // Tab keydown default is also blocked explicitly (belt and braces for some browsers).
    this._onKeyDown = (e) => { if (e.key === 'Tab') e.preventDefault(); };
    window.addEventListener('keydown', this._onKeyDown);

    // First interaction tells AUDIO it may start the AudioContext. Emitted once per page.
    if (!InputSystem._gestureSent) {
      const fire = () => {
        if (InputSystem._gestureSent) return;
        InputSystem._gestureSent = true;
        bus.emit(EVT.userGesture);
      };
      kb.once('keydown', fire);
      scene.input.once('pointerdown', fire);
    }

    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.destroy());
  }

  /** Normalized movement vector, zeroed while locked. Diagonals are length 1. */
  get move() {
    const v = new Phaser.Math.Vector2(0, 0);
    if (this.locked) return v;
    const down = (list) => list.some((n) => this.keys[n].isDown);
    if (down(MOVE_KEYS.left)) v.x -= 1;
    if (down(MOVE_KEYS.right)) v.x += 1;
    if (down(MOVE_KEYS.up)) v.y -= 1;
    if (down(MOVE_KEYS.down)) v.y += 1;
    return v.normalize();
  }

  /** True on the frame an action key went down. Always false while locked. */
  justPressed(action) {
    if (this.locked) return false;
    const list = INPUT_ACTIONS[action];
    if (!list) return false;
    // Edge flags are set by keydown events (so a tap shorter than one frame is not lost)
    // and kept per action, so actions sharing a key (Esc = pause + cancel) don't steal each other's press.
    const hit = this._pressed.has(action);
    this._pressed.delete(action);
    return hit;
  }

  /** Block all input (during dialogue, overlays, transitions). */
  lock() { this.locked = true; }
  unlock() {
    this.locked = false;
    // Swallow presses made while locked so they don't fire on the unlock frame.
    this._pressed.clear();
  }

  destroy() {
    window.removeEventListener('keydown', this._onKeyDown);
    const kb = this.scene.input && this.scene.input.keyboard;
    if (kb) for (const k of Object.values(this.keys)) kb.removeKey(k);
    this.keys = {};
  }
}
InputSystem._gestureSent = false;
