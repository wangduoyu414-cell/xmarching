'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@xmarching/api-types';
import { ecosystemCatalog } from '@xmarching/api-types/ecosystem';
import { clsx } from 'clsx';
import { useRouter } from 'next/navigation';
import { AppBar } from '@/components/AppBar';
import { ErrorState, LoginCard, Section, Skeleton } from '@/components/States';
import { api, call, errorText, idempotencyKey } from '@/lib/client';
import { stamp, todayKey } from '@/lib/im';
import { useMe } from '@/lib/session';
import { ChildWeekly } from './ChildrenView';
import { useConfirm } from '@xmarching/community-ui';

/** 家长这一层能设的单选项（摄像头、免打扰时段等复杂设置在各自的页面里） */
const ITEMS = ecosystemCatalog.policies.filter(
  (p) =>
    (p.scopes as readonly string[]).includes('PARENT') &&
    (p.options.length > 0 || p.minor.kind === 'BOOL'),
);

const OPTION: Record<string, Record<string, string>> = {
  'im.channelPosting': { OFF: '不能发言', TEAM_ONLY: '只在本团频道', MEMBERS: '所在频道都可以' },
  'chat.dm.student': {
    OFF: '不能私聊',
    SECTION: '同声部',
    TEAM: '同团',
    SCHOOL: '同校',
    ALL: '不限',
  },
  'chat.dm.teacherStudent': {
    OFF: '不能私聊',
    TEAM_TEACHERS: '本团老师',
    VERIFIED_TEACHERS: '认证老师',
  },
  'social.friendRequest': { OFF: '不接受', VERIFY: '要孩子同意', ON: '直接接受' },
  'work.visibility': { PRIVATE: '只有自己', TEAM: '本团', PUBLIC: '公开' },
  'resume.visibility': { PRIVATE: '只有自己', TEAM: '本团', PUBLIC: '公开' },
  'ai.companion': { OFF: '关闭', COURSE_ONLY: '只答课程内容', OPEN: '开放' },
  'purchase.virtual': { OFF: '不能购买', GUARDIAN: '要家长确认', ON: '可以直接买' },
  'community.publicPost': { OFF: '不能发', SECTION_REVIEW: '只在本声部、先审核', ON: '可以发' },
  'community.adultReplyToMinor': { OFF: '不允许', VERIFIED_TEACHERS: '只许认证老师', ON: '允许' },
  'opportunity.apply': {
    OFF: '不能投递',
    AFFILIATED_GUARDIAN: '本团机会、要家长同意',
    ALL: '都可以',
  },
  'roster.display': { DOT: '只显示一个点', NICKNAME: '显示昵称' },
  'results.minorPosting': { true: '允许', false: '不允许' },
};

const LAYER: Record<string, string> = {
  PLATFORM: '平台',
  REGION: '地区',
  SCHOOL: '学校',
  TEAM: '乐团',
  CHANNEL: '频道',
  PARENT: '你',
  USER: '孩子自己',
};

/**
 * 孩子的详情（09 §4.9）：本周情况；家长这一层的设置，每项都能看到现在生效的值和由哪一层决定
 * （学校、乐团定得更严的以更严的为准）；私聊对象名单只有名字没有内容；可以解除绑定。
 */
export function ChildDetail({ id }: { id: string }) {
  const { me, loading } = useMe();
  const children = useQuery({
    queryKey: ['children', me?.id],
    queryFn: () => call(() => api.GET('/api/v1/me/children')),
    enabled: Boolean(me),
  });
  if (loading) return <Skeleton />;
  if (!me) return <LoginCard body="登录后查看孩子的情况和设置。" />;
  if (children.isError)
    return (
      <main>
        <AppBar title="孩子" back="/children" />
        <ErrorState error={children.error} retry={() => void children.refetch()} />
      </main>
    );
  if (!children.data) return <Skeleton />;
  const child = children.data.find((c) => c.id === id && c.status === 'APPROVED');
  if (!child)
    return (
      <main>
        <AppBar title="孩子" back="/children" />
        <p className="px-4 py-10 text-center text-sm text-muted">没有找到这个孩子的绑定。</p>
      </main>
    );
  return (
    <main className="academy-columns pb-10 [overflow-wrap:anywhere]">
      <AppBar title={child.nickname} back="/children" />
      <div className="px-4 pt-4">
        <div className="card px-4 py-4">
          <p className="text-sm text-muted">{child.relationship}</p>
          <ChildWeekly id={id} />
        </div>
      </div>
      <nav className="academy-index" aria-label="家长设置">
        <a href="#child-settings">使用权限</a>
        <a href="#child-contacts">私聊对象</a>
        <a href="#child-binding">绑定管理</a>
      </nav>
      <div id="child-settings" tabIndex={-1} className="scroll-mt-16 lg:scroll-mt-32">
        <Settings childId={id} />
      </div>
      <div id="child-contacts" tabIndex={-1} className="scroll-mt-16 lg:scroll-mt-32">
        <Contacts childId={id} />
      </div>
      <div id="child-binding" tabIndex={-1} className="scroll-mt-16 lg:scroll-mt-32">
        <Unbind bindingId={child.bindingId} nickname={child.nickname} />
      </div>
    </main>
  );
}

function Settings({ childId }: { childId: string }) {
  return (
    <Section title="孩子的设置">
      <p className="-mt-1 mb-3 text-sm leading-relaxed text-muted">
        这里是家长这一层。平台、学校或乐团定得更严的，以更严的为准；孩子自己也可以设得更严。
      </p>
      <ul className="space-y-3">
        {ITEMS.map((p) => (
          <SettingRow key={p.key} childId={childId} policyKey={p.key} label={p.label} />
        ))}
      </ul>
    </Section>
  );
}

