type Story = { year: string; title: string; text: string }[];
type Lesson = { title: string; instructions: string };
type ValueByKind = {
  text: string;
  preset: string;
  story: Story;
  image: { from: number; alt: string };
  event: { choice: number };
  lesson: Lesson;
};
type Format =
  | { kind: 'preset'; current: string; choices: { key: string; label: string }[] }
  | { kind: 'text'; text: string; max: number }
  | { kind: 'story'; nodes: Story }
  | { kind: 'image'; aspect: string; reusable: boolean; alt: string }
  | { kind: 'event'; choices: string[]; choice: number }
  | ({ kind: 'lesson'; subject: string; target: string; mode: string; notes: string } & Lesson);
export type WorkItem = { position: string; label: string; version: number } & Format;
export const staffWork = [
  'article',
  'event',
  'schedule',
  'registration',
  'result',
  'course',
  'camp',
  'enrollment',
  'homework',
  'review',
  'live',
  'attendance',
  'membership',
  'product',
  'message',
  'order',
  'drive',
  'finance',
  'report',
  'feedback',
  'new_article',
  'new_course',
  'new_event',
] as const;
export type Workspace = {
  schema: 'xmarching.workspace.v1';
  batch: string;
  expiresAt: string;
  locale: string;
  work: 'website' | 'lesson' | (typeof staffWork)[number];
  items: (WorkItem & { row: number })[];
};
type Candidate = {
  [K in keyof ValueByKind]: { kind: K; value: ValueByKind[K] };
}[keyof ValueByKind];
export type ProposedEdit = Candidate & { row: number };
export const workBytes = 512 * 1024;
export const workLimit = 20;
export function makeWorkspace(
  work: Workspace['work'],
  locale: string,
  items: WorkItem[],
  now: number,
): Workspace {
  if (
    !items.length ||
    items.length > workLimit ||
    (work !== 'website' && work !== 'lesson' && items.some((item) => item.kind !== 'text')) ||
    items.some((item) => (item.kind === 'lesson') !== (work === 'lesson')) ||
    (work === 'lesson' && items.length !== 1)
  )
    throw new Error('Invalid selection');
  const job: Workspace = {
    schema: 'xmarching.workspace.v1',
    batch: crypto.randomUUID(),
    expiresAt: new Date(now + 30 * 60_000).toISOString(),
    locale,
    work,
    items: items.map((item, index) => ({ ...item, row: index + 1 })),
  };
  if (new TextEncoder().encode(JSON.stringify(job)).length > workBytes)
    throw new Error('Batch too large');
  return job;
}
export function activeWorkspace(job: Workspace, now: number) {
  const left = Date.parse(job.expiresAt) - now;
  return left > 0 && left <= 30 * 60_000;
}

