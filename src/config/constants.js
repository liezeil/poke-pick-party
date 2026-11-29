// Shared constants. ENGINE owns the top sections; other agents append their own
// clearly-marked sections at the bottom of this file.

// ---------- Display ----------
export const GAME_WIDTH = 1280;
export const GAME_HEIGHT = 720;
export const TILE = 16;
export const WORLD_ZOOM = 4; // camera zoom for tile worlds: 1280/(16*4) = 20 tiles wide, 11.25 tall
export const BACKGROUND_COLOR = '#14101a';

// ---------- Save ----------
export const SAVE_KEY = 'pokePickParty.save.v1';
export const SAVE_VERSION = 1;

// ---------- Scene keys ----------
export const SCENE = {
  BOOT: 'Boot',
  TITLE: 'Title',
  INTRO: 'Intro',
  WORLD: 'World',
  INTERIOR: 'Interior',
  BINDER: 'Binder',
  TRADING_POST: 'TradingPost',
  REDEEM: 'Redeem',
  CREDITS: 'Credits',
  ERROR: 'DataError', // Boot's red validation error scene
};

// ---------- Event names (see ARCHITECTURE.md) ----------
export const EVT = {
  ballOpened: 'ball:opened',           // {ballId, giftId}
  cardCollected: 'card:collected',     // {giftId}
  saveChanged: 'save:changed',
  sceneGo: 'scene:go',                 // {key, data}
  dialogueStart: 'dialogue:start',     // {lines|id}
  dialogueEnd: 'dialogue:end',
  openBinder: 'ui:openBinder',
  openPause: 'ui:openPause',
  closeOverlay: 'ui:closeOverlay',
  sfx: 'audio:sfx',                    // {name}
  music: 'audio:music',                // {name}
  mute: 'audio:mute',                  // {muted}
  tradeConfirmed: 'trade:confirmed',   // {giftIds}
  redeemed: 'game:redeemed',
  userGesture: 'user:gesture',         // first key/pointer input; AUDIO starts AudioContext here
};

// ---------- Input ----------
// Action name -> list of Phaser key names (KeyCodes property names).
export const INPUT_ACTIONS = {
  interact: ['E', 'SPACE'],
  pause: ['ESC'],
  binder: ['TAB', 'B'],
  mute: ['M'],
  flip: ['F'],          // flip a revealed card to its photo side
  link: ['L'],          // open the gift link from the photo side
  cancel: ['ESC', 'BACKSPACE'],
  confirm: ['ENTER', 'SPACE', 'E'],
  left: ['LEFT', 'A'],
  right: ['RIGHT', 'D'],
  up: ['UP', 'W'],
  down: ['DOWN', 'S'],
};
export const MOVE_KEYS = {
  left: ['A', 'LEFT'],
  right: ['D', 'RIGHT'],
  up: ['W', 'UP'],
  down: ['S', 'DOWN'],
};

// ---------- Depth layers ----------
export const DEPTH = {
  GROUND: 0,
  GROUND_DECOR: 10,
  ENTITIES: 100, // y-sorted sprites live around here
  ABOVE: 200,    // tree tops, roofs
  WEATHER: 300,
  HUD: 1000,
  DIALOGUE: 1100,
  OVERLAY: 1200,
  TRANSITION: 2000,
};

// ---------- UI typography ----------
export const FONT_FAMILY = '"Courier New", "Lucida Console", Menlo, Consolas, monospace';
export const FONT_SIZE = {
  small: 16,   // minimum allowed
  body: 22,
  large: 32,
  title: 64,
};

// ---------- Colors (hex strings; mirrors config.json palette) ----------
export const COLORS = {
  ink: '#2b1f2e',
  snow: '#f4f1ea',
  glow: '#ffd479',
  panel: '#2b1f2e',
  panelBorder: '#f4f1ea',
  error: '#ff5a5a',
  errorBg: '#3a0a0a',
  dim: '#b9aebc',
};
export const HAIR_COLORS = ['#16121a', '#6b4226', '#c8903c', '#e8d27a', '#c0392b', '#7d5ba6', '#4a90d9', '#e8e8e8'];
export const HOODIE_COLORS = ['#2f7fd8', '#d9534f', '#5cb85c', '#f0ad4e', '#8e6bbf', '#2c3e50', '#e8749a', '#f4f1ea'];
export const SHOE_COLORS = ['#f4f1ea', '#2b2b36', '#d9534f', '#2f7fd8', '#9aa7b8', '#c8a46a', '#5cb85c', '#e8749a'];

// ---------- Scene transitions ----------
export const FADE_MS = 250;

// ---------- Title / Intro ----------
export const SNOW = { count: 80, minSpeed: 30, maxSpeed: 90, drift: 25, textureKey: 'engine-snow' };
export const TYPEWRITER_CPS = 45; // characters per second
export const INTRO_STEP = { PROFESSOR: 'professor', CUSTOMIZE: 'customize', STARTER: 'starter' };

