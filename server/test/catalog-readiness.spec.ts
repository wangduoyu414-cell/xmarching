import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { courseCatalogReady } from '../src/domain/courses/catalog-readiness';

type Lesson = Parameters<typeof courseCatalogReady>[1][number];
type Fixture = {
  name: string;
  ready: boolean;
  course?: Partial<Parameters<typeof courseCatalogReady>[0]>;
  noCover?: boolean;
  noTimeline?: boolean;
  lessons?: Lesson[];
  provider?: string;
};

const lesson = (videoId: string, durationSec = 90, kind = 'VIDEO') => ({
  kind,
  durationSec,
  video: { provider: 'MOCK', status: 'READY', durationSec, videoId },
  tips: [{ en: 'Keep time' }],
  mistakes: '["节拍不稳"]',
});
const base = [60, 180, 90, 90, 90].map((seconds, index) => lesson('video-' + index, seconds));
const extra = (patch: Partial<Lesson>) => [...base, { ...lesson('extra'), ...patch }];
const cases: Fixture[] = [
  { name: 'five lessons and one illustration', ready: true },
  { name: 'no cover', ready: false, noCover: true },
  { name: 'no timeline', ready: false, noTimeline: true },
  { name: 'missing summary', ready: false, course: { summary: { 'zh-CN': '  ' } } },
  { name: 'localized fallback', ready: true, course: { summary: { 'zh-CN': '  ', es: 'Hola' } } },
  { name: 'empty course', ready: false, lessons: [], noTimeline: true },
  { name: 'only four distinct videos', ready: false, lessons: base.slice(0, 4) },
  { name: 'duplicate within course', ready: false, lessons: extra(base[0]) },
  {
    name: 'replay does not count',
    ready: false,
    lessons: [...base.slice(0, 4), lesson('r', 120, 'LIVE_REPLAY')],
  },
  {
    name: 'long replay acceptable',
    ready: true,
    lessons: extra({ ...lesson('r', 360, 'LIVE_REPLAY'), tips: [], mistakes: [] }),
  },
  { name: 'replay below 30 seconds', ready: false, lessons: extra(lesson('r', 29, 'LIVE_REPLAY')) },
  { name: 'short clip', ready: false, lessons: extra(lesson('v', 59)) },
  { name: 'long clip', ready: false, lessons: extra(lesson('v', 181)) },
  { name: 'missing lesson duration', ready: false, lessons: extra({ durationSec: null }) },
  { name: 'one second discrepancy', ready: false, lessons: extra({ durationSec: 91 }) },
  { name: 'empty media id', ready: false, lessons: extra(lesson(' ')) },
  {
    name: 'processing',
    ready: false,
    lessons: extra({ video: { ...base[0].video, videoId: 'x', status: 'PROCESSING' } }),
  },
  { name: 'provider mismatch', ready: false, provider: 'ALIYUN' },
  { name: 'malformed video metadata', ready: false, lessons: extra({ video: 'broken' }) },
  { name: 'blank mistakes', ready: false, lessons: extra({ mistakes: [{ 'zh-CN': ' ' }] }) },
  { name: 'tips must be a list', ready: false, lessons: extra({ tips: 'tip' }) },
  { name: 'unrelated quiz', ready: true, lessons: extra({ kind: 'QUIZ', video: null }) },
];

const scenarios = cases.map(
  ({ name, ready, course, noCover, noTimeline, lessons = base, provider = 'MOCK' }) => {
    const metadata = {
      courseId: name,
      coverId: noCover ? null : 'cover',
      timelineCount: noTimeline ? 0 : 1,
    };
    const fields = { level: 'BEGINNER' as const, summary: { 'zh-CN': '基础教学' }, ...course };
    const header = { courseId: name, coverId: metadata.coverId, ...fields };
    const rows = [
      {
        ...header,
        lessonId: '3d',
        kind: 'AVATAR_3D',
        timelineId: 'timeline',
        timelineDuration: 8,
        hasTimelineData: !noTimeline,
      },
      ...lessons.map((l, i) => ({
        ...header,
        ...l,
        lessonId: 'l' + i,
        lessonDuration: l.durationSec,
      })),
    ];
    return { name, ready, fields, metadata, lessons, provider, rows };
  },
);

test.each(scenarios)(
  'catalog readiness: $name',
  ({ fields, metadata, lessons, provider, ready }) => {
    expect(courseCatalogReady(fields, lessons, metadata, provider)).toBe(ready);
  },
);

test('the deployment E4 check agrees on each course independently of the site-wide minimum', () => {
  // Run only the pure assessor in its native ESM context. No database or credentials.
  const url = pathToFileURL(
    resolve(__dirname, '../../deploy/beijing-acceptance/check-content-readiness.mjs'),
  ).href;
  const script = `
    import {readFileSync} from 'node:fs';
    import {assessContent} from ${JSON.stringify(url)};
    const items=JSON.parse(readFileSync(0,'utf8'));
    process.stdout.write(JSON.stringify(items.map(({rows,provider})=>assessContent(rows,provider).reports[0].passed)));
  `;
  const reports = execFileSync(process.execPath, ['--input-type=module', '--eval', script], {
    input: JSON.stringify(scenarios),
    encoding: 'utf8',
  });
  expect(JSON.parse(reports)).toEqual(
    scenarios.map((s) => courseCatalogReady(s.fields, s.lessons, s.metadata, s.provider)),
  );
});
