import type { HabitatId, RingTone } from '../core/rules';

class SoundEngine {
  private ctx: AudioContext | null = null;
  private effects?: GainNode;
  private ambient?: GainNode;
  private breeze?: BiquadFilterNode;
  private isMuted = false;
  private place: HabitatId = 'city';
  private night = false;
  private level = 0;
  private volumes = { effects: 82, ambience: 60 };
  private callTimer?: number;

  constructor() {
    try {
      const prefs = JSON.parse(localStorage.getItem('nestlings_sound') || '{}');
      this.isMuted = prefs.muted === true;
      for (const key of ['effects', 'ambience'] as const) {
        if (Number.isFinite(prefs[key])) this.volumes[key] = Math.min(100, Math.max(0, prefs[key]));
      }
    } catch {
      /* Preferences are optional in private browsing. */
    }
  }
  private persist() {
    try {
      localStorage.setItem('nestlings_sound', JSON.stringify({ ...this.volumes, muted: this.isMuted }));
    } catch {}
  }
  public volume(key: keyof typeof this.volumes) {
    return this.volumes[key];
  }
  public setVolume(key: keyof typeof this.volumes, value: number) {
    this.volumes[key] = Math.max(0, Math.min(100, value));
    this.persist();
    this.mix();
  }

  private mix() {
    const ctx = this.ctx;
    if (!ctx) return;
    const master = this.isMuted || document.hidden ? 0 : 1;
    const now = ctx.currentTime;
    this.effects?.gain.setTargetAtTime((master * this.volumes.effects) / 100, now, 0.012);
    this.ambient?.gain.setTargetAtTime(
      ((master * this.volumes.ambience) / 100) * this.level,
      now,
      master && this.level === 1 ? 0.38 : 0.045,
    );
    this.breeze?.frequency.setTargetAtTime(
      this.night ? 480 : this.place === 'park' ? 1240 : this.place === 'alley' ? 550 : 790,
      now,
      0.6,
    );
  }
  public setAmbience(place: HabitatId, night: boolean, level: number) {
    this.place = place;
    this.night = night;
    this.level = level;
    if (level > 0) this.ensureContext();
    this.mix();
  }