// ---------- UI (CARDS&UI) ----------
export const UI_SCENE_KEY = 'UiLayer'; // persistent screen-space overlay scene hosting Hud/dialogue/reveal/menus
export const UI = {
  CARD_W: 300, CARD_H: 420,      // full card design size
  MINI_W: 176, MINI_H: 176,      // compact (binder grid) card size
  CARD_RADIUS: 16,
  BORDER: 8,
  HOVER_SCALE: 1.07, SELECT_SCALE: 1.12,
  FLIP_MS: 170,
  HOLO_FRAMES: 14, HOLO_MS: 2200,
  UNLOCK_DELAY_MS: 120,          // delay before returning input to the caller after a modal closes
  BLIP_EVERY: 3,                 // typewriter chars per 'blip' SFX
  DIALOGUE: { x: 24, y: 506, w: 1232, h: 190, pad: 24, portrait: 150 },
  GRID: { cols: 6, rows: 3, gapX: 18, gapY: 14, top: 112 },
  TOAST_MS: 2200,
};
// Tier list shown on each card reveal (best first). Colors follow the classic tier-list rainbow.
export const TIER_LIST = [
  { id: 'S', color: '#ff6b6b' },
  { id: 'A', color: '#ffa94d' },
  { id: 'B', color: '#ffd43b' },
  { id: 'C', color: '#8ce99a' },
  { id: 'D', color: '#74c0fc' },
];
// Reveal tier picker: squares under the rarity line (top = gap below it, bottom = min space to screen edge);
// the controls hint sits at the top of the screen (hintY).
export const TIER_PANEL = { size: 48, gap: 12, labelGap: 18, top: 40, bottom: 36, hintY: 72 } // hintY clears the HUD panels;

// Reveal escalation per rarity revealTier (0..3).
export const REVEAL = {
  sparkles: [14, 32, 60, 120],
  flashAlpha: [0.25, 0.4, 0.65, 1],
  flashMs: [250, 350, 500, 1100],
  shake: [0, 0, 0.002, 0.006],
};

// ---------- TRADE (TradingPost / Redeem / Credits) ----------
export const TRADE_UI = {
  GRID: { cols: 6, rows: 3, scale: 0.72, gap: 10, left: 28, top: 142 }, // collected-card grid (compact cards)
  PANEL: { x: 890, y: 100, w: 366, h: 600 },                           // right-hand picks tray
  TRAY_ROW_H: 36,
  DETAIL: { x: 24, y: 560, w: 846, h: 100 },                           // selected-card strip under the grid
  DIM_ALPHA: 0.35,                                                      // unaffordable / unavailable cards
  PICKED_TINT: 0x7fd18b,
  SHOP_TILE_SCALE: 4,                                                   // 16px tiles -> 64px on screen
  CLERK_SCALE: 5,
  FOCUS_REPEAT_GRACE_MS: 250,
};
export const REDEEM_UI = {
  CARD_REVEAL_STAGGER_MS: 350,   // delay between each pick flipping face-up
  CARD_ROW_MAX: 6,
  CARD_MAX_SCALE: 0.7,
  DETAIL_CARD_SCALE: 1.0,
  CONFETTI_MS: 4500,
  TOAST_MS: 1800,
  LETTER_PAUSE_MS: 350,          // pause after a finished message line before it can be advanced
  BUTTON_W: 470, BUTTON_H: 58, BUTTON_GAP: 20,
};
export const CREDITS_UI = {
  SCROLL_PX_PER_SEC: 55,
  FAST_FORWARD: 4,               // multiplier while Enter/Space/Down is held
  LINE_GAP: 44,
};

// ---------- PARTY (post-trade epilogue in the village; layout + lines live in config.json `party`) ----------
export const PARTY = {
  BPM: 128,                    // matches the 'party' music track; creatures bounce on the beat
  BOUNCE_PX: 2,                // dance hop height
  RADIUS: 2,                   // party Pokemon stay this many tiles from their plaza spot
  FIREWORK_MS: [1800, 3600],   // random gap between ambient fireworks over the plaza
  FIREWORK_SCALE: 0.35,
  SURPRISE_PAN_MS: 1400,       // camera pan to / from the plaza in the surprise cutscene
  SURPRISE_HOLD_MS: 2600,
  FINALE_HOLD_MS: 5200,        // candles out -> credits
  WISH_PAUSE_MS: 900,          // beat of silence before the candles go out
};

// ---------- WORLD (owner: WORLD agent) ----------
export const WORLD = {
  PLAYER_SPEED: 72,            // px/sec (4.5 tiles/s)
  HITBOX_W: 10, HITBOX_H: 6,   // player AABB at the feet (px)
  FOOTSTEP_MS: 250,            // gap between footstep SFX (two frames of the 8fps walk cycle)
  INTERACT_RANGE: 26,          // px from feet to target centre
  COMPANION_GAP: 18,           // px of trail between player and companion
  COMPANION_SPEED: 90,         // px/sec max catch-up speed (scaled up when far)
  COMPANION_SCALE: 0.6,        // 32px creature drawn smaller next to the 24px player
  SAVE_POS_MS: 2000,           // throttle for persisting world position
  TREE_FADE_ALPHA: 0.55,       // canopy alpha when an entity is behind it
  RUSTLE_MS: 260,              // tall grass rustle duration
  SNOW_DENSITY: 70,            // flakes on screen
  DUSK_TINT: 0xffc9a0,         // multiply colour for the optional day/night tint
  DUSK_ALPHA: 0.55,
  NIGHT_TINT: 0x8f9bd8,
  NIGHT_ALPHA: 0.6,
  DOOR_COOLDOWN_MS: 600,
  HINT_TIER_STEPS: [1 / 3, 2 / 3], // fraction of balls found where hints get more specific
  CAM_LERP: 1,                 // 1 = camera locked to the player (any easing at 4x zoom shows as sub-pixel shimmer)
};