function exact(value: unknown, keys: string): value is Record<string, unknown> {
  return (
    !!value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.keys(value).sort().join(' ') === keys &&
    Object.keys(value).length === keys.split(' ').length
  );
}
function copy(value: unknown, max: number, empty = false): value is string {
  return (
    typeof value === 'string' &&
    value.length <= max &&
    (empty || !!value.trim()) &&
    !/[\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(value.replace(/[\r\n\t]/g, ''))
  );
}
function edit(item: WorkItem, value: unknown, job: Workspace): Candidate | undefined {
  const kind = item.kind;
  switch (kind) {
    case 'preset':
      if (
        typeof value === 'string' &&
        value !== item.current &&
        item.choices.some((c) => c.key === value)
      )
        return { kind, value };
      break;
    case 'text':
      if (
        copy(value, item.max) &&
        (job.work === 'website' || !/[<>\p{Cc}\p{Cf}]/u.test(value)) &&
        !/<\s*[/!?a-zA-Z]/.test(value) &&
        (job.work !== 'website' ||
          value.replace(/[^<>]/g, '') === item.text.replace(/[^<>]/g, '')) &&
        item.text !== value
      )
        return { kind, value };
      break;
    case 'story':
      if (
        Array.isArray(value) &&
        value.length > 0 &&
        value.length <= 30 &&
        new TextEncoder().encode(JSON.stringify(value)).length <= 96 * 1024 &&
        value.every(
          (n) =>
            exact(n, 'text title year') &&
            typeof n.year === 'string' &&
            /^(?:\d{4})?$/.test(n.year) &&
            copy(n.title, 160) &&
            copy(n.text, 1200) &&
            !/[<>]/.test(n.title + n.text),
        ) &&
        (value.length !== item.nodes.length ||
          value.some((node, i) => {
            const original = item.nodes[i];
            return (
              node.title !== original.title ||
              node.year !== original.year ||
              node.text !== original.text
            );
          }))
      )
        return { kind, value: value.map(({ year, title, text }) => ({ year, title, text })) };
      break;
    case 'lesson':
      if (
        exact(value, 'instructions title') &&
        copy(value.title, 200) &&
        !/[\r\n]/.test(value.title) &&
        copy(value.instructions, 2000) &&
        (value.title.trim() !== item.title || value.instructions.trim() !== item.instructions)
      )
        return {
          kind,
          value: { title: value.title.trim(), instructions: value.instructions.trim() },
        };
      break;
    case 'image':
      if (
        exact(value, 'alt from') &&
        typeof value.from === 'number' &&
        copy(value.alt, 160, true) &&
        !/[<>]/.test(value.alt)
      ) {
        const source = job.items.find((i) => i.row === value.from);
        if (
          source?.kind === 'image' &&
          source.reusable &&
          source.aspect === item.aspect &&
          (source !== item || value.alt.trim() !== item.alt)
        )
          return { kind, value: { from: value.from, alt: value.alt.trim() } };
      }
      break;
    case 'event':
      if (
        exact(value, 'choice') &&
        typeof value.choice === 'number' &&
        Number.isInteger(value.choice) &&
        value.choice >= 1 &&
        value.choice <= item.choices.length &&
        value.choice !== item.choice
      )
        return { kind, value: { choice: value.choice } };
  }
}

export function readProposal(
  text: string,
  job: Workspace,
  now: number,
  english = false,
): ProposedEdit[] {
  const fail = (cn: string, en: string): never => {
    throw new Error(english ? en : cn);
  };
  if (!activeWorkspace(job, now))
    return fail('本批已过期，请重新选取。', 'Batch expired. Start again.');
  if (new TextEncoder().encode(text).length > workBytes)
    return fail('建议超过 512 KiB，请缩小范围。', 'Proposal exceeds 512 KiB.');
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return fail('请载入完整的建议文件。', 'Load a complete proposal file.');
  }
  if (
    !exact(data, 'batch changes locale schema work') ||
    data.schema !== 'xmarching.proposal.v1' ||
    data.batch !== job.batch ||
    data.work !== job.work ||
    data.locale !== job.locale ||
    !Array.isArray(data.changes) ||
    !data.changes.length ||
    data.changes.length > job.items.length
  )
    return fail(
      '请核对批次、用途、语言和建议条数。',
      'Check the batch, task, language and number of changes.',
    );
  const used = new Set<number>();
  return data.changes.map((change: unknown) => {
    if (!exact(change, 'row value version'))
      return fail('建议字段不匹配。', 'Unexpected proposal fields.');
    const item = job.items.find((i) => i.row === change.row);
    if (!item || item.version !== change.version || used.has(item.row))
      return fail('存在重复、未选择或版本不符的条目。', 'Duplicate, unselected or outdated entry.');
    used.add(item.row);
    const result = edit(item, change.value, job);
    if (!result)
      return fail(
        '请检查第 ' + item.row + ' 项的格式、长度或重复内容。',
        'Check the format, size or unchanged value of row ' + item.row + '.',
      );
    return { ...result, row: item.row };
  });
}
