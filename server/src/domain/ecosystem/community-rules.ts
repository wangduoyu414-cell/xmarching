import { BizException } from '../../common/errors/biz.exception';
import { PlanAnchorDto, PolicyValueDto } from './shared.dto';

export const communityText = (input: string, max = 20000) => {
  const text = input.normalize('NFKC').trim();
  if (!text || text.length > max) throw new BizException('VALIDATION_FAILED');
  // The client renders restricted Markdown. Raw HTML and executable links are never accepted.
  if (/<\/?[a-z][^>]*>|(?:javascript|data|vbscript)\s*:/i.test(text))
    throw new BizException('VALIDATION_FAILED', 422, { field: 'body', reason: 'Unsafe markup' });
  return text;
};
export const communityNumbers = (value: PolicyValueDto) =>
  Object.fromEntries((value.fields ?? []).map((f) => [f.key, Number(f.value)]));
export function communityAnchor(anchor?: PlanAnchorDto, durationMs?: number) {
  if (!anchor) return;
  const end = anchor.endMs ?? anchor.startMs;
  if (end < anchor.startMs || (durationMs !== undefined && end > durationMs))
    throw new BizException('VALIDATION_FAILED', 422, { field: 'anchor' });
}
export function answerScore(
  useful: number,
  persona: { persona: string; verificationStatus: string },
  accepted: boolean,
  endorsed: boolean,
  config: Record<string, number>,
) {
  const verified = persona.verificationStatus === 'VERIFIED';
  const weight =
    verified && ['EXPERT', 'JUDGE'].includes(persona.persona)
      ? config.expertWeight
      : verified && ['TEACHER', 'COACH'].includes(persona.persona)
        ? config.teacherWeight
        : config.memberWeight;
  return (
    (useful + 1) *
    weight *
    (accepted ? config.acceptedWeight : 100) *
    (endorsed ? config.endorseWeight : 100)
  );
}
export function computedTrust(
  points: number,
  config: Record<string, number>,
  override: number | null,
) {
  if (override !== null) return override;
  for (let level = 4; level > 0; level--) if (points >= config['level' + level]) return level;
  return 0;
}
export function resultsMention(text: string, judgeNames: string[] = []) {
  return (
    /评委|打分|黑幕|评分|裁判|成绩|分数|排名|judge|scor(?:e|ing)|rigged|ranking|results/i.test(
      text,
    ) || judgeNames.some((name) => !!name.trim() && text.toLowerCase().includes(name.toLowerCase()))
  );
}
export function cooldownReview(
  text: string,
  releasedAt: Date | null,
  hours: number,
  now = new Date(),
  judgeNames: string[] = [],
) {
  return (
    !!releasedAt &&
    +now >= +releasedAt &&
    +now < +releasedAt + hours * 3600000 &&
    resultsMention(text, judgeNames)
  );
}
