import { comparisonDraft } from './drill-comparison';
import type { RawTimeline } from './drill-model';

export function teachingMapping(input: {
  raw: RawTimeline;
  teamId: string;
  allowedTeams: readonly string[];
  versionLabel: string;
  rightsConfirmed: boolean;
  members: readonly { memberId: string }[];
  seats: Readonly<Record<string, string>>;
}) {
  if (!input.rightsConfirmed || !input.allowedTeams.includes(input.teamId))
    throw new Error('请先确认自有工作稿的教学用途，并重新核对团队权限。');
  const versionLabel = input.versionLabel.trim();
  if (!versionLabel || versionLabel.length > 64)
    throw new Error('请填写 1 至 64 字的教学版本名称。');
  // Rejects purchased/licensed copies and duplicate performer or set IDs.
  const draft = comparisonDraft(input.raw);
  if (!draft.timeline.performers.length) throw new Error('工作稿还没有队员。');
  const active = new Set(input.members.map((m) => m.memberId));
  const used = new Set<string>();
  const seats = draft.timeline.performers.map((performer) => {
    const memberId = input.seats[performer.id];
    if (!memberId || !active.has(memberId))
      throw new Error(`队员 ${performer.id} 尚未匹配当前在团成员。`);
    if (used.has(memberId)) throw new Error('同一在团成员不能占用多个队形席位。');
    used.add(memberId);
    if (draft.timeline.sets.some((set) => !performer.positions[set.id]))
      throw new Error(`队员 ${performer.id} 存在未填写的点位，请先补齐。`);
    return { performerId: performer.id, memberId };
  });
  return {
    source: 'OWN_DRAFT' as const,
    purpose: 'TEAM_REHEARSAL' as const,
    teamId: input.teamId,
    versionLabel,
    seats,
  };
}
