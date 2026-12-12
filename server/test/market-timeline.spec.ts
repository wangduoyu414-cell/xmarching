import { strFromU8, unzipSync } from 'fflate';
import { PDFDocument } from 'pdf-lib';
import { Market } from '../src/domain/ecosystem/market';
import { timelineContent, validMarketTimeline } from '../src/domain/courses/timeline';
import { MarketDownload } from '../src/domain/ecosystem/market-download';
import { Files, MARKET_TIMELINE_MAX_BYTES } from '../src/domain/files/files';
import { MIME_EXT, sniffFile } from '../src/domain/files/sniff';
import { Principal } from '../src/domain/auth/sessions';

const principal: Principal = {
  id: 'buyer',
  sessionId: 'session',
  typ: 'user',
  permissions: [],
};
const timeline = {
  bpm: 120,
  meter: '4/4',
  field: { width: 24, depth: 16, unit: 'm' },
  sets: [
    { id: 'A', count: 0 },
    { id: 'B', count: 8 },
  ],
  tracks: {
    performers: [{ id: 'P1', section: 'Snare', positions: { A: [0, 0], B: [1, 1] } }],
  },
};

function uploadFixture(bytes: Buffer, size = bytes.length) {
  const file = {
      id: 'file',
      bucket: 'PRIVATE',
      objectKey: 'market_asset/test.json',
      purpose: 'MARKET_ASSET',
      originalName: 'timeline.json',
      mime: 'application/json',
      size,
      width: null,
      height: null,
      ownerType: 'USER',
      ownerId: principal.id,
      status: 'PENDING',
    },
    tx = {
      $executeRaw: jest.fn(),
      $queryRaw: jest.fn(),
      user: {
        findUnique: jest.fn().mockResolvedValue({ id: principal.id, status: 'ACTIVE' }),
      },
      userSession: {
        findUnique: jest.fn().mockResolvedValue({
          userId: principal.id,
          revokedAt: null,
          expiresAt: new Date(Date.now() + 60000),
        }),
      },
      file: {
        findUnique: jest.fn().mockResolvedValue(file),
        create: jest.fn().mockResolvedValue(file),
        update: jest.fn().mockImplementation(async ({ data }) => ({ ...file, ...data })),
        delete: jest.fn().mockResolvedValue(file),
      },
    },
    storage = {
      headObject: jest.fn().mockResolvedValue({
        size,
        contentType: 'application/json',
        etag: 'etag',
      }),
      readRange: jest
        .fn()
        .mockImplementation(async (_bucket, _key, start, end) => bytes.subarray(start, end + 1)),
      copyObject: jest.fn().mockResolvedValue(undefined),
      deleteObject: jest.fn().mockResolvedValue(undefined),
      createPostPolicy: jest.fn().mockResolvedValue({
        url: 'https://upload.test/policy',
        fields: {},
      }),
    },
    settings = {
      // Settings.get returns the setting value itself, not a { key: value } wrapper.
      get: jest.fn().mockResolvedValue({
        MARKET_ASSET: {
          mime: ['application/pdf', 'model/gltf-binary', 'application/json'],
          maxBytes: 20 * 1024 * 1024,
          bucket: 'PRIVATE',
        },
      }),
    },
    marketAccess = { upload: jest.fn().mockResolvedValue(undefined) },
    db = { client: { $transaction: jest.fn(async (callback) => callback(tx)) } };
  const service = new Files(
    ...([
      db,
      {},
      marketAccess,
      { storage },
      settings,
      { register: jest.fn() },
      {},
      {},
    ] as unknown as ConstructorParameters<typeof Files>),
  );
  return { service, storage, tx };
}

test('market JSON upload confirmation accepts a valid timeline', async () => {
  const bytes = Buffer.from(JSON.stringify(timeline)),
    { service, storage } = uploadFixture(bytes);
  await expect(service.complete(principal, 'file')).resolves.toMatchObject({
    id: 'file',
    mime: 'application/json',
    size: bytes.length,
  });
  expect(storage.readRange).toHaveBeenCalledWith(
    'PRIVATE',
    'pending/market_asset/test.json',
    0,
    bytes.length - 1,
    'etag',
  );
  expect(storage.copyObject).toHaveBeenCalledWith(
    'PRIVATE',
    'pending/market_asset/test.json',
    'market_asset/test.json',
    'etag',
  );
});

test('market JSON upload confirmation reads a valid timeline beyond 64 KiB in full', async () => {
  const largeTimeline = {
      ...timeline,
      segments: Array.from({ length: 80 }, (_, index) => ({
        from: index,
        to: index + 1,
        type: 'exercise',
        cue: { zh: 'x'.repeat(1000) },
      })),
    },
    bytes = Buffer.from(JSON.stringify(largeTimeline));
  expect(bytes.length).toBeGreaterThan(65536);
  const { service, storage } = uploadFixture(bytes);
  await expect(service.complete(principal, 'file')).resolves.toMatchObject({
    id: 'file',
    size: bytes.length,
  });
  expect(storage.readRange).toHaveBeenCalledWith(
    'PRIVATE',
    'pending/market_asset/test.json',
    0,
    bytes.length - 1,
    'etag',
  );
});

