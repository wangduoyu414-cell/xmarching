import { describe, expect, it } from 'vitest';
import { ApiError } from '@xmarching/api-types';
import { homeworkError } from './homework-errors';
import {
  assignmentBody,
  draftFrom,
  keepEdits,
  matchesPreview,
  reviewRequired,
  scopeOf,
  sectionChoices,
  switchScope,
  withinCamp,
  type Homework,
  type Member,
  type Preview,
} from './homework-editor-model';

const now = Date.parse('2026-12-31T16:01:00Z');
const original: Homework = {
  id: 'old',
  version: 3,
  createdBy: 'teacher',
  createdAt: '2026-10-01T00:00:00Z',
  updatedAt: '2026-10-04T00:00:00Z',
  scopeType: 'SECTION',
  scopeId: 'team',
  sectionCode: 'BRASS',
  teamName: '校园乐团',
  lesson: null,
  title: '铜管合奏',
  instructions: '按指定拍号录一段',
  kind: 'VIDEO',
  status: 'OPEN',
  requiresRecordingConsent: true,
  dueAt: '2026-12-30T15:59:17.500Z',
};
const base = draftFrom(original, now);
const draft = { ...base, dueAt: '2027-01-02T19:30' };
const preview: Preview = {
  scope: { scopeType: 'SECTION', scopeId: 'team', sectionCode: 'BRASS' },
  audience: { count: 2, revision: 'a'.repeat(64) },
};

