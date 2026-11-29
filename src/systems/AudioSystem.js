// AUDIO: pure Web Audio chiptune system. No audio files. See ARCHITECTURE.md "Audio notes".
import { bus, EVT } from './EventBus.js';
import { SaveSystem } from './SaveSystem.js';
import { makeGraph, tone, drum, hz, SFX, SFX_FN, sfxForRarity } from '../audio/synth.js';
import { MUSIC, TRACKS, compileTrack } from '../audio/musicData.js';

export { MUSIC, SFX, sfxForRarity };

const LOOKAHEAD_S = 0.25;      // how far ahead notes are scheduled
const TICK_MS = 50;            // scheduler wake interval
const FADE_IN_S = 0.8;
const FADE_OUT_S = 0.6;
const MUTE_RAMP_TC = 0.04;     // setTargetAtTime time constant for mute
const MUTE_KEY_GRACE_MS = 120; // wait for a scene's own M handling before toggling globally
const SFX_MIN_GAP_S = 0.025;   // same-name sfx rate limit
const NOTE_GATE = 0.9;
const compiled = {};

/** One playing track: owns a bus gain (for fades) and its own step clock. */
class MusicRun {
  constructor(g, name) {
    this.g = g;
    this.name = name;
    this.def = compiled[name] || (compiled[name] = compileTrack(TRACKS[name]));
    this.stepDur = 60 / this.def.bpm / 2; // one step = an eighth note
    this.bus = g.ctx.createGain();
    this.bus.gain.value = 0.0001;
    this.bus.connect(g.music);
    this.partIdx = 0;
    this.step = 0;
    this.nextTime = g.ctx.currentTime + 0.06;
    this.firstLoop = this.def.parts.findIndex((p) => !p.once);
    this.dead = false;
  }

  /** Schedule every step that starts before `until` (audio-clock seconds). */
  pump(until) {
    const { ctx } = this.g;
    while (!this.dead && this.nextTime < until) {
      // Tab was throttled and we fell behind: resync instead of firing a burst of old notes.
      if (this.nextTime < ctx.currentTime - 0.1) this.nextTime = ctx.currentTime + 0.03;
      const part = this.def.parts[this.partIdx];
      for (const c of part.ch) {
        const ev = c.events[this.step % c.len];
        if (ev) this.play(c, ev, this.nextTime);
      }
      this.nextTime += this.stepDur;
      if (++this.step >= part.len) {
        this.step = 0;
        let next = this.partIdx + 1;
        if (next >= this.def.parts.length) next = this.firstLoop;
        this.partIdx = next;
      }
    }
  }

  play(c, ev, t) {
    if (c.drum) { drum(this.g, this.bus, ev.drum, t, c.v ?? 1); return; }
    const d = ev.len * this.stepDur * (c.g ?? NOTE_GATE);
    tone(this.g, this.bus, { f: hz(ev.note), t, d, w: c.w, v: c.v, env: c.env || 'sus' });
  }

  fadeIn(s = FADE_IN_S) {
    const t = this.g.ctx.currentTime;
    this.bus.gain.setValueAtTime(0.0001, t);
    this.bus.gain.linearRampToValueAtTime(1, t + s);
  }

  fadeOutAndKill(s = FADE_OUT_S) {
    this.dead = true;
    const t = this.g.ctx.currentTime;
    this.bus.gain.cancelScheduledValues(t);
    this.bus.gain.setValueAtTime(this.bus.gain.value, t);
    this.bus.gain.linearRampToValueAtTime(0.0001, t + s);
    setTimeout(() => { try { this.bus.disconnect(); } catch (e) { /* already gone */ } }, (s + 0.3) * 1000);
  }
}

class AudioEngine {
  constructor() {
    this.ctx = null;
    this.g = null;
    this.muted = false;
    this.pendingMusic = null; // requested before the first gesture
    this.run = null;
    this.timer = null;
    this.inited = false;
    this.lastSfx = {};
    this.muteSeq = 0; // counts EVT.mute events seen (avoids double-toggling the M key)
  }

  /** Idempotent. This module calls it at import time, so importing is enough. */
  init() {
    if (this.inited) return this;
    this.inited = true;
    this.muted = !!SaveSystem.get().settings.muted;

    bus.on(EVT.userGesture, () => this.resume());
    bus.on(EVT.sfx, (p) => this.playSfx(typeof p === 'string' ? p : p && p.name));
    bus.on(EVT.music, (p) => {
      const name = typeof p === 'string' ? p : p && p.name;
      if (name) this.playMusic(name); else this.stopMusic();
    });
    bus.on(EVT.mute, (p) => {
      this.muteSeq++;
      if (p && typeof p.muted === 'boolean') this.applyMute(p.muted);
    });

    if (typeof window !== 'undefined') {
      // Backup unlock path in case a gesture happens before any scene's InputSystem is listening.
      const unlock = () => this.resume();
      window.addEventListener('pointerdown', unlock, true);
      window.addEventListener('keydown', unlock, true);
      window.addEventListener('keydown', (e) => this.onKey(e));
    }
    return this;
  }

