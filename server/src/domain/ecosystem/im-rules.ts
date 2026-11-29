import { PolicyValueDto } from './shared.dto';
import { quietWindows } from './policy-rules';
export function imQuiet(value: PolicyValueDto, now = new Date()) {
  const d = new Date(+now + 8 * 3600000),
    minute = d.getUTCHours() * 60 + d.getUTCMinutes();
  return quietWindows([value]).some((w) => minute >= w.startMinute && minute < w.endMinute);
}
export function imScopeAllows(
  choice: string | undefined,
  shared: { school: boolean; team: boolean; section: boolean },
) {
  return (
    choice === 'ALL' ||
    (choice === 'SCHOOL' && (shared.school || shared.team)) ||
    (choice === 'TEAM' && shared.team) ||
    (choice === 'SECTION' && shared.section)
  );
}
export function imMediaKind(mime: string) {
  return mime.startsWith('image/')
    ? 'IMAGE'
    : mime.startsWith('audio/')
      ? 'AUDIO'
      : mime.startsWith('video/')
        ? 'VIDEO'
        : 'FILE';
}
