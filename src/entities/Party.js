// Party epilogue controller for a MapScene (see src/systems/PartySystem.js for the data side, DECISIONS.md D29).
// Village: party hat on the partner, ambient fireworks over the plaza, the one-time SURPRISE! cutscene, guest chat,
// Pokemon chat and the cake finale (birthday message, wish, candles out, everyone cheers, Credits).
// Interiors: a note on each absent guest's usual spot.
import Phaser from 'phaser';
import { TEX, EMOTE, CAKE_OUT } from '../art/keys.js';
import { TILE, PARTY, DEPTH, GAME_WIDTH, GAME_HEIGHT, FONT_FAMILY, COLORS, SCENE, EVT, WORLD } from '../config/constants.js';
import { bus } from '../systems/EventBus.js';
import { SaveSystem } from '../systems/SaveSystem.js';
import { ensureUi } from '../ui/UiLayer.js';
import { createConfetti, createFirework } from '../art/particles.js';
import { partyLines } from '../systems/PartySystem.js';
import { CardSystem } from '../systems/CardSystem.js';
import { TierSystem } from '../systems/TierSystem.js';
import { buildPicksText, picksFileName, copyText, downloadText } from '../systems/ExportSystem.js';
import { playCardReveal } from '../ui/CardReveal.js';
import { Menu } from '../ui/Menu.js';
import { lockCaller } from '../ui/UiLayer.js';
import { tileFeet, depthFor } from './Player.js';

const FLAG_SURPRISE = 'party.surprise';
const FLAG_FINALE = 'party.finale';
const sfx = (name) => bus.emit(EVT.sfx, { name });

