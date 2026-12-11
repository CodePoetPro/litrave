/** EF Moon — Me Gan Gan (Na Me Gan Gan) via Spotify CDN preview. */
export const SPOTIFY_TRACK_ID = '11FIkIgmpU9IViyh7li1gZ';
export const SPOTIFY_TRACK_URL = `https://open.spotify.com/track/${SPOTIFY_TRACK_ID}`;
export const SPOTIFY_PREVIEW_URL =
  'https://p.scdn.co/mp3-preview/6dfc3e9de6c1591480c76ea26d99d0d4bfc68ae1';
export const SPOTIFY_TRACK_LABEL = 'EF Moon — Me Gan Gan';

const MAX_VOLUME = 0.78;
const PLAY_THRESHOLD = 0.04;
const PAUSE_THRESHOLD = 0.02;

/**
 * Plays Me Gan Gan under the genres screen.
 * Volume ramps with scroll proximity — fade up on enter, fade down on leave.
 */
export class SpotifyTrack {
  private audio: HTMLAudioElement;
  private muted = false;
  private primed = false;
  private targetIntensity = 0;
  private displayVolume = 0;
  private rafId: number | null = null;
  private playing = false;

  constructor() {
    this.audio = new Audio(SPOTIFY_PREVIEW_URL);
    this.audio.preload = 'auto';
    this.audio.loop = true;
    this.audio.crossOrigin = 'anonymous';
    this.audio.volume = 0;
  }

  /** Unlock playback from the strike gesture. */
  public prime(): void {
    if (this.primed) return;
    this.primed = true;
    this.audio.load();
    this.audio.muted = true;
    void this.audio
      .play()
      .then(() => {
        this.audio.pause();
        this.audio.currentTime = 0;
        this.audio.muted = false;
        this.audio.volume = 0;
      })
      .catch(() => {
        this.audio.muted = false;
        this.audio.volume = 0;
      });
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted) {
      this.targetIntensity = 0;
      this.ensureRamp();
      return;
    }
    // Resume toward last proximity once unmuted (caller may also push intensity)
    this.ensureRamp();
  }

  /**
   * 0 → silent / fading out, 1 → full volume under the genres page.
   * Driven continuously by scroll — no hard play/pause cut.
   */
  public setIntensity(intensity: number): void {
    this.targetIntensity = Math.max(0, Math.min(1, intensity));
    this.ensureRamp();
  }

  /** @deprecated use setIntensity — kept as a thin wrapper for boolean callers */
  public setSoundsActive(active: boolean): void {
    this.setIntensity(active ? 1 : 0);
  }

  private ensureRamp(): void {
    if (this.rafId !== null) return;
    this.rafId = requestAnimationFrame(this.tick);
  }

  private tick = (): void => {
    this.rafId = null;

    const desired = this.muted ? 0 : this.targetIntensity * MAX_VOLUME;
    // Smooth volume glide (~180–250ms feel)
    const gain = 0.12;
    this.displayVolume += (desired - this.displayVolume) * gain;

    if (Math.abs(desired - this.displayVolume) < 0.002) {
      this.displayVolume = desired;
    }

    this.audio.volume = Math.max(0, Math.min(1, this.displayVolume));

    if (!this.muted && this.displayVolume > PLAY_THRESHOLD) {
      if (!this.playing) {
        this.playing = true;
        this.audio.muted = false;
        void this.audio.play().catch(() => {
          this.playing = false;
        });
      }
    } else if (this.displayVolume <= PAUSE_THRESHOLD) {
      if (this.playing) {
        this.playing = false;
        this.audio.pause();
      }
      this.audio.volume = 0;
      this.displayVolume = 0;
    }

    const stillMoving = Math.abs(desired - this.displayVolume) >= 0.002;
    if (stillMoving || (this.playing && this.displayVolume > PAUSE_THRESHOLD && desired === 0)) {
      this.ensureRamp();
    }
  };
}
