type Row = Record<string, unknown>;
export type ResultWorkspace = {
  working: Row[];
  official: Row[];
  revision: string;
  hasDraft: boolean;
};
const fields = ['place', 'totalScore', 'award', 'awardLabel', 'showId', 'captions'];
function canonical(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(canonical);
  if (v && typeof v === 'object')
    return Object.fromEntries(
      Object.entries(v)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, val]) => [k, canonical(val)]),
    );
  return v ?? null;
}
function key(row: Row) {
  return String(row.divisionCode ?? '').toLowerCase() + ':' + String(row.teamId);
}
export function resultChanges(before: Row[], after: Row[]) {
  const base = new Map(before.map((r) => [key(r), r]));
  const pending = new Map(after.map((r) => [key(r), r]));
  const keys = new Set([...base.keys(), ...pending.keys()]);
  return Array.from(keys, (k) => {
    const from = base.get(k),
      to = pending.get(k);
    const changed = fields.filter(
      (f) => JSON.stringify(canonical(from?.[f])) !== JSON.stringify(canonical(to?.[f])),
    );
    return { key: k, from, to, changed };
  }).filter((c) => c.changed.length > 0 || !c.from || !c.to);
}
