'use client';

import { type SyntheticEvent, useCallback, useReducer } from 'react';
import { reviewMedia } from '@/lib/review-recheck';

export function useReviewMetadata() {
  const [state, report] = useReducer(reviewMedia, {
    revision: 0,
    playerKey: 0,
    failed: false,
  });
  const reset = useCallback(() => report('reset'), []);
  const update = (player: HTMLMediaElement, loaded: boolean) => {
    if (!player.error && player.readyState >= 1)
      report({ loaded, duration: player.duration * 1000 });
  };
  return {
    ...state,
    reset,
    reload: () => report('retry'),
    loaded: (player: HTMLMediaElement) => update(player, true),
    events: {
      onLoadStart: reset,
      onEmptied: reset,
      onError: () => report('failed'),
      onDurationChange: (event: SyntheticEvent<HTMLMediaElement>) =>
        update(event.currentTarget, false),
    },
  };
}
