import assert from 'node:assert/strict';
import { test } from 'node:test';
import { reader } from './read-only-check.mjs';
import { checkDemoMarkers, hasDemoMarker } from './check-demo-markers.mjs';
import { assessContent, checkContentReadiness } from './check-content-readiness.mjs';

function fakeDb(rows) {
  const queries = [];
  const select = reader({
    $queryRaw: async (strings) => {
      const sql = strings[0];
      assert.match(sql, /^\s*SELECT\s/i);
      assert.doesNotMatch(
        sql,
        /\b(UPDATE|DELETE|INSERT|REPLACE|TRUNCATE|DROP|ALTER|CREATE|INTO)\b/i,
      );
      queries.push(sql);
      return rows(sql);
    },
  });
  return { queries, select };
}

test('checks accept only single static SELECT statements', async () => {
  const { select } = fakeDb(() => []);
  assert.throws(() => select`DELETE FROM lessons`);
  assert.throws(() => select`SELECT 1; SELECT 2`);
  assert.throws(() => select`SELECT ${'dynamic'}`);
  assert.deepEqual(await select`SELECT 1`, []);
});

test('D2 markers include nested multilingual fields and plain text but not genuine teaching demonstrations', () => {
  for (const value of [
    '关节活动（演示）',
    '第 5 批 · 八拍',
    '第5批',
    '来自设计稿的开发示例',
    '课程（演示草稿）',
    'Development sample',
  ]) {
    assert.equal(hasDemoMarker({ segments: [{ title: { 'zh-CN': value } }] }), true);
    assert.equal(hasDemoMarker(JSON.stringify({ en: value })), true);
  }
  assert.equal(hasDemoMarker('教练演示真人滑步动作'), false);
});

test('D2 prints public id and title only, checks parent visibility, reports nonzero on hits', async () => {
  const log = [];
  const { select, queries } = fakeDb((sql) =>
    sql.includes('FROM articles')
      ? [{ id: 'id-1', title: '{"zh-CN":"训练营"}', content: '第 5 批 · 内文不输出' }]
      : [],
  );
  assert.equal(await checkDemoMarkers(select, (s) => log.push(s)), 1);
  assert.equal(log[0], 'articles · id-1 · 训练营');
  assert.equal(queries.length, 14);
  assert.ok(queries.some((q) => q.includes('JOIN courses') && q.includes('l.deleted_at IS NULL')));
  assert.ok(
    queries.some((q) => q.includes("p.visibility='PUBLIC'") && q.includes("s.tier='PUBLIC'")),
  );
  assert.equal(await checkDemoMarkers(fakeDb(() => []).select, () => {}), 0);
});

function catalog(count = 3) {
  return Array.from({ length: count }, (_, i) => {
    const common = {
      courseId: 'C' + i,
      courseTitle: { 'zh-CN': '铜管' + i },
      summary: '基础教学',
      level: 'BEGINNER',
      coverId: 'F',
    };
    return [
      ...Array.from({ length: 5 }, (_, j) => {
        const sec = j === 0 ? 60 : j === 1 ? 180 : 90;
        return {
          ...common,
          lessonId: 'L' + i + j,
          lessonTitle: '动作',
          kind: 'VIDEO',
          lessonDuration: sec,
          video: { provider: 'MOCK', videoId: 'V' + i + j, status: 'READY', durationSec: sec },
          tips: ['练习要领'],
          mistakes: '["常见错误"]',
        };
      }),
      {
        ...common,
        lessonId: '3D' + i,
        kind: 'DRILL_3D',
        timelineId: 'T' + i,
        timelineDuration: 16,
        hasTimelineData: 1,
      },
    ];
  }).flat();
}

test('E4 requires three complete courses, each with five distinct videos and a published 3D lesson', async () => {
  assert.equal(assessContent([]).passed, false);
  assert.equal(assessContent(catalog(2)).passed, false);
  assert.equal(assessContent(catalog()).passed, true);
  assert.equal(assessContent(catalog(), 'ALIYUN').passed, false);
  const rows = catalog();
  rows[0].video.videoId = rows[1].video.videoId;
  assert.equal(assessContent(rows).passed, false);
  const { select, queries } = fakeDb(() => catalog());
  assert.equal(await checkContentReadiness(select, () => {}, 'MOCK'), 0);
  assert.match(queries[0], /tl.lesson_id=l.id AND tl.status='PUBLISHED'/);
  assert.match(queries[0], /f.status='READY' AND f.bucket='PUBLIC'/);
  assert.match(queries[0], /l.deleted_at IS NULL/);
});

test('E4 reports missing metadata, unready content, short samples and mismatches, excluding replays from the teaching count', async () => {
  for (const patch of [
    { summary: null },
    { level: '' },
    { coverId: null },
    { kind: 'LIVE_REPLAY' },
    { tips: [] },
    { mistakes: [' '] },
    { video: { status: 'EMPTY' } },
    { lessonDuration: null },
  ]) {
    const rows = catalog();
    Object.assign(rows[0], patch);
    assert.equal(assessContent(rows).passed, false);
  }
  const rows = catalog();
  rows[0].lessonDuration = 10;
  rows[1].lessonDuration = 162;
  rows[5].hasTimelineData = 0;
  const { reports } = assessContent(rows);
  assert.equal(reports[0].timelines, 0);
  assert.ok(reports[0].anomalies[0].reasons.includes('少于 30 秒'));
  assert.ok(reports[0].anomalies[0].reasons.includes('时长相差超过 10%'));
  assert.deepEqual(reports[0].anomalies[1].reasons, ['课时与视频时长不一致']);
  const log = [];
  assert.equal(
    await checkContentReadiness(fakeDb(() => rows).select, (s) => log.push(s), 'MOCK'),
    1,
  );
  assert.ok(log.some((line) => line.includes('少于 30 秒') && line.includes('L00')));
});

test('E4 lists courses lacking all lessons; malformed JSON cannot count as ready', () => {
  const rows = catalog(1);
  rows[0].video = 'broken';
  rows.push({ courseId: 'empty', courseTitle: '空课' });
  const { reports } = assessContent(rows);
  assert.equal(reports[0].ready, 4);
  assert.equal(reports[1].published, 0);
  assert.equal(reports[1].passed, false);
});
