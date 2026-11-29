// Music as compact, tunable data. All melodies are original.
//
// GRID: one step = one EIGHTH note; a bar = 8 steps (4/4). `bpm` is quarter-note tempo.
// A channel's `seq` is an array of BAR strings. Token = `Note[:steps]`, e.g. "E5:2 G5 A5:4"
//   Note names: C4, F#5, Bb3. `_` (or `-`) = rest. Default length 1 step.
//   Drum channels (drum:true) use tokens k kick, s snare, h hat, j sleigh bells, `_` rest.
// Channel fields: w wave (p125|p25|p50|tri|sine), v volume, env (sus|pluck), g gate (0..1 of note length).
// A track is a list of `parts`, played in order and looping. A part loops each channel on its own
// length (a 4-bar bass under a 16-bar lead is fine). `once:true` parts are skipped after the first pass.

import { midi, midiName } from './synth.js';

export const MUSIC = {
  title: 'title',
  village: 'village',
  forest: 'forest',
  lake: 'lake',
  interior: 'interior',
  tradingpost: 'tradingpost',
  redeem: 'redeem',
  party: 'party',
};

// Chord table: bass root + fifth, and four arpeggio tones (low to high).
const CHORD = {
  C: { b: ['C3', 'G3'], a: ['C4', 'E4', 'G4', 'C5'] },
  Am: { b: ['A2', 'E3'], a: ['A3', 'C4', 'E4', 'A4'] },
  F: { b: ['F2', 'C3'], a: ['F3', 'A3', 'C4', 'F4'] },
  G: { b: ['G2', 'D3'], a: ['G3', 'B3', 'D4', 'G4'] },
  Em: { b: ['E3', 'B3'], a: ['E4', 'G4', 'B4', 'E5'] },
  Dm: { b: ['D3', 'A3'], a: ['D4', 'F4', 'A4', 'D5'] },
  D: { b: ['D3', 'A3'], a: ['D4', 'F#4', 'A4', 'D5'] },
};

// Bass patterns (each sums to 8 steps).
const BASS = {
  walk: ([r, f]) => `${r}:3 _ ${f}:2 ${r}:2`,
  long: ([r, f]) => `${r}:4 ${f}:4`,
  pulse: ([r, f]) => `${r}:1 _ ${r}:1 _ ${f}:1 _ ${r}:1 _`,
  root: ([r]) => `${r}:8`,
};
// Arpeggio patterns: indexes into the chord's 4 arp tones.
const ARP = {
  a8: (n) => [0, 1, 2, 1, 3, 2, 1, 2].map((i) => n[i]).join(' '),
  a8b: (n) => [0, 2, 1, 2, 3, 2, 1, 2].map((i) => n[i]).join(' '),
  a4: (n) => [0, 2, 1, 3].map((i) => `${n[i]}:2`).join(' '),
};

