import Phaser from 'phaser';
import { UI, FONT_FAMILY, COLORS } from '../config/constants.js';
import { CardSystem } from '../systems/CardSystem.js';
import { artBridge, CARD_GEO } from './artBridge.js';
import { sfx } from './UiLayer.js';
import { giftPhoto, giftPhotoUrl } from './giftPhotos.js';
import { openGiftDetails } from './giftLink.js';

const hex = (s) => Phaser.Display.Color.HexStringToColor(s).color;
const mix = (a, b, t) => {
  const A = Phaser.Display.Color.HexStringToColor(a); const B = Phaser.Display.Color.HexStringToColor(b);
  return Phaser.Display.Color.GetColor(
    Math.round(A.red + (B.red - A.red) * t), Math.round(A.green + (B.green - A.green) * t), Math.round(A.blue + (B.blue - A.blue) * t));
};

/** Wrapped text that shrinks (down to 16px) then ellipsizes to fit a w x h box. */
export function fitText(scene, str, { x, y, w, h, max = 22, min = 16, color = COLORS.ink, align = 'center', origin = [0.5, 0], bold = false, italic = false }) {
  const style = (size) => ({
    fontFamily: FONT_FAMILY, fontSize: `${size}px`, color, align,
    fontStyle: `${italic ? 'italic ' : ''}${bold ? 'bold' : ''}`.trim(),
    wordWrap: { width: w, useAdvancedWrap: true },
  });
  const t = scene.add.text(x, y, str, style(max)).setOrigin(...origin);
  let size = max;
  while (t.height > h && size > min) { size -= 1; t.setFontSize(size); }
  if (t.height > h) {
    let s = str;
    while (t.height > h && s.length > 4) { s = s.slice(0, -2); t.setText(`${s.trimEnd()}…`); }
  }
  return t;
}

// Canvas holo textures (rainbow wash + animated glint frames), cached per card size.
function ensureHolo(scene, w, h) {
  const base = `ui-holo-${w}x${h}`;
  if (scene.textures.exists(`${base}-glint`)) return base;
  const r = UI.CARD_RADIUS;
  const clip = (ctx) => {
    ctx.beginPath(); ctx.roundRect(0, 0, w, h, r); ctx.clip();
  };
  // Rainbow diagonal wash.
  const rb = scene.textures.createCanvas(`${base}-rainbow`, w, h);
  let ctx = rb.getContext(); ctx.save(); clip(ctx);
  const g = ctx.createLinearGradient(0, 0, w, h);
  ['#ff5a8a', '#ffd479', '#7cf5a0', '#6ad8ff', '#b88aff', '#ff5a8a'].forEach((c, i, a) => g.addColorStop(i / (a.length - 1), c));
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h); ctx.restore(); rb.refresh();
  // Glint strip: N frames, each a white diagonal band at a different offset.
  const N = UI.HOLO_FRAMES;
  const gl = scene.textures.createCanvas(`${base}-glint`, w * N, h);
  ctx = gl.getContext();
  for (let i = 0; i < N; i++) {
    ctx.save(); ctx.translate(i * w, 0); clip(ctx);
    const p = -0.3 + (i / (N - 1)) * 1.6;           // band center sweeps across, mostly off-card at the ends
    const cx = p * (w + h);
    const gr = ctx.createLinearGradient(cx - 60, 0, cx + 60, 0);
    gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.transform(1, 0, -0.6, 1, h * 0.3, 0); // skew for a diagonal look
    ctx.fillStyle = gr; ctx.fillRect(0, 0, w + h, h);
    ctx.restore();
    gl.add(i, 0, i * w, 0, w, h);
  }
  gl.refresh();
  return base;
}

function ensureSpark(scene) {
  if (scene.textures.exists('ui-spark')) return 'ui-spark';
  const c = scene.textures.createCanvas('ui-spark', 16, 16); const x = c.getContext();
  x.fillStyle = '#fff'; x.beginPath();
  x.moveTo(8, 0); x.lineTo(10, 6); x.lineTo(16, 8); x.lineTo(10, 10); x.lineTo(8, 16); x.lineTo(6, 10); x.lineTo(0, 8); x.lineTo(6, 6); x.closePath(); x.fill();
  c.refresh();
  return 'ui-spark';
}
export { ensureSpark };

