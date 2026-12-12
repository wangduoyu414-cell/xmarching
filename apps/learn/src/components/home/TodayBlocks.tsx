'use client';

import { useCommunityWrites } from '@/lib/features';
import { useQueries, useQuery } from '@tanstack/react-query';
import { ApiError, type ResponseData } from '@xmarching/api-types';
import { Award, ChevronRight } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { FeedCard } from '@/components/community/FeedCard';
import { Section, Skeleton } from '@/components/States';
import { api, call, disabledFeature, type Me } from '@/lib/client';
import { useCommunityFeed } from '@/lib/community';
import { awaitingMyReply, useHandoffs } from '@/lib/handoffs';
import { closingSoon, latestCard, orgTarget, performerPicks } from '@/lib/home-today';
import { DAY as SHORT_DAY, useCategories } from '@/lib/matching';
import { DAY, OPPORTUNITY_TYPE } from '@/lib/opportunities';
import { regionName } from '@/lib/region';
import { siteHref } from '@/lib/session';
import { leaveTeams, teachQuery, useScopes, workScopes } from '@/lib/teach';

/*
 * 学堂首页“今天”区块里按身份加的几块（B2）。
 * 每块自己请求、自己处理加载和出错，一块没取到不影响别的；功能开关关着时整块不显示。
 * 挑哪几条、按什么排，规则都在 lib/home-today.ts，并且对着服务端的权限写。
 */

type OpportunityItem = ResponseData<'/api/v1/opportunities', 'get'>['items'][number];
type OrgRef = { orgId: string; name: string };

const MORE = 'text-sm font-semibold text-navy';

