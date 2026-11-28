export const PLAY_KEY = (userId: string) => 'course-play:' + userId;
export const PLAY_TTL_SEC = 6 * 3600;
export interface PlaybackState {
  token: string;
  lessonId: string;
  issuedAt: string;
}
export function playbackState(raw: string | null): PlaybackState | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as PlaybackState;
    if (
      !value ||
      !/^[0-9A-HJKMNP-TV-Z]{26}$/.test(value.token) ||
      !/^[0-9A-HJKMNP-TV-Z]{26}$/.test(value.lessonId) ||
      !Number.isFinite(Date.parse(value.issuedAt))
    )
      return null;
    return value;
  } catch {
    return null;
  }
}
