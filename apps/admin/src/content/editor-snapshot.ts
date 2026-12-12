export interface EditorSnapshot<T> {
  scope: string;
  record: T | undefined;
}

/** Keep the version the visible form was based on until the user accepts a reload. */
export function reconcileEditorSnapshot<T extends { version: number }>(
  previous: EditorSnapshot<T>,
  scope: string,
  incoming: T | undefined,
  dirty: boolean,
): EditorSnapshot<T> {
  if (previous.scope !== scope) return { scope, record: incoming };
  if (!incoming || dirty || (previous.record && incoming.version < previous.record.version))
    return previous;
  return previous.record === incoming ? previous : { scope, record: incoming };
}
