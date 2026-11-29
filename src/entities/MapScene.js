// Shared implementation behind the World (village) and Interior scenes (both owned by WORLD).
// A MapScene builds one map from src/maps/*, spawns the player, companion, NPCs and Poke Balls, and runs the
// per-frame loop (movement, interaction prompt, doors, tall grass, zone music). Scenes talk via the EventBus.
import Phaser from 'phaser';
import {
  SCENE, EVT, TILE, WORLD_ZOOM, DEPTH, WORLD, GAME_WIDTH, GAME_HEIGHT, FONT_FAMILY, COLORS, BACKGROUND_COLOR,
} from '../config/constants.js';
import { TEX, ANIM, TILE_ID, BUILDING_LOOKS, BUILDINGS, STARTER_IDS, CAKE_OUT } from '../art/keys.js';
import { animateTilemapLayer } from '../art/index.js';
import { bus } from '../systems/EventBus.js';
import { SaveSystem } from '../systems/SaveSystem.js';
import { InputSystem } from '../systems/InputSystem.js';
import { CardSystem } from '../systems/CardSystem.js';
import { DialogueSystem } from '../systems/DialogueSystem.js';
import { Hud } from '../ui/Hud.js';
import { playCardReveal } from '../ui/CardReveal.js';
import { getMap, zoneAt, MAP_IDS } from '../maps/index.js';
import { Player, tileFeet, depthFor } from './Player.js';
import { Companion } from './Companion.js';
import { Wanderer } from './Wanderer.js';
import { Npc } from './Npc.js';
import { PokeBall } from './PokeBall.js';
import { Weather } from './Weather.js';
import { Party } from './Party.js';
import { isPartyOn, partyGuests, partyPokemon } from '../systems/PartySystem.js';

const DIR_OFFSET = { down: [0, 1], up: [0, -1], left: [-1, 0], right: [1, 0] };

export class MapScene extends Phaser.Scene {
  /** @param key scene key (SCENE.WORLD or SCENE.INTERIOR) */
  constructor(key) { super(key); }

  init(data) { this.startData = data || {}; }

  // ------------------------------------------------------------------ setup
  create() {
    this.cfg = this.registry.get('config');
    this.dialogue = this.registry.get('dialogue');
    const save = SaveSystem.get();
    // Phaser keeps the previous start data when a scene is restarted without any, so consume it now.
    // (Otherwise returning from the Trading Post would reuse the old door arrival instead of the save.)
    this.startData = this.sys.settings.data || this.startData || {};
    this.sys.settings.data = {};

    // Which map + position? Explicit scene data wins, then the saved position, then the village spawn.
    let mapId = this.startData.map, spot = null;
    if (mapId && this.startData.tx !== undefined) spot = { x: tileFeet(this.startData.tx, this.startData.ty).x, y: tileFeet(this.startData.tx, this.startData.ty).y };
    else if (mapId && this.startData.x !== undefined) spot = { x: this.startData.x, y: this.startData.y };
    if (!mapId) {
      const w = save.world || {};
      if (w.map && MAP_IDS.includes(w.map) && Number.isFinite(w.x)) { mapId = w.map; spot = { x: w.x, y: w.y }; }
      else mapId = 'village';
    }
    // World hosts the village, Interior hosts everything else: bounce to the right scene if we were asked for the other.
    const wantKey = mapId === 'village' ? SCENE.WORLD : SCENE.INTERIOR;
    if (wantKey !== this.scene.key) {
      // Direct start (not scene:go): we are mid-create and nothing has been drawn yet, so no fade is needed.
      this.scene.start(wantKey, { map: mapId, x: spot && spot.x, y: spot && spot.y });
      return;
    }

    this.mapId = mapId;
    this.def = getMap(mapId);
    this.mapCfg = this.cfg.maps.find((m) => m.id === mapId) || {};
    this.worldCfg = this.cfg.world || {};
    if (!spot) { const sp = this.def.spawn; spot = tileFeet(sp.tx, sp.ty); }
    // Saved positions could be stale if the map changed: fall back to spawn when blocked.
    if (this.boxBlocked(spot.x, spot.y, WORLD.HITBOX_W / 2, WORLD.HITBOX_H)) { const sp = this.def.spawn; spot = tileFeet(sp.tx, sp.ty); }

    this.inp = new InputSystem(this);
    this.busy = false; this.leaving = false;
    this.doorCooldownUntil = this.time.now + WORLD.DOOR_COOLDOWN_MS;
    this.interactables = [];
    this.rustleTimers = new Map();
    this.canopies = [];
    // Post-trade party epilogue (DECISIONS.md D29): guests gather in the plaza, Pokemon dance, fireworks.
    this.partyOn = isPartyOn(this.cfg, save);
    this.party = this.partyOn ? { pokemon: partyPokemon(this.cfg) } : null;
    this.partyGuests = this.partyOn ? partyGuests(this.cfg) : [];
    this.picks = (save.trade && save.trade.picks) || [];

    this.buildTiles();
    this.buildObjects();
    this.buildBuildingsDecor();
    this.spawnNpcs();
    this.player = new Player(this, spot.x, spot.y, this.startData.dir || 'down');
    this.companion = new Companion(this, save.player.starter, spot.x, spot.y + WORLD.COMPANION_GAP);
    this.spawnBalls();
    this.wanderers = Wanderer.spawnAll(this, this.companion.id, STARTER_IDS);
    this.buildReadables();
    this.buildPrompt();
    this.setupCamera();

    this.hud = new Hud(this);
    const tint = this.def.kind !== 'outdoor' ? false : this.partyOn && this.cfg.party.tint !== undefined ? this.cfg.party.tint : this.worldCfg.dayNightTint;
    this.weather = new Weather(this, { snow: this.def.kind === 'outdoor' && this.worldCfg.snow !== false, tint });
    if (this.partyOn) { this.partyCtl = new Party(this); this.partyCtl.start(); }

    this.lastTile = this.tileOf(this.player);
    this.zone = zoneAt(this.def, this.lastTile.tx, this.lastTile.ty);
    this.playZoneMusic(this.zone);
    this.saveTimer = 0; this.posDirty = false;
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.onShutdown());

