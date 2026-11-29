import Phaser from 'phaser';
import { DEPTH, COLORS, FONT_FAMILY, GAME_WIDTH, GAME_HEIGHT, EVT, SCENE } from '../config/constants.js';
import { bus } from '../systems/EventBus.js';
import { SaveSystem } from '../systems/SaveSystem.js';
import { ensureUi, lockCaller, sfx } from './UiLayer.js';
import { openBinder } from '../scenes/Binder.js';

const hex = (s) => Phaser.Display.Color.HexStringToColor(s).color;
const ROW_H = 52;

/**
 * Generic vertical menu modal on the UiLayer scene (keyboard up/down/confirm/cancel + mouse).
 *   new Menu(ui, { title, message, items:[{label|()=>label, onSelect(menu), disabled}], defaultIndex, onCancel, width })
 * Pushes itself onto the UiLayer modal stack. menu.close() removes it.
 */
export class Menu {
  constructor(ui, { title = '', message = '', items, defaultIndex = 0, onCancel = null, width = 520, dim = true }) {
    this.ui = ui; this.items = items; this.onCancel = onCancel; this.index = defaultIndex; this.closed = false;
    const D = DEPTH.OVERLAY + 10;
    const msgLines = message ? message.split('\n').length : 0;
    const headH = (title ? 70 : 20) + (message ? 34 * msgLines + 10 : 0);
    const h = headH + items.length * ROW_H + 50;
    const x = (GAME_WIDTH - width) / 2; const y = (GAME_HEIGHT - h) / 2;
    this.root = ui.add.container(0, 0).setDepth(D);
    if (dim) this.root.add(ui.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x000000, 0.55).setOrigin(0).setInteractive());
    this.root.add(ui.add.rectangle(x, y, width, h, hex(COLORS.panel), 0.97).setOrigin(0).setStrokeStyle(4, hex(COLORS.panelBorder)));
    let cy = y + 24;
    if (title) { this.root.add(ui.add.text(GAME_WIDTH / 2, cy, title, { fontFamily: FONT_FAMILY, fontSize: '32px', fontStyle: 'bold', color: COLORS.glow }).setOrigin(0.5, 0)); cy += 56; }
    if (message) { this.root.add(ui.add.text(GAME_WIDTH / 2, cy, message, { fontFamily: FONT_FAMILY, fontSize: '22px', color: COLORS.snow, align: 'center', wordWrap: { width: width - 60 } }).setOrigin(0.5, 0)); cy += 34 * msgLines + 14; }
    this.rows = items.map((it, i) => {
      const ry = cy + i * ROW_H + ROW_H / 2;
      const bar = ui.add.rectangle(x + 24, ry, width - 48, ROW_H - 8, hex(COLORS.glow), 0).setOrigin(0, 0.5).setInteractive({ useHandCursor: true });
      const text = ui.add.text(GAME_WIDTH / 2, ry, '', { fontFamily: FONT_FAMILY, fontSize: '26px', color: COLORS.snow }).setOrigin(0.5);
      bar.on('pointerover', () => { if (!it.disabled) { this.index = i; sfx('uiMove'); this.refresh(); } });
      bar.on('pointerdown', () => { this.index = i; this.refresh(); this.select(); });
      this.root.add([bar, text]);
      return { bar, text };
    });
    this.refresh();
    ui.pushModal(this);
  }

  labelOf(it) { return typeof it.label === 'function' ? it.label() : it.label; }
  refresh() {
    this.items.forEach((it, i) => {
      const sel = i === this.index; const { bar, text } = this.rows[i];
      text.setText(`${sel ? '> ' : '  '}${this.labelOf(it)}${sel ? ' <' : '  '}`);
      text.setColor(it.disabled ? COLORS.dim : sel ? COLORS.ink : COLORS.snow);
      bar.setFillStyle(hex(COLORS.glow), sel ? 1 : 0);
    });
  }
  move(d) {
    const n = this.items.length;
    for (let k = 0; k < n; k++) { this.index = (this.index + d + n) % n; if (!this.items[this.index].disabled) break; }
    sfx('uiMove'); this.refresh();
  }
  select() {
    const it = this.items[this.index];
    if (it.disabled) { sfx('error'); return; }
    sfx('uiClick');
    if (it.onSelect) it.onSelect(this);
  }
  update(inp) {
    if (this.closed) return;
    // Keep the 'Sound: On/Off' label honest when M is pressed while the menu is open.
    const muted = SaveSystem.get().settings.muted;
    if (muted !== this.lastMuted) { this.lastMuted = muted; this.refresh(); }
    if (inp.justPressed('up')) this.move(-1);
    else if (inp.justPressed('down')) this.move(1);
    else if (inp.justPressed('confirm') || inp.justPressed('interact')) this.select();
    else if (inp.justPressed('cancel') || inp.justPressed('pause')) { sfx('uiClick'); this.cancel(); }
  }
  cancel() { if (this.onCancel) this.onCancel(this); else this.close(); }
  close() {
    if (this.closed) return;
    this.closed = true; this.root.destroy(); this.ui.removeModal(this);
  }
  onUiShutdown() { this.closed = true; }
}

