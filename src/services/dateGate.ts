export type AppViewMode = 'live' | 'post-event' | 'error';

export interface ExperienceConfig {
  mode: AppViewMode;
  reducedMotion: boolean;
  skipStrike: boolean;
}

/**
 * LIT RAVE ends after the night of 28 December 2026 in Lagos (WAT, UTC+1).
 * Cutoff set to 06:00 WAT on 29 December 2026 so late-night guests still see the live invite.
 */
const POST_EVENT_CUTOFF_MS = Date.parse('2026-12-29T06:00:00+01:00');

export function resolveExperienceConfig(nowMs: number = Date.now()): ExperienceConfig {
  const params = new URLSearchParams(window.location.search);
  const preview = params.get('preview');
  const systemReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const reducedMotion = preview === 'reduced' || systemReducedMotion;

  if (preview === 'error') {
    return { mode: 'error', reducedMotion, skipStrike: false };
  }

  if (preview === 'post-event' || (preview !== 'live' && nowMs >= POST_EVENT_CUTOFF_MS)) {
    return { mode: 'post-event', reducedMotion, skipStrike: false };
  }

  return {
    mode: 'live',
    reducedMotion,
    skipStrike: params.get('ignited') === '1',
  };
}
