import { RingTone } from '../core/rules';

class SoundEngine {
  private ctx: AudioContext | null = null;
  private isMuted: boolean = false;
  private lastRingTickTime: number = 0;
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
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          this.ctx = new AudioCtx();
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
  }

  public getMuted(): boolean {
    return this.isMuted;
  }

  public toggleMute(): boolean {
    this.isMuted = !this.isMuted;
    return this.isMuted;
  }

  /**
   * Plays a brief Resonance Ring pulse corresponding to the species' locked ring tone:
   * - 'chime' (Flicker): Crystalline rooftop bell chime
   * - 'hum' (Mossle): Warm low-pass park harmonic hum
   * - 'rattle' (Rustle): Crisp bottle-cap alley percussion rattle
   */
  public playRingPulse(tone: RingTone, normalizedRadius: number, forcePlay: boolean = false): void {
    try {
      const ctx = this.ensureContext();
      if (!ctx) return;

      const now = performance.now();
      const minInterval = tone === 'rattle' ? 210 : tone === 'chime' ? 320 : 420;
      if (!forcePlay && now - this.lastRingTickTime < minInterval) return;
      this.lastRingTickTime = now;

      const t = ctx.currentTime;
      const distFromTarget = Math.abs(normalizedRadius - 0.32);
      const closeness = Math.max(0, 1 - distFromTarget * 2.2);

      if (tone === 'chime') {
        const baseFreq = 587.33 + closeness * 293.66;
        const osc1 = ctx.createOscillator();
        const osc2 = ctx.createOscillator();
        const gain = ctx.createGain();

        osc1.type = 'sine';
        osc2.type = 'triangle';
        osc1.frequency.setValueAtTime(baseFreq, t);
        osc2.frequency.setValueAtTime(baseFreq * 1.5, t);

        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(0.11, t + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.32);

        osc1.connect(gain);
        osc2.connect(gain);
        gain.connect(ctx.destination);

        osc1.start(t);
        osc2.start(t);
        osc1.stop(t + 0.34);
        osc2.stop(t + 0.34);
      } else if (tone === 'hum') {
        const baseFreq = 220 + closeness * 65;
        const osc1 = ctx.createOscillator();
        const osc2 = ctx.createOscillator();
        const filter = ctx.createBiquadFilter();
        const gain = ctx.createGain();

        osc1.type = 'sine';
        osc2.type = 'sine';
        osc1.frequency.setValueAtTime(baseFreq, t);
        osc2.frequency.setValueAtTime(baseFreq * 0.5, t);

        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(480 + closeness * 300, t);

        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(0.14, t + 0.06);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.38);

        osc1.connect(filter);
        osc2.connect(filter);
        filter.connect(gain);
        gain.connect(ctx.destination);

        osc1.start(t);
        osc2.start(t);
        osc1.stop(t + 0.4);
        osc2.stop(t + 0.4);
      } else {
        for (let hit = 0; hit < 2; hit++) {
          const hitTime = t + hit * 0.055;
          const osc = ctx.createOscillator();
          const filter = ctx.createBiquadFilter();
          const gain = ctx.createGain();

          osc.type = 'square';
          const freq = (1200 + closeness * 600) * (hit === 0 ? 1 : 1.26);
          osc.frequency.setValueAtTime(freq, hitTime);
          osc.frequency.exponentialRampToValueAtTime(freq * 0.65, hitTime + 0.045);

          filter.type = 'bandpass';
          filter.frequency.setValueAtTime(1800, hitTime);
          filter.Q.setValueAtTime(4.0, hitTime);

          gain.gain.setValueAtTime(0.001, hitTime);
          gain.gain.linearRampToValueAtTime(0.09, hitTime + 0.005);
          gain.gain.exponentialRampToValueAtTime(0.001, hitTime + 0.045);

          osc.connect(filter);
          filter.connect(gain);
          gain.connect(ctx.destination);

          osc.start(hitTime);
          osc.stop(hitTime + 0.05);
        }
      }
    } catch {
      // Audio playback fails silently without interrupting gameplay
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
      gain.connect(ctx.destination);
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
        quality === 'Perfect'
          ? [523.25, 659.25, 783.99, 1046.5, 1318.5]
          : [440, 554.37, 659.25, 880];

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
        gain.connect(ctx.destination);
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
          gain.connect(ctx.destination);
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
        gain.connect(ctx.destination);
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
      const baseFreq = habitat === 'park' ? 95 : 135;
      osc.frequency.setValueAtTime(baseFreq, t);
      osc.frequency.exponentialRampToValueAtTime(45, t + 0.045);

      const vol = isSneaking ? 0.018 : 0.04;
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(vol, t + 0.005);
      gain.gain.exponentialRampToValueAtTime(0.0005, t + 0.05);

      osc.connect(gain);
      gain.connect(ctx.destination);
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
        gain.connect(ctx.destination);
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
        gain.connect(ctx.destination);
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
        gain.connect(ctx.destination);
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
        gain.connect(ctx.destination);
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
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.14);
    } catch {
      // Ignore
    }
  }
}

export const soundEngine = new SoundEngine();
