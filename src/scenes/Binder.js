import Phaser from 'phaser';
import {
  SCENE, GAME_WIDTH, GAME_HEIGHT, COLORS, FONT_FAMILY, UI, TIER_LIST,
} from '../config/constants.js';
import { TierSystem } from '../systems/TierSystem.js';
import { InputSystem } from '../systems/InputSystem.js';
import { CardSystem } from '../systems/CardSystem.js';
import { CardView } from '../ui/CardView.js';
import { lockCaller, getUi, sfx } from '../ui/UiLayer.js';

const hex = (s) => Phaser.Display.Color.HexStringToColor(s).color;
const SIDE_MARGIN = 24; // min space left/right of the grid

/**
 * Grid that fits every gift on one page: keep UI.GRID.rows, widen to as many columns as needed,
 * and shrink the cards just enough to fit the screen width (21 gifts -> 7x3 at ~0.95 scale).
 */
function gridLayout(total) {
  const G = UI.GRID;
  const cols = Math.max(G.cols, Math.ceil(total / G.rows));
  const natural = cols * UI.MINI_W + (cols - 1) * G.gapX;
  const scale = Math.min(1, (GAME_WIDTH - SIDE_MARGIN * 2) / natural);
  return { cols, rows: G.rows, scale, page: cols * G.rows, cellW: (UI.MINI_W + G.gapX) * scale, cellH: (UI.MINI_H + G.gapY) * scale };
}
const RATE = { size: 52, gap: 12, x: GAME_WIDTH - 250 }; // inspect view: S..D column right of the card
const STICKER = 30;                                     // grid: rating sticker on a card's top-right corner
const CLOSE_GRACE_MS = 250; // ignore close keys right after opening (key auto-repeat of the opening key)

let binderOpen = false;
export function isBinderOpen() { return binderOpen; }

/**
 * Open the binder as an overlay over `scene` (the caller is paused and its InputSystem locked until it closes).
 * Safe to call repeatedly / from several places (ignored while already open or while dialogue/reveal is up).
 */
export function openBinder(scene) {
  if (binderOpen) return;
  const ui = getUi();
  if (ui && ui.busy) return;
  binderOpen = true;
  const release = lockCaller(scene);
  const wasRunning = scene.scene.isActive();
  if (wasRunning) scene.scene.pause();
  sfx('uiClick');
  scene.scene.launch(SCENE.BINDER, { fromKey: scene.scene.key, wasRunning, release });
}

export class Binder extends Phaser.Scene {
  constructor() { super(SCENE.BINDER); }

  init(data) { this.opts = data || {}; }

