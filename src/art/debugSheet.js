// Dev-only contact sheets for art review. Usage (console): import('/src/art/debugSheet.js').then(m => m.showArtDebug(__game, 'tiles'|'sprites'|'objects'|'cards'|'gifts'))
import Phaser from 'phaser';
import { TEX, TILE_NAMES, TILESET_COLS, DIRS, CHAR_COLS, NPC_IDS, STARTER_IDS, WILD_IDS, TYPE_NAMES, RARITY_NAMES, BUILDINGS, ANIM, BALL } from './keys.js';
import { createSnowEmitter, createSparkleBurst, createConfetti } from './particles.js';

class ArtDebug extends Phaser.Scene {
  constructor() { super('ArtDebug'); }
  create(data) {
    this.cameras.main.setBackgroundColor('#6a8a6a');
    const page = data.page || 'tiles';
    this[page]();
  }
  img(key, frame, x, y, s = 3, ox = 0, oy = 0) { return this.add.image(x, y, key, frame).setOrigin(ox, oy).setScale(s); }
  tiles() {
    const s = 4;
    TILE_NAMES.forEach((n, i) => this.img(TEX.tiles, i, 8 + (i % TILESET_COLS) * 16 * s, 8 + Math.floor(i / TILESET_COLS) * 16 * s, s));
  }
  sprites() {
    const s = 3;
    DIRS.forEach((d, r) => { for (let f = 0; f < CHAR_COLS; f++) this.img(TEX.player, r * CHAR_COLS + f, 8 + f * 52, 8 + r * 76, s); });
    NPC_IDS.forEach((id, i) => { for (let f = 0; f < 3; f++) this.img(TEX.npc(id), f === 0 ? 0 : f === 1 ? 5 : 15, 280 + i * 130 + f * 40, 8, 2.5); });
    NPC_IDS.forEach((id, i) => this.img(TEX.npc(id), 10, 280 + i * 130, 80, 3));
    STARTER_IDS.forEach((id, i) => { this.img(TEX.starter(id), 0, 20 + i * 220, 330, 3); this.img(TEX.starter(id), 1, 20 + i * 220 + 100, 330, 3); });
    WILD_IDS.forEach((id, i) => { this.img(TEX.wild(id), 0, 700 + i * 110, 340, 4); this.img(TEX.wild(id), 1, 700 + i * 110, 420, 4); });
    for (let i = 0; i < 4; i++) this.img(TEX.emotes, i, 20 + i * 70, 460, 4);
    for (let i = 0; i < 7; i++) this.img(TEX.ball, i, 330 + i * 70, 460, 4);
    this.add.sprite(60, 600, TEX.player).setScale(4).play(ANIM.walk(TEX.player, 'down'));
    this.add.sprite(140, 600, TEX.starter('leafling')).setScale(3).play(ANIM.starterIdle('leafling'));
    const b = this.add.sprite(260, 600, TEX.ball).setScale(4); b.play(ANIM.ballLocked);
    const b2 = this.add.sprite(340, 600, TEX.ball).setScale(4); b2.play({ key: ANIM.ballShake, repeat: -1 });
    this.img(TEX.lights, 0, 420, 580, 4); this.img(TEX.lights, 1, 500, 580, 4); this.img(TEX.lamp, 0, 600, 560, 3); this.img(TEX.lamp, 1, 660, 560, 3);
    createSnowEmitter(this, { density: 120 }); createSparkleBurst(this, 800, 600, 3); this.time.addEvent({ delay: 1500, loop: true, callback: () => createSparkleBurst(this, 800, 600, 3) });
    createConfetti(this, { width: 400, x: 880, duration: 99999 });
  }
  objects() {
    const s = 3;
    [TEX.tree, TEX.treeSnow, TEX.pine, TEX.pineSnow].forEach((k, i) => this.img(k, undefined, 10 + i * 110, 10, s));
    this.img(TEX.xmasTree, 0, 460, 10, s); this.img(TEX.xmasTree, 1, 620, 10, s);
    let x = 10, y = 240;
    Object.keys(BUILDINGS).forEach((k) => { const b = this.img(TEX.building(k), undefined, x, y, 3); x += b.displayWidth + 12; if (x > 900) { x = 10; y += 260; } });
  }
  cards() {
    RARITY_NAMES.forEach((r, i) => { this.add.rectangle(10 + i * 250 + 120, 180, 232, 328, 0x335533); this.img(TEX.cardFrame(r), undefined, 10 + i * 250, 10, 1); });
    this.img(TEX.cardBack, undefined, 1020, 10, 1);
    TYPE_NAMES.forEach((t, i) => { this.add.image(30 + i * 40, 360, TEX.typeIcon(t)).setTint(0x222222).setScale(2); this.add.image(30 + i * 40, 400, TEX.typeBadge(t)).setScale(1.5); this.img(TEX.typeBadge(t), undefined, 20 + i * 60, 440, 3); });
    const h = this.add.tileSprite(700, 560, 400, 150, TEX.holo).setBlendMode('ADD'); this.add.rectangle(700, 560, 400, 150, 0x222233).setDepth(-1);
    this.tweens.add({ targets: h, tilePositionX: 256, duration: 4000, repeat: -1 });
  }
  gifts() {
    const gifts = this.registry.get('gifts');
    gifts.forEach((g, i) => { const c = i % 6, r = Math.floor(i / 6); this.img(g.id && TEX.gift(g.id), undefined, 10 + c * 210, 10 + r * 230, 3); });
  }
}
export function showArtDebug(game, page = 'tiles') {
  game.scene.getScenes(true).forEach((s) => game.scene.stop(s.scene.key));
  if (game.scene.getScene('ArtDebug')) game.scene.remove('ArtDebug');
  game.scene.add('ArtDebug', ArtDebug, true, { page });
}
