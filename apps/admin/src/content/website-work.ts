import { designOptions } from '@xmarching/community-ui/website-design';
import {
  makeWorkspace,
  type WorkItem,
  type ProposedEdit,
  type Workspace,
} from '@xmarching/community-ui/workspace';
import {
  fieldLabel,
  sameStory,
  websiteDraft,
  websitePayload,
  changedField,
  type Field,
  type Value,
} from './website-fields';

export function eligiblePosition(f: Field, full: boolean) {
  if (f.legacy || f.draft?.reset || (f.restricted && !full)) return false;
  if (f.slot === 'home.partnerEvent') return !!f.events?.length;
  return !f.restricted || !!f.aspect || !!designOptions(f.slot);
}
function describe(f: Field): WorkItem {
  const d = websiteDraft(f);
  const details = { position: f.slot, label: fieldLabel(f), version: f.version };
  const options = designOptions(f.slot);
  if (options)
    return {
      ...details,
      kind: 'preset',
      current: d.text,
      choices: options.map((o) => ({ key: o.value, label: o.label[0] })),
    };
  if (d.nodes) return { ...details, kind: 'story', nodes: d.nodes };
  if (f.slot === 'home.partnerEvent')
    return {
      ...details,
      kind: 'event',
      choice: (f.events ?? []).findIndex((e) => e.id === d.eventId) + 1,
      choices: (f.events ?? []).map((e) => e.name + ' · ' + e.slug),
    };
  if (f.aspect)
    return { ...details, kind: 'image', aspect: f.aspect, alt: d.alt, reusable: !!d.image?.url };
  return {
    ...details,
    kind: 'text',
    text: d.text,
    max: Math.min(3000, Math.max(120, f.original.length * 4)),
  };
}
export function websiteWork(locale: string, fields: Field[], full: boolean, now: number) {
  if (
    fields.some((f) => !eligiblePosition(f, full)) ||
    new Set(fields.map((f) => f.slot)).size !== fields.length
  )
    throw new Error('Invalid positions');
  return makeWorkspace('website', locale, fields.map(describe), now);
}
export type Change = {
  field: Field;
  preview: Value;
  source?: Field;
  body: ReturnType<typeof websitePayload>;
};
export function websiteChanges(job: Workspace, fields: Field[], edits: ProposedEdit[]): Change[] {
  const changes: Change[] = [];
  for (const edit of edits) {
    const item = job.items[edit.row - 1];
    const field = fields[edit.row - 1];
    if (
      !item ||
      field?.slot !== item.position ||
      field.version !== item.version ||
      item.kind !== edit.kind ||
      edit.kind === 'lesson'
    )
      throw new Error('Selection changed');
    const draft = websiteDraft(field);
    let source: Field | undefined;
    switch (edit.kind) {
      case 'preset':
      case 'text':
        draft.text = edit.value;
        break;
      case 'story':
        draft.nodes = edit.value;
        break;
      case 'image':
        source = fields[edit.value.from - 1];
        draft.image = websiteDraft(source).image;
        if (!draft.image?.url || field.aspect !== source.aspect)
          throw new Error('Image unavailable');
        draft.alt = edit.value.alt;
        break;
      case 'event':
        draft.eventId = field.events?.[edit.value.choice - 1]?.id;
        if (!draft.eventId) throw new Error('Event unavailable');
        break;
    }
    if (!changedField(field, draft)) continue;
    const body = websitePayload(field, draft);
    const { version: _version, action: _action, ...preview } = body;
    changes.push({
      field,
      source,
      body,
      preview: { ...preview, url: draft.image?.url ?? undefined },
    });
  }
  return changes;
}

export function samePosition(f: Field, fresh: Field | undefined) {
  if (
    !fresh ||
    fresh.slot !== f.slot ||
    fresh.version !== f.version ||
    fresh.restricted !== f.restricted ||
    fresh.aspect !== f.aspect ||
    fresh.original !== f.original ||
    f.events?.length !== fresh.events?.length ||
    f.events?.some(({ id, name, slug }, i) => {
      const other = fresh.events?.[i];
      return !other || other.id !== id || other.name !== name || other.slug !== slug;
    })
  )
    return false;
  const a = websiteDraft(f),
    b = websiteDraft(fresh);
  return (
    a.text === b.text &&
    a.alt === b.alt &&
    a.image?.id === b.image?.id &&
    !!a.image?.url === !!b.image?.url &&
    a.eventId === b.eventId &&
    sameStory(a.nodes, b.nodes)
  );
}
export function matchesSave(change: Change, saved: Field | undefined) {
  const { field, body } = change;
  const draft = saved?.draft;
  if (
    !saved ||
    saved.slot !== field.slot ||
    saved.version !== field.version + 1 ||
    !draft ||
    draft.reset
  )
    return false;
  if (body.nodes) return sameStory(draft.nodes, body.nodes);
  if (body.fileId) return draft.fileId === body.fileId && draft.alt === body.alt && !!draft.url;
  if (body.eventId) return draft.eventId === body.eventId;
  return !!body.text && draft.text === body.text;
}
