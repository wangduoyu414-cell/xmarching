/** Ephemeral per-account list state; never store search text or record data in URLs/storage. */
export function navigationOwner(me: { id: string; permissions: readonly string[] } | null) {
  return me ? JSON.stringify([me.id, [...me.permissions].sort()]) : 'signed-out';
}

/** Keep nested records and preset queues separate even when they share a list endpoint. */
export function resourceListScope(
  pathname: string,
  list: string,
  keys: object = {},
  presets: object = {},
  navigationKey?: string,
) {
  const ordered = (values: object) =>
    Object.entries(values).sort(([left], [right]) => left.localeCompare(right));
  return JSON.stringify(['desk', pathname, list, ordered(keys), ordered(presets), navigationKey]);
}

export function createNavigationMemory() {
  let owner = '';
  const records = new Map<string, { value: unknown; savedAt: number }>();
  const activate = (next: string) => {
    if (next !== owner) {
      records.clear();
      owner = next;
    }
  };
  return {
    read<T>(next: string, scope: string): T | undefined {
      activate(next);
      const record = records.get(scope);
      if (!record || Date.now() - record.savedAt > 30 * 60_000) {
        records.delete(scope);
        return undefined;
      }
      return structuredClone(record.value) as T;
    },
    write<T>(next: string, scope: string, value: T) {
      activate(next);
      records.delete(scope);
      records.set(scope, { value: structuredClone(value), savedAt: Date.now() });
      if (records.size > 50) records.delete(records.keys().next().value!);
    },
    clear() {
      records.clear();
      owner = '';
    },
  };
}
export const navigationMemory = createNavigationMemory();