/** 一件要处理的事；`waiting` 加红点，表示在等你 */
function TodoRow({
  href,
  title,
  sub,
  waiting = false,
}: {
  href: string;
  title: ReactNode;
  sub?: ReactNode;
  waiting?: boolean;
}) {
  return (
    <Link href={href} className="card-flat flex items-center gap-3 px-4 py-3">
      {waiting && <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-zhu" />}
      <span className="min-w-0 flex-1">
        <span className="block text-[0.9375rem] font-semibold">{title}</span>
        {sub && <span className="block truncate text-sm text-muted">{sub}</span>}
      </span>
      <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-faint" />
    </Link>
  );
}

/** 这一块没取到：只影响这一块，可以单独再试 */
function RetryRow({ what, retry }: { what: string; retry: () => void }) {
  return (
    <div className="card-flat flex items-center gap-3 px-4 py-3 text-sm">
      <span className="min-w-0 flex-1 text-muted">{what}没取到。</span>
      <button
        type="button"
        onClick={retry}
        className="shrink-0 font-semibold text-navy underline underline-offset-4"
      >
        再试一次
      </button>
    </div>
  );
}

function Note({ children }: { children: ReactNode }) {
  return <p className="card-flat px-4 py-5 text-sm leading-relaxed text-muted">{children}</p>;
}

/**
 * 老师：工作台卡片下面的待办。有待批的请假、等我回复的学员提问才出现，没有就不占地方。
 * 请假只查我能批的乐团（乐团管理员、教练），每个乐团各查一次，互不影响。
 */
export function TeacherWaiting({ me }: { me: Me }) {
  const scopes = useScopes(me);
  const teams = leaveTeams(scopes.data ?? []).slice(0, 5);
  const leaves = useQueries({
    queries: teams.map((t) => ({
      queryKey: ['leave-requests', 'team', t.id, 'pending-count'],
      queryFn: () =>
        call(() =>
          api.GET('/api/v1/me/leave-requests', {
            params: { query: { scopeId: t.id, status: 'PENDING', pageSize: 1 } },
          }),
        ),
    })),
  });
  const handoffs = useHandoffs(me);
  const waiting = awaitingMyReply(handoffs.data?.items ?? [], me.id);
  const firstTeam = workScopes(scopes.data ?? []).find((s) => s.type === 'TEAM');

  const rows: ReactNode[] = [];
  teams.forEach((t, i) => {
    const q = leaves[i];
    if (!q) return;
    if (q.data?.total)
      rows.push(
        <li key={`leave-${t.id}`}>
          <TodoRow
            waiting
            href={`/teach${teachQuery({ type: 'TEAM', id: t.id }, 'daily')}`}
            title={`${q.data.total} 条请假等你批`}
            sub={t.name}
          />
        </li>,
      );
    else if (q.isError && !q.data && !disabledFeature(q.error))
      rows.push(
        <li key={`leave-${t.id}`}>
          <RetryRow what={`${t.name}的请假`} retry={() => void q.refetch()} />
        </li>,
      );
  });
  const first = waiting[0];
  if (first)
    rows.push(
      <li key="handoffs">
        <TodoRow
          waiting
          href={firstTeam ? `/teach${teachQuery(firstTeam, 'handoffs')}` : '/me/companion-handoffs'}
          title={`${waiting.length} 条学员提问等你回复`}
          sub={`${first.studentName}：${first.reason}`}
        />
      </li>,
    );
  else if (handoffs.isError && !handoffs.data && !disabledFeature(handoffs.error))
    rows.push(
      <li key="handoffs">
        <RetryRow what="学员提问" retry={() => void handoffs.refetch()} />
      </li>,
    );

  if (!rows.length) return null;
  return <ul className="mt-2 space-y-2">{rows}</ul>;
}

/** 演员：还在招募的演出和乐团（截止早的在前），再看自己的参演卡 */
export function PerformerToday({ me }: { me: Me }) {
  const list = useQuery({
    queryKey: ['opportunities', 'home'],
    queryFn: () =>
      call(() =>
        api.GET('/api/v1/opportunities', { params: { query: { status: 'OPEN', pageSize: 30 } } }),
      ),
    staleTime: 60_000,
  });
  const picks = performerPicks(list.data?.items ?? [], { isMinor: me.isMinor });
  return (
    <>
      {!(list.isError && disabledFeature(list.error)) && (
        <Section
          title="招募中的机会"
          more={
            <Link href="/opportunities" className={MORE}>
              全部机会
            </Link>
          }
        >
          {list.isPending ? (
            <Skeleton rows={1} />
          ) : list.isError && !list.data ? (
            <RetryRow what="招募机会" retry={() => void list.refetch()} />
          ) : picks.length ? (
            <ul className="space-y-2">
              {picks.map((o) => (
                <li key={o.id}>
                  <OpportunityRow item={o} minor={me.isMinor} />
                </li>
              ))}
            </ul>
          ) : (
            <Note>眼下没有在招募的演出和乐团，有新的会出现在这里。</Note>
          )}
        </Section>
      )}
      <ParticipationCards me={me} />
    </>
  );
}

function OpportunityRow({ item: o, minor }: { item: OpportunityItem; minor: boolean }) {
  const region = regionName(o.regionCode);
  return (
    <Link
      href={`/opportunities?apply=${o.id}&tab=browse`}
      className="card-flat flex items-center gap-3 px-4 py-3"
    >
      <span className="min-w-0 flex-1">
        <span className="block truncate text-xs font-semibold text-faint">
          {OPPORTUNITY_TYPE[o.type]}
          {o.poster?.name && ` · ${o.poster.name}`}
        </span>
        <span className="mt-0.5 block truncate text-[0.9375rem] font-semibold">{o.title}</span>
        <span className="mt-0.5 flex flex-wrap gap-x-2 text-sm text-muted">
          <span>{DAY.format(new Date(o.deadline))} 截止</span>
          {region && <span>{region}</span>}
          {minor && o.needsGuardianConsent && <span className="text-teng-deep">要家长同意</span>}
        </span>
      </span>
      <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-faint" />
    </Link>
  );
}

function ParticipationCards({ me }: { me: Me }) {
  const cards = useQuery({
    queryKey: ['my-participation-cards', 'home'],
    queryFn: () =>
      call(() =>
        api.GET('/api/v1/me/participation-cards', {
          params: { query: { pageSize: 50, lang: 'zh-CN' } },
        }),
      ),
    enabled: Boolean(me),
  });
  if (cards.isError && disabledFeature(cards.error)) return null;
  const items = cards.data?.items ?? [];
  const latest = latestCard(items);
  return (
    <Section
      title="参演卡"
      more={
        items.length > 0 && (
          <Link href="/me/participation-cards" className={MORE}>
            全部 {items.length} 张
          </Link>
        )
      }
    >
      {cards.isPending ? (
        <Skeleton rows={1} />
      ) : cards.isError && !cards.data ? (
        <RetryRow what="参演卡" retry={() => void cards.refetch()} />
      ) : latest ? (
        <Link
          href="/me/participation-cards"
          className="card-flat flex items-center gap-3 px-4 py-3"
        >
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-surface text-navy">
            <Award aria-hidden="true" className="size-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate font-num text-xs font-semibold text-teng-text">
              {latest.year} 赛季 · {latest.eventName}
            </span>
            <span className="mt-0.5 block truncate text-[0.9375rem] font-semibold">
              {latest.showTitle}
            </span>
            <span className="block truncate text-sm text-muted">
              {latest.teamName} · {latest.role}
            </span>
          </span>
          <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-faint" />
        </Link>
      ) : (
        <Note>还没有参演卡。赛事结束、官网发布内容包后，确认署名的演出会自动生成参演卡。</Note>
      )}
    </Section>
  );
}

/**
 * 机构成员：需求收件箱里最快截止报价的需求。
 * 收件箱只对机构所有者、管理员开放，而且机构要有有效会员；不满足时给开通会员或机构中心的入口。
 */
export function OrgToday({ me }: { me: Me }) {
  const orgs = useQuery({
    queryKey: ['my-orgs'],
    queryFn: () => call(() => api.GET('/api/v1/me/org-memberships')),
    enabled: Boolean(me),
  });
  if (orgs.isError && disabledFeature(orgs.error)) return null;
  const target = orgTarget(orgs.data ?? []);
  return (
    <Section
      title={target && target.kind !== 'center' ? '需求收件箱' : '我的机构'}
      more={
        target && (
          <Link href={`/org/${target.org.orgId}`} className={MORE}>
            机构中心
          </Link>
        )
      }
    >
      {orgs.isPending ? (
        <Skeleton rows={1} />
      ) : orgs.isError && !orgs.data ? (
        <RetryRow what="我的机构" retry={() => void orgs.refetch()} />
      ) : !target ? (
        <div className="card-flat px-4 py-5">
          <p className="text-[0.9375rem] font-semibold">还没有机构</p>
          <p className="mt-1 text-sm leading-relaxed text-muted">
            在官网的机构页点“去学堂认领”，通过后就能在这里接需求、报价。
          </p>
          <a
            href={siteHref('/orgs')}
            className="mt-3 inline-block text-sm font-semibold text-navy underline underline-offset-4"
          >
            去看机构名录
          </a>
        </div>
      ) : target.kind === 'inbox' ? (
        <OrgInbox org={target.org} />
      ) : target.kind === 'membership' ? (
        <MembershipRow org={target.org} />
      ) : (
        <TodoRow href={`/org/${target.org.orgId}`} title={target.org.name} sub="进入机构中心" />
      )}
    </Section>
  );
}

function MembershipRow({ org }: { org: OrgRef }) {
  return (
    <TodoRow
      href={`/org/${org.orgId}?tab=membership`}
      title="开通会员后才能接需求"
      sub={`${org.name}：和你的品类、地区匹配的需求会进收件箱`}
    />
  );
}

function OrgInbox({ org }: { org: OrgRef }) {
  const categories = useCategories();
  const list = useQuery({
    queryKey: ['org-inbox', org.orgId, 'home'],
    queryFn: () =>
      call(() =>
        api.GET('/api/v1/org-center/{orgId}/requests', {
          params: { path: { orgId: org.orgId }, query: { pageSize: 50 } },
        }),
      ),
  });
  if (list.isPending) return <Skeleton rows={1} />;
  if (list.isError && !list.data) {
    // 名单里的会员状态可能刚过期：服务端以有效会员为准
    if (list.error instanceof ApiError && list.error.code === 'MEMBERSHIP_REQUIRED')
      return <MembershipRow org={org} />;
    const feature = disabledFeature(list.error);
    if (feature) return <Note>{feature}还没开放。</Note>;
    return <RetryRow what="收件箱" retry={() => void list.refetch()} />;
  }
  const soon = closingSoon(list.data.items);
  if (!soon.length)
    return <Note>收件箱是空的。和你的品类、地区匹配的新需求会出现在这里，也会通知你。</Note>;
  return (
    <>
      <p className="mb-2 text-sm text-muted">
        {org.name} · {list.data.total} 条需求在报价期，先看快截止的
      </p>
      <ul className="space-y-2">
        {soon.map((r) => (
          <li key={r.id}>
            <Link
              href={`/org/${org.orgId}?tab=inbox`}
              className="card-flat flex items-center gap-3 px-4 py-3"
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate text-xs font-semibold text-faint">
                  {categories.data?.get(r.categoryCode) ?? r.categoryCode}
                  {r.displayName && ` · ${r.displayName}`}
                </span>
                <span className="mt-0.5 block truncate text-[0.9375rem] font-semibold">
                  数量 {r.quantity} · {r.deliveryDate} 前交付
                </span>
                <span className="mt-0.5 block text-sm text-muted">
                  {SHORT_DAY.format(new Date(r.expiresAt))} 截止报价
                </span>
              </span>
              <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-faint" />
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}

/** 爱好者：社区推荐里的问答，和社区首页“推荐 · 问答”是同一份，取前 3 条 */
export function EnthusiastToday({ me }: { me: Me }) {
  const canAsk = useCommunityWrites();
  const feed = useCommunityFeed(me, { tab: 'recommended', type: 'QUESTION' });
  if (feed.isError && disabledFeature(feed.error)) return null;
  const items = feed.data?.pages[0]?.items.slice(0, 3) ?? [];
  return (
    <Section
      title="社区问答"
      more={
        <Link href="/community?type=QUESTION" className={MORE}>
          更多问答
        </Link>
      }
    >
      {feed.isPending ? (
        <Skeleton rows={2} />
      ) : feed.isError && !feed.data ? (
        <RetryRow what="社区问答" retry={() => void feed.refetch()} />
      ) : items.length ? (
        <ul className="space-y-2.5">
          {items.map((item) => (
            <li key={`${item.type}-${item.id}`}>
              <FeedCard item={item} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="card-flat px-4 py-5 text-sm text-muted">
          社区里还没有提问。
          {canAsk && (
            <Link
              href="/community/ask"
              className="ml-1 font-semibold text-navy underline underline-offset-4"
            >
              去提第一个问题
            </Link>
          )}
        </p>
      )}
    </Section>
  );
}
