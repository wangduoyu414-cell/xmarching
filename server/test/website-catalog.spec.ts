import 'reflect-metadata';
import {
  websiteCatalog,
  validateWebsiteText,
  websiteLocales,
} from '../src/domain/site/website-catalog';
import { WebsiteContent } from '../src/domain/site/website';
import { TranslationStore } from '../src/domain/content/translation-store';
import { Files } from '../src/domain/files/files';
import type { Principal } from '../src/domain/auth/sessions';

const catalog = websiteCatalog('zh-CN');
const field = (slot: string) => catalog.get(slot)!;
const daily = [
  'meta.title',
  'meta.description',
  'home.storyNodes',
  'about.storyNodes',
  'home.partnerEvent',
  'home.tagline',
  'footer.quick.experts',
  'captions.home.upcoming',
  'captions.season.title',
  'home.tileEn.events',
  'home.story.y2024.text',
  'about.story.y2024.text',
  'image.education.photoHall',
  'image.home.baseHall',
  'image.home.defaultScene',
  'image.review.poster',
  'captions.home.our_story',
  'captions.about.our_story',
  'education.leadText',
  'learning.featureCheckinTitle',
];
const restricted = [
  'image.meta.favicon',
  'home.register',
  'home.fee',
  'home.voteNow',
  'home.door.registrationCloses',
  'nav.login',
  'footer.terms',
  'footer.privacy',
  'shop.buyNow',
  'shop.offlineNote',
  'shop.refPrice',
  'shop.placeOrder',
  'event.registerOnline',
  'event.fee',
  'event.quota',
  'event.memberDiscount',
  'eventExtras.rule.ADULTS',
  'review.ruleDaily',
  'review.voteForThis',
  'opportunity.guardian',
  'archive.rights.LICENSED',
  'registration.members',
  'enroll.idNumber',
  'account.agree',
  'legal.PRIVACY_POLICY',
  'orders.paymentTitle',
  'membership.benefitDiscount',
  'onlinePay.scan',
  'captions.shop_checkout.checkout',
  'captions.registration.register',
  'captions.community_rules.governance',
  'image.nav.logo',
  'image.membership.logo',
  'image.status.success',
  'learning.previewBanner',
  'community.sponsored',
  'sponsor.note',
];
test('catalog is cached per locale, distinguishes identical copy and keeps artwork crops independent', () => {
  expect(websiteCatalog('zh-CN')).toBe(catalog);
  expect(websiteCatalog('en')).not.toBe(catalog);
  expect(() => websiteCatalog('unknown')).toThrow();
  expect(field('captions.home.our_story')).toMatchObject({
    group: 'captions',
    label: '首页 · 英文副标 · Our Story',
  });
  expect(field('captions.about.our_story').label).toBe('关于我们 · 英文副标 · Our Story');
  expect(field('home.story.y2024.title').label).not.toEqual(field('about.story.y2024.title').label);
  expect(field('event.modeOnline').label).not.toEqual(field('event.registerOnline').label);
  expect(field('image.education.photoHall').aspect).toBe('4 / 5');
  expect(field('image.home.baseHall').aspect).toBe('4 / 3');
  expect(field('image.education.photoPlaque').aspect).toBe('900 / 693');
  expect(field('image.home.defaultScene').original).toBe('/art/scenes/x-field.webp');
  expect(field('image.review.poster').aspect).toBe('16 / 9');
  expect(Object.isFrozen(field('shop.buyNow'))).toBe(true);
});
test('delegates only selected presentation slots in every locale', () => {
  for (const lang of websiteLocales) {
    const fields = websiteCatalog(lang);
    for (const slot of daily) expect(fields.get(slot)).toMatchObject({ slot, restricted: false });
    for (const slot of restricted)
      expect(fields.get(slot)).toMatchObject({ slot, restricted: true });
  }
});
test('every shipped message survives validation and an ordinary wording edit', () => {
  let count = 0;
  for (const lang of websiteLocales) {
    for (const entry of websiteCatalog(lang).values()) {
      if (entry.aspect) continue;
      validateWebsiteText(entry, entry.original);
      if (!entry.slot.endsWith('.year')) validateWebsiteText(entry, '• ' + entry.original);
      count++;
    }
  }
  expect(count).toBeGreaterThan(12000);
  const and = websiteCatalog('en').get('account.and')!;
  expect(and.original).toBe(' and ');
  validateWebsiteText(and, ' plus ');
  validateWebsiteText({ ...and, original: '1 < 5 > 3' }, '2 < 6 > 4');
  validateWebsiteText(field('home.story.y2008.year'), '2028');
  expect(() => validateWebsiteText(field('home.story.y2008.year'), '2028年')).toThrow();
});
test('ICU preserves nested branch signatures, number symbols and argument multiplicity', () => {
  const plural = websiteCatalog('en').get('home.door.daysLeft')!;
  validateWebsiteText(plural, '{days, plural, one {# day} =0 {Today} other {# days}}');
  const select = websiteCatalog('en').get('account.codeHint')!;
  validateWebsiteText(select, '{channel, select, SMS {A text} other {An email}}');
  const movie = field('home.tileEn.events');
  validateWebsiteText(movie, '{year} · Season');
  validateWebsiteText(movie, "Season ''{year}''");
  for (const text of [
    '{days, plural, =0 {Today} other {# days}}',
    '{days, plural, one {# day} =0 {Today} other {days}}',
    '{days, plural, one {# day} =0 {Today} other {{private}}}',
    '{days, plural, one {# day} =0 {Today} other {# days} other {#}}',
    '{days, select, one {# day} =0 {Today} other {# days}}',
    "{days, plural, one {'#' day} =0 {Today} other {# days}}",
  ]) {
    expect(() => validateWebsiteText(plural, text)).toThrow();
  }
  for (const text of [
    '{year}{year}',
    "'{year}'",
    '{year, number}',
    '{year',
    { toString: () => '{year}' } as unknown as string,
    'Season {year}<img src=x>',
    'Season {year}<script>alert(1)</script>',
    '{year}\x00',
    '\u202e{year}',
    ' '.repeat(8),
    'x'.repeat(121) + '{year}',
  ])
    expect(() => validateWebsiteText(movie, text)).toThrow();
});
test('daily roles cannot enumerate restricted history or use a privileged action by naming its slot', async () => {
  const db = { client: { websiteEntry: { findMany: async () => [] }, $transaction: jest.fn() } };
  const service = Object.assign(Object.create(WebsiteContent.prototype), { db }) as WebsiteContent;
  const principal = (grant: string): Principal => ({
    id: 'user',
    sessionId: 's',
    typ: 'admin',
    permissions: [grant],
  });
  const actor = { adminId: 'user', ip: '', ua: 'unit' };
  for (const grant of ['setting:content', 'website:publish']) {
    const p = principal(grant);
    const available = (await service.list('en', p)).map((row) => row.slot);
    expect(available).toEqual(expect.arrayContaining(daily));
    expect(restricted.filter((key) => available.includes(key))).toEqual([]);
    await expect(service.history('en', 'event.fee', p)).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    await expect(
      service.write(
        'en',
        'event.fee',
        { action: grant === 'setting:content' ? 'reset' : 'publish', version: 1 },
        p,
        actor,
      ),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(
      service.write(
        'en',
        'home.tagline',
        { action: grant === 'setting:content' ? 'publish' : 'reset', version: 1 },
        p,
        actor,
      ),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  }
  expect(db.client.$transaction).not.toHaveBeenCalled();
  expect(await service.list('en', principal('setting:write'), 'event.fee')).toMatchObject([
    { slot: 'event.fee' },
  ]);
});

describe('website commands recheck access under the configuration lock', () => {
  const editor: Principal = {
    typ: 'admin',
    id: 'editor',
    permissions: ['setting:content', 'file:content'],
    sessionId: 's',
  };
  const publisher: Principal = { ...editor, id: 'publisher', permissions: ['website:publish'] };
  const actor = { adminId: editor.id, ip: '', ua: 'unit' };
  const fileId = '01JWWFQ9VFXY1CYZQ16ZERHBN1';
  const slot = 'image.home.baseHall';
  function setup(enabled: boolean, draft: { fileId: string } | { eventId: string } | null) {
    const tx = {
      $executeRaw: jest.fn(),
      $queryRaw: jest.fn(),
      locale: { findUnique: jest.fn().mockResolvedValue({ code: 'en', enabled }) },
      event: { findFirst: jest.fn() },
      websiteEntry: {
        upsert: jest.fn().mockResolvedValue({ version: 2, live: null, draft }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        findMany: jest.fn().mockResolvedValue([]),
      },
      websiteRevision: {
        findFirst: jest.fn().mockResolvedValue({ snapshot: { fileId } }),
        create: jest.fn(),
      },
      file: {
        findFirst: jest.fn().mockResolvedValue({
          id: fileId,
          ownerType: 'ADMIN',
          ownerId: 'another-editor',
          bucket: 'PUBLIC',
          mime: 'image/png',
          purpose: 'CONTENT_IMAGE',
        }),
      },
    };
    const jobs = { revalidate: jest.fn() };
    const service = Object.assign(Object.create(WebsiteContent.prototype), {
      db: { client: { ...tx, $transaction: (fn: (db: typeof tx) => unknown) => fn(tx) } },
      files: Object.create(Files.prototype),
      jobs,
      audit: { write: jest.fn() },
    }) as WebsiteContent;
    return { service, tx, jobs };
  }

  it('saves ordered story nodes as one draft, independently of the old positions', async () => {
    const { service, tx } = setup(true, null);
    const nodes = [
      { year: '2027', title: 'A', text: 'First' },
      { year: '', title: 'Origin', text: 'Second' },
    ];
    await service.write(
      'en',
      'about.storyNodes',
      { action: 'save', version: 2, nodes },
      editor,
      actor,
    );
    expect(tx.websiteEntry.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { locale: 'en', slot: 'about.storyNodes', version: 2 },
        data: expect.objectContaining({ draft: { nodes } }),
      }),
    );
    for (const bad of [
      [],
      [{ ...nodes[0], year: '2' }],
      [{ ...nodes[0], title: ' ' }],
      [{ ...nodes[0], text: '<script>' }],
      Array(31).fill(nodes[0]),
    ]) {
      await expect(
        service.write(
          'en',
          'home.storyNodes',
          { action: 'save', version: 2, nodes: bad },
          editor,
          actor,
        ),
      ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    }
    await expect(
      service.write(
        'en',
        'home.tagline',
        { action: 'save', version: 2, nodes, text: 'x' },
        editor,
        actor,
      ),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    expect(tx.websiteEntry.updateMany).toHaveBeenCalledTimes(1);
  });

  it('accepts existing French titles and limits the UTF-8 size of the whole timeline', async () => {
    const { service, tx } = setup(true, null);
    const node = { year: '2024', title: 'é'.repeat(132), text: '文'.repeat(1200) };
    validateWebsiteText(websiteCatalog('fr').get('home.story.y2024.title')!, node.title);
    const save = (nodes: (typeof node)[]) =>
      service.write('fr', 'about.storyNodes', { version: 2, action: 'save', nodes }, editor, actor);
    await save([node]);
    await expect(save(Array(30).fill(node))).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    await expect(save([{ ...node, title: 'é'.repeat(161) }])).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
    });
    expect(tx.websiteEntry.updateMany).toHaveBeenCalledTimes(1);
  });
  it('only refreshes dictionaries in linked languages after event URL or availability changes', async () => {
    const findMany = jest.fn().mockResolvedValue([{ locale: 'fr' }]);
    const jobs = { revalidate: jest.fn(), kick: jest.fn() };
    const store = Object.assign(Object.create(TranslationStore.prototype), {
      db: { client: { websiteEntry: { findMany } } },
      jobs,
    }) as TranslationStore;
    const row = { id: 'e', slug: 'test', updatedAt: new Date(), translationMeta: null };
    await store.changed('EVENT', row);
    expect(findMany).not.toHaveBeenCalled();
    expect(jobs.revalidate.mock.calls[0][0]).not.toContain('website:fr');
    await store.changed('EVENT', row, { eventTargetChanged: true });
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { slot: 'home.partnerEvent', live: { path: '$.eventId', equals: 'e' } },
      }),
    );
    expect(jobs.revalidate.mock.calls[1][0]).toContain('website:fr');
    expect(jobs.revalidate.mock.calls[1][0]).not.toContain('website:en');
  });

  it('rechecks the event on publication and only exposes an available public target', async () => {
    const eventId = field('home.partnerEvent').original;
    const { service, tx } = setup(true, { eventId });
    await expect(
      service.write('en', 'home.partnerEvent', { action: 'publish', version: 2 }, publisher, actor),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    expect(tx.websiteRevision.create).not.toHaveBeenCalled();
    expect(tx.event.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: eventId, status: { in: ['PUBLISHED', 'ARCHIVED'] }, deletedAt: null },
      }),
    );
    tx.websiteEntry.findMany.mockResolvedValue([{ slot: 'home.partnerEvent', live: { eventId } }]);
    expect(await service.live('en')).toEqual([]);
    tx.event.findFirst.mockResolvedValue({ id: eventId, slug: 'new-slug' });
    expect(await service.live('en')).toEqual([
      { slot: 'home.partnerEvent', value: { eventId, eventSlug: 'new-slug' } },
    ]);
  });

  it('refuses an old publisher window after language deactivation', async () => {
    const { service, tx, jobs } = setup(false, { fileId });
    await expect(
      service.write('en', slot, { action: 'publish', version: 2 }, publisher, actor),
    ).rejects.toMatchObject({ code: 'LOCALE_NOT_SUPPORTED' });
    expect(tx.$executeRaw.mock.invocationCallOrder[0]).toBeLessThan(
      tx.locale.findUnique.mock.invocationCallOrder[0],
    );
    expect(tx.websiteRevision.create).not.toHaveBeenCalled();
    expect(jobs.revalidate).not.toHaveBeenCalled();
  });

  it('does not grant access to a different editor’s image solely because it was published once', async () => {
    const { service, tx } = setup(true, null);
    await expect(
      service.write(
        'en',
        slot,
        { action: 'restore', version: 2, revisionId: 'rev' },
        editor,
        actor,
      ),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect(tx.websiteEntry.updateMany).not.toHaveBeenCalled();
  });

  it('locks and checks the saved image before recording publication by the reviewer', async () => {
    const { service, tx, jobs } = setup(true, { fileId });
    await service.write('en', slot, { action: 'publish', version: 2 }, publisher, actor);
    expect(tx.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(
      tx.file.findFirst.mock.invocationCallOrder[0],
    );
    expect(tx.file.findFirst.mock.invocationCallOrder[0]).toBeLessThan(
      tx.websiteRevision.create.mock.invocationCallOrder[0],
    );
    expect(jobs.revalidate).toHaveBeenCalledWith(['website:en'], { immediate: true });
  });
});

test('design positions stay opt-in with a separate locale cache', () => {
  for (const locale of websiteLocales) {
    const enabled = websiteCatalog(locale, true);
    const ordinary = websiteCatalog(locale);
    expect(ordinary.has('design.palette')).toBe(false);
    expect(enabled.size).toBe(ordinary.size + 3);
    for (const slot of ['design.palette', 'design.corners', 'design.homeOrder']) {
      const field = enabled.get(slot)!;
      expect(field.restricted).toBe(true);
      validateWebsiteText(field, field.original);
      expect(() => validateWebsiteText(field, 'other')).toThrow();
    }
  }
});
