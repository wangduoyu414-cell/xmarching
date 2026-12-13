import { describe, expect, it } from 'vitest';
import {
  allowed,
  entryLabel,
  inResumeYear,
  type ResumeItem,
  resumeSourcePath,
  resumeTimeline,
  resumeYears,
  VISIBILITIES,
  type Visibility,
} from './records';

function entry(kind: string, path: string, year = 2026, toYear?: number): ResumeItem {
  return {
    kind,
    key: kind + ':1',
    id: '1',
    subjectId: 'subject',
    year,
    toYear,
    title: '记录',
    visibility: 'PRIVATE',
    version: 1,
    source: { type: kind, id: '1', label: '来源', path },
  };
}

describe('成长时间线', () => {
  it('按起始年只列一次，筛选时保留明确跨年的经历，不推算未知的起止年', () => {
    const team = entry('TEAM_MEMBER', '/teams/x', 2022, 2025);
    const course = entry('COURSE', '/learn/courses/a', 2025);
    const missing = entry('CREDIT', '/shows/one', NaN);
    const items = [team, missing, course];
    expect(resumeYears(items)).toEqual([2025, 2024, 2023, 2022]);
    expect(resumeYears([missing, course])).toEqual([2025]);
    expect(resumeTimeline(items)).toEqual([
      [2025, [course]],
      [2022, [team]],
      [null, [missing]],
    ]);
    expect(items).toEqual([team, missing, course]);
    expect(items.filter((item) => inResumeYear(item, 2025))).toEqual([team, course]);
    expect(items.filter((item) => inResumeYear(item, 2024))).toEqual([team]);
    expect(items.filter((item) => inResumeYear(item, 2026))).toEqual([]);
    expect(entryLabel('RESULT')).toBe('赛事成绩');
  });

  it('保留核验原文，识别旧官网路径、证书来源和学堂课程', () => {
    const result = entry('RESULT', '/events/spring-26#results');
    expect(resumeSourcePath(result)).toBe('/events/spring-26/results');
    expect(result.source.path).toBe('/events/spring-26#results');
    expect(resumeSourcePath(entry('CERTIFICATE', result.source.path))).toBe(
      '/events/spring-26/results',
    );
    expect(resumeSourcePath(entry('OPPORTUNITY', '/opportunities/job_2'))).toBe(
      '/community/opportunities/job_2',
    );
    expect(resumeSourcePath(entry('COURSE', '/learn/courses/advanced-3d'))).toBe(
      '/learn/courses/advanced-3d',
    );
    expect(resumeSourcePath(entry('PARTICIPATION_CARD', '/shows/a'))).toBe('/shows/a');
  });

  it('拒绝条目类型错配、跨站、越级和携带参数的来源', () => {
    for (const path of [
      '//outside.example',
      'https://outside.example',
      '/learn/courses/../me',
      '/learn/courses/a%2fb',
      '/learn/courses/a?next=1',
      '/learn/courses/a#results',
      '/shows/a',
    ]) {
      expect(resumeSourcePath(entry('COURSE', path))).toBeNull();
    }
  });
});

describe('allowed（条目的可见性不超过允许的最大值才放行）', () => {
  it('VISIBILITIES 按 PRIVATE < TEAM < PUBLIC 排列', () => {
    expect(VISIBILITIES).toEqual(['PRIVATE', 'TEAM', 'PUBLIC']);
  });

  it('全部 3×3 组合：v 的等级 ≤ max 时允许', () => {
    const expected: Record<Visibility, Record<Visibility, boolean>> = {
      PRIVATE: { PRIVATE: true, TEAM: true, PUBLIC: true },
      TEAM: { PRIVATE: false, TEAM: true, PUBLIC: true },
      PUBLIC: { PRIVATE: false, TEAM: false, PUBLIC: true },
    };
    for (const v of VISIBILITIES) {
      for (const max of VISIBILITIES) {
        expect(allowed(v, max)).toBe(expected[v][max]);
      }
    }
  });
});
