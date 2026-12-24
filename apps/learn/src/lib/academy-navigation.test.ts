import { describe, expect, it } from 'vitest';
import { academyTabs, professionalAccess } from './academy-navigation';
import { DEFAULT_TABS } from './learn';
import type { ScopeRole } from './teach';

const ordinary = professionalAccess([], [], false, false);
const teaching = { key: 'teach', label: '工作台', icon: 'dashboard', path: '/learn/teach' };
const custom = [teaching, ...DEFAULT_TABS.slice(1)];

describe('学堂入口按访问者和任职范围分开', () => {
  it('游客只看到公开浏览入口，未选身份的会员仍能进入学习', () => {
    expect(academyTabs(false, custom, ordinary).map((t) => t.path)).toEqual([
      '/learn',
      '/learn/courses',
      '/learn/camps',
      '/learn/search',
    ]);
    expect(academyTabs(true, undefined, ordinary)).toEqual(DEFAULT_TABS);
  });
  it('自选身份和已撤销身份不会带出专业工具，后台深层链接也要检查', () => {
    const access = professionalAccess(
      [
        { persona: 'TEACHER', status: 'SELF_DECLARED' },
        { persona: 'COACH', status: 'REVOKED' },
      ],
      [],
      false,
      false,
    );
    expect(access).toEqual({ teach: false, manage: false, org: false, studio: false });
    expect(
      academyTabs(
        true,
        [{ ...teaching, path: '/learn/teach/homework' }, ...custom.slice(1)],
        access,
      ),
    ).toEqual(DEFAULT_TABS);
  });
  it('有效任职和认证教师能看到教学入口，过期任职无效', () => {
    const role: ScopeRole = {
      id: '1',
      version: 1,
      createdAt: '',
      updatedAt: '',
      scopeType: 'TEAM',
      scopeId: 'T',
      role: 'TEAM_COACH',
      status: 'ACTIVE',
    };
    expect(professionalAccess([], [role], false, false)).toEqual({
      teach: true,
      manage: true,
      org: false,
      studio: false,
    });
    expect(professionalAccess([], [{ ...role, status: 'EXPIRED' }], false, false)).toEqual(
      ordinary,
    );
    const teacher = professionalAccess(
      [{ persona: 'ARRANGER', status: 'VERIFIED' }],
      [],
      false,
      false,
    );
    expect(academyTabs(true, custom, teacher)).toEqual(custom);
  });
  it('机构和创作者资格相互独立', () => {
    expect(professionalAccess([], [], true, false)).toEqual({ ...ordinary, org: true });
    expect(professionalAccess([], [], false, true)).toEqual({ ...ordinary, studio: true });
  });
});