/**
 * A playing card as a Container. Create it on a non-zoomed scene (UiLayer, Binder, ...).
 *   new CardView(scene, gift, { x, y, scale, faceDown, compact })
 * gift === null (or opts.unknown) renders a card back ('?').
 * setPhotoSide(true) flips a face-up card to its photo side: real product photo in a pixel frame,
 * brand, flavor and an "Open link" button (gift.url, new tab). Never renders price/notes.
 */
export class CardView extends Phaser.GameObjects.Container {
  constructor(scene, gift, opts = {}) {
    const { x = 0, y = 0, scale = 1, faceDown = false, compact = false, unknown = false } = opts;
    super(scene, x, y);
    this.gift = gift;
    this.compact = compact;
    this.unknown = unknown || !gift;
    this.W = compact ? UI.MINI_W : UI.CARD_W;
    this.H = compact ? UI.MINI_H : UI.CARD_H;
    this.baseScale = scale;
    this.faceDown = faceDown || this.unknown;
    this.state = 'normal';
    this.holo = false;
    this._holoObjs = [];
    this.rar = gift ? CardSystem.rarityInfo(gift.rarity) : null;

    this.glow = scene.add.graphics();
    this.body = scene.add.container(0, 0);
    this.faceGroup = scene.add.container(0, 0);
    this.backGroup = scene.add.container(0, 0);
    this.photoGroup = null; // built on first setPhotoSide(true)
    this.photoSide = false;
    this.body.add([this.faceGroup, this.backGroup]);
    this.add([this.glow, this.body]);
    if (!this.unknown) this.buildFace();
    this.buildBack();
    this.applyFace();
    this.setScale(scale);
    this.setSize(this.W, this.H);
    scene.add.existing(this);
    if (!this.unknown && this.rar.shimmer && !this.faceDown) this.setHolo(true);
  }

  /** Static convenience: a card back with '?'. */
  static back(scene, opts = {}) { return new CardView(scene, null, { ...opts, faceDown: true, unknown: true }); }

