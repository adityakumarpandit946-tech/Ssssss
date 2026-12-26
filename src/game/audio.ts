export class RacingAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineOsc1: OscillatorNode | null = null;
  private engineOsc2: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;
  private nitroFilter: BiquadFilterNode | null = null;
  private nitroGain: GainNode | null = null;
  private started = false;
  private enabled = true;
  private lastScreechAt = 0;

  public isEnabled(): boolean {
    return this.enabled;
  }

  public setEnabled(next: boolean): void {
    this.enabled = next;
    if (next) {
      this.unlock();
    } else {
      this.updateContinuous(false, 0, false);
    }
  }

  public unlock(): void {
    try {
      if (!this.ctx) {
        const AudioCtor =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtor) return;
        this.ctx = new AudioCtor();
      }
      if (!this.masterGain && this.ctx) {
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = 0.42;
        this.masterGain.connect(this.ctx.destination);
      }
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      if (this.ctx && !this.started) {
        this.initContinuousNodes();
      }
    } catch {
      // Audio unavailable
    }
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const bufferSize = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  private initContinuousNodes(): void {
    if (this.started || !this.ctx || !this.masterGain) return;
    try {
      const noiseBuf = this.createNoiseBuffer(this.ctx);

      this.engineOsc1 = this.ctx.createOscillator();
      this.engineOsc2 = this.ctx.createOscillator();
      this.engineFilter = this.ctx.createBiquadFilter();
      this.engineGain = this.ctx.createGain();

      this.engineOsc1.type = 'sawtooth';
      this.engineOsc2.type = 'triangle';
      this.engineOsc1.frequency.value = 55;
      this.engineOsc2.frequency.value = 110;

      this.engineFilter.type = 'lowpass';
      this.engineFilter.frequency.value = 260;
      this.engineFilter.Q.value = 2.0;
      this.engineGain.gain.value = 0.0;

      this.engineOsc1.connect(this.engineFilter);
      this.engineOsc2.connect(this.engineFilter);
      this.engineFilter.connect(this.engineGain);
      this.engineGain.connect(this.masterGain);
      this.engineOsc1.start();
      this.engineOsc2.start();

      const windSrc = this.ctx.createBufferSource();
      windSrc.buffer = noiseBuf;
      windSrc.loop = true;
      this.windFilter = this.ctx.createBiquadFilter();
      this.windFilter.type = 'bandpass';
      this.windFilter.frequency.value = 600;
      this.windFilter.Q.value = 0.9;
      this.windGain = this.ctx.createGain();
      this.windGain.gain.value = 0.0;
      windSrc.connect(this.windFilter);
      this.windFilter.connect(this.windGain);
      this.windGain.connect(this.masterGain);
      windSrc.start();

      const nitroSrc = this.ctx.createBufferSource();
      nitroSrc.buffer = noiseBuf;
      nitroSrc.loop = true;
      this.nitroFilter = this.ctx.createBiquadFilter();
      this.nitroFilter.type = 'bandpass';
      this.nitroFilter.frequency.value = 340;
      this.nitroFilter.Q.value = 1.6;
      this.nitroGain = this.ctx.createGain();
      this.nitroGain.gain.value = 0.0;
      nitroSrc.connect(this.nitroFilter);
      this.nitroFilter.connect(this.nitroGain);
      this.nitroGain.connect(this.masterGain);
      nitroSrc.start();

      this.started = true;
    } catch {
      // Ignore Web Audio init errors
    }
  }

  public updateContinuous(active: boolean, speed: number, nitroActive: boolean): void {
    if (!this.started || !this.ctx || !this.engineGain || !this.windGain || !this.nitroGain) {
      return;
    }
    const now = this.ctx.currentTime;
    if (!this.enabled || !active) {
      this.engineGain.gain.setTargetAtTime(0, now, 0.08);
      this.windGain.gain.setTargetAtTime(0, now, 0.08);
      this.nitroGain.gain.setTargetAtTime(0, now, 0.08);
      return;
    }

    const norm = Math.max(0, Math.min(1.5, (speed - 6) / 48));
    const pitchBoost = nitroActive ? 1.24 : 1.0;

    this.engineOsc1?.frequency.setTargetAtTime((52 + norm * 115) * pitchBoost, now, 0.06);
    this.engineOsc2?.frequency.setTargetAtTime((104 + norm * 230) * pitchBoost, now, 0.06);
    this.engineFilter?.frequency.setTargetAtTime(240 + norm * 920 + (nitroActive ? 450 : 0), now, 0.08);
    this.engineGain.gain.setTargetAtTime(0.05 + Math.min(0.05, norm * 0.042), now, 0.08);

    const windAmt = Math.max(0, Math.min(1, (speed - 24) / 52));
    this.windFilter?.frequency.setTargetAtTime(500 + windAmt * 1400, now, 0.1);
    this.windGain.gain.setTargetAtTime(windAmt > 0 ? 0.025 + windAmt * 0.04 : 0.0, now, 0.12);

    this.nitroFilter?.frequency.setTargetAtTime(nitroActive ? 440 + Math.random() * 120 : 280, now, 0.08);
    this.nitroGain.gain.setTargetAtTime(nitroActive ? 0.085 : 0.0, now, 0.09);
  }

  private playTone(freq: number, type: OscillatorType, dur: number, vol: number, slide?: number): void {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (slide) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, slide), now + dur);
      }
      gain.gain.setValueAtTime(vol, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + dur + 0.01);
    } catch {
      // Ignore tone errors
    }
  }

  public playShift(): void {
    this.playTone(380, 'triangle', 0.07, 0.06, 540);
  }

  public playStart(): void {
    this.playTone(180, 'sawtooth', 0.18, 0.065, 360);
    window.setTimeout(() => this.playTone(340, 'triangle', 0.24, 0.06, 620), 90);
  }

  public playCoin(): void {
    this.playTone(780, 'sine', 0.09, 0.075, 1180);
    window.setTimeout(() => this.playTone(1180, 'triangle', 0.12, 0.065, 1560), 55);
  }

  public playOrb(): void {
    this.playTone(520, 'sine', 0.22, 0.08, 1240);
  }

  public playNitro(): void {
    this.playTone(220, 'sawtooth', 0.42, 0.075, 880);
  }

  public playBrake(speed: number): void {
    this.playTone(170, 'square', 0.09, 0.042, 95);
    if (speed > 26) {
      this.playTireScreech();
    }
  }

  private playTireScreech(): void {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    const t = performance.now();
    if (t - this.lastScreechAt < 280) return;
    this.lastScreechAt = t;
    this.playTone(1150, 'sawtooth', 0.18, 0.045, 680);
  }

  public playNearMiss(combo: number): void {
    const base = 440 + combo * 65;
    this.playTone(base, 'triangle', 0.16, 0.075, base * 2.1);
  }

  public playCrash(): void {
    this.playTone(140, 'sawtooth', 0.44, 0.11, 30);
    this.playTone(90, 'square', 0.3, 0.075, 26);
  }

  public playCheckpoint(): void {
    this.playTone(587, 'triangle', 0.11, 0.075, 659);
    window.setTimeout(() => this.playTone(880, 'triangle', 0.16, 0.075, 1175), 75);
  }

  public playSirenPulse(high: boolean, proximity: number): void {
    const vol = 0.015 + Math.max(0, Math.min(1, proximity)) * 0.032;
    this.playTone(high ? 840 : 620, 'sine', 0.22, vol, high ? 890 : 590);
  }

  public playBusted(): void {
    this.playTone(480, 'sawtooth', 0.25, 0.07, 190);
    window.setTimeout(() => this.playTone(220, 'square', 0.36, 0.08, 85), 140);
  }

  public dispose(): void {
    try {
      this.updateContinuous(false, 0, false);
      if (this.ctx) {
        void this.ctx.close();
        this.ctx = null;
      }
      this.masterGain = null;
      this.started = false;
    } catch {
      // Ignore cleanup errors
    }
  }
}
