import { describe, expect, it } from 'vitest';
import {
  changedField,
  fieldLabel,
  groupCounts,
  matchesContent,
  pictureLayout,
  websiteDraft,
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