  // ---------- face ----------
  buildFace() {
    const s = this.scene; const g = this.gift; const W = this.W; const H = this.H;
    const type = CardSystem.typeInfo(g.type);
    const L = -W / 2; const T = -H / 2;
    const border = hex(this.rar.border);
    const F = this.faceGroup;

    const frameKey = this.compact ? null : artBridge.cardFrame(s, g.rarity); // compact cards use the procedural frame (art frame is full-size layout)
    const gfx = s.add.graphics();
    F.add(gfx);
    if (frameKey) {
      F.add(s.add.image(0, 0, frameKey).setDisplaySize(W, H));
    } else {
      gfx.fillStyle(border, 1).fillRoundedRect(L, T, W, H, UI.CARD_RADIUS);
      gfx.fillStyle(mix(type.color, '#ffffff', 0.72), 1).fillRoundedRect(L + UI.BORDER, T + UI.BORDER, W - UI.BORDER * 2, H - UI.BORDER * 2, UI.CARD_RADIUS - 4);
    }

    if (frameKey && !this.compact) { this.buildArtFace(frameKey, type); return; }
    // Illustration box
    const ill = this.compact
      ? { x: L + 12, y: T + 12, w: W - 24, h: 94 }
      : { x: L + 20, y: T + 112, w: W - 40, h: 142 };
    gfx.fillStyle(mix(type.color, '#2b1f2e', 0.35), 1).fillRoundedRect(ill.x - 3, ill.y - 3, ill.w + 6, ill.h + 6, 6);
    const key = artBridge.illustration(s, g);
    if (key) {
      const im = s.add.image(ill.x + ill.w / 2, ill.y + ill.h / 2, key);
      im.setScale(Math.min(ill.w / im.width, ill.h / im.height));
      F.add(im);
    } else {
      this.fallbackIllustration(gfx, ill, type, g);
    }

    const rarTier = this.rar.revealTier;
    const typeBadge = (bx, by, withName) => {
      const bw = withName ? 140 : 34; const bh = 30;
      const bg = s.add.graphics();
      bg.fillStyle(hex(type.dark), 1).fillRoundedRect(bx, by, bw, bh, 15);
      bg.lineStyle(2, hex(type.color), 1).strokeRoundedRect(bx, by, bw, bh, 15);
      F.add(bg);
      const iconKey = artBridge.typeIcon(s, g.type);
      if (iconKey) {
        F.add(s.add.image(bx + 17, by + bh / 2, iconKey).setDisplaySize(22, 22));
      } else {
        F.add(s.add.circle(bx + 17, by + bh / 2, 11, hex(type.color)).setStrokeStyle(2, hex(COLORS.ink)));
        F.add(s.add.text(bx + 17, by + bh / 2, g.type[0], { fontFamily: FONT_FAMILY, fontSize: '16px', fontStyle: 'bold', color: COLORS.ink }).setOrigin(0.5));
      }
      if (withName) F.add(s.add.text(bx + 34, by + bh / 2, g.type, { fontFamily: FONT_FAMILY, fontSize: '16px', color: '#fff' }).setOrigin(0, 0.5));
    };
    const gems = (cx, cy) => {
      const gg = s.add.graphics(); const n = rarTier + 1;
      gg.fillStyle(border, 1).lineStyle(2, hex(COLORS.ink), 1);
      for (let i = 0; i < n; i++) {
        const gx = cx + (i - (n - 1) / 2) * 20;
        gg.fillPoints([{ x: gx, y: cy - 8 }, { x: gx + 7, y: cy }, { x: gx, y: cy + 8 }, { x: gx - 7, y: cy }], true);
        gg.strokePoints([{ x: gx, y: cy - 8 }, { x: gx + 7, y: cy }, { x: gx, y: cy + 8 }, { x: gx - 7, y: cy }], true);
      }
      F.add(gg);
    };

    if (this.compact) {
      typeBadge(ill.x + 6, ill.y + 6, false);
      F.add(fitText(s, g.name, { x: 0, y: T + 112, w: W - 20, h: 40, max: 16, min: 16, bold: true }));
      gems(0, T + H - 18);
    } else {
      F.add(fitText(s, g.name, { x: 0, y: T + 14, w: W - 40, h: 60, max: 24, min: 16, bold: true }));
      typeBadge(L + 20, T + 76, true);
      F.add(s.add.text(L + W - 22, T + 91, `HP ${g.cost}`, { fontFamily: FONT_FAMILY, fontSize: '26px', fontStyle: 'bold', color: '#b3262e' }).setOrigin(1, 0.5));
      gems(L + 40, T + 275);
      F.add(s.add.text(L + W - 22, T + 275, g.rarity, { fontFamily: FONT_FAMILY, fontSize: '18px', fontStyle: 'bold', color: COLORS.ink }).setOrigin(1, 0.5));
      const fb = s.add.graphics();
      fb.fillStyle(0xffffff, 0.55).fillRoundedRect(L + 18, T + 296, W - 36, 106, 8);
      fb.lineStyle(2, hex(type.dark), 0.8).strokeRoundedRect(L + 18, T + 296, W - 36, 106, 8);
      F.add(fb);
      let fy = T + 302;
      if (g.brand) { const bt = fitText(s, g.brand, { x: L + 28, y: fy, w: W - 56, h: 24, max: 18, min: 16, align: 'left', origin: [0, 0], bold: true }); F.add(bt); fy += bt.height + 4; }
      F.add(fitText(s, g.flavor, { x: L + 28, y: fy, w: W - 56, h: T + 396 - fy, max: 18, min: 16, align: 'left', origin: [0, 0], italic: true }));
    }
  }

