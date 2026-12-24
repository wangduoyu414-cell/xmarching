import { useQuery } from '@tanstack/react-query';
import { api, call, type Me, type Persona, type TabItem } from './client';
import { isAvailable, useFeatures } from './features';
import { appPath, DEFAULT_TABS, usePersonas } from './learn';
import { isTeaching } from './persona-groups';
import { canManage, useScopes, workScopes, type ScopeRole } from './teach';

const discovery: TabItem[] = [
  { key: 'discover', label: '发现', icon: 'compass', path: '/learn' },
  { key: 'courses', label: '课程', icon: 'book', path: '/learn/courses' },
  { key: 'camps', label: '学习营', icon: 'tent', path: '/learn/camps' },
  { key: 'search', label: '搜索', icon: 'search', path: '/learn/search' },
];

export function professionalAccess(
  personas: Pick<Persona, 'persona' | 'status'>[],
  roles: ScopeRole[],
  member: boolean,
  creator: boolean,
) {
  const active = roles.filter((role) => role.status === 'ACTIVE');
  return {
    teach:
      workScopes(active).length > 0 ||
      personas.some((p) => p.status === 'VERIFIED' && isTeaching(p.persona)),
    manage: canManage(active),
    org: member,
    studio: creator,
  };
}

export function useProfessionalAccess(me: Me | null) {
  const personas = usePersonas(me);
  const scopes = useScopes(me);
  const features = useFeatures();
  const organizations = !!me && isAvailable(features.data, 'organizations');
  const market = !!me && !me.isMinor && isAvailable(features.data, 'market');
  const orgs = useQuery({
    queryKey: ['my-orgs', me?.id],
    queryFn: () => call(() => api.GET('/api/v1/me/org-memberships')),
    enabled: organizations,
    staleTime: 5 * 60_000,
    retry: false,
  });
  const creators = useQuery({
    queryKey: ['studio-creators', me?.id],
    queryFn: () =>
      call(() => api.GET('/api/v1/studio/creators', { params: { query: { pageSize: 20 } } })),
    enabled: market,
    staleTime: 5 * 60_000,
    retry: false,
  });
  return professionalAccess(
    personas.data ?? [],
    scopes.data ?? [],
    organizations && !!orgs.data?.length,
    market && !!creators.data?.items.some((c) => c.status === 'ACTIVE'),
  );
}

export function academyTabs(
  signedIn: boolean,
  configured: TabItem[] | undefined,
  access: ReturnType<typeof professionalAccess>,
) {
  if (!signedIn) return discovery;
  // 同一权限规则也应用到后台自定义的主栏目和深层地址。
  const allowed = (tab: TabItem) => {
    const section = appPath(tab.path).split(/[/?#]/)[1];
    if (section === 'teach' || section === 'manage' || section === 'org' || section === 'studio')
      return access[section];
    return true;
  };
  const visible = (configured ?? DEFAULT_TABS).filter(allowed);
  if (configured && visible.length < configured.length) {
    // 用学习、乐团补足被隐藏的专业入口，不改变后台已有的有效配置。
    const fallback = DEFAULT_TABS.slice(0, 2).filter(
      (item) => !visible.some((t) => t.path === item.path || t.key === item.key),
    );
    visible.unshift(...fallback.slice(0, configured.length - visible.length));
  }
  return visible;
}