  /** Global M key. Defers briefly: if a scene (Title) already toggled + emitted EVT.mute, do nothing. */
  onKey(e) {
    if (e.key !== 'm' && e.key !== 'M') return;
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    const tag = e.target && e.target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || (e.target && e.target.isContentEditable)) return;
    const seq = this.muteSeq;
    setTimeout(() => { if (this.muteSeq === seq) this.toggleMute(); }, MUTE_KEY_GRACE_MS);
  }

  /** Create/resume the AudioContext. Only ever reached from a user gesture path. */
  resume() {
    if (!this.ctx) {
      const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
      if (!AC) return;
      try {
        this.ctx = new AC();
      } catch (e) {
        console.warn('[audio] AudioContext unavailable', e);
        return;
      }
      this.g = makeGraph(this.ctx);
      this.g.master.gain.value = this.muted ? 0 : 1;
      this.timer = setInterval(() => this.tick(), TICK_MS);
    }
    if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
    if (this.pendingMusic) {
      const n = this.pendingMusic;
      this.pendingMusic = null;
      this.startMusic(n);
    }
  }

  tick() {
    if (!this.ctx || this.ctx.state !== 'running') return;
    if (this.run) this.run.pump(this.ctx.currentTime + LOOKAHEAD_S);
  }

  playMusic(name) {
    if (!TRACKS[name]) { console.warn('[audio] unknown music', name); return; }
    if (!this.ctx) { this.pendingMusic = name; return; } // wait for the gesture
    this.startMusic(name);
  }

  startMusic(name) {
    if (this.run && this.run.name === name && !this.run.dead) return;
    if (this.run) this.run.fadeOutAndKill();
    this.run = new MusicRun(this.g, name);
    this.run.fadeIn();
    this.run.pump(this.ctx.currentTime + LOOKAHEAD_S);
  }

  stopMusic() {
    this.pendingMusic = null;
    if (this.run) { this.run.fadeOutAndKill(); this.run = null; }
  }

  playSfx(name) {
    const fn = SFX_FN[name];
    if (!fn) { if (name) console.warn('[audio] unknown sfx', name); return; }
    if (!this.ctx || this.ctx.state !== 'running') return; // nothing before the first gesture
    if (this.muted && name !== SFX.muteOn) return;
    const now = this.ctx.currentTime;
    if (now - (this.lastSfx[name] ?? -1) < SFX_MIN_GAP_S) return;
    this.lastSfx[name] = now;
    fn(this.g, now + 0.005);
  }

  /** Smooth master ramp. Music keeps its place because the sequencer keeps running while muted. */
  applyMute(muted) {
    if (muted === this.muted) return;
    if (!muted) {
      this.muted = false;
      if (this.g) this.g.master.gain.setTargetAtTime(1, this.ctx.currentTime, MUTE_RAMP_TC);
      this.playSfx(SFX.muteOff);
    } else {
      this.playSfx(SFX.muteOn); // play the blip first (playSfx drops sfx once muted)
      this.muted = true;
      if (this.g) this.g.master.gain.setTargetAtTime(0, this.ctx.currentTime + 0.16, MUTE_RAMP_TC); // let blip finish
    }
  }

  /** Public: set, persist, and announce (so other listeners such as Title's label refresh). */
  setMuted(muted) {
    muted = !!muted;
    this.applyMute(muted);
    if (SaveSystem.get().settings.muted !== muted) SaveSystem.update((s) => { s.settings.muted = muted; });
    bus.emit(EVT.mute, { muted });
  }

  toggleMute() { this.setMuted(!this.muted); }
  isMuted() { return this.muted; }
}

export const audio = new AudioEngine();
audio.init();

/**
 * Test/diagnostic helper: render a track or sfx into an OfflineAudioContext and report levels.
 * kind: 'music' | 'sfx'. Never touches the live context.
 */
export async function offlineRender(kind, name, seconds = 10, sampleRate = 22050) {
  const ctx = new OfflineAudioContext(2, Math.ceil(sampleRate * seconds), sampleRate);
  const g = makeGraph(ctx);
  if (kind === 'music') {
    const run = new MusicRun(g, name);
    run.bus.gain.value = 1;
    run.pump(seconds);
  } else {
    SFX_FN[name](g, 0.01);
  }
  const buf = await ctx.startRendering();
  const d = buf.getChannelData(0);
  let peak = 0, sum = 0;
  for (let i = 0; i < d.length; i++) { const a = Math.abs(d[i]); if (a > peak) peak = a; sum += d[i] * d[i]; }
  return { peak, rms: Math.sqrt(sum / d.length) };
}
