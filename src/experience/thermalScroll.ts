import { AudioEngine } from '../services/audioEngine';
import { SpotifyTrack } from '../services/spotifyTrack';

export interface ThermalScrollOptions {
  rootEl: HTMLElement;
  soundsSectionEl: HTMLElement;
  thermalLines: HTMLElement[];
  revealStages: HTMLElement[];
  tempBarEl: HTMLElement | null;
  reducedMotion: boolean;
  audio: AudioEngine;
  spotify: SpotifyTrack;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function nearly(a: number, b: number, eps = 0.0015): boolean {
  return Math.abs(a - b) < eps;
}

export class ThermalScroll {
  private rootEl: HTMLElement;
  private soundsSectionEl: HTMLElement;
  private thermalLines: HTMLElement[];
  private revealStages: HTMLElement[];
  private tempBarEl: HTMLElement | null;
  private reducedMotion: boolean;
  private audio: AudioEngine;
  private spotify: SpotifyTrack;
  private rafPending = false;
  private active = false;
  private lightEl: HTMLElement | null;

  private displayTemp = 0;
  private displayHeats: number[];
  private displayLightY = 58;
  private displaySounds = 0;
  private settleGain = 0.14;

  constructor(opts: ThermalScrollOptions) {
    this.rootEl = opts.rootEl;
    this.soundsSectionEl = opts.soundsSectionEl;
    this.thermalLines = opts.thermalLines;
    this.revealStages = opts.revealStages;
    this.tempBarEl = opts.tempBarEl;
    this.reducedMotion = opts.reducedMotion;
    this.audio = opts.audio;
    this.spotify = opts.spotify;
    this.lightEl = document.querySelector('.ambient-light-source');
    this.displayHeats = this.thermalLines.map(() => 0);
    this.settleGain = this.reducedMotion ? 1 : 0.14;
  }

  public start(): void {
    if (this.active) return;
    this.active = true;
    window.addEventListener('scroll', this.scheduleUpdate, { passive: true });
    window.addEventListener('resize', this.scheduleUpdate, { passive: true });
    this.scheduleUpdate();
  }

  private scheduleUpdate = (): void => {
    if (this.rafPending) return;
    this.rafPending = true;
    requestAnimationFrame(() => {
      this.rafPending = false;
      const settled = this.update();
      // Keep easing after the finger lifts so heat/temp don't hard-stop
      if (!settled) this.scheduleUpdate();
    });
  };

  public update(): boolean {
    const vh = window.innerHeight || 844;
    const maxScroll = Math.max(1, document.documentElement.scrollHeight - vh);
    const scrollY = window.scrollY || window.pageYOffset || 0;
    const targetTemp = Math.max(0, Math.min(1, scrollY / maxScroll));
    const ease = this.settleGain;

    this.displayTemp = lerp(this.displayTemp, targetTemp, ease);
    this.rootEl.style.setProperty('--temp', this.displayTemp.toFixed(4));
    if (this.tempBarEl) {
      this.tempBarEl.style.transform = `scaleX(${Math.max(0.08, this.displayTemp).toFixed(3)})`;
    }

    const center = vh * 0.48;
    // Wider falloff = softer coal → white-hot handoff between lines
    const falloff = vh * 0.46;

    const targetLightY = 60 - this.displayTemp * 30;
    this.displayLightY = lerp(this.displayLightY, targetLightY, ease);
    if (this.lightEl) {
      this.lightEl.style.top = `${this.displayLightY.toFixed(2)}vh`;
      this.lightEl.style.opacity = String(0.28 + this.displayTemp * 0.72);
    }

    for (let i = 0; i < this.revealStages.length; i++) {
      const stage = this.revealStages[i];
      const rect = stage.getBoundingClientRect();
      // Enter earlier / leave later so reveals don't pop
      const visible = rect.top < vh * 0.92 && rect.bottom > vh * 0.08;
      const was = stage.classList.contains('is-inview');
      if (visible !== was) {
        stage.classList.toggle('is-inview', visible);
      }
    }

    let heatsSettled = true;
    for (let i = 0; i < this.thermalLines.length; i++) {
      const el = this.thermalLines[i];
      const rect = el.getBoundingClientRect();
      const elCenter = rect.top + rect.height * 0.5;
      const dist = Math.abs(elCenter - center);
      const raw = Math.max(0, 1 - dist / falloff);
      // Gentler ease — less sudden white-hot spike
      const targetHeat = this.reducedMotion
        ? raw > 0.12
          ? 1
          : 0
        : Math.pow(raw, 1.35);

      this.displayHeats[i] = lerp(this.displayHeats[i], targetHeat, ease);
      const heat = this.displayHeats[i];
      if (!nearly(heat, targetHeat)) heatsSettled = false;

      el.style.setProperty('--heat', heat.toFixed(3));
      const prev = el.dataset.heat;
      let next: string;
      if (heat > 0.72) next = 'hot';
      else if (heat > 0.28) next = 'ember';
      else next = 'coal';

      if (prev !== next) {
        el.dataset.heat = next;
        if (next === 'hot' && prev !== 'hot' && !this.reducedMotion) {
          el.classList.remove('is-igniting');
          void el.offsetWidth;
          el.classList.add('is-igniting');
          window.setTimeout(() => el.classList.remove('is-igniting'), 640);
        }
      }
    }

    const sRect = this.soundsSectionEl.getBoundingClientRect();
    const sCenter = sRect.top + sRect.height * 0.5;
    const sDist = Math.abs(sCenter - center);
    const targetSounds = Math.max(0, 1 - sDist / (vh * 0.85));
    this.displaySounds = lerp(this.displaySounds, targetSounds, ease);

    // Soft edge for fire ducking; music volume follows continuous proximity
    const soundsActive = sRect.top < vh * 0.78 && sRect.bottom > vh * 0.22;

    this.audio.setBassSwell(this.displaySounds);
    this.audio.setFireIntensity(this.displayTemp, soundsActive ? this.displaySounds : 0);
    // Fade Me Gan Gan up/down with how centered the genres page is
    this.spotify.setIntensity(this.displaySounds);

    const settled =
      heatsSettled &&
      nearly(this.displayTemp, targetTemp) &&
      nearly(this.displayLightY, targetLightY, 0.08) &&
      nearly(this.displaySounds, targetSounds);

    return settled;
  }
}
