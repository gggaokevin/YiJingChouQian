/**
 * Real-Recording Audio Engine (v5 - Authentic Bamboo Acoustics & Synced Chime Cutoff).
 * Locked selections:
 *   - shake:  ['10', '01']  (01 @ 50% base vol, highpass 460Hz crisp dry bamboo clatter)
 *   - drop:   ['07']        (highpass 340Hz + brighter 1.18-1.34x pitch + 3-bounce decay)
 *   - pick:   ['12']        (ultra-responsive 18ms gate)
 *   - return: ['01']        (01 @ 50% base vol)
 *   - scroll: ['17']        (17 @ 70% base vol)
 *   - chime:  ['19']        (19 @ 50% base vol, strictly fades out as scroll finishes!)
 */

const PICKS_KEY = 'qiantong_audio_picks_v4';

export const DEFAULT_PICKS = {
  shake: ['10', '01'],
  drop: ['07'],
  pick: ['12'],
  return: ['01'],
  scroll: ['17'],
  chime: ['19']
};

export const TRACK_BASE_GAIN = {
  '01': 0.50,
  '17': 0.70,
  '19': 0.70
};

export function loadAudioPicks() {
  try {
    const raw = localStorage.getItem(PICKS_KEY);
    if (!raw) return { ...DEFAULT_PICKS };
    const parsed = JSON.parse(raw);
    return { ...DEFAULT_PICKS, ...parsed };
  } catch {
    return { ...DEFAULT_PICKS };
  }
}

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.manifestMap = new Map();
    this.buffersById = new Map();
    this.loadingIds = new Set();
    this.picks = loadAudioPicks();
    this.loaded = false;
    this.muted = false;
    this.volume = 0.78;
    this.paused = false;
    this.lastPlayed = new Map();
    this.nextShakeRustleAt = 0;
    this.nextClusterAt = 0;
    this.activeVoices = 0;
    this.maxVoices = 28;
    this.scrollChimeNodes = [];

    window.addEventListener('storage', (e) => {
      if (e.key === PICKS_KEY) {
        this.picks = loadAudioPicks();
        this._ensureActivePicksLoaded();
      }
    });
  }

  ensureContext() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : this.volume;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended' && !this.paused) {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  async _loadTrackById(id) {
    if (this.buffersById.has(id) || this.loadingIds.has(id)) return;
    const item = this.manifestMap.get(id);
    if (!item) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.loadingIds.add(id);
    try {
      const r = await fetch(item.url);
      if (r.ok) {
        const arr = await r.arrayBuffer();
        const buf = await ctx.decodeAudioData(arr);
        this.buffersById.set(id, buf);
      }
    } catch {
      // ignore
    } finally {
      this.loadingIds.delete(id);
    }
  }

  async _ensureActivePicksLoaded() {
    const needed = new Set();
    for (const ids of Object.values(this.picks)) {
      if (Array.isArray(ids)) ids.forEach((id) => needed.add(id));
    }
    await Promise.all([...needed].map((id) => this._loadTrackById(id)));
  }

  async preload() {
    if (this.loaded) return;
    this.ensureContext();
    try {
      const res = await fetch('./audio/audition/manifest.json');
      if (res.ok) {
        const list = await res.json();
        for (const item of list) this.manifestMap.set(item.id, item);
        await this._ensureActivePicksLoaded();
      }
    } catch {
      // ignore
    }
    this.loaded = true;
  }

  setVolume(pct) {
    this.volume = Math.max(0, Math.min(1, pct / 100));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.03);
    }
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.03);
    }
  }

  setPaused(paused) {
    this.paused = Boolean(paused);
    if (!this.ctx) return;
    if (this.paused && this.ctx.state === 'running') {
      this.ctx.suspend().catch(() => {});
    } else if (!this.paused && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  _pickEntry(group) {
    const ids = (this.picks[group] && this.picks[group].length > 0)
      ? this.picks[group]
      : (DEFAULT_PICKS[group] || []);
    let candidates = ids
      .filter((id) => this.buffersById.has(id))
      .map((id) => ({ id, buffer: this.buffersById.get(id) }));
    if (candidates.length === 0) {
      candidates = (DEFAULT_PICKS[group] || [])
        .filter((id) => this.buffersById.has(id))
        .map((id) => ({ id, buffer: this.buffersById.get(id) }));
    }
    if (candidates.length === 0) return null;
    return candidates[Math.floor(Math.random() * candidates.length)];
  }

  _playVoice(entry, {
    gain = 0.80,
    pan = 0,
    rate = 1.0,
    offset = 0,
    dur = 0,
    delay = 0,
    fadeIn = 0.006,
    fadeOut = 0.026,
    highpassHz = 0,
    trackForScroll = false
  } = {}) {
    if (this.muted || this.paused || this.volume <= 0.005 || !entry) return null;
    const ctx = this.ensureContext();
    if (!ctx || this.activeVoices >= this.maxVoices) return null;

    const { id, buffer } = entry;
    const baseScale = TRACK_BASE_GAIN[id] !== undefined ? TRACK_BASE_GAIN[id] : 1.0;

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = Math.max(0.5, Math.min(2.2, rate));

    const vGain = ctx.createGain();
    const startAt = ctx.currentTime + Math.max(0, delay);
    const safeOffset = Math.max(0, Math.min(offset, Math.max(0, buffer.duration - 0.04)));
    const availDur = Math.max(0.03, buffer.duration - safeOffset);
    const playDur = dur > 0 ? Math.min(dur, availDur) : availDur;
    const targetGain = Math.max(0.012, Math.min(1.0, gain * baseScale));

    vGain.gain.setValueAtTime(0.001, startAt);
    vGain.gain.linearRampToValueAtTime(targetGain, startAt + Math.min(fadeIn, playDur * 0.25));
    if (playDur > fadeIn + fadeOut) {
      vGain.gain.setValueAtTime(targetGain, startAt + playDur - fadeOut);
    }
    vGain.gain.linearRampToValueAtTime(0.0006, startAt + playDur);

    let chainOut = src;
    if (highpassHz > 0 && typeof ctx.createBiquadFilter === 'function') {
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = highpassHz;
      hp.Q.value = 0.7;
      chainOut.connect(hp);
      chainOut = hp;
    }

    chainOut.connect(vGain);
    if (typeof ctx.createStereoPanner === 'function') {
      const panner = ctx.createStereoPanner();
      panner.pan.value = Math.max(-0.85, Math.min(0.85, pan));
      vGain.connect(panner);
      panner.connect(this.masterGain);
    } else {
      vGain.connect(this.masterGain);
    }

    this.activeVoices += 1;
    const handle = { src, vGain };
    if (trackForScroll) {
      this.scrollChimeNodes.push(handle);
    }
    src.onended = () => {
      this.activeVoices = Math.max(0, this.activeVoices - 1);
      if (trackForScroll) {
        this.scrollChimeNodes = this.scrollChimeNodes.filter((h) => h !== handle);
      }
    };
    src.start(startAt, safeOffset, playDur + 0.015);
    return handle;
  }

  /** Stop any active scroll/chime playback cleanly (80ms smooth fade-out). */
  stopScrollChime() {
    if (!this.ctx || this.scrollChimeNodes.length === 0) return;
    const now = this.ctx.currentTime;
    for (const { src, vGain } of this.scrollChimeNodes) {
      try {
        vGain.gain.cancelScheduledValues(now);
        vGain.gain.setValueAtTime(Math.max(0.001, vGain.gain.value), now);
        vGain.gain.linearRampToValueAtTime(0.0001, now + 0.08);
        src.stop(now + 0.09);
      } catch {
        // already stopped
      }
    }
    this.scrollChimeNodes = [];
  }

  playGroup(group, { gain = 0.78, minIntervalMs = 50, pan = 0, rateJitter = 0.06, delay = 0, maxDur = 0, highpassHz = 0, fadeOut = 0.03, trackForScroll = false } = {}) {
    const now = performance.now();
    const prev = this.lastPlayed.get(group) || 0;
    if (now - prev < minIntervalMs && delay === 0) return null;
    this.lastPlayed.set(group, now);

    const entry = this._pickEntry(group);
    if (!entry) return null;
    return this._playVoice(entry, {
      gain,
      pan,
      rate: 1.0 + (Math.random() * 2 - 1) * rateJitter,
      dur: maxDur,
      delay,
      highpassHz,
      fadeOut,
      trackForScroll
    });
  }

  /**
   * Authentic wrist-reversal bamboo clatter cluster (2-3 crisp short taps staggered 24-48ms).
   * Highpass filtered at 460Hz so it sounds like dry light bamboo sticks knocking a wood rim.
   */
  playShakeCluster(strength = 0.7, pan = 0.25) {
    const now = performance.now();
    if (now < this.nextClusterAt) return;
    this.nextClusterAt = now + 55 + Math.random() * 28;

    const clamped = Math.max(0.25, Math.min(1.0, strength));
    const count = clamped > 0.55 ? 4 : 3;
    let delay = 0;
    for (let i = 0; i < count; i++) {
      const entry = this._pickEntry('shake');
      if (!entry) return;
      const maxOffset = Math.min(0.20, Math.max(0, entry.buffer.duration - 0.14));
      this._playVoice(entry, {
        gain: (0.40 + clamped * 0.44) * (0.80 ** i),
        pan: pan + (Math.random() - 0.5) * 0.20,
        rate: 1.00 + Math.random() * 0.30 + i * 0.03,
        offset: Math.random() * maxOffset,
        dur: 0.095 + Math.random() * 0.070,
        delay,
        fadeIn: 0.012,
        fadeOut: 0.042,
        highpassHz: 300
      });
      delay += 0.018 + Math.random() * 0.014;
    }
  }

  /** Smooth overlapping bamboo grain stream during glide (38–60ms spacing, soft crossfade). */
  playShake(intensity = 0.45, pan = 0.25) {
    const now = performance.now();
    if (now < this.nextShakeRustleAt) return;
    this.nextShakeRustleAt = now + 38 + Math.random() * 22;

    const entry = this._pickEntry('shake');
    if (!entry) return;
    const clamped = Math.max(0.15, Math.min(1.0, intensity));
    const maxOffset = Math.min(0.24, Math.max(0, entry.buffer.duration - 0.16));
    this._playVoice(entry, {
      gain: 0.22 + clamped * 0.34,
      pan: pan + (Math.random() - 0.5) * 0.16,
      rate: 0.96 + Math.random() * 0.32,
      offset: Math.random() * maxOffset,
      dur: 0.11 + Math.random() * 0.07,
      fadeIn: 0.014,
      fadeOut: 0.045,
      highpassHz: 300
    });
  }

  /** Crisp upward-flick exit sound right as sticks pop above the cylinder rim. */
  playEjectBurst(pan = 0.22) {
    const entry = this.buffersById.has('01')
      ? { id: '01', buffer: this.buffersById.get('01') }
      : this._pickEntry('shake');
    if (!entry) return;
    this._playVoice(entry, {
      gain: 0.72,
      pan,
      rate: 1.15 + Math.random() * 0.14,
      offset: 0,
      dur: 0.22,
      fadeIn: 0.005,
      fadeOut: 0.06,
      highpassHz: 380
    });
  }

  /**
   * Realistic light bamboo stick landing on a wooden desk:
   * highpass 340Hz + brightened 1.18–1.34x pitch + crisp 3-bounce decay (1.0 -> 0.36 -> 0.15).
   * Low 15ms global gate guarantees EVERY falling stick is heard cleanly!
   */
  playDrop(intensity = 0.8, pan = 0.2) {
    const now = performance.now();
    const prev = this.lastPlayed.get('drop') || 0;
    if (now - prev < 15) return;
    this.lastPlayed.set('drop', now);

    const entry = this._pickEntry('drop');
    if (!entry) return;

    const baseRate = 1.18 + Math.random() * 0.16;
    const g0 = 0.46 + Math.min(1, intensity) * 0.44;
    // Compact 4-bounce gravity-accelerating decay (1.0 -> 0.44 -> 0.22 -> 0.10)
    const bounces = [
      { delay: 0.0, scale: 1.0, rateMul: 1.0, dur: 0.36, hp: 320 },
      { delay: 0.068, scale: 0.44, rateMul: 1.04, dur: 0.28, hp: 360 },
      { delay: 0.118, scale: 0.22, rateMul: 1.08, dur: 0.22, hp: 400 },
      { delay: 0.156, scale: 0.10, rateMul: 1.12, dur: 0.16, hp: 440 }
    ];
    for (const b of bounces) {
      this._playVoice(entry, {
        gain: g0 * b.scale,
        pan: pan + (Math.random() - 0.5) * 0.10,
        rate: baseRate * b.rateMul,
        dur: b.dur,
        delay: b.delay + (b.delay > 0 ? Math.random() * 0.012 : 0),
        fadeIn: 0.003,
        fadeOut: 0.032,
        highpassHz: b.hp
      });
    }
  }

  playPick(pan = 0.2, gain = 0.72) {
    this.playGroup('pick', { gain, minIntervalMs: 18, pan, rateJitter: 0.07, maxDur: 0.38 });
  }

  playReturn() {
    this.playGroup('return', { gain: 0.85, minIntervalMs: 140, pan: 0.25, rateJitter: 0.05, maxDur: 0.9, highpassHz: 360 });
  }

  /**
   * Scroll open: plays 17 (70% base vol) and 19 meditation bell (70% base vol),
   * extended +1.0s longer with a smooth 0.55s fade-out.
   */
  playScrollOpen() {
    this.stopScrollChime();
    const scrollEntry = this._pickEntry('scroll');
    const chimeEntry = this._pickEntry('chime');
    const scrollDur = scrollEntry ? scrollEntry.buffer.duration : 0.95;
    const syncedChimeDur = Math.max(1.85, Math.min(2.45, scrollDur + 1.15));

    if (scrollEntry) {
      this._playVoice(scrollEntry, {
        gain: 0.95,
        pan: 0.2,
        rate: 1.0,
        fadeIn: 0.01,
        fadeOut: 0.06,
        trackForScroll: true
      });
    }
    if (chimeEntry) {
      this._playVoice(chimeEntry, {
        gain: 0.95,
        pan: 0.25,
        rate: 1.0,
        dur: syncedChimeDur,
        delay: 0.06,
        fadeIn: 0.02,
        fadeOut: 0.55,
        trackForScroll: true
      });
    }
  }

  playJiaobei() {
    this.playDrop(0.95, 0.2);
  }

  /** Soft antique paper flip when opening the BaZi letter. */
  playPaperFlip() {
    this.playGroup('scroll', { gain: 0.72, minIntervalMs: 120, pan: 0.28, rateJitter: 0.04, fadeOut: 0.06 });
  }

  /** Subtle dry brush tick during digit-to-Chinese morph & char-by-char inscription. */
  playBrushTick() {
    this.playGroup('pick', { gain: 0.14, minIntervalMs: 65, pan: 0.22, rateJitter: 0.14, maxDur: 0.14 });
  }

  /** Authentic carved seal stamp thud + gentle bronze chime resonance. */
  playSealStamp() {
    const thud = this._pickEntry('drop');
    if (thud) {
      this._playVoice(thud, {
        gain: 0.62,
        pan: 0.15,
        rate: 0.72,
        dur: 0.28,
        fadeIn: 0.004,
        fadeOut: 0.08,
        highpassHz: 110
      });
    }
    const bell = this._pickEntry('chime');
    if (bell) {
      this._playVoice(bell, {
        gain: 0.36,
        pan: 0.18,
        rate: 1.0,
        dur: 1.75,
        delay: 0.05,
        fadeIn: 0.03,
        fadeOut: 0.65
      });
    }
  }
}