test.each([
  ['invalid JSON', Buffer.from('{"bpm":')],
  ['no beats', Buffer.from(JSON.stringify({ bpm: 120 }))],
  [
    'set with no duration',
    Buffer.from(JSON.stringify({ bpm: 120, sets: [{ id: 'A', count: 0 }] })),
  ],
  [
    'dangling position reference',
    Buffer.from(JSON.stringify({ ...timeline, sets: [{ id: 'A', count: 8 }] })),
  ],
  [
    'inconsistent counts',
    Buffer.from(
      JSON.stringify({
        ...timeline,
        segments: [{ type: 'step', from: 0, to: 8, pattern: [{ dir: 'L', counts: 6 }] }],
      }),
    ),
  ],
  [
    'fractional beat',
    Buffer.from(JSON.stringify({ ...timeline, segments: [{ type: 'step', from: 0, to: 7.5 }] })),
  ],
  [
    'over 20,000 beats',
    Buffer.from(JSON.stringify({ ...timeline, segments: [{ type: 'step', from: 0, to: 20001 }] })),
  ],
  [
    'resale of licensed file',
    Buffer.from(
      JSON.stringify({
        ...timeline,
        xmarchingLicense: { license: '123', buyer: 'a', team: 'b', season: 'c' },
      }),
    ),
  ],
  ['valid JSON that is not a timeline', Buffer.from(JSON.stringify({ title: 'not a timeline' }))],
])('market JSON upload confirmation rejects %s', async (_name, bytes) => {
  const { service, storage, tx } = uploadFixture(bytes);
  await expect(service.complete(principal, 'file')).rejects.toMatchObject({
    code: 'FILE_TYPE_NOT_ALLOWED',
  });
  expect(storage.copyObject).not.toHaveBeenCalled();
  expect(storage.deleteObject).toHaveBeenCalledWith('PRIVATE', 'pending/market_asset/test.json');
  expect(tx.file.delete).toHaveBeenCalledWith({ where: { id: 'file' } });
});

test('market assets admit original private JSON by the owner and recheck existing JSON before publishing', async () => {
  const bytes = Buffer.from(JSON.stringify(timeline)),
    { storage } = uploadFixture(bytes);
  const market = new Market(
    ...([{}, {}, { storage }, {}, {}, {}] as unknown as ConstructorParameters<typeof Market>),
  );
  const file = {
    id: 'f',
    objectKey: 'file.json',
    size: bytes.length,
    mime: 'application/json',
    ownerType: 'USER',
    ownerId: principal.id,
  };
  const tx = { file: { findMany: jest.fn().mockResolvedValue([file]) } } as unknown as Parameters<
    Market['files']
  >[0];
  await expect(market.files(tx, ['f'], principal)).resolves.toEqual([file]);
  await expect(market.files(tx, ['f'], { ...principal, id: 'another' })).rejects.toMatchObject({
    code: 'FILE_NOT_READY',
  });
  await expect(market['reviewFiles'](tx, ['f'])).resolves.toBeUndefined();
  expect(storage.readRange).toHaveBeenCalledWith(
    'PRIVATE',
    'file.json',
    0,
    bytes.length - 1,
    'etag',
  );
  const purchased = Buffer.from(
    JSON.stringify({
      ...timeline,
      xmarchingLicense: { license: '123', buyer: 'a', team: 'b', season: 'c' },
    }),
  );
  file.size = purchased.length;
  storage.headObject.mockResolvedValueOnce({ size: file.size, etag: 'etag2' });
  storage.readRange.mockResolvedValueOnce(purchased);
  await expect(market['reviewFiles'](tx, ['f'])).rejects.toMatchObject({
    code: 'FILE_TYPE_NOT_ALLOWED',
  });
});
test('market JSON upload confirmation rejects files over 2 MiB before reading them', async () => {
  const { service, storage, tx } = uploadFixture(
    Buffer.from(JSON.stringify(timeline)),
    MARKET_TIMELINE_MAX_BYTES + 1,
  );
  await expect(service.complete(principal, 'file')).rejects.toMatchObject({
    code: 'FILE_TOO_LARGE',
  });
  expect(storage.readRange).not.toHaveBeenCalled();
  expect(storage.copyObject).not.toHaveBeenCalled();
  expect(tx.file.delete).toHaveBeenCalledWith({ where: { id: 'file' } });
});

