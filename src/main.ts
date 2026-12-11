import './styles/main.css';
import { resolveExperienceConfig } from './services/dateGate';
import { AudioEngine } from './services/audioEngine';
import { EmberCanvas } from './services/emberCanvas';
import { SpotifyTrack } from './services/spotifyTrack';
import { StrikeController } from './experience/strikeController';
import { ThermalScroll } from './experience/thermalScroll';
import { HoldCloseController } from './experience/holdCloseController';

function mustGet<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) {
    throw new Error(`Missing required element #${id}`);
  }
  return el as T;
}

function showErrorState(): void {
  document.body.classList.add('is-dark');
  const darkEl = document.getElementById('screen-dark');
  const flowEl = document.getElementById('experience-flow');
  const postEl = document.getElementById('view-post-event');
  const errEl = document.getElementById('view-error');
  if (darkEl) darkEl.hidden = true;
  if (flowEl) flowEl.hidden = true;
  if (postEl) postEl.hidden = true;
  if (errEl) errEl.hidden = false;
}

function bootstrap(): void {
  const config = resolveExperienceConfig();

  const retryBtn = document.getElementById('retry-button');
  if (retryBtn) {
    retryBtn.addEventListener('click', () => {
      const url = new URL(window.location.href);
      url.searchParams.delete('preview');
      window.location.href = url.toString();
    });
  }

  if (config.mode === 'error') {
    showErrorState();
    return;
  }

  if (config.mode === 'post-event') {
    document.body.classList.add('is-dark');
    const darkEl = mustGet<HTMLElement>('screen-dark');
    const postEl = mustGet<HTMLElement>('view-post-event');
    darkEl.hidden = true;
    postEl.hidden = false;
    return;
  }

  if (config.reducedMotion) {
    document.body.classList.add('is-reduced-motion');
  }

  const audio = new AudioEngine();
  // Defer fire SFX fetch until after first paint so images win the network
  window.setTimeout(() => audio.preload(), 400);
  const spotify = new SpotifyTrack();
  const emberCanvas = new EmberCanvas(mustGet<HTMLCanvasElement>('ember-canvas'), config.reducedMotion);

  audio.onMute((muted) => spotify.setMuted(muted));

  const soundToggle = mustGet<HTMLButtonElement>('sound-toggle');
  const soundLabel = mustGet<HTMLElement>('sound-toggle-label');
  audio.subscribe((enabled) => {
    soundToggle.classList.toggle('is-on', enabled);
    soundToggle.setAttribute('aria-pressed', String(enabled));
    soundLabel.textContent = enabled ? 'SOUND ON' : 'SOUND OFF';
  });
  soundToggle.addEventListener('click', () => audio.toggleMute());

  const screenDark = mustGet<HTMLElement>('screen-dark');
  const experienceFlow = mustGet<HTMLElement>('experience-flow');
  const screenIgnition = mustGet<HTMLElement>('screen-ignition');
  const ignitionFlash = mustGet<HTMLElement>('ignition-flash');

  const thermalScroll = new ThermalScroll({
    rootEl: document.documentElement,
    soundsSectionEl: mustGet<HTMLElement>('screen-sounds'),
    thermalLines: Array.from(document.querySelectorAll<HTMLElement>('.thermal-line')),
    revealStages: Array.from(document.querySelectorAll<HTMLElement>('.reveal-stage')),
    tempBarEl: document.getElementById('temp-bar'),
    reducedMotion: config.reducedMotion,
    audio,
    spotify,
  });

  new HoldCloseController({
    buttonEl: mustGet<HTMLButtonElement>('lit-button'),
    labelEl: mustGet<HTMLElement>('lit-button-label'),
    hintEl: mustGet<HTMLElement>('hold-hint'),
    sectionEl: mustGet<HTMLElement>('screen-close'),
    floodEl: mustGet<HTMLElement>('hold-flood'),
    riseEl: mustGet<HTMLElement>('hold-rise'),
    reducedMotion: config.reducedMotion,
    audio,
    embers: emberCanvas,
  });

  const revealExperience = (originX: number, originY: number): void => {
    const xPct = `${Math.round((originX / Math.max(1, window.innerWidth)) * 100)}%`;
    const yPct = `${Math.round((originY / Math.max(1, window.innerHeight)) * 100)}%`;
    document.documentElement.style.setProperty('--ignite-x', xPct);
    document.documentElement.style.setProperty('--ignite-y', yPct);

    spotify.prime();
    spotify.setMuted(audio.isMuted());

    if (!config.reducedMotion) {
      ignitionFlash.classList.add('is-blooming');
    }

    experienceFlow.hidden = false;
    document.body.classList.remove('is-dark');
    screenDark.classList.add('is-hidden');
    screenIgnition.classList.add('is-entering');

    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        experienceFlow.classList.add('is-visible');
        thermalScroll.start();
      });
    });
  };

  new StrikeController({
    stripEl: mustGet<HTMLElement>('strike-strip'),
    sparkEl: mustGet<HTMLElement>('strike-spark'),
    hintEl: mustGet<HTMLElement>('strike-hint'),
    reducedMotion: config.reducedMotion,
    audio,
    embers: emberCanvas,
    onIgnite: revealExperience,
  });

  const supportsWebp = (): boolean => {
    try {
      return document.createElement('canvas').toDataURL('image/webp').startsWith('data:image/webp');
    } catch {
      return false;
    }
  };
  const webp = supportsWebp();
  const preload = (src: string): void => {
    const img = new Image();
    img.decoding = 'async';
    img.src = src;
  };
  // Portal already preloaded in <head>; warm later stages after idle
  const warmLater = (): void => {
    preload(webp ? '/assets/silhouette-backlit.webp' : '/assets/silhouette-backlit.jpg');
    preload(webp ? '/assets/neon-doodle-face.webp' : '/assets/neon-doodle-face.png');
  };
  const ric = (window as Window & { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number })
    .requestIdleCallback;
  if (typeof ric === 'function') {
    ric(warmLater, { timeout: 2500 });
  } else {
    window.setTimeout(warmLater, 1200);
  }

  if (config.skipStrike) {
    revealExperience(window.innerWidth * 0.5, window.innerHeight * 0.9);
  }
}

window.addEventListener('error', (event) => {
  // Ignore third-party / Spotify embed failures — don't torch the invite
  const src = event.filename || '';
  if (src.includes('spotify.com') || src.includes('scdn.co')) return;
  if (document.getElementById('experience-flow')?.classList.contains('is-visible')) return;
  showErrorState();
});

try {
  bootstrap();
} catch {
  showErrorState();
}