let pauseOpen = false;
export function isPauseOpen() { return pauseOpen; }

/**
 * Pause menu for `scene` (World/Interior/...). Pauses the scene, locks its input, shows
 * Resume / Binder / Sound / Settings (-> Reset save...). Esc or Resume closes it.
 * Call it from the scene's own Esc handling, or just emit EVT.openPause (Hud listens and calls this).
 * Returns a Promise that resolves when the menu is closed.
 */
export async function openPauseMenu(scene) {
  if (pauseOpen) return;
  pauseOpen = true;
  const ui = await ensureUi(scene);
  if (ui.busy) { pauseOpen = false; return; } // something else (dialogue/reveal) is already up: ignore Esc
  const release = lockCaller(scene);
  const key = scene.scene.key;
  const wasRunning = scene.scene.isActive();
  if (wasRunning) scene.scene.pause();
  sfx('uiClick');

  return new Promise((resolve) => {
    const menus = [];
    // leaving=true when the menu navigates away (reset): don't resume the paused scene, the router stops it.
    const closeAll = (then, leaving = false) => {
      menus.splice(0).forEach((m) => m.close());
      pauseOpen = false;
      if (!leaving && wasRunning && scene.scene.isPaused()) scene.scene.resume();
      release();
      resolve();
      if (then) then();
    };
    const closeTop = () => {
      const m = menus.pop(); if (m) m.close();
      if (!menus.length) closeAll(); else menus[menus.length - 1].root.setVisible(true);
    };
    const open = (cfg) => { menus.forEach((p) => p.root.setVisible(false)); const m = new Menu(ui, { ...cfg, onCancel: cfg.onCancel || closeTop }); menus.push(m); return m; };

    const confirmReset = () => open({
      title: 'Reset save', message: "Really erase everything?\nThis can't be undone.", defaultIndex: 0, // default focus: No
      items: [
        { label: 'No, keep my game', onSelect: closeTop },
        { label: 'Yes, erase everything', onSelect: () => closeAll(() => {
          // Map scenes save the player position on shutdown; skip that so the fresh save stays clean.
          scene.leaving = true;
          SaveSystem.reset();
          // Keep the audio engine in sync with the fresh save's sound setting.
          bus.emit(EVT.mute, { muted: SaveSystem.get().settings.muted });
          bus.emit(EVT.sceneGo, { key: SCENE.TITLE });
        }, true) },
      ],
    });
    const settings = () => open({
      title: 'Settings',
      items: [
        { label: 'Reset save...', onSelect: confirmReset },
        { label: 'Back', onSelect: closeTop },
      ],
    });
    open({
      title: 'Paused',
      items: [
        { label: 'Resume', onSelect: () => closeAll() },
        { label: 'Binder', onSelect: () => closeAll(() => openBinder(scene)) },
        {
          label: () => `Sound: ${SaveSystem.get().settings.muted ? 'Off' : 'On'}`,
          onSelect: (m) => {
            SaveSystem.update((s) => { s.settings.muted = !s.settings.muted; });
            bus.emit(EVT.mute, { muted: SaveSystem.get().settings.muted });
            m.refresh();
          },
        },
        { label: 'Settings', onSelect: settings },
      ],
    });
    void key;
  });
}