function SettingRow({
  childId,
  policyKey,
  label,
}: {
  childId: string;
  policyKey: string;
  label: string;
}) {
  const queryClient = useQueryClient();
  const setting = useQuery({
    queryKey: ['child-policy', childId, policyKey],
    queryFn: () =>
      call(() =>
        api.GET('/api/v1/me/children/{userId}/policies/{key}', {
          params: { path: { userId: childId, key: policyKey } },
        }),
      ),
  });
  const save = useMutation({
    mutationFn: (next: string) =>
      call(() =>
        api.PUT('/api/v1/me/children/{userId}/policies/{key}', {
          params: {
            path: { userId: childId, key: policyKey },
            header: { 'Idempotency-Key': idempotencyKey() },
          },
          body: {
            value:
              next === 'true' || next === 'false'
                ? { kind: 'BOOL', boolean: next === 'true' }
                : { kind: 'ENUM', choice: next },
            reason: '家长在学堂为孩子设置',
            version: setting.data?.version ?? 0,
          },
        }),
      ),
    onSuccess: () =>
      void queryClient.invalidateQueries({ queryKey: ['child-policy', childId, policyKey] }),
  });
  const labels = OPTION[policyKey] ?? {};
  if (setting.isPending) return <li className="h-24 animate-pulse rounded-[4px] bg-surface" />;
  if (setting.isError || setting.data.effective?.featureEnabled === false) return null;
  const valueOf = (v?: { choice?: string; boolean?: boolean }) =>
    v?.choice ?? (v?.boolean === undefined ? undefined : String(v.boolean));
  const mine = setting.data.configured ? valueOf(setting.data.value) : undefined;
  const effective = valueOf(setting.data.effective?.value);
  // 生效值来自哪一层：取和生效值相同、真正生效的那一层；都没有就是默认值
  const source = setting.data.effective?.sources.find(
    (s) => s.applied !== false && !s.default && valueOf(s.value) === effective,
  );
  return (
    <li className="card-flat px-4 py-4">
      <p className="font-semibold">{label}</p>
      <div role="radiogroup" aria-label={label} className="mt-3 flex flex-wrap gap-2">
        {Object.entries(labels).map(([option, text]) => (
          <button
            key={option}
            type="button"
            role="radio"
            aria-checked={mine === option}
            disabled={save.isPending}
            onClick={() => mine !== option && save.mutate(option)}
            className={clsx(
              'h-10 rounded-[3px] px-3 text-sm font-semibold',
              mine === option
                ? 'bg-navy text-white'
                : 'bg-card text-muted shadow-[0_0_0_1px_var(--color-line)]',
            )}
          >
            {text}
          </button>
        ))}
      </div>
      {effective && (
        <p className="mt-2 text-xs text-muted">
          现在生效：<b className="text-ink">{labels[effective] ?? effective}</b>
          {source ? `（由${LAYER[source.scopeType] ?? source.scopeType}决定）` : '（默认）'}
          {mine && mine !== effective && '；你的设置更宽，按更严的执行'}
        </p>
      )}
      {save.isError && <p className="mt-2 text-sm text-zhu">{errorText(save.error)}</p>}
    </li>
  );
}

/** 私聊对象名单：只有名字和最近一次时间，没有内容；要“家长可见范围”打开这一项 */
function Contacts({ childId }: { childId: string }) {
  const contacts = useQuery({
    queryKey: ['child-contacts', childId],
    queryFn: () =>
      call(() =>
        api.GET('/api/v1/guardians/{id}/im-contacts', { params: { path: { id: childId } } }),
      ),
    retry: false,
  });
  const today = todayKey();
  return (
    <Section title="私聊对象名单">
      {contacts.isPending ? (
        <Skeleton rows={1} />
      ) : contacts.isError ? (
        <p className="text-sm text-muted">
          {contacts.error instanceof ApiError && contacts.error.code === 'POLICY_DENIED'
            ? '现在看不到名单：“家长可见范围”里的“私聊对象名单”没有打开。'
            : errorText(contacts.error)}
        </p>
      ) : contacts.data.length ? (
        <ul className="card-flat divide-y divide-line">
          {contacts.data.map((c) => (
            <li key={c.userId} className="flex items-center justify-between px-4 py-3 text-sm">
              <span className="font-semibold">{c.displayName}</span>
              <time className="font-num text-xs text-faint" dateTime={c.lastMessageAt}>
                {stamp(c.lastMessageAt, today)}
              </time>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">最近没有私聊。只显示和谁聊过，看不到内容。</p>
      )}
    </Section>
  );
}

function Unbind({ bindingId, nickname }: { bindingId: string; nickname: string }) {
  const confirm = useConfirm();
  const router = useRouter();
  const queryClient = useQueryClient();
  const unbind = useMutation({
    mutationFn: () =>
      call(() =>
        api.DELETE('/api/v1/me/guardian-bindings/{id}', {
          params: { path: { id: bindingId }, header: { 'Idempotency-Key': idempotencyKey() } },
          body: { reason: '家长在学堂解除绑定' },
        }),
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['children'] });
      router.replace('/children');
    },
  });
  return (
    <div className="mt-8 px-4">
      <button
        type="button"
        disabled={unbind.isPending}
        onClick={async () => {
          if (
            await confirm({
              title: `解除和${nickname}的绑定？`,
              body: '解除后看不到周报和待办，需要孩子重新出示二维码才能再绑定。',
              confirmText: '解除绑定',
              tone: 'danger',
            })
          )
            unbind.mutate();
        }}
        className="text-sm text-muted underline underline-offset-4"
      >
        解除绑定
      </button>
      {unbind.isError && <p className="mt-2 text-sm text-zhu">{errorText(unbind.error)}</p>}
    </div>
  );
}