  /** Layout that follows the ART frame geometry (CARD_GEO scaled to our card size). */
  buildArtFace(frameKey, type) {
    const s = this.scene; const g = this.gift; const F = this.faceGroup; const k = this.W / CARD_GEO.w;
    const L = -this.W / 2; const T = -this.H / 2;
    const r = (o) => ({ x: L + o.x * k, y: T + o.y * k, w: o.w * k, h: o.h * k });
    const art = r(CARD_GEO.art);
    const key = artBridge.illustration(s, g);
    if (key) F.add(s.add.image(art.x + art.w / 2, art.y + art.h / 2, key).setDisplaySize(art.w, art.h));
    else { const gf = s.add.graphics(); F.add(gf); this.fallbackIllustration(gf, art, type, g); }
    F.add(s.add.image(0, 0, frameKey).setDisplaySize(this.W, this.H));
    const nm = r(CARD_GEO.name);
    F.add(fitText(s, g.name, { x: nm.x + nm.w / 2, y: nm.y + 2, w: nm.w - 6, h: nm.h - 2, max: 22, min: 16, bold: true }));
    const iconKey = artBridge.typeIcon(s, g.type);
    const ip = { x: L + CARD_GEO.iconPos.x * k + 12 * k, y: T + CARD_GEO.iconPos.y * k + 12 * k };
    if (iconKey) F.add(s.add.image(ip.x, ip.y, iconKey).setDisplaySize(36, 36));
    // Info band across the bottom of the art window: HP left, gems + rarity right.
    const bandH = 34; const by = art.y + art.h - bandH;
    const band = s.add.graphics(); F.add(band);
    band.fillStyle(0x2b1f2e, 0.78).fillRect(art.x, by, art.w, bandH);
    F.add(s.add.text(art.x + 10, by + bandH / 2, `HP ${g.cost}`, { fontFamily: FONT_FAMILY, fontSize: '22px', fontStyle: 'bold', color: '#ff8a8a' }).setOrigin(0, 0.5));
    F.add(s.add.text(art.x + art.w - 10, by + bandH / 2, g.rarity, { fontFamily: FONT_FAMILY, fontSize: '18px', fontStyle: 'bold', color: '#ffffff' }).setOrigin(1, 0.5));
    // The text box only fits ~2 lines: show the brand here; the flavor text is on the photo side.
    const tx = r(CARD_GEO.text);
    const txt = g.brand ? g.brand : g.flavor;
    F.add(fitText(s, txt, { x: tx.x + tx.w / 2, y: tx.y + 5, w: tx.w - 8, h: tx.h - 8, max: g.brand ? 22 : 18, min: 16, bold: !!g.brand, italic: !g.brand }));
  }

  fallbackIllustration(gfx, ill, type, g) {
    const s = this.scene;
    gfx.fillStyle(mix(type.color, '#ffffff', 0.35), 1).fillRoundedRect(ill.x, ill.y, ill.w, ill.h, 4);
    const cx = ill.x + ill.w / 2; const cy = ill.y + ill.h / 2;
    for (let i = 4; i > 0; i--) gfx.fillStyle(mix(type.color, type.dark, i / 5), 0.55).fillCircle(cx, cy, (ill.h / 2) * (i / 4));
    this.faceGroup.add(s.add.text(cx, cy, g.name.trim()[0].toUpperCase(), { fontFamily: FONT_FAMILY, fontSize: `${Math.round(ill.h * 0.6)}px`, fontStyle: 'bold', color: '#ffffff' }).setOrigin(0.5).setAlpha(0.85));
  }

  buildBack() {
    const s = this.scene; const W = this.W; const H = this.H; const B = this.backGroup;
    const key = artBridge.cardBack(s);
    if (key) B.add(s.add.image(0, 0, key).setDisplaySize(W, H));
    else {
      const g = s.add.graphics();
      g.fillStyle(0xe0c070, 1).fillRoundedRect(-W / 2, -H / 2, W, H, UI.CARD_RADIUS);
      g.fillStyle(0x3b2a6a, 1).fillRoundedRect(-W / 2 + 8, -H / 2 + 8, W - 16, H - 16, UI.CARD_RADIUS - 4);
      g.fillStyle(0x6a52b0, 1); // dot lattice pattern
      for (let yy = -H / 2 + 24; yy < H / 2 - 16; yy += 24) {
        for (let xx = -W / 2 + 24; xx < W / 2 - 16; xx += 24) g.fillRect(xx + (((yy / 24) | 0) % 2 ? 12 : 0) - 2, yy - 2, 4, 4);
      }
      g.fillStyle(0xe0c070, 1).fillCircle(0, 0, Math.min(W, H) * 0.24);
      g.fillStyle(0x3b2a6a, 1).fillCircle(0, 0, Math.min(W, H) * 0.2);
      B.add(g);
    }
    B.add(s.add.text(0, 0, '?', { fontFamily: FONT_FAMILY, fontSize: `${Math.round(Math.min(W, H) * 0.3)}px`, fontStyle: 'bold', color: '#ffd479' }).setOrigin(0.5));
  }