export class Party {
  constructor(scene) {
    this.scene = scene;
    this.cfg = scene.cfg.party;
    this.dialogue = scene.dialogue;
    this.dead = false;
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => { this.dead = true; });
  }

  static finaleDone() { return !!SaveSystem.get().npcFlags[FLAG_FINALE]; }

  wait(ms) { return new Promise((r) => this.scene.time.delayedCall(ms, r)); }
  focusPx() { const f = this.cfg.focus; return { x: (f.tx + 0.5) * TILE, y: (f.ty + 0.5) * TILE }; }

  /** Call once the map, NPCs, player and creatures exist. */
  start() {
    const sc = this.scene;
    if (sc.mapId !== 'village') { this.leaveNotes(); return; }
    sc.companion.startParty(0, 0.5);
    for (const w of sc.wanderers) {
      sc.interactables.push({ id: `pokemon-${w.id}`, kind: 'pokemon', ref: w, get center() { return w.center; }, get top() { return w.y - 20; }, act: () => this.pokemonTalk(w) });
    }
    this.scheduleFirework();
    if (!SaveSystem.get().npcFlags[FLAG_SURPRISE]) sc.time.delayedCall(350, () => this.surprise());
  }

  // ---------------------------------------------------------------- interiors
  /** Guests who normally live indoors leave a note on their spot. */
  leaveNotes() {
    const sc = this.scene;
    for (const g of sc.partyGuests.filter((q) => q.homeMap === sc.mapId)) {
      const f = tileFeet(g.homeTx, g.homeTy);
      sc.add.image(f.x, f.y - 3, TEX.partyNote).setOrigin(0.5, 1).setDepth(depthFor(f.y));
      const lines = this.dialogue[`party.note.${g.id}`] || this.dialogue['party.note'] || ['Gone to the party!'];
      sc.interactables.push({
        id: `note-${g.id}`, kind: 'read', center: { x: f.x, y: f.y - 6 }, top: f.y - 14,
        act: async () => { sc.busy = true; sfx('interact'); await sc.say('Note', lines, { name: g.name }); sc.busy = false; },
      });
    }
  }

  // ---------------------------------------------------------------- fireworks
  scheduleFirework() {
    const [a, b] = PARTY.FIREWORK_MS;
    this.scene.time.delayedCall(Phaser.Math.Between(a, b), () => { if (this.dead) return; this.firework(); this.scheduleFirework(); });
  }

  firework(loud = false) {
    const sc = this.scene, f = this.focusPx();
    const x = f.x + Phaser.Math.Between(-5, 5) * TILE, yTo = f.y - Phaser.Math.Between(4, 7) * TILE;
    const near = Math.hypot(sc.player.x - f.x, sc.player.y - f.y) < TILE * 14;
    createFirework(sc, x, f.y + TILE * 2, yTo, { scale: PARTY.FIREWORK_SCALE, onBurst: () => { if (!this.dead && (near || loud)) sfx('firework'); } });
  }

  /** Confetti + a volley of fireworks. */
  celebrate(volleys = 1) {
    const sc = this.scene;
    ensureUi(sc).then((ui) => { if (!this.dead) createConfetti(ui, { duration: 2200 * volleys }); });
    sfx('confetti');
    for (let i = 0; i < 3 * volleys; i++) sc.time.delayedCall(i * 260, () => { if (!this.dead) this.firework(true); });
  }

  /** Every guest pops an emote, every Pokemon (partner too) hops with a heart. */
  cheerAll() {
    const sc = this.scene;
    sc.npcs.forEach((n, i) => n.emote(i % 2 ? EMOTE.exclaim : EMOTE.sparkle, i * 90));
    [sc.companion, ...sc.wanderers].forEach((m, i) => sc.time.delayedCall(120 + i * 110, () => { if (!this.dead) m.cheer(); }));
  }

  // ---------------------------------------------------------------- camera
  pan(x, y) {
    const cam = this.scene.cameras.main;
    return new Promise((r) => cam.pan(x, y, PARTY.SURPRISE_PAN_MS, 'Sine.easeInOut', true, (_c, p) => { if (p === 1) r(); }));
  }

  async panBack() {
    const sc = this.scene;
    await this.pan(sc.player.x, sc.player.y - TILE / 2);
    sc.cameras.main.startFollow(sc.player.sprite, true, WORLD.CAM_LERP, WORLD.CAM_LERP, 0, -TILE / 2);
  }

  /** Big screen-space headline on the UI layer that pops in and fades after `hold` ms. */
  async headline(text, hold) {
    const ui = await ensureUi(this.scene);
    if (this.dead) return;
    const t = ui.add.text(GAME_WIDTH / 2, GAME_HEIGHT / 2 - 150, text, {
      fontFamily: FONT_FAMILY, fontSize: '76px', fontStyle: 'bold', color: COLORS.glow, stroke: COLORS.ink, strokeThickness: 10, align: 'center',
    }).setOrigin(0.5).setDepth(DEPTH.HUD + 2).setScale(0.2);
    ui.tweens.add({ targets: t, scale: 1, duration: 420, ease: 'Back.easeOut' });
    ui.tweens.add({ targets: t, alpha: 0, delay: hold, duration: 350, onComplete: () => t.destroy() });
  }

  // ---------------------------------------------------------------- surprise
  /** First arrival in the party village: pan to the plaza, everyone jumps out, then back to the player. */
  async surprise() {
    const sc = this.scene;
    if (this.dead || sc.busy) { sc.time.delayedCall(300, () => { if (!this.dead) this.surprise(); }); return; }
    sc.busy = true; sc.inp.lock();
    SaveSystem.update((s) => { s.npcFlags[FLAG_SURPRISE] = true; });
    sc.cameras.main.stopFollow();
    const f = this.focusPx();
    await this.pan(f.x, f.y);
    if (this.dead) return;
    this.headline(this.cfg.surpriseText || 'SURPRISE!', PARTY.SURPRISE_HOLD_MS);
    this.cheerAll(); this.celebrate(1);
    await this.wait(PARTY.SURPRISE_HOLD_MS);
    if (this.dead) return;
    sc.inp.unlock();
    await sc.say(this.cfg.surpriseSpeaker || 'Everyone', this.dialogue['party.surprise'] || ['Happy birthday!']);
    if (this.dead) return;
    sc.inp.lock();
    await this.panBack();
    sc.inp.unlock(); sc.busy = false;
  }

  // ---------------------------------------------------------------- chat
  /** Guest conversation (MapScene.talkTo has already set busy + turned everyone to face). */
  async talk(npc) {
    const sc = this.scene, d = npc.data;
    if (d.finale) { await this.finaleTalk(npc); return; }
    const key = `party.talked.${d.id}`, talked = !!SaveSystem.get().npcFlags[key];
    sfx('interact');
    await sc.say(d.name, partyLines(this.dialogue, d.id, sc.picks, talked));
    if (!talked) SaveSystem.update((s) => { s.npcFlags[key] = true; });
  }

  async pokemonTalk(w) {
    const sc = this.scene;
    if (sc.busy) return;
    sc.busy = true;
    w.cheer();
    const lines = this.dialogue[`party.pokemon.${w.id}`];
    if (lines) await sc.say(w.name, lines);
    sc.busy = false;
  }

  // ---------------------------------------------------------------- finale
  /** Liezeil by the cake: the birthday message, a wish, candles out, everyone cheers, then Credits. */
  async finaleTalk(npc) {
    const sc = this.scene, d = npc.data;
    sfx('interact');
    if (Party.finaleDone()) { await sc.say(d.name, this.dialogue[`party.${d.id}.after`] || this.dialogue[`party.${d.id}`] || ['...']); return; }
    await sc.say(d.name, this.dialogue[`party.${d.id}`] || ['Make a wish!']);
    if (this.dead) return;
    sc.inp.lock(); sc.prompt.setVisible(false);
    await this.wait(PARTY.WISH_PAUSE_MS);
    if (this.dead) return;
    sfx('blowOut');
    if (sc.cakeSprite) { sc.cakeSprite.stop(); sc.cakeSprite.setFrame(CAKE_OUT); }
    if (sc.cakeGlow) sc.tweens.add({ targets: sc.cakeGlow, alpha: 0, duration: 400 });
    await this.wait(550);
    if (this.dead) return;
    const player = sc.cfg.meta.playerName || 'Trainer';
    this.headline((this.cfg.finaleText || 'Happy 21st, {player}!').replace(/\{player\}/g, player), PARTY.FINALE_HOLD_MS - 900);
    this.cheerAll(); this.celebrate(3);
    sc.time.delayedCall(PARTY.FINALE_HOLD_MS / 2, () => { if (!this.dead) this.cheerAll(); });
    await this.wait(PARTY.FINALE_HOLD_MS);
    if (this.dead) return;
    sc.inp.unlock();
    await this.givePresents(npc);
    if (this.dead) return;
    // Only now is the finale done: quitting halfway replays the cake + presents next time.
    SaveSystem.update((s) => { s.npcFlags[FLAG_FINALE] = true; });
    bus.emit(EVT.sceneGo, { key: SCENE.CREDITS });
  }

  // ---------------------------------------------------------------- presents
  /** Liezeil hands over his picks one by one, right there in the plaza, then offers to send her the list. */
  async givePresents(npc) {
    const sc = this.scene, d = npc.data;
    const gifts = sc.picks.map((id) => CardSystem.getGift(id)).filter(Boolean);
    await sc.say(d.name, this.dialogue[`party.${d.id}.presents`] || ['Presents time!']);
    for (let i = 0; i < gifts.length; i++) {
      if (this.dead) return;
      sc.inp.lock();
      await this.tossPresent(npc, i, CardSystem.rarityTier(gifts[i].rarity));
      if (this.dead) return;
      sc.inp.unlock();
      await playCardReveal(sc, gifts[i], { input: sc.inp, present: { index: i + 1, total: gifts.length, from: d.name } });
    }
    if (this.dead) return;
    this.cheerAll();
    await sc.say(d.name, this.dialogue[`party.${d.id}.presentsDone`] || ['Happy birthday!']);
    if (this.dead) return;
    await this.sendList(gifts, d.name);
  }

  /** A wrapped box arcs from her hands to his, wobbles, and pops open. */
  async tossPresent(npc, i, tier) {
    const sc = this.scene;
    const x0 = npc.x, y0 = npc.y - 14, x1 = sc.player.x, y1 = sc.player.y - 24;
    const box = sc.add.image(x0, y0, TEX.present, i % 3).setOrigin(0.5, 1).setDepth(DEPTH.ABOVE + 25);
    npc.emote(EMOTE.heart);
    sfx('uiClick');
    await new Promise((r) => sc.tweens.addCounter({
      from: 0, to: 1, duration: 650, ease: 'Sine.easeInOut',
      onUpdate: (tw) => { const p = tw.getValue(); box.setPosition(x0 + (x1 - x0) * p, y0 + (y1 - y0) * p - Math.sin(p * Math.PI) * 20); },
      onComplete: r,
    }));
    if (this.dead) return;
    await new Promise((r) => sc.tweens.add({ targets: box, angle: { from: -14, to: 14 }, duration: 110, yoyo: true, repeat: 2 + tier, onComplete: r }));
    if (this.dead) return;
    sfx('ballOpen');
    const burst = sc.add.particles(box.x, box.y - 7, TEX.sparkle, {
      emitting: false, lifespan: 700, speed: { min: 20, max: 55 }, angle: { min: 0, max: 360 },
      scale: { start: 0.45, end: 0 }, alpha: { start: 1, end: 0 }, tint: [0xffd479, 0xffffff, 0xff9ad0], blendMode: 'ADD',
    }).setDepth(DEPTH.ABOVE + 26);
    burst.explode(18 + tier * 8);
    box.destroy();
    sc.time.delayedCall(900, () => burst.destroy());
    await this.wait(350);
  }

  /** "Send Liezeil your list?": copy / download (same export as the picks screen), then on to the credits. */
  async sendList(gifts, from) {
    const sc = this.scene;
    const ui = await ensureUi(sc);
    if (this.dead) return;
    const text = () => buildPicksText(gifts, sc.cfg, { date: SaveSystem.get().trade.redeemedAt || new Date(), tiers: TierSystem.all(), gifts: CardSystem.getAllGifts() });
    const release = lockCaller(sc, sc.inp);
    await new Promise((resolve) => {
      const done = (menu) => { menu.close(); release(); resolve(); };
      new Menu(ui, {
        title: `Send ${from} your list?`,
        message: 'So the real presents can find you.',
        items: [
          { label: 'Copy my picks to clipboard', onSelect: async () => { const ok = await copyText(text()); sfx(ok ? 'confirm' : 'error'); sc.hud.toast(ok ? 'Copied!' : 'Copy failed. Try download.'); } },
          { label: 'Download my picks (.md)', onSelect: () => { downloadText(picksFileName(sc.cfg), text()); sfx('confirm'); sc.hud.toast('Downloaded!'); } },
          { label: 'Done', onSelect: done },
        ],
        onCancel: done,
      });
    });
  }
}
