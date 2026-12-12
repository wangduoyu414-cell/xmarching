import Decimal from 'decimal.js';

export type OfficialSortBy = 'LATEST' | 'AVG_LAST_3';
type Score = { teamId: string; eventId: string; totalScore: number | Decimal };

/** Events are ordered by start time descending, then ID ascending. Each event
 * contributes only its best score for the team, including on the all-division board. */
export function officialRanking<T extends { id: string }>(
  events: readonly { id: string }[],
  results: readonly Score[],
  teams: readonly T[],
  sortBy: OfficialSortBy,
) {
  const byEvent = new Map<string, Map<string, number>>();
  for (const result of results) {
    const best = byEvent.get(result.eventId) ?? new Map<string, number>();
    const prior = best.get(result.teamId);
    const value = Number(result.totalScore);
    if (prior === undefined || value > prior) best.set(result.teamId, value);
    byEvent.set(result.eventId, best);
  }
  const byTeam = new Map<string, number[]>();
  for (const event of events) {
    for (const [teamId, score] of byEvent.get(event.id) ?? []) {
      const scores = byTeam.get(teamId) ?? [];
      scores.push(score);
      byTeam.set(teamId, scores);
    }
  }
  const rows = teams.flatMap((team) => {
    const scores = byTeam.get(team.id);
    if (!scores) return [];
    const recent = scores.slice(0, 3);
    const avgLast3 = recent
      .reduce((total, score) => total.plus(score), new Decimal(0))
      .div(recent.length)
      .toDecimalPlaces(3, Decimal.ROUND_HALF_UP)
      .toNumber();
    return [{ team, latestScore: scores[0], avgLast3, eventsCount: scores.length }];
  });
  const field = sortBy === 'LATEST' ? 'latestScore' : 'avgLast3';
  rows.sort((a, b) => b[field] - a[field] || a.team.id.localeCompare(b.team.id));
  let rank = 0;
  return rows.map((row, index) => {
    if (!index || row[field] !== rows[index - 1][field]) rank = index + 1;
    return { ...row, rank };
  });
}
