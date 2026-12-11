export type SoundListener = (enabled: boolean) => void;

/** Fire crackle bed — Epidemic Sound
 *  "Fire, Crackle, Burning In The Stove, Silent Fire 01"
 *  https://www.epidemicsound.com/sound-effects/tracks/e4ce0be2-2e91-4439-8ad3-7bbec1be52a4/
 */
const FIRE_CRACKLE_URL = '/assets/sfx-fire-crackle.mp3';

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private crackleGain: GainNode | null = null;
  private hissGain: GainNode | null = null;
  private bassGain: GainNode | null = null;
  private bassFilter: BiquadFilterNode | null = null;
  private holdGain: GainNode | null = null;
  private holdOsc: OscillatorNode | null = null;
  private fireSource: AudioBufferSourceNode | null = null;
  private fireBuffer: AudioBuffer | null = null;
  private fireLoadPromise: Promise<AudioBuffer | null> | null = null;
  private muted = false; // sound preferred on by default (unlocks on strike)
  private initialized = false;
  private listeners = new Set<SoundListener>();
  private onMuteChange: ((muted: boolean) => void) | null = null;

  public isEnabled(): boolean {
    return !this.muted;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public onMute(listener: (muted: boolean) => void): void {
    this.onMuteChange = listener;
  }

  public subscribe(listener: SoundListener): () => void {
    this.listeners.add(listener);
    listener(this.isEnabled());
    return () => this.listeners.delete(listener);
  }

  private emit(): void {
    const enabled = this.isEnabled();
    this.listeners.forEach((fn) => fn(enabled));
    this.onMuteChange?.(this.muted);
  }

  private ensureContext(): AudioContext | null {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return this.ctx;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    const ctx = new AudioCtx();
    const master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);

    this.ctx = ctx;
    this.masterGain = master;
    this.initialized = true;
    this.setupAmbientLayers(ctx, master);
    return ctx;
  }

  /** Kick off sample decode early (safe to call before unlock). */
  public preload(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    void this.loadFireBuffer(ctx);
  }

  private loadFireBuffer(ctx: AudioContext): Promise<AudioBuffer | null> {
    if (this.fireBuffer) return Promise.resolve(this.fireBuffer);
    if (this.fireLoadPromise) return this.fireLoadPromise;

    this.fireLoadPromise = fetch(FIRE_CRACKLE_URL)
      .then((res) => {
        if (!res.ok) throw new Error(`Fire SFX fetch failed: ${res.status}`);
        return res.arrayBuffer();
      })
      .then((data) => ctx.decodeAudioData(data.slice(0)))
      .then((buffer) => {
        this.fireBuffer = buffer;
        return buffer;
      })
      .catch(() => null);

    return this.fireLoadPromise;
  }

  private createNoiseBuffer(ctx: AudioContext, seconds: number, kind: 'fire' | 'hiss'): AudioBuffer {
    const bufferSize = Math.floor(ctx.sampleRate * seconds);
    const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.9986 * b0 + white * 0.022;
      b1 = 0.992 * b1 + white * 0.028;
      b2 = 0.97 * b2 + white * 0.04;
      const pop = Math.random() > (kind === 'fire' ? 0.9984 : 0.9996) ? (Math.random() * 2 - 1) * 0.55 : 0;
      const sizzle = kind === 'hiss' ? white * 0.18 + b2 * 0.35 : b0 * 0.55 + b1 * 0.35;
      data[i] = sizzle + pop;
    }
    return noiseBuffer;
  }

  private setupAmbientLayers(ctx: AudioContext, master: GainNode): void {
    const crackleGain = ctx.createGain();
    crackleGain.gain.value = 0.22;
    crackleGain.connect(master);
    this.crackleGain = crackleGain;

    // Soft high hiss sits under the real crackle for air
    const hissSource = ctx.createBufferSource();
    hissSource.buffer = this.createNoiseBuffer(ctx, 2.5, 'hiss');
    hissSource.loop = true;

    const hissFilter = ctx.createBiquadFilter();
    hissFilter.type = 'highpass';
    hissFilter.frequency.value = 3200;

    const hissGain = ctx.createGain();
    hissGain.gain.value = 0.018;

    hissSource.connect(hissFilter);
    hissFilter.connect(hissGain);
    hissGain.connect(master);
    hissSource.start();
    this.hissGain = hissGain;

    // Prefer real campfire sample; fall back to filtered noise if decode fails
    void this.loadFireBuffer(ctx).then((buffer) => {
      if (!this.crackleGain) return;
      if (buffer) {
        this.startSampleFire(ctx, buffer, this.crackleGain);
      } else {
        this.startSynthFire(ctx, this.crackleGain);
      }
    });

    const subOsc = ctx.createOscillator();
    subOsc.type = 'sine';
    subOsc.frequency.value = 46;

    const harmOsc = ctx.createOscillator();
    harmOsc.type = 'triangle';
    harmOsc.frequency.value = 92;

    const bassFilter = ctx.createBiquadFilter();
    bassFilter.type = 'lowpass';
    bassFilter.frequency.value = 110;
    bassFilter.Q.value = 2.2;

    const bassGain = ctx.createGain();
    bassGain.gain.value = 0.0001;

    subOsc.connect(bassFilter);
    harmOsc.connect(bassFilter);
    bassFilter.connect(bassGain);
    bassGain.connect(master);

    subOsc.start();
    harmOsc.start();

    this.bassGain = bassGain;
    this.bassFilter = bassFilter;

    const holdOsc = ctx.createOscillator();
    holdOsc.type = 'sawtooth';
    holdOsc.frequency.value = 65;

    const holdFilter = ctx.createBiquadFilter();
    holdFilter.type = 'lowpass';
    holdFilter.frequency.value = 260;

    const holdGain = ctx.createGain();
    holdGain.gain.value = 0.0001;

    holdOsc.connect(holdFilter);
    holdFilter.connect(holdGain);
    holdGain.connect(master);
    holdOsc.start();

    this.holdOsc = holdOsc;
    this.holdGain = holdGain;
  }

  private startSampleFire(ctx: AudioContext, buffer: AudioBuffer, gain: GainNode): void {
    if (this.fireSource) {
      try {
        this.fireSource.stop();
      } catch {
        // already stopped
      }
      this.fireSource.disconnect();
    }

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    // Slight speed variance keeps the loop from feeling mechanical
    source.playbackRate.value = 0.98;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 5200;
    filter.Q.value = 0.7;

    source.connect(filter);
    filter.connect(gain);
    source.start();
    this.fireSource = source;
  }

  private startSynthFire(ctx: AudioContext, gain: GainNode): void {
    const crackleSource = ctx.createBufferSource();
    crackleSource.buffer = this.createNoiseBuffer(ctx, 4, 'fire');
    crackleSource.loop = true;

    const crackleFilter = ctx.createBiquadFilter();
    crackleFilter.type = 'bandpass';
    crackleFilter.frequency.value = 920;
    crackleFilter.Q.value = 0.65;

    const crackleLow = ctx.createBiquadFilter();
    crackleLow.type = 'lowpass';
    crackleLow.frequency.value = 2400;

    crackleSource.connect(crackleFilter);
    crackleFilter.connect(crackleLow);
    crackleLow.connect(gain);
    crackleSource.start();
  }

  public unlockAndStrike(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;

    // Ensure the campfire bed is decoding / playing by strike time
    void this.loadFireBuffer(ctx).then((buffer) => {
      if (buffer && this.crackleGain && !this.fireSource) {
        this.startSampleFire(ctx, buffer, this.crackleGain);
      }
    });

    this.muted = false;
    const now = ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setValueAtTime(Math.max(0.001, this.masterGain.gain.value), now);
    this.masterGain.gain.linearRampToValueAtTime(0.9, now + 0.06);

    this.playMatchStrike(ctx, this.masterGain);
    this.emit();
  }

  private playMatchStrike(ctx: AudioContext, master: GainNode): void {
    const now = ctx.currentTime;

    const scratchLen = Math.floor(ctx.sampleRate * 0.18);
    const scratchBuf = ctx.createBuffer(1, scratchLen, ctx.sampleRate);
    const ch = scratchBuf.getChannelData(0);
    for (let i = 0; i < scratchLen; i++) {
      const env = Math.sin((i / scratchLen) * Math.PI);
      ch[i] = (Math.random() * 2 - 1) * env * 0.7;
    }
    const scratchSrc = ctx.createBufferSource();
    scratchSrc.buffer = scratchBuf;

    const scratchFilter = ctx.createBiquadFilter();
    scratchFilter.type = 'bandpass';
    scratchFilter.frequency.setValueAtTime(2400, now);
    scratchFilter.frequency.exponentialRampToValueAtTime(4800, now + 0.14);
    scratchFilter.Q.value = 2.4;

    const scratchGain = ctx.createGain();
    scratchGain.gain.setValueAtTime(0.45, now);
    scratchGain.gain.exponentialRampToValueAtTime(0.01, now + 0.18);

    scratchSrc.connect(scratchFilter);
    scratchFilter.connect(scratchGain);
    scratchGain.connect(master);
    scratchSrc.start(now);

    const whooshLen = Math.floor(ctx.sampleRate * 0.9);
    const whooshBuf = ctx.createBuffer(1, whooshLen, ctx.sampleRate);
    const wCh = whooshBuf.getChannelData(0);
    for (let i = 0; i < whooshLen; i++) {
      const t = i / whooshLen;
      const env = Math.pow(Math.sin(t * Math.PI), 0.7) * Math.exp(-t * 2.2);
      wCh[i] = (Math.random() * 2 - 1) * env;
    }
    const whooshSrc = ctx.createBufferSource();
    whooshSrc.buffer = whooshBuf;

    const whooshFilter = ctx.createBiquadFilter();
    whooshFilter.type = 'lowpass';
    whooshFilter.frequency.setValueAtTime(1400, now + 0.08);
    whooshFilter.frequency.exponentialRampToValueAtTime(240, now + 0.9);

    const whooshGain = ctx.createGain();
    whooshGain.gain.setValueAtTime(0.001, now + 0.07);
    whooshGain.gain.linearRampToValueAtTime(0.52, now + 0.16);
    whooshGain.gain.exponentialRampToValueAtTime(0.001, now + 0.92);

    whooshSrc.connect(whooshFilter);
    whooshFilter.connect(whooshGain);
    whooshGain.connect(master);
    whooshSrc.start(now + 0.07);
  }

  /** Scroll-driven fire intensity — hotter page = louder crackle. */
  public setFireIntensity(temp: number, soundsDuck = 0): void {
    if (!this.ctx || !this.crackleGain) return;
    const t = Math.max(0, Math.min(1, temp));
    const duck = 1 - Math.max(0, Math.min(1, soundsDuck)) * 0.62;
    const now = this.ctx.currentTime;
    // Real campfire sample sits a bit louder than the old noise bed
    const crackle = (0.18 + t * 0.2) * duck;
    const hiss = (0.012 + t * 0.03) * duck;
    this.crackleGain.gain.setTargetAtTime(crackle, now, 0.22);
    if (this.hissGain) {
      this.hissGain.gain.setTargetAtTime(hiss, now, 0.22);
    }
  }

  public setBassSwell(intensity: number): void {
    if (!this.ctx || !this.bassGain || !this.bassFilter) return;
    const clamped = Math.max(0, Math.min(1, intensity));
    const now = this.ctx.currentTime;
    const targetGain = 0.0001 + clamped * 0.08;
    const targetFreq = 90 + clamped * 120;
    this.bassGain.gain.setTargetAtTime(targetGain, now, 0.18);
    this.bassFilter.frequency.setTargetAtTime(targetFreq, now, 0.18);
  }

  public setHoldCharge(progress: number): void {
    if (!this.ctx || !this.holdGain || !this.holdOsc) return;
    const clamped = Math.max(0, Math.min(1, progress));
    const now = this.ctx.currentTime;
    const targetGain = clamped > 0.01 ? 0.01 + clamped * 0.14 : 0.0001;
    const targetFreq = 64 + clamped * 96;
    this.holdGain.gain.setTargetAtTime(targetGain, now, 0.06);
    this.holdOsc.frequency.setTargetAtTime(targetFreq, now, 0.06);

    // Push the fire bed up while holding
    if (this.crackleGain) {
      const fireGain = 0.22 + clamped * 0.28;
      this.crackleGain.gain.setTargetAtTime(fireGain, now, 0.08);
    }
  }

  public playBlazePayoff(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    this.setHoldCharge(0);

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.75);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.32, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.95);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 1);

    if (this.crackleGain) {
      this.crackleGain.gain.setTargetAtTime(0.38, now, 0.25);
    }
    if (this.hissGain) {
      this.hissGain.gain.setTargetAtTime(0.04, now, 0.25);
    }
  }

  public toggleMute(): void {
    this.muted = !this.muted;

    if (!this.initialized) {
      // Preference-only until strike unlocks AudioContext
      this.emit();
      return;
    }

    if (this.ctx && this.masterGain) {
      if (this.ctx.state === 'suspended' && !this.muted) {
        void this.ctx.resume();
      }
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.9, this.ctx.currentTime, 0.08);
    }
    this.emit();
  }
}