test('market JSON upload policy caps JSON at 2 MiB instead of the 20 MiB asset limit', async () => {
  const { service, storage } = uploadFixture(Buffer.from(JSON.stringify(timeline)));
  await expect(
    service.policy(principal, 'MARKET_ASSET', {
      fileName: 'timeline.json',
      contentType: 'application/json',
      size: MARKET_TIMELINE_MAX_BYTES + 1,
    }),
  ).rejects.toMatchObject({ code: 'FILE_TOO_LARGE' });
  expect(storage.createPostPolicy).not.toHaveBeenCalled();
  await expect(
    service.policy(principal, 'MARKET_ASSET', {
      fileName: 'timeline.json',
      contentType: 'application/json',
      size: MARKET_TIMELINE_MAX_BYTES,
    }),
  ).resolves.toMatchObject({ uploadUrl: 'https://upload.test/policy' });
  expect(storage.createPostPolicy).toHaveBeenCalledWith(
    expect.objectContaining({ maxBytes: MARKET_TIMELINE_MAX_BYTES }),
  );
});

test('JSON sniffing and extension mapping accept parseable JSON only', () => {
  expect(MIME_EXT['application/json']).toBe('json');
  expect(sniffFile(Buffer.from('{"bpm":120}'), 'application/json')).not.toBeNull();
  expect(sniffFile(Buffer.from('{"bpm":'), 'application/json')).toBeNull();
});

function downloadFixture(bytes: Buffer, mime: string) {
  const license = {
      watermarkCode: 'XM-TEST',
      buyerUserId: principal.id,
      teamId: 'team',
      seasonId: 'season',
      fileIds: ['file'],
      version: 1,
    },
    storedFile = {
      objectKey: 'market_asset/test',
      mime,
      size: bytes.length,
    },
    tx = { season: { findUniqueOrThrow: jest.fn().mockResolvedValue({ year: 2026 }) } },
    downloadable = jest.fn().mockResolvedValue(license),
    run = jest.fn(async (_principal, _write, callback) => callback(tx)),
    readRange = jest.fn().mockResolvedValue(bytes);
  return new MarketDownload(
    ...([
      { access: { run }, downloadable },
      { files: jest.fn().mockResolvedValue([storedFile]) },
      {
        storage: {
          headObject: jest.fn().mockResolvedValue({ size: bytes.length, etag: 'etag' }),
          readRange,
        },
      },
      {},
      { check: jest.fn().mockResolvedValue(undefined) },
    ] as unknown as ConstructorParameters<typeof MarketDownload>),
  );
}

test('purchased JSON download preserves content, adds a strict license and uses .json', async () => {
  const bytes = Buffer.from(JSON.stringify(timeline)),
    service = downloadFixture(bytes, 'application/json'),
    result = await service.file(principal, 'license'),
    entries = unzipSync(result.buffer),
    entryName = '1-XM-TEST.json';
  expect(result.name).toBe('XM-TEST.zip');
  expect(entries[entryName]).toBeDefined();
  const downloaded = JSON.parse(strFromU8(entries[entryName])) as Record<string, unknown>,
    mark = { license: 'XM-TEST', buyer: 'buyer', team: 'team', season: '2026' },
    { xmarchingLicense, ...remaining } = downloaded;
  expect(xmarchingLicense).toEqual(mark);
  expect(remaining).toEqual(timeline);
  expect(() => timelineContent([], downloaded)).not.toThrow();
  expect(validMarketTimeline(Buffer.from(JSON.stringify(downloaded)))).toBe(false);
  expect(() =>
    timelineContent([], {
      ...downloaded,
      xmarchingLicense: { ...mark, unexpected: 'not allowed' },
    }),
  ).toThrow();
});

test('purchased GLB download still uses .glb and the GLB watermark', async () => {
  const json = Buffer.from(
      JSON.stringify({ asset: { version: '2.0' }, scenes: [{ nodes: [] }], scene: 0 }),
    ),
    padded = Buffer.alloc(Math.ceil(json.length / 4) * 4, 32);
  json.copy(padded);
  const header = Buffer.alloc(20);
  header.write('glTF');
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(20 + padded.length, 8);
  header.writeUInt32LE(padded.length, 12);
  header.writeUInt32LE(0x4e4f534a, 16);
  const service = downloadFixture(Buffer.concat([header, padded]), 'model/gltf-binary'),
    result = await service.file(principal, 'license'),
    entries = unzipSync(result.buffer);
  expect(entries['1-XM-TEST.glb']).toBeDefined();
  const glb = Buffer.from(entries['1-XM-TEST.glb']);
  expect(glb.readUInt32LE(8)).toBe(glb.length);
  expect(
    JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString()).asset.extras
      .xmarchingLicense,
  ).toEqual({ license: 'XM-TEST', buyer: 'buyer', team: 'team', season: '2026' });
});

test('purchased PDF download still uses .pdf and the PDF watermark', async () => {
  const doc = await PDFDocument.create();
  doc.addPage([595, 842]).drawText('Sample score');
  const service = downloadFixture(Buffer.from(await doc.save()), 'application/pdf'),
    result = await service.file(principal, 'license'),
    entries = unzipSync(result.buffer);
  expect(entries['1-XM-TEST.pdf']).toBeDefined();
  const pdf = await PDFDocument.load(entries['1-XM-TEST.pdf']);
  expect(pdf.getPageCount()).toBe(1);
  expect(pdf.getSubject()).toContain('XM-TEST');
});
