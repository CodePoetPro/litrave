import { AudioEngine } from '../services/audioEngine';
import { EmberCanvas } from '../services/emberCanvas';

export interface HoldCloseOptions {
  buttonEl: HTMLButtonElement;
  labelEl: HTMLElement;
  hintEl: HTMLElement;
  sectionEl: HTMLElement;
  floodEl: HTMLElement;
  riseEl: HTMLElement;
  reducedMotion: boolean;
  audio: AudioEngine;
  embers: EmberCanvas;
}

const HOLD_DURATION_MS = 1150;

export class HoldCloseController {
  private buttonEl: HTMLButtonElement;
  private labelEl: HTMLElement;
  private hintEl: HTMLElement;
  private sectionEl: HTMLElement;
  private floodEl: HTMLElement;
  private riseEl: HTMLElement;
  private reducedMotion: boolean;
  private audio: AudioEngine;
  private embers: EmberCanvas;

  private holding = false;
  private completed = false;
  private holdStart = 0;
  private progress = 0;
  private rafId: number | null = null;

  constructor(opts: HoldCloseOptions) {
    this.buttonEl = opts.buttonEl;
    this.labelEl = opts.labelEl;
    this.hintEl = opts.hintEl;
    this.sectionEl = opts.sectionEl;
    this.floodEl = opts.floodEl;
    this.riseEl = opts.riseEl;
    this.reducedMotion = opts.reducedMotion;
    this.audio = opts.audio;
    this.embers = opts.embers;

    this.bindEvents();
  }

  private bindEvents(): void {
    this.buttonEl.addEventListener('pointerdown', this.startHold);
    window.addEventListener('pointerup', this.cancelHold);
    window.addEventListener('pointercancel', this.cancelHold);
    this.buttonEl.addEventListener('keydown', this.handleKeyDown);
    this.buttonEl.addEventListener('keyup', this.handleKeyUp);
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (this.completed) return;
    if ((e.key === ' ' || e.key === 'Enter') && !this.holding) {
      e.preventDefault();
      this.startHold();
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    if (e.key === ' ' || e.key === 'Enter') {
      this.cancelHold();
    }
  };

  private startHold = (e?: PointerEvent): void => {
    if (this.completed) return;
    if (e) {
      e.preventDefault();
      try {
        this.buttonEl.setPointerCapture(e.pointerId);
      } catch {
        // Ignore synthetic capture failures
      }
    }

    if (this.reducedMotion) {
      this.completeHold();
      return;
    }

    this.holding = true;
    this.holdStart = performance.now() - this.progress * HOLD_DURATION_MS;
    this.buttonEl.classList.add('is-holding');
    this.sectionEl.classList.add('is-holding');
    this.labelEl.textContent = 'LIGHTING…';
    this.hintEl.textContent = 'Keep holding.';
    this.tick();
  };

  private cancelHold = (): void => {
    if (!this.holding || this.completed) return;
    this.holding = false;
    this.buttonEl.classList.remove('is-holding');
    this.sectionEl.classList.remove('is-holding');
    this.labelEl.textContent = 'LIGHT ME UP.';
    this.hintEl.textContent = 'Press and hold.';
    this.audio.setHoldCharge(0);

    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

    // Ease the fire back down instead of snapping cold
    const cool = (): void => {
      if (this.holding || this.completed) return;
      this.progress = Math.max(0, this.progress - 0.045);
      this.applyProgress(this.progress);
      if (this.progress > 0.001) {
        this.rafId = requestAnimationFrame(cool);
      } else {
        this.progress = 0;
        this.applyProgress(0);
        this.rafId = null;
      }
    };
    this.rafId = requestAnimationFrame(cool);
  };

  private tick = (): void => {
    if (!this.holding || this.completed) return;
    const elapsed = performance.now() - this.holdStart;
    this.progress = Math.max(0, Math.min(1, elapsed / HOLD_DURATION_MS));
    this.applyProgress(this.progress);
    this.audio.setHoldCharge(this.progress);

    // Button-local sparks + fire seasoning rising from under the page
    if (Math.random() < 0.4) {
      const rect = this.buttonEl.getBoundingClientRect();
      this.embers.spawnTrail(
        rect.left + Math.random() * rect.width,
        rect.top + rect.height * 0.5,
      );
    }
    this.embers.riseFromBottom(this.progress);

    if (this.progress >= 1) {
      this.completeHold();
      return;
    }

    this.rafId = requestAnimationFrame(this.tick);
  };

  private applyProgress(p: number): void {
    const value = p.toFixed(3);
    this.buttonEl.style.setProperty('--hold-progress', value);
    this.floodEl.style.setProperty('--hold-progress', value);
    this.riseEl.style.setProperty('--hold-progress', value);
  }

  private completeHold(): void {
    if (this.completed) return;
    this.completed = true;
    this.holding = false;

    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

    this.applyProgress(1);
    this.buttonEl.classList.remove('is-holding');
    this.sectionEl.classList.remove('is-holding');
    this.buttonEl.classList.add('is-lit');

    if ('vibrate' in navigator) {
      try {
        navigator.vibrate([30, 20, 60]);
      } catch {
        // Ignore haptics errors
      }
    }

    const rect = this.buttonEl.getBoundingClientRect();
    this.audio.playBlazePayoff();
    this.embers.blaze(rect.left + rect.width * 0.5, rect.top + rect.height * 0.5);
    // Final surge of bottom fire
    for (let i = 0; i < 8; i++) {
      this.embers.riseFromBottom(1);
    }

    this.sectionEl.classList.add('is-ablaze');
    window.setTimeout(() => {
      this.sectionEl.classList.add('is-settled');
    }, this.reducedMotion ? 80 : 560);
  }
}