describe('后台作业布置与编辑', () => {
  it('声部候选来自本团有效成员，按北京时间过滤年份，屏蔽非学员和离团记录', () => {
    const member: Member = {
      userId: '1',
      role: 'MEMBER',
      teamId: 'team',
      sectionCode: 'BRASS',
      sectionName: '铜管',
      status: 'CONFIRMED',
      createdAt: original.createdAt,
      fromYear: 2027,
    };
    const rows: Member[] = [
      member,
      { ...member, userId: '2', role: 'SECTION_LEADER' },
      { ...member, teamId: 'other', sectionCode: 'OTHER' },
      { ...member, userId: undefined, sectionCode: 'MISSING' },
      { ...member, status: 'PENDING', sectionCode: 'PENDING' },
      { ...member, role: 'TEACHER', sectionCode: 'STAFF' },
      { ...member, graduatedAt: original.updatedAt, sectionCode: 'OLD' },
      { ...member, toYear: 2026, sectionCode: 'EXPIRED' },
    ];
    expect(sectionChoices([{ ...member, sectionName: 'BRASS' }], 'team', now, 'en')).toEqual([
      { value: 'BRASS', label: 'Brass · BRASS' },
    ]);
    expect(sectionChoices(rows, 'team', now, 'zh-CN')).toEqual([
      { value: 'BRASS', label: '铜管 · BRASS' },
    ]);
  });
  it('新建提交已确认的名单版本，省略私有配图、未设置的目标和状态', () => {
    const body = assignmentBody(
      { ...draft, imageFileIds: ['public'] } as typeof draft,
      undefined,
      preview,
      now,
    );
    expect(body).toEqual({
      ...preview.scope,
      audienceRevision: preview.audience.revision,
      title: draft.title,
      instructions: draft.instructions,
      kind: draft.kind,
      requiresRecordingConsent: true,
      dueAt: '2027-01-02T11:30:00.000Z',
    });
    expect(draftFrom({}, now).dueAt).toBe('2027-01-08T20:00');
  });
  it('人数不变而成员变化、范围切换、名单未核准或空声部均不能使用旧确认', () => {
    expect(matchesPreview(preview, preview)).toBe(true);
    expect(
      matchesPreview(preview, { ...preview, audience: { count: 2, revision: 'b'.repeat(64) } }),
    ).toBe(false);
    expect(
      matchesPreview(preview, { ...preview, scope: { ...preview.scope, scopeId: 'other' } }),
    ).toBe(false);
    for (const audience of [
      { count: 0, revision: preview.audience.revision },
      { count: 2, revision: 'bad' },
      { count: 1.5, revision: preview.audience.revision },
    ])
      expect(assignmentBody(draft, undefined, { ...preview, audience }, now)).toBe('audience');
    expect(assignmentBody(draft, undefined, undefined, now)).toBe('audience');
    expect(assignmentBody({ ...draft, sectionCode: '' }, undefined, preview, now)).toBe('scope');
    const team = switchScope(draft, 'TEAM');
    expect(scopeOf(team)).toEqual({ scopeType: 'TEAM', scopeId: 'team' });
    expect(assignmentBody(team, undefined, preview, now)).toBe('audience');
    expect(scopeOf({ ...team, sectionCode: 'BRASS' })).toBeUndefined();
    expect(scopeOf(switchScope(draft, 'CAMP'))).toBeUndefined();
  });
  it('营内打卡须在开营后截止，所有作业最迟可与结营同时截止', () => {
    const camp = { startAt: '2027-01-02T11:30:00Z', endAt: '2027-01-03T11:30:00Z' };
    expect(withinCamp(draft, camp)).toBe(true);
    expect(withinCamp({ ...draft, kind: 'CHECKIN' }, camp)).toBe(false);
    expect(withinCamp({ ...draft, kind: 'CHECKIN', dueAt: '2027-01-03T19:30' }, camp)).toBe(true);
    expect(withinCamp({ ...draft, dueAt: '2027-01-03T19:31' }, camp)).toBe(false);
  });
  it('打卡作业省略录制授权和未启用的目标，允许关联课时', () => {
    const check = { ...draft, lessonId: 'lesson', kind: 'CHECKIN' as const, practiceTarget: {} };
    const body = assignmentBody(check, undefined, preview, now);
    expect(body).toMatchObject({ kind: 'CHECKIN', lessonId: 'lesson' });
    expect(body).not.toHaveProperty('practiceTarget');
    expect(body).not.toHaveProperty('requiresRecordingConsent');
  });
  it('约束练习段落与重点拍，保留选填速度', () => {
    const target = { set: 'A', fromCount: 1, toCount: 8, targetCount: 5, bpm: 120 };
    expect(
      assignmentBody({ ...draft, practiceTarget: target }, undefined, preview, now),
    ).toMatchObject({ practiceTarget: target });
    for (const practiceTarget of [
      {},
      { ...target, bpm: 301 },
      { ...target, targetCount: 9 },
      { ...target, fromCount: 1.2 },
      { ...target, set: ' ' },
    ])
      expect(assignmentBody({ ...draft, practiceTarget }, undefined, preview, now)).toBe('target');
  });
  it('已过期、学员清空、课时不可用的旧作业仅发送关闭状态和原版本', () => {
    const row = {
      ...original,
      lessonId: 'retired',
      practiceTarget: { set: 'A', fromCount: 1, toCount: 8, targetCount: 5 },
    };
    const closed = { ...draftFrom(row, now), status: 'CLOSED' as const };
    expect(reviewRequired(closed, base)).toBe(false);
    expect(assignmentBody(closed, row, undefined, now)).toEqual({ version: 3, status: 'CLOSED' });
    expect(
      assignmentBody({ ...closed, requiresRecordingConsent: false }, row, undefined, now),
    ).toBe('consent');
    expect(assignmentBody({ ...closed, lessonId: '' }, row, undefined, now)).toBe('lesson');
    expect(assignmentBody({ ...closed, practiceTarget: undefined }, row, undefined, now)).toBe(
      'target',
    );
  });
  it('重新开放需未来时间、有效人数、名单版本和作业版本', () => {
    const closed = { ...original, status: 'CLOSED' as const };
    expect(assignmentBody(base, closed, preview, now)).toBe('due');
    expect(assignmentBody(draft, closed, undefined, now)).toBe('audience');
    expect(assignmentBody(draft, closed, preview, now)).toEqual({
      version: 3,
      audienceRevision: preview.audience.revision,
      status: 'OPEN',
      dueAt: '2027-01-02T11:30:00.000Z',
    });
    expect(assignmentBody({ ...base, sectionCode: 'PIT' }, original, preview, now)).toBe(
      'audience',
    );
    expect(assignmentBody(switchScope(draft, 'TEAM'), original, preview, now)).toBe('scope');
  });
  it('冲突后仅合并未编辑内容，避免把旧范围写回新版', () => {
    const edited = { ...base, title: '新标题' };
    const latest = {
      ...original,
      instructions: '另一位教师已修订',
      sectionCode: 'PIT',
      version: 4,
    };
    const merged = keepEdits(base, edited, draftFrom(latest, now));
    expect(merged).toMatchObject({
      sectionCode: 'PIT',
      instructions: latest.instructions,
      title: edited.title,
    });
    expect(assignmentBody(merged, latest, undefined, now)).toEqual({
      title: edited.title,
      version: 4,
    });
  });
  it.each(['EMPTY_SCOPE', 'CAMP_CLOSED', 'CAMP_WINDOW', 'RECORDING_DISABLED', 'AUDIENCE_CHANGED'])(
    '显示 %s 的双语处理提示',
    (reason) => {
      const error = new ApiError(400, 'VALIDATION_FAILED', 'fallback', { reason });
      expect(homeworkError(error, (pair) => pair[0])).toMatch(/[\u4e00-\u9fff]/);
      expect(homeworkError(error, (pair) => pair[1])).not.toBe('fallback');
    },
  );
});
