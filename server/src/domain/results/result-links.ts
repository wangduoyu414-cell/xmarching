import { BizException } from '../../common/errors/biz.exception';
import { validateLText } from '../../common/i18n';
import { Event, type EventResult, Prisma } from '../../generated/prisma/client';
import { resultKey, sameResultContent } from './result-revisions';
import type { ResultInputDto } from './result.dto';

export async function suggestedShows(
  tx: Prisma.TransactionClient,
  eventId: string,
  teamIds?: string[],
) {
  const registrations = await tx.registration.findMany({
    where: {
      targetType: 'EVENT',
      targetId: eventId,
      teamId: teamIds ? { in: teamIds } : { not: null },
      showId: { not: null },
      status: { in: ['AWAITING_PAYMENT', 'CONFIRMED'] },
    },
    select: { teamId: true, showId: true },
    orderBy: [{ approvedAt: 'desc' }, { id: 'desc' }],
  });
  const shows = new Map<string, string>();
  for (const { teamId, showId } of registrations)
    if (teamId && showId && !shows.has(teamId)) shows.set(teamId, showId);
  return shows;
}

export async function resultValidator(
  tx: Prisma.TransactionClient,
  event: Pick<Event, 'seasonId' | 'divisions'>,
  items: ResultInputDto[],
  previous: { teamId: string; divisionCode: string | null; showId: string | null }[],
  suggested: Map<string, string>,
  restricted?: ReadonlyMap<string, EventResult>,
) {
  const divisions = new Map(
    (event.divisions as { code: string }[]).map((d) => [d.code.toLowerCase(), d.code]),
  );
  const prior = new Map(previous.map((row) => [resultKey(row), row.showId]));
  const linkedShow = (input: ResultInputDto) => {
    if (input.showId !== undefined) return input.showId;
    const key = resultKey(input);
    const retained = restricted?.get(key);
    return retained ? retained.showId : (prior.get(key) ?? suggested.get(input.teamId) ?? null);
  };
  const teamIds = [...new Set(items.map((item) => item.teamId))];
  const showIds = [
    ...new Set(
      items.flatMap((r) => {
        const id = linkedShow(r);
        return id ? [id] : [];
      }),
    ),
  ];
  const [teams, shows, locales] = await Promise.all([
    tx.team.findMany({ where: { id: { in: teamIds }, deletedAt: null }, select: { id: true } }),
    tx.show.findMany({
      where: { id: { in: showIds }, seasonId: event.seasonId, deletedAt: null, mergedIntoId: null },
      select: { id: true, teamId: true },
    }),
    tx.locale.findMany(),
  ]);
  const knownTeams = new Set(teams.map((t) => t.id));
  const showOwners = new Map(shows.map((s) => [s.id, s.teamId]));
  return (input: ResultInputDto) => {
    const item = {
      ...input,
      showId: linkedShow(input),
      award: input.award ?? null,
      awardLabel: (input.awardLabel && Object.values(input.awardLabel).some(Boolean)
        ? input.awardLabel
        : Prisma.DbNull) as Prisma.InputJsonValue | typeof Prisma.DbNull,
      captions: input.captions as unknown as Prisma.InputJsonValue,
    };
    const retained = restricted?.get(resultKey(input));
    // A withdrawn result can outlive its programme or division. Only its original values qualify.
    const historical = retained && sameResultContent(retained, item) ? retained : undefined;
    const divisionCode =
      historical?.divisionCode ?? divisions.get((input.divisionCode ?? '').toLowerCase()) ?? '';
    if (input.divisionCode && !divisionCode)
      throw new BizException('VALIDATION_FAILED', 400, [
        { field: 'divisionCode', message: 'Unknown event division' },
      ]);
    if (!knownTeams.has(input.teamId))
      throw new BizException('VALIDATION_FAILED', 400, [
        { field: 'teamId', message: 'Team not found' },
      ]);
    if (!historical && item.showId && showOwners.get(item.showId) !== input.teamId)
      throw new BizException('VALIDATION_FAILED');
    for (const caption of input.captions)
      validateLText(caption.name, locales, true, 'captions.' + caption.code + '.name');
    if (input.awardLabel) validateLText(input.awardLabel, locales, false, 'awardLabel');
    return { ...item, divisionCode };
  };
}