    if (new URLSearchParams(location.search).get('debug') === '1') import('./debug.js').then((m) => m.installDebug(this));
  }

  onShutdown() {
    // A door already stored the arrival spot for the next scene; do not overwrite it with the door tile.
    if (!this.leaving) this.savePosition(true);
    if (this.waterTimer) this.waterTimer.destroy();
    this.rustleTimers.forEach((t) => t.remove());
  }

  buildTiles() {
    const d = this.def;
    const mk = (data) => {
      const map = this.make.tilemap({ data, tileWidth: TILE, tileHeight: TILE });
      const ts = map.addTilesetImage('tiles', TEX.tiles, TILE, TILE, 0, 0);
      return map.createLayer(0, ts, 0, 0);
    };
    this.groundLayer = mk(d.ground).setDepth(DEPTH.GROUND);
    this.decorLayer = mk(d.decor).setDepth(DEPTH.GROUND_DECOR);
    // Animated water: ART's helper swaps frames on the ground layer.
    if (d.ground.some((row) => row.includes(TILE_ID.WATER_0))) this.waterTimer = animateTilemapLayer(this, this.groundLayer);
  }

  /** Trees, lamps, the Christmas tree. Everything y-sorts by its base so the player walks behind canopies. */
  buildObjects() {
    const lights = this.worldCfg.lights !== false;
    for (const o of this.def.objects) {
      const base = tileFeet(o.tx, o.ty); const x = o.tx * TILE + TILE / 2, y = (o.ty + 1) * TILE;
      if (o.type === 'lamp') {
        const s = this.add.sprite(x, y, TEX.lamp, 0).setOrigin(0.5, 1).setDepth(depthFor(y));
        if (lights) {
          s.play({ key: ANIM.lamp, startFrame: (o.tx + o.ty) % 2 });
          this.add.image(x, y - 24, TEX.glow).setScale(1.4).setAlpha(0.16).setBlendMode(Phaser.BlendModes.ADD).setDepth(DEPTH.ABOVE);
        }
      } else if (o.type === 'cake') {
        const cx = (o.tx + 1) * TILE; // spans two tiles
        this.cakeSprite = this.add.sprite(cx, y, TEX.cake, 0).setOrigin(0.5, 1).setDepth(depthFor(y));
        this.cakeGlow = this.add.image(cx, y - 32, TEX.glow).setScale(1.2).setAlpha(0.14).setBlendMode(Phaser.BlendModes.ADD).setDepth(DEPTH.ABOVE);
        // After the party finale the candles stay blown out.
        if (SaveSystem.get().trade.redeemed && Party.finaleDone()) { this.cakeSprite.setFrame(CAKE_OUT); this.cakeGlow.setAlpha(0); }
        else this.cakeSprite.play(ANIM.cake);
      } else if (o.type === 'banner') {
        // rope ends sit on the two lamp heads; drawn overhead so he walks underneath
        this.add.image(x - 1, y - 28, TEX.banner).setOrigin(0, 0).setDepth(DEPTH.ABOVE + 1);
      } else if (o.type === 'xmas') {
        const s = this.add.sprite(x, y, TEX.xmasTree, 0).setOrigin(0.5, 1).setDepth(depthFor(y));
        if (lights) s.play(ANIM.xmasTree);
        this.add.image(x, y - 36, TEX.glow).setScale(2.4).setAlpha(0.12).setBlendMode(Phaser.BlendModes.ADD).setDepth(DEPTH.ABOVE);
      } else {
        const key = { tree: TEX.tree, treeSnow: TEX.treeSnow, pine: TEX.pine, pineSnow: TEX.pineSnow }[o.type];
        const s = this.add.image(x, y, key).setOrigin(0.5, 1).setDepth(depthFor(y));
        this.canopies.push({ s, x, y, depth: s.depth });
      }
    }
  }

  /** Building sprites + party-flag bunting along the roof ridge + a glow above the door of the Trading Post. */
  buildBuildingsDecor() {
    const lights = this.worldCfg.lights !== false;
    this.buildingSprites = [];
    for (const b of this.def.buildings) {
      const key = b.look && BUILDING_LOOKS[b.look] ? TEX.building(b.look) : TEX.building(b.kind);
      const img = this.add.image(b.tx * TILE, b.ty * TILE, key).setOrigin(0, 0);
      const bottom = (b.ty) * TILE + img.height;
      img.setDepth(depthFor(bottom - 1));
      this.buildingSprites.push({ b, img });
      // balloon bunches tied at both front corners (clear of the door sign / parol)
      const BD = BUILDINGS[b.kind];
      [b.tx * TILE + 7, (b.tx + BD.w) * TILE - 7].forEach((bx, k) => {
        const by = (b.ty + BD.h) * TILE - 2;
        this.add.sprite(bx, by, TEX.balloons, 0).setOrigin(0.5, 1).setDepth(depthFor(bottom - 1) + 0.03).play({ key: ANIM.balloons, startFrame: k });
      });
      if (!lights) continue;
      const w = img.width / TILE;
      for (let i = 0; i < w; i++) {
        const s = this.add.sprite(b.tx * TILE + i * TILE + TILE / 2, b.ty * TILE - 2, TEX.lights, 0).setOrigin(0.5, 0).setDepth(depthFor(bottom - 1) + 0.02);
        s.play({ key: ANIM.lights, startFrame: i % 2 });
      }
    }
  }

  spawnNpcs() {
    this.npcs = [];
    // Party: guests stand in the plaza instead of their usual spots (Party.leaveNotes marks the empty ones).
    const guestIds = new Set(this.partyGuests.map((g) => g.id));
    const list = this.partyOn
      ? [...this.cfg.npcs.filter((n) => !guestIds.has(n.id)), ...this.partyGuests]
      : this.cfg.npcs;
    for (const data of list.filter((n) => n.map === this.mapId)) {
      const npc = new Npc(this, data);
      this.npcs.push(npc);
      this.interactables.push({ id: data.id, kind: 'npc', ref: npc, get center() { return npc.center; }, get top() { return npc.top; }, act: () => this.talkTo(npc) });
    }
  }

  spawnBalls() {
    this.balls = [];
    const opened = new Set(SaveSystem.get().openedBalls);
    for (const data of this.cfg.balls.filter((b) => b.map === this.mapId && !opened.has(b.id))) {
      const ball = new PokeBall(this, data, { locked: this.isBallLocked(data) });
      this.balls.push(ball);
      this.interactables.push({ id: data.id, kind: 'ball', ref: ball, get center() { return ball.center; }, get top() { return ball.top; }, act: () => this.openBall(ball) });
    }
  }

  /** Signposts, notes, photo frame: readable tiles. */
  buildReadables() {
    for (const r of this.def.interact) {
      const cx = r.tx * TILE + TILE / 2, cy = r.ty * TILE + TILE / 2;
      this.interactables.push({
        id: r.id, kind: 'read', center: { x: cx, y: cy + 2 }, top: cy - 12,
        act: async () => {
          const speaker = r.speaker === 'author' ? (this.cfg.meta.authorName || 'Me') : r.speaker;
          await this.say(speaker, this.dialogue[r.dialogueId] || ['...']);
        },
      });
    }
  }

  // The "Press E" bubble, drawn in world space (resolution 4 keeps small text crisp under the 4x zoom).
  buildPrompt() {
    const t = this.add.text(0, 0, 'Press E', { fontFamily: FONT_FAMILY, fontSize: '6px', fontStyle: 'bold', color: COLORS.ink, resolution: WORLD_ZOOM * 2 }).setOrigin(0.5);
    const w = t.width + 8, h = t.height + 4;
    const bg = this.add.graphics();
    bg.fillStyle(0x2b1f2e, 1).fillRoundedRect(-w / 2 - 1, -h / 2 - 1, w + 2, h + 2, 3);
    bg.fillStyle(0xffd479, 1).fillRoundedRect(-w / 2, -h / 2, w, h, 2.5);
    bg.fillStyle(0xffd479, 1).fillTriangle(-3, h / 2 - 0.5, 3, h / 2 - 0.5, 0, h / 2 + 3);
    this.prompt = this.add.container(0, 0, [bg, t]).setDepth(DEPTH.ABOVE + 30).setVisible(false);
    this.tweens.add({ targets: t, y: -0.8, duration: 450, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
  }

  setupCamera() {
    const cam = this.cameras.main, d = this.def;
    cam.setZoom(WORLD_ZOOM).setRoundPixels(true).setBackgroundColor(d.kind === 'interior' ? BACKGROUND_COLOR : '#5f9a4e');
    const mw = d.w * TILE, mh = d.h * TILE, vw = GAME_WIDTH / WORLD_ZOOM, vh = GAME_HEIGHT / WORLD_ZOOM;
    // Maps smaller than the view are centred and the camera stays put; bigger ones follow the player within bounds.
    this.fixedCam = mw <= vw && mh <= vh;
    if (this.fixedCam) cam.centerOn(mw / 2, mh / 2);
    else {
      cam.setBounds(0, 0, mw, mh);
      cam.startFollow(this.player.sprite, true, WORLD.CAM_LERP, WORLD.CAM_LERP, 0, -TILE / 2);
      cam.centerOn(this.player.x, this.player.y - TILE / 2);
    }
    // Interiors: a soft dark frame around the room so it reads as a cosy cutaway.
    if (d.kind === 'interior') this.add.rectangle(mw / 2, mh / 2, mw + 4, mh + 4).setStrokeStyle(2, 0x14101a).setDepth(DEPTH.GROUND_DECOR + 1);
  }

  // ------------------------------------------------------------------ collision
  tileSolid(tx, ty) { return tx < 0 || ty < 0 || tx >= this.def.w || ty >= this.def.h || this.def.solid[ty][tx]; }

  /** True if an AABB (centre x, feet y, half width, height) overlaps a solid tile or an NPC. */
  boxBlocked(x, y, hw, h) {
    const x0 = Math.floor((x - hw) / TILE), x1 = Math.floor((x + hw - 0.001) / TILE);
    const y0 = Math.floor((y - h) / TILE), y1 = Math.floor((y - 0.001) / TILE);
    for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) if (this.tileSolid(tx, ty)) return true;
    for (const n of this.npcs || []) {
      const [rx, ry, rw, rh] = n.rect;
      if (x + hw > rx && x - hw < rx + rw && y > ry && y - h < ry + rh) return true;
    }
    return false;
  }

  tileOf(p) { return { tx: Math.floor(p.x / TILE), ty: Math.floor((p.y - 1) / TILE) }; }

  // ------------------------------------------------------------------ loop
  update(_t, delta) {
    if (!this.player) return;
    const dt = Math.min(delta, 50) / 1000;
    const inp = this.inp;

    if (!this.busy) {
      if (inp.justPressed('pause')) bus.emit(EVT.openPause);
      else if (inp.justPressed('binder')) bus.emit(EVT.openBinder);
    }
    this.player.update(dt, this.busy ? { x: 0, y: 0 } : inp.move);
    this.companion.follow(dt, this.player.x, this.player.y);
    for (const w of this.wanderers) w.update(dt, this.wanderers);
    if (this.fixedCam) this.cameras.main.centerOn(this.def.w * TILE / 2, this.def.h * TILE / 2);

    this.updateTile();
    this.updateCanopies();
    this.updatePrompt();
    if (!this.busy && inp.justPressed('interact')) this.interact();
    this.updateSave(dt);
  }

  /** Per-tile-change hooks: tall-grass rustle, doors, zone music. */
  updateTile() {
    const t = this.tileOf(this.player);
    if (t.tx === this.lastTile.tx && t.ty === this.lastTile.ty) return;
    this.lastTile = t; this.posDirty = true;
    if (this.def.ground[t.ty]?.[t.tx] === TILE_ID.TALL_GRASS) this.rustle(t.tx, t.ty);
    const zone = zoneAt(this.def, t.tx, t.ty);
    if (zone !== this.zone) { this.zone = zone; this.playZoneMusic(zone, true); }
    if (!this.busy && this.time.now > this.doorCooldownUntil) {
      const door = this.def.doors.find((d) => d.tx === t.tx && d.ty === t.ty);
      if (door) this.useDoor(door);
    }
  }

  /** Cosmetic only: swap to the ART rustle frame for a moment. */
  rustle(tx, ty) {
    this.groundLayer.putTileAt(TILE_ID.TALL_GRASS_RUSTLE, tx, ty);
    const k = `${tx},${ty}`;
    if (this.rustleTimers.has(k)) this.rustleTimers.get(k).remove();
    this.rustleTimers.set(k, this.time.delayedCall(WORLD.RUSTLE_MS, () => { this.groundLayer.putTileAt(TILE_ID.TALL_GRASS, tx, ty); this.rustleTimers.delete(k); }));
  }

  onFootstep() {
    const t = this.tileOf(this.player);
    const g = this.def.ground[t.ty]?.[t.tx];
    const onGrass = g === TILE_ID.TALL_GRASS || g === TILE_ID.TALL_GRASS_RUSTLE || (g !== undefined && g <= TILE_ID.GRASS_TUFT && this.def.kind === 'outdoor');
    bus.emit(EVT.sfx, { name: onGrass ? 'stepGrass' : 'step' });
  }

  /** Fade canopies that hide the player or companion so you never lose sight of yourself in the woods. */
  updateCanopies() {
    const px = this.player.x, py = this.player.y;
    for (const c of this.canopies) {
      const behind = Math.abs(px - c.x) < 14 && py < c.y - 2 && py > c.y - 46;
      const target = behind ? WORLD.TREE_FADE_ALPHA : 1;
      if (c.s.alpha !== target) c.s.setAlpha(Math.abs(c.s.alpha - target) < 0.03 ? target : c.s.alpha + (target - c.s.alpha) * 0.25);
    }
  }

  nearest() {
    if (this.busy) return null;
    const px = this.player.x, py = this.player.y - 3;
    let best = null, bd = WORLD.INTERACT_RANGE;
    for (const it of this.interactables) {
      const c = it.center, d = Math.hypot(c.x - px, c.y - py);
      if (d < bd) { bd = d; best = it; }
    }
    return best;
  }

  updatePrompt() {
    const it = this.nearest();
    this.prompt.setVisible(!!it);
    if (it) this.prompt.setPosition(Math.round(it.center.x), Math.round(it.top - 6));
  }

  interact() {
    const it = this.nearest();
    if (it) return it.act();
    // Quiet easter egg: E near the companion makes it happy.
    // The roaming starters react the same way.
    for (const m of [this.companion, ...this.wanderers]) {
      const c = m.center;
      if (Math.hypot(c.x - this.player.x, c.y - (this.player.y - 3)) < WORLD.INTERACT_RANGE + 4) { m.cheer(); return; }
    }
  }

  // ------------------------------------------------------------------ dialogue helpers
  /** Speak lines with {total} filled from data; locks input via DialogueSystem. */
  async say(speaker, lines, vars = {}) {
    const total = this.cfg.balls.length;
    const meta = this.cfg.meta || {};
    const fill = (l) => String(l).replace(/\{(\w+)\}/g, (m, k) => (vars[k] !== undefined ? vars[k] : k === 'total' ? total : k === 'author' ? (meta.authorName || 'Me') : k === 'player' ? (meta.playerName || 'Trainer') : m));
    await DialogueSystem.say(this, speaker, lines.map(fill), { input: this.inp });
  }

  /** NPC conversation: base lines (first visit) / .again lines, then dynamic hints (see config npcs.hintFor/hintZone). */
  async talkTo(npc) {
    this.busy = true;
    npc.faceToward(this.player.x, this.player.y);
    this.player.face(this.facingTo(npc.x, npc.y));
    if (this.partyCtl) {
      await this.partyCtl.talk(npc);
      this.time.delayedCall(1500, () => npc.face(npc.homeDir));
      this.busy = false;
      return;
    }
    const d = npc.data, flagKey = `talked.${d.id}`;
    const talked = !!SaveSystem.get().npcFlags[flagKey];
    const again = this.dialogue[`${d.dialogueId}.again`];
    let lines = (talked && again ? again : this.dialogue[d.dialogueId] || ['...']).slice();
    const opened = new Set(SaveSystem.get().openedBalls);

    if (d.hintFor && d.hintFor.length) {
      // Progressive hints for the still-hidden balls: more specific the more balls you have found.
      const frac = opened.size / this.cfg.balls.length;
      const tier = WORLD.HINT_TIER_STEPS.filter((s) => frac >= s).length;
      const left = d.hintFor.filter((id) => !opened.has(id));
      if (!left.length) lines = lines.concat(this.dialogue[`${d.dialogueId}.done`] || []);
      else for (const id of left) lines.push((this.dialogue[`hint.${id}`] || [])[tier] || '...');
    } else if (d.hintZone) {
      const left = this.cfg.balls.filter((b) => !b.hidden && !opened.has(b.id) && this.zoneOfBall(b) === d.hintZone).length;
      const key = left === 0 ? 'hint.zone.none' : left === 1 ? 'hint.zone.one' : 'hint.zone.many';
      lines = lines.concat(this.dialogue[key] || []);
      this.hintVars = { n: left, zone: this.zoneName(d.hintZone) };
    }
    bus.emit(EVT.sfx, { name: 'interact' });
    await this.say(d.name, lines, this.hintVars || {});
    this.hintVars = null;
    if (!talked) SaveSystem.update((s) => { s.npcFlags[flagKey] = true; });
    this.time.delayedCall(1500, () => npc.face(npc.homeDir));
    this.busy = false;
  }

  facingTo(x, y) {
    const dx = x - this.player.x, dy = y - this.player.y;
    return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up';
  }

  zoneOfBall(b) { return zoneAt(getMap(b.map), b.tx, b.ty); }
  zoneName(zoneId) {
    for (const m of this.cfg.maps) { const z = (m.zones || []).find((q) => q.id === zoneId); if (z) return z.name; }
    const m = this.cfg.maps.find((q) => q.id === zoneId);
    return m ? m.name : zoneId;
  }

  playZoneMusic(zoneId, announce = false) {
    const z = (this.mapCfg.zones || []).find((q) => q.id === zoneId);
    const partyMusic = this.partyOn && this.mapId === 'village' && zoneId === 'village' && this.cfg.party.music;
    bus.emit(EVT.music, { name: partyMusic || (z && z.music) || this.mapCfg.music || 'village' });
    if (announce && z && this.hud) this.hud.toast(z.name);
  }

  // ------------------------------------------------------------------ balls
  isBallLocked(ball) {
    const until = (this.cfg.releaseSchedule.locks || {})[ball.id];
    return !!until && Date.now() < new Date(until).getTime();
  }

  /** Opened balls that still exist in config (ignores stale ids from an older save). */
  foundCount() {
    const ids = new Set(this.cfg.balls.map((b) => b.id));
    return SaveSystem.get().openedBalls.filter((id) => ids.has(id)).length;
  }

  tradingPostUnlocked() {
    if (this.cfg.unlockTradingPostEarly) return true;
    return this.foundCount() >= this.cfg.balls.length;
  }

  async openBall(ball) {
    if (this.busy) return;
    this.busy = true; this.inp.lock();
    try {
      if (ball.locked && this.isBallLocked(ball.data)) { this.inp.unlock(); await this.say('Poké Ball', this.dialogue['ball.locked']); return; }
      const gift = CardSystem.getGift(ball.data.giftId);
      if (!gift) { console.warn('[World] ball has unknown gift', ball.data); return; }
      this.prompt.setVisible(false);
      await ball.playOpen(CardSystem.rarityTier(gift.rarity));
      await playCardReveal(this, gift); // collects the card (idempotent)
      SaveSystem.update((s) => { if (!s.openedBalls.includes(ball.id)) s.openedBalls.push(ball.id); });
      bus.emit(EVT.ballOpened, { ballId: ball.id, giftId: gift.id });
      this.interactables = this.interactables.filter((i) => i.ref !== ball);
      this.balls = this.balls.filter((b) => b !== ball);
      await ball.vanish();
      const found = this.foundCount(), total = this.cfg.balls.length;
      if (found >= total) { this.hud.toast('All Poké Balls found! The Trading Post is open!'); }
      else this.hud.toast(`Card added to your Binder!  ${found}/${total}`);
    } finally {
      this.inp.unlock();
      this.busy = false;
    }
  }

  // ------------------------------------------------------------------ doors
  async useDoor(door) {
    if (door.lock === 'tradingpost' && !this.tradingPostUnlocked()) {
      this.busy = true;
      bus.emit(EVT.sfx, { name: 'error' });
      const left = this.cfg.balls.length - this.foundCount();
      await this.say('Sign', this.dialogue['tradingpost.locked'], { left });
      const f = tileFeet(door.exit.tx, door.exit.ty);
      this.player.teleport(f.x, f.y); this.player.face('down');
      this.doorCooldownUntil = this.time.now + WORLD.DOOR_COOLDOWN_MS;
      this.busy = false;
      return;
    }
    this.busy = true; this.inp.lock(); this.leaving = true;
    bus.emit(EVT.sfx, { name: 'door' });
    if (door.scene) {
      const f = tileFeet(door.exit.tx, door.exit.ty);
      this.savePosition(true, 'village', f.x, f.y);
      bus.emit(EVT.sceneGo, { key: SCENE[door.scene === 'TradingPost' ? 'TRADING_POST' : door.scene] || door.scene });
      return;
    }
    const f = tileFeet(door.toTx, door.toTy);
    this.savePosition(true, door.to, f.x, f.y);
    bus.emit(EVT.sceneGo, { key: door.to === 'village' ? SCENE.WORLD : SCENE.INTERIOR, data: { map: door.to, tx: door.toTx, ty: door.toTy, dir: door.to === 'village' ? 'down' : 'up' } });
  }

  // ------------------------------------------------------------------ persistence
  updateSave(dt) {
    this.saveTimer += dt * 1000;
    if (this.posDirty && this.saveTimer >= WORLD.SAVE_POS_MS) this.savePosition();
  }

  savePosition(force, map = this.mapId, x = this.player && this.player.x, y = this.player && this.player.y) {
    if (!this.player || x === undefined) return;
    this.saveTimer = 0; this.posDirty = false;
    SaveSystem.update((s) => { s.world = { map, x: Math.round(x), y: Math.round(y) }; });
  }
}
