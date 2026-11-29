// Particle textures + emitter helpers (Phaser 3.90: scene.add.particles(x, y, key, config)).
import { TEX } from './keys.js';
import { C, makeCanvas, px, registerCanvas, ellipse, bitmap } from './draw.js';
import { GAME_WIDTH, GAME_HEIGHT, DEPTH } from '../config/constants.js';

const SNOW = { speedMin: 30, speedMax: 80, driftMin: -25, driftMax: 10, density: 90 };
const CONFETTI_COLORS = [0xd9534f, 0xf2c14e, 0x4a90d9, 0x4a9a4e, 0xe8749a, 0xffffff, 0x7d5ba6];
const BURST_TIERS = [ // by revealTier 0..3
  { count: 10, speed: 90, tint: [0xffffff, 0xcfd8e8], life: 600 },
  { count: 18, speed: 130, tint: [0xffffff, 0x8fd8ec, 0x4a90d9], life: 750 },
  { count: 30, speed: 170, tint: [0xffd479, 0xf2c14e, 0xffffff], life: 900 },
  { count: 50, speed: 220, tint: [0xff4fd0, 0xffd479, 0x4ff0ff, 0xffffff], life: 1100 },
];

export function generateParticleTextures(scene) {
  let m = makeCanvas(4, 4); // small round-ish flake
  px(m.ctx, C.white, 1, 0, 2, 4); px(m.ctx, C.white, 0, 1, 4, 2); registerCanvas(scene, TEX.snowSmall, m.canvas);
  m = makeCanvas(8, 8); // large pixel flake
  bitmap(m.ctx, ['...##...', '#..##..#', '.#.##.#.', '..####..', '..####..', '.#.##.#.', '#..##..#', '...##...'], { '#': C.white }); registerCanvas(scene, TEX.snowLarge, m.canvas);
  m = makeCanvas(9, 9); // 4-point sparkle
  bitmap(m.ctx, ['....#....', '....#....', '...###...', '..#####..', '#########', '..#####..', '...###...', '....#....', '....#....'], { '#': C.white }); registerCanvas(scene, TEX.sparkle, m.canvas);
  m = makeCanvas(11, 11); // 5-point star
  bitmap(m.ctx, ['.....#.....', '.....#.....', '....###....', '###########', '.#########.', '..#######..', '...#####...', '..###.###..', '..##...##..', '.#.......#.'].slice(0, 10), { '#': C.white }); registerCanvas(scene, TEX.star, m.canvas);
  m = makeCanvas(6, 4); px(m.ctx, C.white, 0, 0, 6, 4); px(m.ctx, 'rgba(0,0,0,0.18)', 0, 3, 6, 1); registerCanvas(scene, TEX.confetti, m.canvas);
  m = makeCanvas(32, 32); // soft radial glow
  const g = m.ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,0.45)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  m.ctx.fillStyle = g; m.ctx.fillRect(0, 0, 32, 32); registerCanvas(scene, TEX.glow, m.canvas);
}

// Falling snow. Returns [smallFlakes, largeFlakes] emitters (screen-space by default).
// opts: {width, height, density (flakes on screen), depth, scrollFactor (0 = fixed to screen), x, y, alpha}
export function createSnowEmitter(scene, opts = {}) {
  const { width = GAME_WIDTH, height = GAME_HEIGHT, density = SNOW.density, depth = DEPTH.WEATHER, scrollFactor = 0, x = 0, y = 0, alpha = 0.9 } = opts;
  const mk = (key, share, scale, speedMul) => {
    const life = ((height + 40) / (((SNOW.speedMin + SNOW.speedMax) / 2) * speedMul)) * 1000;
    const em = scene.add.particles(x, y - 20, key, {
      x: { min: 0, max: width }, lifespan: life, speedY: { min: SNOW.speedMin * speedMul, max: SNOW.speedMax * speedMul },
      speedX: { min: SNOW.driftMin, max: SNOW.driftMax }, scale, alpha: { min: alpha * 0.55, max: alpha },
      frequency: life / Math.max(1, density * share), quantity: 1, advance: life,
    });
    em.setDepth(depth).setScrollFactor(scrollFactor);
    return em;
  };
  return [mk(TEX.snowSmall, 0.7, { min: 0.8, max: 1.4 }, 1), mk(TEX.snowLarge, 0.3, { min: 0.6, max: 1 }, 1.25)];
}

