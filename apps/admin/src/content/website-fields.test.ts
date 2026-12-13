import { describe, expect, it } from 'vitest';
import {
  changedField,
  fieldLabel,
  groupCounts,
  matchesContent,
  pictureLayout,
  websiteDraft,
  websiteDefaults,
  websiteScope,
  storyBytes,
  storyLimitBytes,
  publicationMatches,
  websitePayload,
  type Field,
} from './website-fields';

const field: Field = {
  slot: 'captions.home.our_story',
  group: 'captions',
  label: '首页 · 联盟故事',
  original: ' Our Story ',
  restricted: false,
  version: 8,
  live: { text: 'Published' },
  draft: { text: 'Next version' },
};

describe('website content positions', () => {
  it('seeds the timeline from the published legacy values of its own page', () => {
    const source = [
      { ...field, group: 'home', slot: 'home.storyNodes', live: undefined, draft: undefined },
      { ...field, group: 'home', slot: 'home.story.y2008.year', live: { text: '2011' } },
      { ...field, group: 'home', slot: 'home.story.y2008.title' },
      { ...field, group: 'about', slot: 'about.story.y2008.title', live: { text: 'About' } },
    ];
    const timeline = websiteScope(websiteDefaults(source), 'story');
    expect(timeline).toHaveLength(1);
    const draft = websiteDraft(timeline[0]);
    expect(draft.nodes?.[1]).toMatchObject({ year: '2011', title: 'Published' });
    expect(changedField(timeline[0], draft)).toBe(false);
    const sorted = { ...draft, nodes: [...draft.nodes!].reverse() };
    expect(changedField(timeline[0], sorted)).toBe(true);
    expect(websitePayload(timeline[0], sorted)).toEqual({
      action: 'save',
      version: 8,
      nodes: sorted.nodes,
    });
    expect(matchesContent(timeline[0], '2011', 'text')).toBe(true);
  });
  it('keeps event targets separate from text and resets to the original selection', () => {
    const [event] = websiteDefaults([
      {
        ...field,
        slot: 'home.partnerEvent',
        original: 'default',
        live: { eventId: 'other' },
        draft: { reset: true },
      },
    ]);
    const draft = websiteDraft(event);
    expect(draft.eventId).toBeUndefined();
    const unbound = { ...event, live: undefined, draft: undefined };
    const preselected = websiteDraft(unbound);
    expect(preselected.eventId).toBeUndefined();
    const jinbao = { ...preselected, eventId: unbound.original };
    expect(changedField(unbound, jinbao)).toBe(true);
    expect(websitePayload(unbound, jinbao)).toEqual({
      action: 'save',
      version: 8,
      eventId: 'default',
    });
    expect(websitePayload(event, { ...draft, eventId: 'next' })).toEqual({
      action: 'save',
      version: 8,
      eventId: 'next',
    });
  });
  it('measures serialized UTF-8, including non-ASCII text and JSON escapes', () => {
    const node = { year: '2027', title: '题'.repeat(132), text: '文'.repeat(1200) };
    expect(storyBytes([node])).toBe(new Blob([JSON.stringify([node])]).size);
    expect(storyBytes(Array(30).fill(node))).toBeGreaterThan(storyLimitBytes);
    expect(storyBytes(Array(30).fill({ ...node, text: '"'.repeat(1200) }))).toBeLessThan(
      storyLimitBytes,
    );
  });
  it('matches all five entrance images, titles and captions without unrelated homepage slots', () => {
    for (const prefix of ['image.home', 'home.tile', 'home.tileEn'])
      for (const name of ['events', 'academy', 'community', 'experts', 'about'])
        expect(matchesContent({ ...field, slot: prefix + '.' + name }, '栏目入口', 'all')).toBe(
          true,
        );
    expect(matchesContent({ ...field, slot: 'image.home.baseHall' }, '栏目入口', 'all')).toBe(
      false,
    );
  });
  it('checks the published value and expected version after reloading', () => {
    const live = { ...field, draft: undefined, live: field.draft, version: field.version + 1 };
    expect(publicationMatches(field, live)).toBe(true);
    expect(publicationMatches(field, { ...live, version: live.version + 1 })).toBe(false);
    expect(publicationMatches(field, { ...live, live: field.live })).toBe(false);
    expect(
      publicationMatches({ ...field, draft: { reset: true } }, { ...live, live: undefined }),
    ).toBe(true);
  });
  it('can find the original independently of published and draft text and includes section labels', () => {
    for (const search of [
      'Our Story',
      '英文副标 首页',
      'captions.home',
      'published',
      'NEXT version',
    ])
      expect(matchesContent(field, search, 'text')).toBe(true);
    expect(matchesContent(field, '', 'original')).toBe(false);
    expect(
      matchesContent({ ...field, draft: undefined, live: undefined }, '故事', 'original'),
    ).toBe(true);
    expect(matchesContent(field, '', 'image')).toBe(false);
    expect(groupCounts([field, { ...field, group: 'home' }, field])).toEqual([
      ['home', 1],
      ['captions', 2],
    ]);
    expect(fieldLabel({ ...field, slot: 'home.story.year', label: '联盟故事 · 年份' })).toBe(
      '联盟故事 · 年份',
    );
  });
  it('retains whitespace, the selected version and an explicit original reset', () => {
    const draft = websiteDraft(field);
    expect(draft.text).toBe('Next version');
    expect(changedField(field, draft)).toBe(false);
    const edit = { ...draft, text: '  Next version  ' };
    expect(changedField(field, edit)).toBe(true);
    expect(websitePayload(field, edit)).toEqual({
      action: 'save',
      version: 8,
      text: '  Next version  ',
    });
    expect(websiteDraft({ ...field, draft: { reset: true } }).text).toBe(field.original);
  });
  it('keeps image description search, previews and writes local to the chosen slot', () => {
    const photo = {
      ...field,
      slot: 'image.education.photoHall',
      group: 'education',
      aspect: '4 / 5',
      draft: { fileId: 'id', url: 'asset', alt: 'Rehearsal space' },
    };
    expect(matchesContent(photo, 'space', 'image')).toBe(true);
    const shared = {
      ...photo,
      live: { fileId: '01JWWFQ9VFXY1CYZQ16ZERHBN1' },
      draft: { fileId: '01JWWFQ9VFXY1CYZQ16ZERHBN2' },
    };
    expect(matchesContent(shared, shared.live.fileId, 'image')).toBe(true);
    expect(matchesContent(shared, shared.draft.fileId, 'image')).toBe(true);
    expect(matchesContent(shared, '01JWWFQ9VFXY1CYZQ16ZERHBN3', 'image')).toBe(false);
    const edit = { ...websiteDraft(photo), alt: 'New description' };
    expect(changedField(photo, edit)).toBe(true);
    expect(websitePayload(photo, edit)).toEqual({
      action: 'save',
      version: 8,
      fileId: 'id',
      alt: 'New description',
    });
    expect(pictureLayout(photo)).toEqual({ fit: 'cover', aspect: '4 / 5', ratio: '4:5' });
    expect(pictureLayout({ ...photo, slot: 'image.education.photoPlaque' }).fit).toBe('contain');
    expect(pictureLayout({ ...photo, slot: 'image.learning.coach' }).fit).toBe('contain');
    expect(pictureLayout({ ...photo, slot: 'image.home.community', aspect: '16 / 10' }).ratio).toBe(
      '16:10',
    );
    expect(pictureLayout({ ...photo, slot: 'image.event.compact', aspect: '3 / 1' }).ratio).toBe(
      '3:1',
    );
  });
});