  // Two independent filtered noise channels undulate under occasional distant calls.
  private setupBus(ctx: AudioContext) {
    this.effects = ctx.createGain();
    this.effects.gain.value = 0;
    this.effects.connect(ctx.destination);
    this.ambient = ctx.createGain();
    this.ambient.gain.value = 0;
    this.ambient.connect(ctx.destination);
    const buffer = ctx.createBuffer(2, ctx.sampleRate * 4, ctx.sampleRate);
    for (let channel = 0; channel < 2; channel++) {
      const data = buffer.getChannelData(channel);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    const wind = ctx.createBufferSource(),
      swell = ctx.createGain(),
      depth = ctx.createGain(),
      wave = ctx.createOscillator();
    wind.buffer = buffer;
    wind.loop = true;
    this.breeze = ctx.createBiquadFilter();
    this.breeze.type = 'lowpass';
    this.breeze.Q.value = -4;
    const rumble = ctx.createBiquadFilter();
    rumble.type = 'highpass';
    rumble.frequency.value = 200;
    swell.gain.value = 0.078;
    wave.frequency.value = 0.103;
    depth.gain.value = 0.033;
    wave.connect(depth).connect(swell.gain);
    wave.start();
    wind.connect(this.breeze).connect(rumble).connect(swell).connect(this.ambient);
    wind.start();
    window.clearTimeout(this.callTimer);
    const distant = () => {
      if (ctx.state === 'closed') return;
      if (!this.isMuted && !document.hidden && this.level === 1 && this.volumes.ambience) {
        const ping = (hz: number, length: number, delay: number, end = hz, vol = 0.013) => {
          this.note(hz, length, vol, delay, end, 'sine', this.ambient);
        };
        if (this.night) {
          for (let i = 0; i < 3; i++) ping(2930, 0.09, 0.14 * i, 3180, 0.006);
        } else if (this.place === 'park') {
          const f = 1700 + Math.random() * 500;
          ping(f, 0.19, 0, f * 1.42);
          ping(f * 1.26, 0.11, 0.23, f);
          ping(f, 0.12, 0.39, f * 1.25);
        } else if (this.place === 'alley') {
          ping(948, 0.15, 0, 872);
          ping(723, 0.13, 0.14, 601);
        } else {
          const root = Math.random() < 0.5 ? 392 : 523.25;
          ping(root, 3.8, 0, root, 0.018);
          ping(root * 2.02, 1.7, 0);
          ping(root * 1.497, 2.2, 0.57);
        }
      }
      this.callTimer = window.setTimeout(distant, 8500 + Math.random() * 11000);
    };
    this.callTimer = window.setTimeout(distant, 5200);
    this.mix();
  }

  private userInteracted: boolean = false;

  public notifyUserGesture(): void {
    this.userInteracted = true;
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.isMuted) return null;
    try {
      if (this.ctx && this.ctx.state === 'closed') {
        this.ctx = null;
      }
      if (!this.ctx && typeof window !== 'undefined' && this.userInteracted) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          this.ctx = new AudioCtx();
          this.setupBus(this.ctx);
        }
      }
      if (this.ctx && this.ctx.state === 'suspended' && this.userInteracted) {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  public setMuted(muted: boolean): void {
    this.isMuted = muted;
    if (muted) this.stopRing();
    else this.ensureContext();
    this.persist();
    this.mix();
  }

  public getMuted(): boolean {
    return this.isMuted;
  }

  public toggleMute(): boolean {
    this.setMuted(!this.isMuted);
    return this.isMuted;
  }

  private ringVoices: OscillatorNode[] = [];
  private nextPulse = -1;
  public stopRing() {
    for (const osc of this.ringVoices) osc.stop();
    this.ringVoices = [];
    this.nextPulse = -1;
  }

  private note(
    hz: number,
    duration: number,
    volume: number,
    delay = 0,
    end = hz,
    type: OscillatorType = 'sine',
    bus?: GainNode,
  ) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const start = ctx.currentTime + delay;
    const osc = ctx.createOscillator(),
      gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(hz, start);
    osc.frequency.exponentialRampToValueAtTime(end, start + duration);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(volume, start + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(gain);
    gain.connect(bus ?? this.effects!);
    osc.start(start);
    osc.stop(start + duration);
    return osc;
  }

  // Schedule both the inward and outward crossings of the randomized ring.
  public ringCue(tone: RingTone, elapsed: number, duration: number, target: number) {
    const pass = Math.floor(elapsed / duration);
    const center = duration * (pass + (pass % 2 ? target : 1 - target));
    const remaining = (center - elapsed) / 1000;
    if (remaining < -0.05 || remaining > 0.46 || this.nextPulse === pass || this.isMuted) return;
    this.nextPulse = pass;
    const base = tone === 'hum' ? 294 : tone === 'rattle' ? 1319 : 784;
    this.ringVoices = this.ringVoices.filter((o) => o.context.currentTime < Number(this.ends.get(o)));
    for (const [lead, factor, gain] of [
      [0.34, 0.666, 0.035],
      [0.17, 0.75, 0.046],
      [0, 1, 0.118],
      [0, 1.5, 0.048],
    ]) {
      if (remaining < lead - 0.05) continue;
      const delay = Math.max(0, remaining - lead);
      const length = tone === 'rattle' ? 0.082 : lead ? 0.16 : 0.41;
      const osc = this.note(
        base * factor,
        length,
        gain,
        delay,
        base * factor * (tone === 'rattle' ? 0.43 : 1),
        tone === 'rattle' ? 'triangle' : 'sine',
      );
      if (osc) {
        this.ringVoices.push(osc);
        this.ends.set(osc, osc.context.currentTime + delay + length);
      }
    }
  }
  private ends = new WeakMap<OscillatorNode, number>();

  public arcade(
    cue: 'jump' | 'land' | 'point' | 'miss' | 'clear' | 'start' | 'guard' | 'strike' | 'spark',
    combo = 0,
  ) {
    if (cue === 'jump') this.note(330, 0.17, 0.08, 0, 820, 'triangle');
    else if (cue === 'land') this.note(137, 0.11, 0.093, 0, 50, 'triangle');
    else if (cue === 'miss') {
      this.note(290, 0.19, 0.086, 0, 147, 'triangle');
      this.note(200, 0.28, 0.08, 0.09, 97);
    } else if (cue === 'clear' || cue === 'start') {
      (cue === 'clear' ? [392, 494, 587, 784, 1175] : [392, 587, 784]).forEach((f, i) =>
        this.note(f, 0.43, 0.095, i * 0.082),
      );
    } else if (cue === 'guard') this.note(540, 0.19, 0.073, 0, 260);
    else if (cue === 'strike') this.note(194, 0.12, 0.14, 0, 58, 'triangle');
    else if (cue === 'spark') this.note(880, 0.23, 0.066, 0, 1720);
    else {
      const f = [523, 587, 659, 784, 880, 1047][Math.min(combo, 5)];
      this.note(f, 0.18, 0.079);
      this.note(f * 1.5, 0.21, 0.044, 0.056);
    }
  }

  public playThrowWhoosh(): void {
    try {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const t = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(240, t);
      osc.frequency.exponentialRampToValueAtTime(680, t + 0.18);

      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.12, t + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);

      osc.connect(gain);
      gain.connect(this.effects!);
      osc.start(t);
      osc.stop(t + 0.24);
    } catch {
      // Ignore
    }
  }