  applyFace() {
    const photo = !this.faceDown && this.photoSide;
    this.faceGroup.setVisible(!this.faceDown && !photo);
    this.backGroup.setVisible(this.faceDown);
    if (this.photoGroup) this.photoGroup.setVisible(photo);
    this._holoObjs.forEach((o) => o.setVisible(!this.faceDown && !photo));
  }

  // ---------- photo side ----------
  /** Chunky pixel frame: nested rings (outermost first) with notched corners, `u` px per pixel step. */
  static pixelFrame(gfx, x, y, w, h, rings, u = 4) {
    rings.forEach((col, i) => {
      const o = i * u; const X = x + o; const Y = y + o; const Wd = w - o * 2; const Ht = h - o * 2;
      gfx.fillStyle(col, 1);
      gfx.fillRect(X + u, Y, Wd - u * 2, Ht);   // notch one pixel step off every corner
      gfx.fillRect(X, Y + u, Wd, Ht - u * 2);
    });
  }

  buildPhotoSide() {
    const s = this.scene; const g = this.gift; const W = this.W; const H = this.H;
    const L = -W / 2; const T = -H / 2; const u = 4;
    const type = CardSystem.typeInfo(g.type);
    const border = hex(this.rar.border);
    const P = s.add.container(0, 0);
    this.photoGroup = P;
    this.body.add(P);

    const bg = s.add.graphics(); P.add(bg);
    CardView.pixelFrame(bg, L, T, W, H, [hex(COLORS.ink), border, mix(this.rar.border, '#ffffff', 0.35)], u);
    bg.fillStyle(mix(type.color, '#ffffff', 0.78), 1).fillRect(L + 3 * u, T + 3 * u, W - 6 * u, H - 6 * u);

    P.add(fitText(s, g.name, { x: 0, y: T + 18, w: W - 40, h: 30, max: 22, min: 16, bold: true }));
    if (g.brand) P.add(fitText(s, g.brand, { x: 0, y: T + 48, w: W - 40, h: 22, max: 18, min: 16, color: type.dark, bold: true }));

    // Photo in a pixel border.
    const fr = { x: L + 26, y: T + 76, w: W - 52, h: 206 };
    const pf = s.add.graphics(); P.add(pf);
    CardView.pixelFrame(pf, fr.x, fr.y, fr.w, fr.h, [hex(COLORS.ink), border, hex(COLORS.ink), 0xffffff], u);
    const inner = { x: fr.x + 4 * u, y: fr.y + 4 * u, w: fr.w - 8 * u, h: fr.h - 8 * u };
    const key = giftPhoto(s, g) || artBridge.illustration(s, g);
    if (key) {
      const im = s.add.image(inner.x + inner.w / 2, inner.y + inner.h / 2, key);
      im.setScale(Math.min(inner.w / im.width, inner.h / im.height));
      P.add(im);
    }
    // The canvas is upscaled with `image-rendering: pixelated` (index.html), which is right for the art but
    // makes a photo look blocky. So once the photo side is showing, a real <img> at full screen resolution
    // sits exactly over the frame; the canvas copy above only shows during the flip animation.
    this.photoRect = inner;
    const url = giftPhotoUrl(g);
    if (url) {
      const el = document.createElement('img');
      el.src = url; el.alt = g.name; el.draggable = false;
      Object.assign(el.style, { position: 'fixed', objectFit: 'contain', background: '#ffffff', pointerEvents: 'none', zIndex: '10', display: 'none', imageRendering: 'auto' });
      document.body.appendChild(el);
      this.photoEl = el;
      this._syncPhoto = () => this.syncPhotoEl();
      s.events.on(Phaser.Scenes.Events.POST_UPDATE, this._syncPhoto);
      s.scale.on(Phaser.Scale.Events.RESIZE, this._syncPhoto);
    }

    P.add(fitText(s, g.flavor, { x: 0, y: fr.y + fr.h + 8, w: W - 40, h: 78, max: 16, min: 16, italic: true }));

    if (g.url) {
      const bw = 168; const bh = 36; const by = T + H - 26 - bh / 2;
      const btn = s.add.container(0, by);
      const bgB = s.add.graphics();
      const paint = (hover) => {
        bgB.clear();
        CardView.pixelFrame(bgB, -bw / 2, -bh / 2, bw, bh, [hex(COLORS.ink), hover ? hex(COLORS.glow) : border], u);
      };
      paint(false);
      const label = s.add.text(0, 0, 'Open link', { fontFamily: FONT_FAMILY, fontSize: '18px', fontStyle: 'bold', color: '#ffffff' }).setOrigin(0.5);
      label.setStroke(COLORS.ink, 4);
      btn.add([bgB, label]).setSize(bw, bh).setInteractive({ useHandCursor: true });
      btn.on('pointerover', () => paint(true));
      btn.on('pointerout', () => paint(false));
      // pointerup is a user gesture, so the browser lets window.open through.
      btn.on('pointerup', (_p, _x, _y, ev) => { if (ev) ev.stopPropagation(); this.openLink(); });
      btn.on('pointerdown', (_p, _x, _y, ev) => { if (ev) ev.stopPropagation(); });
      P.add(btn);
      this.linkButton = btn;
    }
  }

