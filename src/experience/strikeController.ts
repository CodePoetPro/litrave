import { AudioEngine } from '../services/audioEngine';
import { EmberCanvas } from '../services/emberCanvas';

export interface StrikeControllerOptions {
  stripEl: HTMLElement;
  sparkEl: HTMLElement;
  hintEl: HTMLElement;
  reducedMotion: boolean;
  audio: AudioEngine;
  embers: EmberCanvas;
  onIgnite: (originX: number, originY: number) => void;
}

export class StrikeController {
  private stripEl: HTMLElement;
  private sparkEl: HTMLElement;
  private hintEl: HTMLElement;
  private reducedMotion: boolean;
  private audio: AudioEngine;
  private embers: EmberCanvas;
  private onIgnite: (originX: number, originY: number) => void;

  private dragging = false;
  private ignited = false;
  private finishing = false;
  private startX = 0;
  private startTime = 0;
  private maxProgress = 0;
  private hintTimer: number | null = null;

  constructor(opts: StrikeControllerOptions) {
    this.stripEl = opts.stripEl;
    this.sparkEl = opts.sparkEl;
    this.hintEl = opts.hintEl;
    this.reducedMotion = opts.reducedMotion;
    this.audio = opts.audio;
    this.embers = opts.embers;
    this.onIgnite = opts.onIgnite;

    if (this.reducedMotion) {
      this.hintEl.textContent = 'Tap to light it.';
      this.hintEl.classList.add('is-visible');
    } else {
      this.hintTimer = window.setTimeout(() => {
        if (!this.ignited) {
          this.hintEl.classList.add('is-visible');
        }
      }, 3000);
    }

    this.bindEvents();
  }

  private bindEvents(): void {
    this.stripEl.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerUp);
    this.stripEl.addEventListener('keydown', this.handleKeyDown);
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (this.ignited || this.finishing) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      const rect = this.stripEl.getBoundingClientRect();
      this.finishStrike(rect.left + rect.width * 0.92, rect.top + rect.height * 0.5);
    }
  };

  private handlePointerDown = (e: PointerEvent): void => {
    if (this.ignited || this.finishing) return;
    this.dragging = true;
    this.startX = e.clientX;
    this.startTime = performance.now();
    this.maxProgress = 0;
    this.stripEl.classList.add('is-striking');
    try {
      this.stripEl.setPointerCapture(e.pointerId);
    } catch {
      // Ignore capture errors on synthetic events
    }
    this.embers.spawnTrail(e.clientX, e.clientY);
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (!this.dragging || this.ignited || this.finishing) return;
    const rect = this.stripEl.getBoundingClientRect();
    const dx = Math.abs(e.clientX - this.startX);
    const progress = Math.max(0, Math.min(1, dx / (rect.width * 0.52)));
    this.maxProgress = Math.max(this.maxProgress, progress);

    const relX = Math.max(18, Math.min(rect.width - 18, e.clientX - rect.left));
    this.sparkEl.style.left = `${relX}px`;
    this.stripEl.style.setProperty('--strike-progress', progress.toFixed(3));

    if (progress > 0.08) {
      this.embers.spawnTrail(e.clientX, e.clientY);
    }

    const elapsed = Math.max(16, performance.now() - this.startTime);
    const velocity = dx / elapsed; // px/ms

    // Commit once the swipe is committed — then always run to the end
    if (progress >= 0.68 || (progress >= 0.4 && velocity > 0.4)) {
      this.dragging = false;
      this.finishStrike(e.clientX, e.clientY);
    }
  };

  private handlePointerUp = (e: PointerEvent): void => {
    if (!this.dragging || this.ignited || this.finishing) return;
    this.dragging = false;
    this.stripEl.classList.remove('is-striking');

    const elapsed = performance.now() - this.startTime;
    const dx = Math.abs(e.clientX - this.startX);

    // Tap fallback (or reduced motion tap) ignites cleanly
    if (this.reducedMotion || (dx < 16 && elapsed < 420)) {
      this.finishStrike(e.clientX, e.clientY);
      return;
    }

    // Nearly complete swipe — finish to the end
    if (this.maxProgress >= 0.48) {
      this.finishStrike(e.clientX, e.clientY);
      return;
    }

    // Incomplete swipe: reset spark and surface tap fallback hint
    this.stripEl.style.setProperty('--strike-progress', '0');
    this.sparkEl.style.left = '24px';
    this.hintEl.textContent = 'Tap to light it.';
    this.hintEl.classList.add('is-visible');
  };

  /** Animate the spark all the way to the end, then ignite. */
  private finishStrike(_fromX: number, fromY: number): void {
    if (this.ignited || this.finishing) return;
    this.finishing = true;
    this.dragging = false;
    this.stripEl.classList.add('is-striking');

    const rect = this.stripEl.getBoundingClientRect();
    const endX = rect.left + rect.width - 22;
    const endY = rect.top + rect.height * 0.5;
    const startLeft = Number.parseFloat(this.sparkEl.style.left) || 24;
    const endLeft = rect.width - 22;
    const startProgress = Number.parseFloat(
      this.stripEl.style.getPropertyValue('--strike-progress') || '0',
    );
    const duration = this.reducedMotion ? 40 : 220;
    const t0 = performance.now();

    const step = (now: number): void => {
      const t = Math.min(1, (now - t0) / duration);
      const ease = 1 - Math.pow(1 - t, 3);
      const left = startLeft + (endLeft - startLeft) * ease;
      const progress = startProgress + (1 - startProgress) * ease;
      this.sparkEl.style.left = `${left}px`;
      this.stripEl.style.setProperty('--strike-progress', progress.toFixed(3));

      if (t < 0.85 && Math.random() > 0.4) {
        this.embers.spawnTrail(
          rect.left + left,
          endY + (Math.random() - 0.5) * 10,
        );
      }

      if (t < 1) {
        requestAnimationFrame(step);
        return;
      }

      this.triggerIgnition(endX, fromY || endY);
    };

    requestAnimationFrame(step);
  }

  private triggerIgnition(x: number, y: number): void {
    if (this.ignited) return;
    this.ignited = true;
    this.finishing = false;

    if (this.hintTimer !== null) {
      window.clearTimeout(this.hintTimer);
    }

    this.stripEl.style.setProperty('--strike-progress', '1');
    this.sparkEl.style.left = `${this.stripEl.getBoundingClientRect().width - 22}px`;
    this.stripEl.classList.remove('is-striking');
    this.stripEl.classList.add('is-ignited');

    if ('vibrate' in navigator) {
      try {
        navigator.vibrate([18, 25, 35]);
      } catch {
        // Ignore haptics errors
      }
    }

    this.audio.unlockAndStrike();
    this.embers.burst(x, y, 34);
    this.onIgnite(x, y);
  }
}