  public playCatchSuccess(quality: 'Perfect' | 'Good', isRoyal: boolean): void {
    try {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const t = ctx.currentTime;

      const notes =
        quality === 'Perfect' ? [523.25, 659.25, 783.99, 1046.5, 1318.5] : [440, 554.37, 659.25, 880];

      notes.forEach((freq, idx) => {
        const start = t + idx * 0.065;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();

        osc.type = isRoyal ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(freq, start);

        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(0.12, start + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0008, start + 0.55);

        osc.connect(gain);
        gain.connect(this.effects!);
        osc.start(start);
        osc.stop(start + 0.58);
      });

      if (isRoyal) {
        const royalNotes = [1567.98, 1975.53, 2093.0, 2637.02];
        royalNotes.forEach((freq, idx) => {
          const start = t + 0.32 + idx * 0.055;
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, start);
          gain.gain.setValueAtTime(0.001, start);
          gain.gain.linearRampToValueAtTime(0.09, start + 0.015);
          gain.gain.exponentialRampToValueAtTime(0.0005, start + 0.65);
          osc.connect(gain);
          gain.connect(this.effects!);
          osc.start(start);
          osc.stop(start + 0.68);
        });
      }
    } catch {
      // Ignore
    }
  }

  public playCatchFail(): void {
    try {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const t = ctx.currentTime;

      const freqs = [311.13, 233.08];
      freqs.forEach((freq, idx) => {
        const start = t + idx * 0.12;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();

        osc.type = 'sawtooth';
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(600, start);

        osc.frequency.setValueAtTime(freq, start);
        osc.frequency.linearRampToValueAtTime(freq * 0.88, start + 0.18);

        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(0.08, start + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.22);

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(this.effects!);
        osc.start(start);
        osc.stop(start + 0.24);
      });
    } catch {
      // Ignore
    }
  }

  public playFootstep(isSneaking: boolean, habitat: 'city' | 'park' | 'alley'): void {
    try {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const t = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = habitat === 'park' ? 'sine' : 'triangle';
      const baseFreq =
        (habitat === 'park' ? 95 : habitat === 'alley' ? 161 : 135) * (0.955 + Math.random() * 0.09);
      osc.frequency.setValueAtTime(baseFreq, t);
      osc.frequency.exponentialRampToValueAtTime(45, t + 0.045);

      const vol = isSneaking ? 0.018 : 0.04;
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(vol, t + 0.005);
      gain.gain.exponentialRampToValueAtTime(0.0005, t + 0.05);

      osc.connect(gain);
      gain.connect(this.effects!);
      osc.start(t);
      osc.stop(t + 0.055);
    } catch {
      // Ignore
    }
  }

  /**
   * Soft, inquisitive rising two-note chirp when a wild pet transitions from calm to wary ('?')
   */
  public playPetWaryChirp(): void {
    try {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const t = ctx.currentTime;

      const notes = [
        { freqStart: 660, freqEnd: 780, delay: 0, dur: 0.075 },
        { freqStart: 820, freqEnd: 1040, delay: 0.085, dur: 0.095 },
      ];

      for (const n of notes) {
        const start = t + n.delay;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();

        osc.type = 'sine';
        osc.frequency.setValueAtTime(n.freqStart, start);
        osc.frequency.exponentialRampToValueAtTime(n.freqEnd, start + n.dur);

        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(0.075, start + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0008, start + n.dur);

        osc.connect(gain);
        gain.connect(this.effects!);
        osc.start(start);
        osc.stop(start + n.dur + 0.01);
      }
    } catch {
      // Ignore
    }
  }

  /**
   * Sharp alert squeak when a wild pet reaches 100% startle ('!') and flees
   */
  public playPetStartledSqueak(): void {
    try {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const t = ctx.currentTime;

      const notes = [
        { freqStart: 980, freqEnd: 1480, delay: 0, dur: 0.07 },
        { freqStart: 1320, freqEnd: 880, delay: 0.075, dur: 0.14 },
      ];

      for (const n of notes) {
        const start = t + n.delay;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();

        osc.type = 'triangle';
        osc.frequency.setValueAtTime(n.freqStart, start);
        osc.frequency.exponentialRampToValueAtTime(n.freqEnd, start + n.dur);

        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(0.11, start + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.0008, start + n.dur);

        osc.connect(gain);
        gain.connect(this.effects!);
        osc.start(start);
        osc.stop(start + n.dur + 0.01);
      }
    } catch {
      // Ignore
    }
  }

  /**
   * Crisp, sparkling arpeggio when harvesting a berry from a foraging bush
   */
  public playHarvestBerrySound(): void {
    try {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const t = ctx.currentTime;
      const freqs = [523.25, 659.25, 783.99, 1046.5]; // C5, E5, G5, C6
      freqs.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const start = t + idx * 0.045;
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(0.08, start + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.18);
        osc.connect(gain);
        gain.connect(this.effects!);
        osc.start(start);
        osc.stop(start + 0.2);
      });
    } catch {
      // Ignore
    }
  }

  /**
   * Warm, happy trill when petting companion or leveling up bond
   */
  public playPetBondJoySound(): void {
    try {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const t = ctx.currentTime;
      const freqs = [440, 554.37, 659.25, 880]; // A4, C#5, E5, A5
      freqs.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const start = t + idx * 0.055;
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, start);
        osc.frequency.exponentialRampToValueAtTime(freq * 1.08, start + 0.14);
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(0.09, start + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.16);
        osc.connect(gain);
        gain.connect(this.effects!);
        osc.start(start);
        osc.stop(start + 0.18);
      });
    } catch {
      // Ignore
    }
  }

  /**
   * Tactile whoosh and ground tap when tossing a treat or toy ball
   */
  public playTreatTossSound(): void {
    try {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const t = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(420, t);
      osc.frequency.exponentialRampToValueAtTime(160, t + 0.12);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.09, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
      osc.connect(gain);
      gain.connect(this.effects!);
      osc.start(t);
      osc.stop(t + 0.14);
    } catch {
      // Ignore
    }
  }
}

export const soundEngine = new SoundEngine();
