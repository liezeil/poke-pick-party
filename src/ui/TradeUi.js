import Phaser from 'phaser';
import { COLORS, FONT_FAMILY, DEPTH, GAME_WIDTH } from '../config/constants.js';
import { sfx } from './UiLayer.js';

// Small shared widgets for TradingPost / Redeem / Credits (screen-space, 1280x720).
export const hex = (s) => Phaser.Display.Color.HexStringToColor(s).color;
const BTN_FILL = 0x5b4a6a;
const BTN_FILL_HOVER = 0x76609a;
const BTN_FILL_DISABLED = 0x3a3040;
const BTN_RADIUS = 12;

/**
 * Button with keyboard-focus + mouse support.
 * opts: {x,y,w,h,label,size,onClick,depth,topLeft}  (x,y = centre unless topLeft)
 * Returns {root, setEnabled(b), setFocus(b), setLabel(s), click(), enabled, focused}.
 */
export function makeButton(scene, { x, y, w, h, label, size = 22, onClick, depth, topLeft = false }) {
  const gfx = scene.add.graphics();
  const text = scene.add.text(w / 2, h / 2, label, { fontFamily: FONT_FAMILY, fontSize: `${size}px`, fontStyle: 'bold', color: COLORS.snow, align: 'center' }).setOrigin(0.5);
  const root = scene.add.container(topLeft ? x : x - w / 2, topLeft ? y : y - h / 2, [gfx, text]);
  if (depth !== undefined) root.setDepth(depth);
  const btn = { root, enabled: true, focused: false, hover: false, text };
  const draw = () => {
    gfx.clear();
    const lit = btn.enabled && (btn.focused || btn.hover);
    gfx.fillStyle(!btn.enabled ? BTN_FILL_DISABLED : btn.focused ? hex(COLORS.glow) : btn.hover ? BTN_FILL_HOVER : BTN_FILL, 1).fillRoundedRect(0, 0, w, h, BTN_RADIUS);
    gfx.lineStyle(btn.focused ? 4 : 2, lit ? 0xffffff : hex(COLORS.dim), btn.enabled ? 1 : 0.5).strokeRoundedRect(0, 0, w, h, BTN_RADIUS);
    text.setColor(!btn.enabled ? '#7d7388' : btn.focused ? COLORS.ink : COLORS.snow);
  };
  btn.setEnabled = (b) => { btn.enabled = b; draw(); return btn; };
  btn.setFocus = (b) => { btn.focused = b; draw(); return btn; };
  btn.setLabel = (s) => { text.setText(s); return btn; };
  btn.click = () => { if (!btn.enabled) { sfx('error'); return; } sfx('uiClick'); if (onClick) onClick(); };
  const zone = scene.add.zone(w / 2, h / 2, w, h).setInteractive({ useHandCursor: true });
  root.add(zone);
  zone.on('pointerover', () => { btn.hover = true; draw(); });
  zone.on('pointerout', () => { btn.hover = false; draw(); });
  zone.on('pointerdown', () => btn.click());
  draw();
  return btn;
}

/** Dark rounded panel with a light border. Returns the Graphics. */
export function drawPanel(scene, x, y, w, h, { fill = hex(COLORS.panel), alpha = 0.95, border = hex(COLORS.panelBorder), radius = 14, depth } = {}) {
  const g = scene.add.graphics();
  g.fillStyle(fill, alpha).fillRoundedRect(x, y, w, h, radius);
  g.lineStyle(3, border, 1).strokeRoundedRect(x, y, w, h, radius);
  if (depth !== undefined) g.setDepth(depth);
  return g;
}

/** Floating message that fades away ("Copied!"). */
export function showToast(scene, message, ms = 1800, y = 500) {
  const t = scene.add.text(GAME_WIDTH / 2, y, message, {
    fontFamily: FONT_FAMILY, fontSize: '28px', fontStyle: 'bold', color: COLORS.ink, backgroundColor: COLORS.glow, padding: { x: 22, y: 10 },
  }).setOrigin(0.5).setDepth(DEPTH.OVERLAY);
  scene.tweens.add({ targets: t, y: y - 24, duration: 250, ease: 'Sine.easeOut' });
  scene.tweens.add({ targets: t, alpha: 0, delay: ms, duration: 400, onComplete: () => t.destroy() });
  return t;
}

/** Shorten a string to max chars with an ellipsis. */
export function clip(str, max) { return str.length > max ? `${str.slice(0, max - 1).trimEnd()}…` : str; }
