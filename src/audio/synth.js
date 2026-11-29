// Low-level Web Audio helpers + SFX recipes. No audio files: everything is oscillators and noise.
// All functions take a "graph" made by makeGraph(ctx) so they also work on an OfflineAudioContext (tests).

const NOTE_INDEX = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const SHARP_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

/** 'C#4' -> MIDI number (C4 = 60). */
export function midi(name) {
  const m = /^([A-G])(#|b)?(-?\d)$/.exec(name);
  if (!m) throw new Error(`bad note name "${name}"`);
  return NOTE_INDEX[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + (Number(m[3]) + 1) * 12;
}
export const midiName = (n) => `${SHARP_NAMES[((n % 12) + 12) % 12]}${Math.floor(n / 12) - 1}`;
export const hz = (name) => 440 * 2 ** ((midi(name) - 69) / 12);

const HARMONICS = 40; // enough for a crisp pulse, few enough to not alias badly
const DUTY = { p125: 0.125, p25: 0.25 }; // p50 is the built-in square

/** Output chain: sources -> music/sfx bus -> master (mute) -> compressor -> destination. */
export function makeGraph(ctx, { musicLevel = 0.12, sfxLevel = 0.8 } = {}) {
  const master = ctx.createGain();
  const comp = ctx.createDynamicsCompressor(); // glue + safety against clipping
  comp.threshold.value = -14;
  comp.knee.value = 12;
  comp.ratio.value = 6;
  comp.attack.value = 0.003;
  comp.release.value = 0.2;
  master.connect(comp).connect(ctx.destination);

  const music = ctx.createGain();
  music.gain.value = musicLevel;
  // Tiny feedback echo on music only: cozy room feel.
  const echo = ctx.createDelay(1);
  echo.delayTime.value = 0.22;
  const fb = ctx.createGain();
  fb.gain.value = 0.28;
  const wet = ctx.createGain();
  wet.gain.value = 0.22;
  music.connect(master);
  music.connect(echo);
  echo.connect(fb).connect(echo);
  echo.connect(wet).connect(master);

  const sfx = ctx.createGain();
  sfx.gain.value = sfxLevel;
  sfx.connect(master);

  // 1 second of white noise, reused by every noise voice.
  const len = ctx.sampleRate;
  const noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;

  // Pulse waves: Fourier series of a pulse with the given duty cycle.
  const waves = {};
  for (const [k, duty] of Object.entries(DUTY)) {
    const real = new Float32Array(HARMONICS);
    const imag = new Float32Array(HARMONICS);
    for (let n = 1; n < HARMONICS; n++) real[n] = (2 / (n * Math.PI)) * Math.sin(n * Math.PI * duty);
    waves[k] = ctx.createPeriodicWave(real, imag);
  }
  return { ctx, master, music, sfx, noiseBuf, waves };
}

function setWave(g, osc, w) {
  if (g.waves[w]) osc.setPeriodicWave(g.waves[w]);
  else osc.type = { tri: 'triangle', sq: 'square', p50: 'square', sine: 'sine', saw: 'sawtooth' }[w] || w;
}

/**
 * One oscillator note.
 * o: f (Hz), f2 (optional slide target), t (start), d (duration), w (wave), v (peak), a (attack s),
 *    env: 'sus' (hold then release) | 'pluck' (decay through the note) | 'exp' (instant decay, for sfx)
 */
export function tone(g, dest, o) {
  const { ctx } = g;
  const { f, f2, t, w = 'p50', v = 0.3, env = 'sus', rel = 0.05, detune = 0 } = o;
  const a = o.a ?? 0.006;
  const d = Math.max(o.d, a + 0.02);
  const osc = ctx.createOscillator();
  setWave(g, osc, w);
  osc.frequency.setValueAtTime(f, t);
  if (f2) osc.frequency.exponentialRampToValueAtTime(f2, t + d);
  if (detune) osc.detune.value = detune;
  const gn = ctx.createGain();
  const p = gn.gain;
  p.setValueAtTime(0.0001, t);
  p.linearRampToValueAtTime(v, t + a);
  let end;
  if (env === 'pluck') {
    p.exponentialRampToValueAtTime(Math.max(v * 0.04, 0.0002), t + d);
    end = t + d + 0.02;
  } else if (env === 'exp') {
    p.exponentialRampToValueAtTime(0.0001, t + d);
    end = t + d + 0.02;
  } else {
    const sustainAt = t + a + 0.05;
    if (d > a + 0.06) p.linearRampToValueAtTime(v * 0.75, sustainAt);
    p.setValueAtTime(d > a + 0.06 ? v * 0.75 : v, Math.max(t + d, sustainAt));
    p.linearRampToValueAtTime(0.0001, Math.max(t + d, sustainAt) + rel);
    end = Math.max(t + d, sustainAt) + rel + 0.02;
  }
  osc.connect(gn).connect(dest);
  osc.start(t);
  osc.stop(end);
}

/** Filtered noise burst. o: t, d, v, hp/lp/bp (Hz), q */
export function noise(g, dest, o) {
  const { ctx } = g;
  const { t, d, v = 0.2, hp, lp, bp, q = 1 } = o;
  const src = ctx.createBufferSource();
  src.buffer = g.noiseBuf;
  let node = src;
  const chain = (type, freq, qq) => {
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = qq;
    node.connect(f);
    node = f;
  };
  if (hp) chain('highpass', hp, 0.7);
  if (lp) chain('lowpass', lp, 0.7);
  if (bp) chain('bandpass', bp, q);
  const gn = ctx.createGain();
  gn.gain.setValueAtTime(v, t);
  gn.gain.exponentialRampToValueAtTime(0.0001, t + d);
  node.connect(gn).connect(dest);
  src.start(t, Math.random() * 0.5);
  src.stop(t + d + 0.02);
}

// ---------- Drum hits for the sequencer: k kick, s snare, h hat, j sleigh jingle ----------
export function drum(g, dest, kind, t, v = 1) {
  if (kind === 'k') {
    tone(g, dest, { f: 150, f2: 45, t, d: 0.14, w: 'sine', v: 0.55 * v, env: 'exp' });
  } else if (kind === 's') {
    noise(g, dest, { t, d: 0.11, v: 0.28 * v, hp: 1500 });
    tone(g, dest, { f: 220, f2: 150, t, d: 0.07, w: 'tri', v: 0.18 * v, env: 'exp' });
  } else if (kind === 'h') {
    noise(g, dest, { t, d: 0.035, v: 0.12 * v, hp: 7000 });
  } else if (kind === 'j') {
    // Sleigh bell: bright noise + two inharmonic high partials, a quick double-shake.
    for (const off of [0, 0.035]) {
      noise(g, dest, { t: t + off, d: 0.09, v: 0.1 * v, bp: 6500, q: 2.5 });
      tone(g, dest, { f: 3136, t: t + off, d: 0.1, w: 'sine', v: 0.05 * v, env: 'exp' });
      tone(g, dest, { f: 4699, t: t + off, d: 0.08, w: 'sine', v: 0.035 * v, env: 'exp' });
    }
  }
}

// ---------- SFX ----------
export const SFX = {
  step: 'step',
  stepGrass: 'stepGrass',
  interact: 'interact',
  blip: 'blip',
  ballShake: 'ballShake',
  ballOpen: 'ballOpen',
  cardCommon: 'cardCommon',
  cardRare: 'cardRare',
  cardUltra: 'cardUltra',
  cardSecret: 'cardSecret',
  cardFlip: 'cardFlip',
  uiMove: 'uiMove',
  uiClick: 'uiClick',
  confirm: 'confirm',
  error: 'error',
  undo: 'undo',
  chirp: 'chirp',
  door: 'door',
  muteOn: 'muteOn',
  muteOff: 'muteOff',
  confetti: 'confetti',
  firework: 'firework',
  blowOut: 'blowOut',
};

/** Rarity string from config.json ('Common', 'Rare', 'Ultra Rare', 'Secret Rare') -> reveal sfx name. */
export function sfxForRarity(rarity) {
  const r = String(rarity || '').toLowerCase();
  if (r.includes('secret')) return SFX.cardSecret;
  if (r.includes('ultra')) return SFX.cardUltra;
  if (r.includes('rare')) return SFX.cardRare;
  return SFX.cardCommon;
}

const rv = (spread = 0.08) => 1 + (Math.random() * 2 - 1) * spread; // random pitch variation
const PENTA = ['C6', 'D6', 'E6', 'G6', 'A6', 'C7', 'D7', 'E7', 'G7', 'A7', 'C8'];

// Each recipe: (g, t) with g.sfx as destination.
export const SFX_FN = {
  step(g, t) {
    noise(g, g.sfx, { t, d: 0.05, v: 0.2, bp: 380 * rv(0.2), q: 0.8 });
    tone(g, g.sfx, { f: 120 * rv(0.12), f2: 70, t, d: 0.05, w: 'sine', v: 0.14, env: 'exp' });
  },
  stepGrass(g, t) {
    noise(g, g.sfx, { t, d: 0.07, v: 0.12, hp: 2200 * rv(0.15), lp: 6500 });
    tone(g, g.sfx, { f: 95 * rv(0.12), f2: 65, t, d: 0.04, w: 'sine', v: 0.04, env: 'exp' });
  },
  interact(g, t) {
    tone(g, g.sfx, { f: hz('G5'), t, d: 0.07, w: 'p25', v: 0.22, env: 'pluck' });
    tone(g, g.sfx, { f: hz('C6'), t: t + 0.06, d: 0.12, w: 'p25', v: 0.22, env: 'pluck' });
  },
  blip(g, t) {
    tone(g, g.sfx, { f: (480 + Math.random() * 160), t, d: 0.03, w: 'p50', v: 0.06, env: 'exp', a: 0.002 });
  },
  ballShake(g, t) {
    noise(g, g.sfx, { t, d: 0.08, v: 0.18, bp: 320, q: 1.5 });
    tone(g, g.sfx, { f: 150 * rv(0.05), f2: 85, t, d: 0.1, w: 'sq', v: 0.12, env: 'exp' });
  },
  ballOpen(g, t) {
    const notes = PENTA.slice(0, 8);
    notes.forEach((n, i) => {
      const tt = t + i * 0.055;
      tone(g, g.sfx, { f: hz(n), t: tt, d: 0.22, w: 'sine', v: 0.2, env: 'exp' });
      tone(g, g.sfx, { f: hz(n) * 2, t: tt, d: 0.12, w: 'p125', v: 0.05, env: 'exp' });
    });
    noise(g, g.sfx, { t, d: 0.5, v: 0.05, hp: 7000 });
    const tt = t + notes.length * 0.055;
    for (const n of ['C6', 'E6', 'G6', 'C7']) tone(g, g.sfx, { f: hz(n), t: tt, d: 0.5, w: 'tri', v: 0.12, env: 'exp' });
  },
  cardCommon(g, t) {
    tone(g, g.sfx, { f: hz('E6'), t, d: 0.25, w: 'sine', v: 0.22, env: 'exp' });
    tone(g, g.sfx, { f: hz('A6'), t: t + 0.09, d: 0.35, w: 'sine', v: 0.2, env: 'exp' });
  },
  cardRare(g, t) {
    ['C6', 'E6', 'G6', 'C7'].forEach((n, i) => {
      tone(g, g.sfx, { f: hz(n), t: t + i * 0.07, d: 0.4, w: 'sine', v: 0.2, env: 'exp' });
      tone(g, g.sfx, { f: hz(n) * 2, t: t + i * 0.07, d: 0.2, w: 'p125', v: 0.05, env: 'exp' });
    });
  },
  cardUltra(g, t) {
    const arp = ['C6', 'E6', 'G6', 'B6', 'C7', 'E7', 'G7', 'C8'];
    arp.forEach((n, i) => {
      const tt = t + i * 0.06;
      tone(g, g.sfx, { f: hz(n), t: tt, d: 0.5, w: 'sine', v: 0.17, env: 'exp' });
      tone(g, g.sfx, { f: hz(n), t: tt + 0.14, d: 0.4, w: 'tri', v: 0.07, env: 'exp' }); // shimmer echo
      noise(g, g.sfx, { t: tt, d: 0.06, v: 0.04, hp: 9000 });
    });
    for (const n of ['C6', 'G6', 'E7']) tone(g, g.sfx, { f: hz(n), t: t + 0.55, d: 0.9, w: 'sine', v: 0.1, env: 'exp' });
  },
  cardSecret(g, t) {
    // Rising pulse fanfare, a held chord with shimmer, and a sparkle tail.
    const run = ['C5', 'E5', 'G5', 'C6', 'E6', 'G6'];
    run.forEach((n, i) => {
      const tt = t + i * 0.09;
      tone(g, g.sfx, { f: hz(n), t: tt, d: 0.16, w: 'p25', v: 0.16 + i * 0.012, env: 'pluck' });
      tone(g, g.sfx, { f: hz(n) / 2, t: tt, d: 0.16, w: 'tri', v: 0.14, env: 'pluck' });
    });
    const tc = t + run.length * 0.09 + 0.05;
    drum(g, g.sfx, 'k', tc, 0.9);
    for (const n of ['C6', 'E6', 'G6', 'C7']) {
      tone(g, g.sfx, { f: hz(n), t: tc, d: 1.3, w: 'p50', v: 0.05, rel: 0.5 });
      tone(g, g.sfx, { f: hz(n) * 1.004, t: tc, d: 1.3, w: 'sine', v: 0.05, rel: 0.5 });
    }
    tone(g, g.sfx, { f: hz('C4'), t: tc, d: 1.3, w: 'tri', v: 0.14, rel: 0.5 });
    noise(g, g.sfx, { t: tc, d: 0.9, v: 0.06, hp: 6000 });
    for (let i = 0; i < 8; i++) {
      tone(g, g.sfx, { f: hz(PENTA[3 + (i % 7)]), t: tc + 0.2 + i * 0.1, d: 0.3, w: 'sine', v: 0.08, env: 'exp' });
    }
  },
  cardFlip(g, t) {
    noise(g, g.sfx, { t, d: 0.06, v: 0.2, hp: 3000 });
    tone(g, g.sfx, { f: 380, f2: 880, t, d: 0.07, w: 'tri', v: 0.1, env: 'exp' });
  },
  uiMove(g, t) {
    tone(g, g.sfx, { f: 880, t, d: 0.04, w: 'p50', v: 0.2, env: 'exp', a: 0.002 });
  },
  uiClick(g, t) {
    tone(g, g.sfx, { f: 660, f2: 990, t, d: 0.06, w: 'p25', v: 0.3, env: 'exp', a: 0.002 });
  },
  confirm(g, t) {
    ['C5', 'E5', 'G5'].forEach((n, i) => tone(g, g.sfx, { f: hz(n), t: t + i * 0.06, d: 0.12, w: 'p50', v: 0.16, env: 'pluck' }));
  },
  error(g, t) {
    for (let i = 0; i < 2; i++) tone(g, g.sfx, { f: 190, f2: 150, t: t + i * 0.12, d: 0.1, w: 'sq', v: 0.14, env: 'exp' });
  },
  undo(g, t) {
    tone(g, g.sfx, { f: 720, f2: 330, t, d: 0.14, w: 'p25', v: 0.18, env: 'exp' });
  },
  chirp(g, t) {
    tone(g, g.sfx, { f: 1400 * rv(0.05), f2: 2300, t, d: 0.06, w: 'p25', v: 0.14, env: 'exp' });
    tone(g, g.sfx, { f: 1900 * rv(0.05), f2: 2700, t: t + 0.08, d: 0.07, w: 'p25', v: 0.14, env: 'exp' });
  },
  door(g, t) {
    noise(g, g.sfx, { t, d: 0.2, v: 0.14, lp: 700 });
    tone(g, g.sfx, { f: 150, f2: 80, t, d: 0.16, w: 'tri', v: 0.2, env: 'exp' });
    tone(g, g.sfx, { f: 110, f2: 70, t: t + 0.16, d: 0.1, w: 'sine', v: 0.18, env: 'exp' });
  },
  muteOn(g, t) {
    tone(g, g.sfx, { f: hz('G5'), t, d: 0.07, w: 'p50', v: 0.14, env: 'exp' });
    tone(g, g.sfx, { f: hz('C5'), t: t + 0.06, d: 0.1, w: 'p50', v: 0.14, env: 'exp' });
  },
  muteOff(g, t) {
    tone(g, g.sfx, { f: hz('C5'), t, d: 0.07, w: 'p50', v: 0.14, env: 'exp' });
    tone(g, g.sfx, { f: hz('G5'), t: t + 0.06, d: 0.12, w: 'p50', v: 0.14, env: 'exp' });
  },
  confetti(g, t) {
    noise(g, g.sfx, { t, d: 0.16, v: 0.22, bp: 3000, q: 0.7 });
    noise(g, g.sfx, { t: t + 0.03, d: 0.25, v: 0.1, hp: 6000 });
    tone(g, g.sfx, { f: 1600, f2: 500, t, d: 0.1, w: 'p125', v: 0.1, env: 'exp' });
  },
  // Soft pop + crackle (party epilogue fireworks; kept quiet because they repeat).
  firework(g, t) {
    noise(g, g.sfx, { t, d: 0.12, v: 0.12 * rv(0.2), bp: 600, q: 0.6 });
    for (let i = 0; i < 4; i++) noise(g, g.sfx, { t: t + 0.08 + i * 0.05 * rv(0.4), d: 0.04, v: 0.05, hp: 5000 });
  },
  // Breathy whoosh as the candles go out.
  blowOut(g, t) {
    noise(g, g.sfx, { t, d: 0.45, v: 0.2, bp: 900, q: 0.5 });
    noise(g, g.sfx, { t: t + 0.05, d: 0.35, v: 0.08, hp: 3000 });
  },
};