const bass = (chords, style = 'walk') => chords.map((c) => BASS[style](CHORD[c].b));
const arp = (chords, style = 'a8') => chords.map((c) => ARP[style](CHORD[c].a));
const rot = (a, n) => a.slice(n).concat(a.slice(0, n)); // rotate bars: cheap variation
const tr = (bars, semis) => bars.map((b) => b.replace(/\b([A-G][#b]?-?\d)\b/g, (m) => midiName(midi(m) + semis)));
const rep = (bar, n) => Array(n).fill(bar);

// ---------------- title: 84 bpm, bells on the beat ----------------
const TITLE_CH = ['C', 'F', 'Am', 'G', 'C', 'F', 'G', 'C'];
const TITLE_LEAD = [
  'G4:2 C5:2 E5:2 G5:2', 'F5:4 E5:2 C5:2', 'A4:2 C5:2 E5:2 D5:2', 'B4:4 D5:2 G4:2',
  'E5:2 G5:2 C6:2 G5:2', 'A5:3 G5:1 F5:2 C5:2', 'D5:2 F5:2 B4:2 D5:2', 'C5:6 _:2',
];
const title = {
  bpm: 84,
  parts: [{
    ch: {
      lead: { w: 'p50', v: 0.26, seq: TITLE_LEAD },
      arp: { w: 'p25', v: 0.1, env: 'pluck', seq: arp(TITLE_CH, 'a8b') },
      bass: { w: 'tri', v: 0.38, seq: bass(TITLE_CH, 'long') },
      bells: { drum: true, v: 0.8, seq: rep('j _ j _ j _ j j', 8) },
      kick: { drum: true, v: 0.5, seq: rep('k _ _ _ k _ _ _', 8) },
    },
  }],
};

// ---------------- village: 100 bpm, 16-bar tune, 3 parts (~2 min before exact repeat) ----------------
const V_CH = ['C', 'Am', 'F', 'G', 'C', 'Em', 'F', 'G', 'Am', 'F', 'C', 'G', 'Am', 'F', 'G', 'C'];
const V_LEAD = [
  'E5:2 G5 E5 D5:2 C5:2', 'C5:2 E5 C5 A4:4', 'A4:2 C5 A4 F4:2 A4:2', 'G4:3 B4 D5:4',
  'E5:2 G5 E5 C6:2 B5:2', 'G5:2 E5:2 B4:2 E5:2', 'A5:2 G5 F5 E5:2 C5:2', 'D5:4 G4:2 _:2',
  'A4 C5 E5:2 A5:2 E5:2', 'F5:2 A5:2 C6:2 A5:2', 'G5:2 E5:2 C5:2 E5:2', 'D5:2 G5:2 B5:2 G5:2',
  'C6:2 B5 A5 G5:2 E5:2', 'F5:2 E5 D5 C5:2 A4:2', 'B4:2 D5:2 G5:2 F5:2', 'E5:6 _:2',
];
const V_ALT_CH = ['C', 'Am', 'F', 'G', 'C', 'Em', 'F', 'G'];
const V_ALT = [
  'G4:2 C5:2 E5:4', 'E5:2 C5:2 A4:4', 'F5:2 A4:2 C5:4', 'D5:2 B4:2 G4:4',
  'E5 D5 C5:2 G4:2 E4:2', 'G4:2 B4:2 E5:4', 'A4:2 C5:2 F5:2 E5:2', 'D5:6 _:2',
];
const village = {
  bpm: 100,
  parts: [
    { // A: the tune, plain and gentle
      ch: {
        lead: { w: 'p50', v: 0.26, seq: V_LEAD },
        arp: { w: 'p25', v: 0.1, env: 'pluck', seq: arp(V_CH) },
        bass: { w: 'tri', v: 0.38, seq: bass(V_CH) },
      },
    },
    { // B: same tune, bells + sparkly octave doubling, arp pattern changes, melody enters a bar late for feel
      ch: {
        lead: { w: 'p50', v: 0.24, seq: V_LEAD },
        sparkle: { w: 'p125', v: 0.06, env: 'pluck', seq: tr(V_LEAD, 12) },
        arp: { w: 'p25', v: 0.09, env: 'pluck', seq: arp(V_CH, 'a8b') },
        bass: { w: 'tri', v: 0.38, seq: bass(V_CH, 'pulse') },
        bells: { drum: true, v: 0.55, seq: rep('j _ _ _ j _ _ _', 16) },
      },
    },
    { // C: breather, a different melody, slower arps, no bass pulse
      ch: {
        lead: { w: 'tri', v: 0.4, seq: V_ALT },
        arp: { w: 'p25', v: 0.08, env: 'pluck', seq: arp(V_ALT_CH, 'a4') },
        bass: { w: 'tri', v: 0.3, seq: bass(V_ALT_CH, 'long') },
      },
    },
  ],
};

// ---------------- forest: 76 bpm, G major, sparse and woody ----------------
const F_CH = ['G', 'Em', 'C', 'D', 'G', 'Em', 'C', 'D'];
const F_LEAD = [
  'B4:3 D5 G5:4', 'E5:2 D5:2 B4:4', 'C5:3 E5 G5:2 E5:2', 'F#5:4 A5:2 _:2',
  'G5:2 D5:2 B4:2 D5:2', 'B4:2 E5:2 G5:4', 'E5:2 G5:2 C6:2 B5:2', 'A5:2 F#5:2 D5:4',
];
const forest = {
  bpm: 76,
  parts: [
    {
      ch: {
        lead: { w: 'p25', v: 0.2, env: 'pluck', seq: F_LEAD },
        arp: { w: 'tri', v: 0.22, env: 'pluck', seq: arp(F_CH, 'a4') },
        bass: { w: 'tri', v: 0.34, seq: bass(F_CH, 'long') },
        kick: { drum: true, v: 0.25, seq: rep('k _ _ _ _ _ _ _', 8) },
      },
    },
    { // second pass: melody halves swapped, soft bells instead of kick
      ch: {
        lead: { w: 'p125', v: 0.16, env: 'pluck', seq: rot(F_LEAD, 4) },
        arp: { w: 'tri', v: 0.22, env: 'pluck', seq: arp(F_CH, 'a8') },
        bass: { w: 'tri', v: 0.34, seq: bass(F_CH, 'walk') },
        bells: { drum: true, v: 0.35, seq: rep('_ _ j _ _ _ _ _', 8) },
      },
    },
  ],
};

// ---------------- lake: 68 bpm, calm, bell-like ----------------
const L_CH = ['C', 'Em', 'Am', 'F', 'Dm', 'G', 'C', 'G'];
const L_LEAD = [
  'E5:4 G5:4', 'B5:4 G5:4', 'A5:4 E5:4', 'C6:2 A5:2 F5:4',
  'D5:4 F5:2 A5:2', 'G5:4 B5:2 D6:2', 'C6:4 G5:4', 'E5:2 D5:2 B4:4',
];
const lake = {
  bpm: 68,
  parts: [{
    ch: {
      lead: { w: 'p50', v: 0.16, env: 'pluck', seq: L_LEAD },
      arp: { w: 'p125', v: 0.09, env: 'pluck', seq: arp(L_CH, 'a8') },
      bass: { w: 'tri', v: 0.3, seq: bass(L_CH, 'root') },
    },
  }],
};

// ---------------- interior: 88 bpm, soft ----------------
const I_CH = ['F', 'C', 'Dm', 'C', 'F', 'Am', 'G', 'C'];
const I_LEAD = [
  'A4:4 C5:4', 'E5:4 G4:4', 'F5:2 D5:2 A4:4', 'G4:2 E4:2 C5:4',
  'C5:2 F5:2 A5:4', 'E5:4 C5:4', 'D5:2 B4:2 G4:4', 'C5:6 _:2',
];
const interior = {
  bpm: 88,
  parts: [{
    ch: {
      lead: { w: 'tri', v: 0.36, seq: I_LEAD },
      arp: { w: 'p25', v: 0.07, env: 'pluck', seq: arp(I_CH, 'a4') },
      bass: { w: 'tri', v: 0.26, seq: bass(I_CH, 'root') },
    },
  }],
};

// ---------------- tradingpost: 116 bpm, bouncy ----------------
const T_CH = ['C', 'G', 'Am', 'F', 'C', 'G', 'F', 'G'];
const T_LEAD = [
  'E5 G5 E5 G5 C6:2 G5:2', 'D5 G5 D5 G5 B5:2 G5:2', 'C5 E5 A5:2 G5:2 E5:2', 'A5:2 F5:2 C5:2 F5:2',
  'G5 E5 G5 E5 C6:2 E6:2', 'D6:2 B5:2 G5:2 B5:2', 'A5:2 C6:2 F6:2 C6:2', 'B5:2 D6:2 G5:4',
];
const DRUM_T = 'k h s h k h s h';
const tradingpost = {
  bpm: 116,
  parts: [
    {
      ch: {
        lead: { w: 'p50', v: 0.24, env: 'pluck', seq: T_LEAD },
        arp: { w: 'p25', v: 0.09, env: 'pluck', seq: arp(T_CH, 'a8b') },
        bass: { w: 'tri', v: 0.4, seq: bass(T_CH, 'pulse') },
        drums: { drum: true, v: 0.6, seq: rep(DRUM_T, 8) },
        bells: { drum: true, v: 0.5, seq: rep('j _ _ _ j _ _ _', 8) },
      },
    },
    {
      ch: {
        lead: { w: 'p25', v: 0.22, env: 'pluck', seq: rot(T_LEAD, 4) },
        sparkle: { w: 'p125', v: 0.06, env: 'pluck', seq: tr(rot(T_LEAD, 4), 12) },
        arp: { w: 'p25', v: 0.09, env: 'pluck', seq: arp(T_CH, 'a8') },
        bass: { w: 'tri', v: 0.4, seq: bass(T_CH, 'walk') },
        drums: { drum: true, v: 0.6, seq: rep(DRUM_T, 8) },
        bells: { drum: true, v: 0.5, seq: rep('j _ j _ j _ j _', 8) },
      },
    },
  ],
};

// ---------------- redeem: fanfare once, then a warm 8-bar loop ----------------
const R_FAN_CH = ['C', 'F', 'G', 'C'];
const R_FAN = ['C5 C5 C5 E5 G5:4', 'A5 A5 A5 C6 F6:4', 'G5 B5 D6 G6 D6:4', 'C6:2 G5 E5 C6:4'];
const R_CH = ['C', 'Am', 'F', 'G', 'C', 'F', 'G', 'C'];
const R_LEAD = [
  'G5:2 E5:2 C5:2 E5:2', 'A5:2 E5:2 C5:2 E5:2', 'F5:2 A5:2 C6:2 A5:2', 'G5:2 D5:2 B4:2 D5:2',
  'E5:2 G5:2 C6:4', 'A5:2 C6:2 A5:4', 'B5:2 D6:2 G5:2 F5:2', 'E5:6 C5:2',
];
const redeem = {
  bpm: 112,
  parts: [
    {
      once: true,
      ch: {
        lead: { w: 'p25', v: 0.26, seq: R_FAN },
        octave: { w: 'p50', v: 0.1, seq: tr(R_FAN, -12) },
        arp: { w: 'p25', v: 0.09, env: 'pluck', seq: arp(R_FAN_CH, 'a8') },
        bass: { w: 'tri', v: 0.42, seq: bass(R_FAN_CH, 'pulse') },
        drums: { drum: true, v: 0.7, seq: ['s s s s k _ k _', 'k _ s _ k _ s s', 's s s s s s k k', 'k _ _ _ j j j j'] },
      },
    },
    {
      ch: {
        lead: { w: 'p50', v: 0.24, env: 'pluck', seq: R_LEAD },
        sparkle: { w: 'p125', v: 0.06, env: 'pluck', seq: tr(R_LEAD, 12) },
        arp: { w: 'p25', v: 0.09, env: 'pluck', seq: arp(R_CH, 'a8b') },
        bass: { w: 'tri', v: 0.38, seq: bass(R_CH, 'walk') },
        bells: { drum: true, v: 0.5, seq: rep('j _ j _ j _ j _', 8) },
        kick: { drum: true, v: 0.4, seq: rep('k _ _ _ k _ _ _', 8) },
      },
    },
  ],
};

// ---------------- party: the village tune sped up with a dance beat (post-trade epilogue) ----------------
// 128 bpm: Wanderer/Companion party bounce uses the same tempo (PARTY_BPM in constants.js).
const party = {
  bpm: 128,
  parts: [
    {
      ch: {
        lead: { w: 'p50', v: 0.22, seq: V_LEAD },
        sparkle: { w: 'p125', v: 0.05, env: 'pluck', seq: tr(V_LEAD, 12) },
        arp: { w: 'p25', v: 0.09, env: 'pluck', seq: arp(V_CH, 'a8b') },
        bass: { w: 'tri', v: 0.4, seq: bass(V_CH, 'pulse') },
        kick: { drum: true, v: 0.55, seq: rep('k _ h _ k _ h _', 16) },
        snare: { drum: true, v: 0.4, seq: rep('_ _ s _ _ _ s h', 16) },
        bells: { drum: true, v: 0.35, seq: rep('j _ _ _ _ _ j _', 16) },
      },
    },
    {
      ch: {
        lead: { w: 'p25', v: 0.22, seq: V_ALT },
        arp: { w: 'p25', v: 0.1, env: 'pluck', seq: arp(V_ALT_CH, 'a8') },
        bass: { w: 'tri', v: 0.4, seq: bass(V_ALT_CH, 'pulse') },
        kick: { drum: true, v: 0.55, seq: rep('k _ h _ k _ h _', 8) },
        snare: { drum: true, v: 0.4, seq: rep('_ _ s _ _ _ s s', 8) },
      },
    },
  ],
};

export const TRACKS = { title, village, forest, lake, interior, tradingpost, redeem, party };

// ---------- Parsing / compiling (used by the sequencer) ----------
/** Parse bar strings into {len, events:Array(len)} where events[step] = {note|drum, len}. */
export function compileChannel(ch) {
  const events = [];
  let step = 0;
  for (const bar of ch.seq) {
    for (const tok of bar.trim().split(/\s+/)) {
      const [name, lenStr] = tok.split(':');
      const len = lenStr ? Number(lenStr) : 1;
      if (!(len > 0)) throw new Error(`bad token "${tok}" in "${bar}"`);
      if (name !== '_' && name !== '-') {
        if (ch.drum) {
          if (!'kshj'.includes(name)) throw new Error(`bad drum "${tok}"`);
          events[step] = { drum: name, len };
        } else {
          midi(name); // validates
          events[step] = { note: name, len };
        }
      }
      step += len;
    }
  }
  return { ...ch, len: step, events, barCount: ch.seq.length };
}

export function compileTrack(track) {
  return {
    bpm: track.bpm,
    parts: track.parts.map((p) => {
      const ch = Object.entries(p.ch).map(([name, c]) => ({ name, ...compileChannel(c) }));
      return { once: !!p.once, ch, len: Math.max(...ch.map((c) => c.len)) };
    }),
  };
}