// One-shot sparkle burst; tier 0..3 (config.rarities[*].revealTier). Self-destroys.
export function createSparkleBurst(scene, x, y, tier = 0, depth = DEPTH.OVERLAY) {
  const t = BURST_TIERS[Math.max(0, Math.min(BURST_TIERS.length - 1, tier))];
  const em = scene.add.particles(x, y, TEX.sparkle, {
    emitting: false, lifespan: t.life, speed: { min: t.speed * 0.4, max: t.speed }, angle: { min: 0, max: 360 },
    scale: { start: 1.6, end: 0 }, alpha: { start: 1, end: 0 }, tint: t.tint, rotate: { min: 0, max: 90 }, blendMode: 'ADD', gravityY: 40,
  });
  em.setDepth(depth).explode(t.count);
  if (tier >= 2) { // gold ring of stars for the big reveals
    const st = scene.add.particles(x, y, TEX.star, { emitting: false, lifespan: t.life, speed: { min: t.speed * 0.6, max: t.speed * 1.2 }, angle: { min: 0, max: 360 }, scale: { start: 1.4, end: 0 }, alpha: { start: 1, end: 0 }, tint: t.tint, blendMode: 'ADD' });
    st.setDepth(depth).explode(Math.round(t.count / 3));
    scene.time.delayedCall(t.life + 200, () => st.destroy());
  }
  scene.time.delayedCall(t.life + 200, () => em.destroy());
  return em;
}

// Confetti shower. opts: {x, y, width, quantity (per burst), duration ms (emission time), depth, scrollFactor}
export function createConfetti(scene, opts = {}) {
  const { x = 0, y = -10, width = GAME_WIDTH, quantity = 3, duration = 2500, depth = DEPTH.OVERLAY, scrollFactor = 0 } = opts;
  const em = scene.add.particles(x, y, TEX.confetti, {
    x: { min: 0, max: width }, lifespan: 3200, speedY: { min: 80, max: 200 }, speedX: { min: -60, max: 60 }, gravityY: 90,
    rotate: { min: 0, max: 360 }, scaleX: { min: 0.6, max: 1.6 }, scaleY: { min: 0.8, max: 1.8 }, tint: CONFETTI_COLORS, frequency: 30, quantity,
  });
  em.setDepth(depth).setScrollFactor(scrollFactor);
  scene.time.delayedCall(duration, () => { em.stop(); scene.time.delayedCall(3400, () => em.destroy()); });
  return em;
}

const FIREWORK_TINTS = [[0xff4f6a, 0xffd479], [0x4ff0ff, 0xffffff], [0xb87ae8, 0xff9ad0], [0x7cf562, 0xf6d84a], [0xffd479, 0xffffff]];

// One firework: a sparkle trail rising from (x, yFrom) that bursts at (x, yTo) into a ring of sparkles.
// Works in world space (zoomed camera): `scale` keeps the 9px sparkle small. Self-destroys.
export function createFirework(scene, x, yFrom, yTo, opts = {}) {
  const { depth = DEPTH.ABOVE + 40, scale = 0.35, rise = 700, onBurst } = opts;
  const tint = FIREWORK_TINTS[Math.floor(Math.random() * FIREWORK_TINTS.length)];
  const shell = scene.add.image(x, yFrom, TEX.sparkle).setScale(scale * 0.7).setTint(tint[1]).setBlendMode('ADD').setDepth(depth);
  const trail = scene.add.particles(0, 0, TEX.sparkle, {
    follow: shell, lifespan: 300, frequency: 40, scale: { start: scale * 0.5, end: 0 }, alpha: { start: 0.8, end: 0 }, tint: tint[1], blendMode: 'ADD',
  }).setDepth(depth);
  scene.tweens.add({
    targets: shell, y: yTo, duration: rise, ease: 'Quad.easeOut',
    onComplete: () => {
      shell.destroy(); trail.stop();
      const burst = scene.add.particles(x, yTo, TEX.sparkle, {
        emitting: false, lifespan: 900, speed: { min: 18, max: 46 }, angle: { min: 0, max: 360 }, gravityY: 22,
        scale: { start: scale, end: 0 }, alpha: { start: 1, end: 0 }, tint, blendMode: 'ADD',
      }).setDepth(depth);
      burst.explode(28);
      if (onBurst) onBurst();
      scene.time.delayedCall(1100, () => { burst.destroy(); trail.destroy(); });
    },
  });
}