  /** Show/position the full-resolution photo <img> over the frame, or hide it. Runs every frame while it exists. */
  syncPhotoEl() {
    const el = this.photoEl; if (!el) return;
    const s = this.scene;
    let alpha = 1; let shown = !!s && s.sys.isActive() && s.sys.isVisible() && this.photoSide && !this.faceDown && !this._flipping;
    for (let o = this; shown && o; o = o.parentContainer) { if (!o.visible) shown = false; alpha *= o.alpha; }
    if (!shown || alpha <= 0.01) { el.style.display = 'none'; return; }
    const m = this.getBoundsTransformMatrix();
    const r = this.photoRect;
    const a = m.transformPoint(r.x, r.y); const b = m.transformPoint(r.x + r.w, r.y + r.h);
    const cam = s.cameras.main;
    const box = s.game.canvas.getBoundingClientRect();
    const kx = box.width / s.scale.width; const ky = box.height / s.scale.height;
    const x0 = box.left + (Math.min(a.x, b.x) - cam.scrollX) * kx; const y0 = box.top + (Math.min(a.y, b.y) - cam.scrollY) * ky;
    Object.assign(el.style, {
      display: 'block', opacity: String(alpha),
      left: `${x0}px`, top: `${y0}px`, width: `${Math.abs(b.x - a.x) * kx}px`, height: `${Math.abs(b.y - a.y) * ky}px`,
    });
  }

  removePhotoEl() {
    if (!this.photoEl) return;
    const s = this.scene;
    if (s) { s.events.off(Phaser.Scenes.Events.POST_UPDATE, this._syncPhoto); s.scale.off(Phaser.Scale.Events.RESIZE, this._syncPhoto); }
    this.photoEl.remove(); this.photoEl = null;
  }

  /** Open the gift's price-free details page (gift.html) in a new tab. Returns false when there is none. */
  openLink() {
    if (!this.gift || !this.gift.url) return false;
    sfx('uiClick');
    return openGiftDetails(this.gift);
  }