  create() {
    this.openedAt = this.time.now;
    this.inp = new InputSystem(this); // arrows/WASD edges (+ Tab capture); the rest uses raw keys below
    const KC = Phaser.Input.Keyboard.KeyCodes;
    const kb = this.input.keyboard;
    this.k = {};
    for (const n of ['Q', 'E', 'F', 'L', 'ENTER', 'SPACE', 'ESC', 'TAB', 'B', 'BACKSPACE', 'PAGE_UP', 'PAGE_DOWN']) this.k[n] = kb.addKey(KC[n], false);

    this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x14101a, 1).setOrigin(0);
    this.filters = ['All', ...CardSystem.getTypes()];
    this.filterIdx = 0; this.sel = 0; this.page = 0;
    this.inspecting = null;
    this.grid = gridLayout(CardSystem.getAllGifts().length);
    this.gridLayer = this.add.container(0, 0);
    this.chipLayer = this.add.container(0, 0);
    this.header = this.add.text(40, 22, '', { fontFamily: FONT_FAMILY, fontSize: '32px', fontStyle: 'bold', color: COLORS.glow });
    this.countText = this.add.text(GAME_WIDTH - 40, 28, '', { fontFamily: FONT_FAMILY, fontSize: '24px', color: COLORS.snow }).setOrigin(1, 0);
    this.hint = this.add.text(GAME_WIDTH / 2, GAME_HEIGHT - 16, '', { fontFamily: FONT_FAMILY, fontSize: '16px', color: COLORS.dim }).setOrigin(0.5, 1);
    this.pageText = this.add.text(GAME_WIDTH - 40, GAME_HEIGHT - 16, '', { fontFamily: FONT_FAMILY, fontSize: '16px', color: COLORS.dim }).setOrigin(1, 1);
    this.input.on('wheel', (_p, _o, _dx, dy) => { if (!this.inspecting) this.changePage(dy > 0 ? 1 : -1); });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.onShutdown());
    this.scene.bringToTop();
    this.rebuild();
  }

  get list() { return CardSystem.sortBy(CardSystem.filterByType(CardSystem.getAllGifts(), this.filters[this.filterIdx]), 'rarityAsc'); } // least -> most rare

  // ---------- building ----------
  rebuild() {
    const list = this.list;
    this.sel = Phaser.Math.Clamp(this.sel, 0, Math.max(0, list.length - 1));
    this.page = Math.floor(this.sel / this.grid.page);
    this.header.setText('Binder');
    this.countText.setText(`${CardSystem.getCollectedCount()}/${CardSystem.getTotal()} collected`);
    this.buildChips();
    this.buildGrid(list);
    const pages = Math.max(1, Math.ceil(list.length / this.grid.page));
    this.pageText.setText(pages > 1 ? `Page ${this.page + 1}/${pages}  (PgUp/PgDn)` : '');
    this.hint.setText('Arrows: move   Enter/Space: inspect   Q/E: filter   Esc/Tab/B: close');
  }

  buildChips() {
    this.chipLayer.removeAll(true);
    const counts = Object.fromEntries(CardSystem.countsByType().map((c) => [c.type, c]));
    let x = 40; const y = 76;
    this.filters.forEach((f, i) => {
      const label = f === 'All' ? 'All' : `${f} ${counts[f].collected}/${counts[f].total}`;
      const info = f === 'All' ? { color: '#f4f1ea', dark: '#5b4a6a' } : CardSystem.typeInfo(f);
      const t = this.add.text(0, 0, label, { fontFamily: FONT_FAMILY, fontSize: '16px', fontStyle: 'bold', color: i === this.filterIdx ? COLORS.ink : '#ffffff' }).setOrigin(0.5);
      const w = t.width + 20;
      const bg = this.add.graphics();
      bg.fillStyle(i === this.filterIdx ? hex(info.color) : hex(info.dark), 1).fillRoundedRect(-w / 2, -15, w, 30, 15);
      bg.lineStyle(i === this.filterIdx ? 4 : 2, i === this.filterIdx ? 0xffffff : hex(info.color), 1).strokeRoundedRect(-w / 2, -15, w, 30, 15);
      const c = this.add.container(x + w / 2, y, [bg, t]).setSize(w, 32).setInteractive({ useHandCursor: true });
      c.on('pointerdown', () => { this.setFilter(i); });
      this.chipLayer.add(c);
      x += w + 6;
    });
  }

  gridPos(i) {
    const L = this.grid; const idx = i % L.page; const col = idx % L.cols; const row = Math.floor(idx / L.cols);
    const cardW = UI.MINI_W * L.scale; const cardH = UI.MINI_H * L.scale;
    const totalW = L.cols * cardW + (L.cols - 1) * UI.GRID.gapX * L.scale;
    return { x: (GAME_WIDTH - totalW) / 2 + cardW / 2 + col * L.cellW, y: UI.GRID.top + cardH / 2 + row * L.cellH };
  }

  buildGrid(list) {
    this.gridLayer.removeAll(true);
    this.cards = [];
    const start = this.page * this.grid.page;
    list.slice(start, start + this.grid.page).forEach((gift, k) => {
      const i = start + k; const p = this.gridPos(i);
      const owned = CardSystem.isCollected(gift.id);
      const cv = new CardView(this, owned ? gift : null, { x: p.x, y: p.y, scale: this.grid.scale, compact: true, faceDown: !owned });
      cv.enableMouse((ev) => {
        if (this.inspecting) return;
        if (ev === 'over' && this.sel !== i) { this.sel = i; sfx('uiMove'); this.refreshSel(); }
        if (ev === 'click') { this.sel = i; this.refreshSel(); this.inspect(); }
      });
      this.gridLayer.add(cv);
      if (owned) this.gridLayer.add(this.sticker(p.x + (UI.MINI_W * this.grid.scale) / 2 - 6, p.y - (UI.MINI_H * this.grid.scale) / 2 + 6, TierSystem.get(gift.id)));
      this.cards.push(cv);
    });
    this.refreshSel();
  }

  /** Small tilted rating sticker; a dashed "?" when the card has not been rated yet. */
  sticker(x, y, tierId) {
    const t = TierSystem.info(tierId);
    const g = this.add.graphics();
    if (t) {
      g.fillStyle(0x000000, 0.35).fillRoundedRect(-STICKER / 2 + 2, -STICKER / 2 + 3, STICKER, STICKER, 6);
      g.fillStyle(hex(t.color), 1).fillRoundedRect(-STICKER / 2, -STICKER / 2, STICKER, STICKER, 6);
      g.lineStyle(3, 0xffffff, 1).strokeRoundedRect(-STICKER / 2, -STICKER / 2, STICKER, STICKER, 6);
    } else {
      g.fillStyle(0x14101a, 0.85).fillRoundedRect(-STICKER / 2, -STICKER / 2, STICKER, STICKER, 6);
      g.lineStyle(2, 0xb9aebc, 0.9).strokeRoundedRect(-STICKER / 2, -STICKER / 2, STICKER, STICKER, 6);
    }
    const label = this.add.text(0, 0, t ? t.id : '?', { fontFamily: FONT_FAMILY, fontSize: '18px', fontStyle: 'bold', color: t ? COLORS.ink : COLORS.dim }).setOrigin(0.5);
    return this.add.container(x, y, [g, label]).setAngle(t ? 8 : 0);
  }

  refreshSel() { this.cards.forEach((c, k) => c.setHighlight(this.page * this.grid.page + k === this.sel ? 'selected' : 'normal')); }

  // ---------- actions ----------
  setFilter(i) {
    this.filterIdx = (i + this.filters.length) % this.filters.length;
    this.sel = 0; sfx('uiClick'); this.rebuild();
  }
  changePage(d) {
    const pages = Math.ceil(this.list.length / this.grid.page);
    const np = Phaser.Math.Clamp(this.page + d, 0, pages - 1);
    if (np === this.page) return;
    this.sel = np * this.grid.page; sfx('uiMove'); this.rebuild();
  }
  moveSel(dx, dy) {
    const n = this.list.length; if (!n) return;
    let s = this.sel + dx + dy * this.grid.cols;
    if (dy && (s < 0 || s >= n)) s = this.sel; // don't wrap vertically off the ends
    s = Phaser.Math.Clamp(s, 0, n - 1);
    if (s === this.sel) return;
    this.sel = s; sfx('uiMove');
    if (Math.floor(s / this.grid.page) !== this.page) this.rebuild(); else this.refreshSel();
  }

  inspect() {
    const gift = this.list[this.sel]; if (!gift) return;
    sfx('uiClick');
    const owned = CardSystem.isCollected(gift.id);
    const layer = this.add.container(0, 0).setDepth(10);
    const dim = this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x000000, 0.8).setOrigin(0).setInteractive();
    dim.on('pointerdown', () => this.closeInspect());
    const scale = 1.5;
    const cv = new CardView(this, owned ? gift : null, { x: GAME_WIDTH / 2, y: GAME_HEIGHT / 2 + 4, scale, faceDown: true, unknown: !owned });
    // Clicking the card itself flips it (sits above the dim, below the card's own Open link button).
    const flipZone = this.add.zone(cv.x, cv.y, cv.W * scale, cv.H * scale).setInteractive({ useHandCursor: owned });
    flipZone.on('pointerdown', (_p, _x, _y, ev) => { ev.stopPropagation(); if (owned) this.togglePhoto(); });
    const link = owned && gift.url ? '   L: open link' : '';
    const msg = owned ? `Up/Down: rate   F / click: flip${link}   Left/Right: next   Esc: back` : 'Not found yet. Keep exploring!';
    const cap = this.add.text(GAME_WIDTH / 2, GAME_HEIGHT - 24, msg, { fontFamily: FONT_FAMILY, fontSize: '20px', color: COLORS.snow }).setOrigin(0.5, 1);
    const nm = owned ? this.add.text(GAME_WIDTH / 2, 8, gift.name, { fontFamily: FONT_FAMILY, fontSize: '22px', fontStyle: 'bold', color: COLORS.glow, align: 'center', wordWrap: { width: GAME_WIDTH - 120 } }).setOrigin(0.5, 0) : null;
    layer.add(nm ? [dim, flipZone, cv, cap, nm] : [dim, flipZone, cv, cap]);
    this.inspecting = { layer, cv, gift };
    if (owned) this.buildRating(layer, gift);
    if (owned) cv.flip(true);
  }

  // ---------- rating (S..D, same tiers as the reveal; saved as soon as it changes) ----------
  buildRating(layer, gift) {
    const n = TIER_LIST.length, step = RATE.size + RATE.gap;
    const y0 = GAME_HEIGHT / 2 - ((n - 1) * step) / 2 + 18;
    const title = this.add.text(RATE.x, y0 - RATE.size / 2 - 22, 'Your rating', { fontFamily: FONT_FAMILY, fontSize: '22px', fontStyle: 'bold', color: COLORS.glow }).setOrigin(0.5, 1);
    const rows = TIER_LIST.map((t, i) => {
      const box = this.add.rectangle(0, 0, RATE.size, RATE.size, hex(t.color), 0.25).setStrokeStyle(3, hex(t.color), 0.6);
      const label = this.add.text(0, 0, t.id, { fontFamily: FONT_FAMILY, fontSize: '26px', fontStyle: 'bold', color: t.color }).setOrigin(0.5);
      const row = this.add.container(RATE.x, y0 + i * step, [box, label]).setSize(RATE.size, RATE.size).setInteractive({ useHandCursor: true });
      row.on('pointerdown', (_p, _x, _y, ev) => { ev.stopPropagation(); this.setRating(i); });
      return { row, box, label, t };
    });
    layer.add([title, ...rows.map((r) => r.row)]);
    this.inspecting.rating = { rows, sel: TierSystem.ids().indexOf(TierSystem.get(gift.id)) };
    this.refreshRating();
  }

  refreshRating() {
    const r = this.inspecting && this.inspecting.rating; if (!r) return;
    r.rows.forEach(({ row, box, label, t }, i) => {
      const on = i === r.sel;
      box.setFillStyle(hex(t.color), on ? 1 : 0.25).setStrokeStyle(on ? 5 : 3, on ? 0xffffff : hex(t.color), on ? 1 : 0.6);
      label.setColor(on ? COLORS.ink : t.color);
      row.setScale(on ? 1.15 : 1);
    });
  }

  /** Select tier i (or step by d from the current one) and save it straight away. */
  setRating(i, d = 0) {
    const r = this.inspecting && this.inspecting.rating; if (!r) return;
    const n = TIER_LIST.length;
    const next = d ? (r.sel < 0 ? (d > 0 ? 0 : n - 1) : Phaser.Math.Clamp(r.sel + d, 0, n - 1)) : i;
    if (next === r.sel) return;
    r.sel = next;
    TierSystem.set(this.inspecting.gift.id, TIER_LIST[next].id);
    r.dirty = true;
    sfx('uiMove'); this.refreshRating();
    const row = r.rows[next].row;
    this.tweens.add({ targets: row, scale: { from: 1.3, to: 1.15 }, duration: 180, ease: 'Back.easeOut' });
  }
  togglePhoto() {
    const cv = this.inspecting && this.inspecting.cv;
    if (!cv || cv.unknown || cv.faceDown || this.inspecting.flipping) return;
    this.inspecting.flipping = true;
    const ins = this.inspecting;
    cv.setPhotoSide(!cv.photoSide).then(() => { ins.flipping = false; });
  }
  closeInspect() {
    if (!this.inspecting) return;
    const dirty = this.inspecting.rating && this.inspecting.rating.dirty;
    this.inspecting.layer.destroy(); this.inspecting = null; sfx('uiClick');
    if (dirty) this.rebuild(); // refresh the grid's rating stickers
  }
  inspectStep(d) {
    const n = this.list.length;
    this.closeInspect();
    this.sel = (this.sel + d + n) % n;
    this.rebuild(); this.inspect();
  }

  close() {
    if (!binderOpen) return;
    sfx('uiClick');
    this.scene.stop();
  }
  onShutdown() {
    binderOpen = false;
    const { fromKey, wasRunning, release } = this.opts;
    const from = fromKey && this.game.scene.getScene(fromKey);
    if (from && wasRunning && from.scene.isPaused()) from.scene.resume();
    if (release) release();
  }

  update() {
    const JD = Phaser.Input.Keyboard.JustDown; const k = this.k; const inp = this.inp;
    const grace = this.time.now - this.openedAt < CLOSE_GRACE_MS;
    const left = inp.justPressed('left'); const right = inp.justPressed('right');
    const up = inp.justPressed('up'); const down = inp.justPressed('down');
    const closeKey = JD(k.TAB) | JD(k.B) | JD(k.ESC) | JD(k.BACKSPACE); // bitwise: evaluate every key (consume edges)
    const prevF = JD(k.Q); const nextF = JD(k.E);
    const ok = JD(k.ENTER) | JD(k.SPACE);
    const flipK = JD(k.F); const linkK = JD(k.L);
    const pgU = JD(k.PAGE_UP); const pgD = JD(k.PAGE_DOWN);

    if (this.inspecting) {
      if (closeKey && !grace) this.closeInspect();
      else if (ok) this.closeInspect();
      else if (flipK) this.togglePhoto();
      else if (up || down) this.setRating(0, up ? -1 : 1);
      else if (linkK && this.inspecting.cv.gift && !this.inspecting.cv.unknown) this.inspecting.cv.openLink();
      else if (this.list[this.sel] && CardSystem.isCollected(this.list[this.sel].id) && (left || right)) this.inspectStep(right ? 1 : -1);
      return;
    }
    if (closeKey && !grace) return this.close();
    if (prevF) this.setFilter(this.filterIdx - 1);
    else if (nextF) this.setFilter(this.filterIdx + 1);
    else if (pgU) this.changePage(-1);
    else if (pgD) this.changePage(1);
    else if (left) this.moveSel(-1, 0);
    else if (right) this.moveSel(1, 0);
    else if (up) this.moveSel(0, -1);
    else if (down) this.moveSel(0, 1);
    else if (ok) this.inspect();
  }
}
