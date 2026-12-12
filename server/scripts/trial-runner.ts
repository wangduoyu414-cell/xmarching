import { createHash } from 'node:crypto';
import { trialFixtures, trialManifestKey, type TrialRecord } from './trial-fixtures';
import { TrialError, type TrialMode, type TrialScenario } from './trial-safety';

export interface TrialStore {
  read(model: string, where: Record<string, unknown>): Promise<Record<string, unknown> | null>;
  create(model: string, data: Record<string, unknown>): Promise<void>;
  remove(model: string, where: Record<string, unknown>): Promise<number>;
}
type Manifest = {
  kind: 'XMARCHING_TRIAL_V1';
  scenario: TrialScenario;
  anchor: string;
  records: string[];
};
type ReportRow = {
  key: string;
  model: string;
  action: 'ADD' | 'EXISTS' | 'CONFLICT' | 'REMOVE' | 'MISSING';
  fields?: string[];
};
export type TrialReport = {
  scenario: TrialScenario;
  mode: TrialMode;
  anchor: string;
  rows: ReportRow[];
};

function canonical(value: unknown): unknown {
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') {
    // Prisma decimal values have a toJSON method; normalize them without logging values.
    if ('toJSON' in value && typeof value.toJSON === 'function') return value.toJSON();
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, item]) => [key, canonical(item)]),
    );
  }
  return value;
}
const same = (a: unknown, b: unknown) =>
  JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
const recordKey = (row: TrialRecord) => `${row.model}:${JSON.stringify(canonical(row.match))}`;
const fingerprint = (keys: string[]) =>
  createHash('sha256').update(JSON.stringify(keys)).digest('hex');

export async function trialRun(
  store: TrialStore,
  input: {
    scenario: TrialScenario;
    mode: TrialMode;
    anchor?: string;
    passwordHash?: string;
  },
): Promise<TrialReport> {
  const key = trialManifestKey(input.scenario);
  const saved = await store.read('siteSetting', { key });
  let manifest: Manifest | null = null;
  if (saved) {
    const value = saved.value as Partial<Manifest> | undefined;
    if (
      !value ||
      value.kind !== 'XMARCHING_TRIAL_V1' ||
      value.scenario !== input.scenario ||
      typeof value.anchor !== 'string' ||
      !Array.isArray(value.records) ||
      !value.records.every((entry) => typeof entry === 'string')
    )
      throw new TrialError('Trial ownership marker is invalid; no data was changed.');
    manifest = value as Manifest;
  }
  if (manifest && input.anchor && input.anchor !== manifest.anchor)
    throw new TrialError(
      'Existing scenario uses a different anchor. Reset that scenario before changing its dates.',
    );
  const anchor =
    manifest?.anchor ?? input.anchor ?? new Date().toISOString().slice(0, 10) + 'T12:00:00.000Z';
  const fixture = trialFixtures(input.scenario, anchor);
  const keys = fixture.records.map(recordKey);
  if (manifest && fingerprint(manifest.records) !== fingerprint(keys))
    throw new TrialError(
      'Trial ownership marker does not match this fixture version; refusing to adopt or delete records.',
    );
  const report: TrialReport = { scenario: input.scenario, mode: input.mode, anchor, rows: [] };
  for (const row of fixture.records) {
    const existing = await store.read(row.model, row.where);
    if (!existing) {
      let collision = false;
      for (const unique of row.unique) if (await store.read(row.model, unique)) collision = true;
      report.rows.push({
        key: row.key,
        model: row.model,
        action: collision ? 'CONFLICT' : input.mode === 'reset' ? 'MISSING' : 'ADD',
      });
      continue;
    }
    const expected = input.mode === 'reset' ? row.ownership : row.data;
    const fields = Object.keys(expected).filter((field) => !same(existing[field], expected[field]));
    if (!manifest || fields.length)
      report.rows.push({
        key: row.key,
        model: row.model,
        action: 'CONFLICT',
        fields: !manifest ? ['ownership'] : fields,
      });
    else
      report.rows.push({
        key: row.key,
        model: row.model,
        action: input.mode === 'reset' ? 'REMOVE' : 'EXISTS',
      });
  }
  if (input.mode === 'dry-run') return report;
  if (report.rows.some((row) => row.action === 'CONFLICT'))
    throw new TrialError(
      `Trial ${input.scenario} has conflicting records. Run --dry-run to inspect field names; nothing was changed.`,
    );
  if (input.mode === 'reset') {
    if (!manifest) return report;
    // Only exact keys recorded by this version can be removed. No LIKE/prefix/cascade cleanup.
    for (const row of [...fixture.records].reverse()) await store.remove(row.model, row.match);
    await store.remove('siteSetting', { key });
  } else {
    const missing = fixture.records.filter((_, index) => report.rows[index].action === 'ADD');
    if (missing.some((row) => row.model === 'user') && !input.passwordHash)
      throw new TrialError(
        'An environment-provided, hashed trial password is required for new users.',
      );
    if (!manifest) {
      const value: Manifest = {
        kind: 'XMARCHING_TRIAL_V1',
        scenario: input.scenario,
        anchor,
        records: keys,
      };
      await store.create('siteSetting', { key, value });
    }
    for (const row of missing)
      await store.create(row.model, {
        ...row.data,
        ...(row.model === 'user' ? { passwordHash: input.passwordHash } : {}),
      });
  }
  return report;
}