  /** Flip a face-up card between its front and the photo side. Returns a Promise. */
  setPhotoSide(on) {
    if (this.unknown || this.faceDown || on === this.photoSide) return Promise.resolve();
    if (on && !this.photoGroup) { this.buildPhotoSide(); this.applyFace(); }
    sfx('cardFlip');
    this._flipping = true; this.syncPhotoEl();
    return new Promise((resolve) => {
      this.scene.tweens.add({
        targets: this.body, scaleX: 0, duration: UI.FLIP_MS, ease: 'Sine.easeIn',
        onComplete: () => {
          this.photoSide = on; this.applyFace();
          this.scene.tweens.add({ targets: this.body, scaleX: 1, duration: UI.FLIP_MS, ease: 'Sine.easeOut', onComplete: () => { this._flipping = false; this.syncPhotoEl(); resolve(); } });
        },
      });
    });
  }

  // ---------- flip ----------
  /** Flip between back and face. Returns a Promise resolving when finished. */
  flip(toFaceUp) {
    if (this.unknown) return Promise.resolve();
    const target = toFaceUp === undefined ? this.faceDown : toFaceUp; // true => face up
    if (target === !this.faceDown) return Promise.resolve();
    sfx('cardFlip');
    return new Promise((resolve) => {
      this.scene.tweens.add({
        targets: this.body, scaleX: 0, duration: UI.FLIP_MS, ease: 'Sine.easeIn',
        onComplete: () => {
          this.faceDown = !target; this.applyFace();
          this.scene.tweens.add({ targets: this.body, scaleX: 1, duration: UI.FLIP_MS, ease: 'Sine.easeOut', onComplete: () => resolve() });
        },
      });
    });
  }

  // ---------- holo ----------
  /** Toggle the holographic shimmer (animated rainbow wash + sweeping glint). */
  setHolo(on) {
    if (on === this.holo || this.unknown) return this;
    this.holo = on;
    if (!on) { this.clearHolo(); return this; }
    const s = this.scene; const base = ensureHolo(s, this.W, this.H);
    const rainbow = s.add.image(0, 0, `${base}-rainbow`).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0.22);
    const glint = s.add.image(0, 0, `${base}-glint`, 0).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0.7);
    this.body.add([rainbow, glint]);
    this._holoObjs = [rainbow, glint];
    this._holoTween = s.tweens.addCounter({
      from: 0, to: UI.HOLO_FRAMES, duration: UI.HOLO_MS, repeat: -1,
      onUpdate: (tw) => {
        const v = tw.getValue();
        glint.setFrame(Math.min(UI.HOLO_FRAMES - 1, Math.floor(v)));
        rainbow.setAlpha(0.16 + 0.12 * Math.sin((v / UI.HOLO_FRAMES) * Math.PI * 2));
      },
    });
    this.applyFace();
    return this;
  }
  clearHolo() {
    if (this._holoTween) { this._holoTween.remove(); this._holoTween = null; }
    this._holoObjs.forEach((o) => o.destroy()); this._holoObjs = [];
  }

  // ---------- highlight ----------
  /** state: 'normal' | 'hover' | 'selected' */
  setHighlight(state) {
    if (state === this.state) return this;
    this.state = state;
    const g = this.glow; g.clear();
    const f = { normal: 1, hover: UI.HOVER_SCALE, selected: UI.SELECT_SCALE }[state];
    if (state !== 'normal') {
      const col = state === 'selected' ? hex(COLORS.glow) : 0xffffff;
      g.lineStyle(6, col, state === 'selected' ? 1 : 0.7).strokeRoundedRect(-this.W / 2 - 5, -this.H / 2 - 5, this.W + 10, this.H + 10, UI.CARD_RADIUS + 4);
    }
    if (this._popTween) this._popTween.remove();
    this._popTween = this.scene.tweens.add({ targets: this, scale: this.baseScale * f, duration: 100, ease: 'Sine.easeOut' });
    return this;
  }

  /** Make the card respond to the mouse. cb receives ('over'|'out'|'click'). */
  enableMouse(cb) {
    this.setInteractive({ useHandCursor: true });
    this.on('pointerover', () => cb('over'));
    this.on('pointerout', () => cb('out'));
    this.on('pointerdown', () => cb('click'));
    return this;
  }

  destroy(fromScene) {
    this.removePhotoEl();
    this.clearHolo();
    if (this._popTween) this._popTween.remove();
    super.destroy(fromScene);
  }
}
