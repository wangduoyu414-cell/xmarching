'use client';

import { useCommunityWrites } from '@/lib/features';
import { useQueryClient } from '@tanstack/react-query';
import { clsx } from 'clsx';
import { PenLine, Radio, Search, Sparkles, UsersRound } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AppBar } from '@/components/AppBar';
import { Empty, ErrorState, LoginCard, Skeleton } from '@/components/States';
import { errorText } from '@/lib/client';
import {
  CIRCLE_KIND,
  FEED_TYPES,
  type FeedTab,
  type FeedType,
  isSquare,
  useCommunityFeed,
  useSpaces,
} from '@/lib/community';
import { useMe } from '@/lib/session';
import { FeedCard } from './FeedCard';
import { ModeratorPanel, ModeratorStrip } from './ModerationEntry';

const TABS: { key: FeedTab; label: string }[] = [
  { key: 'recommended', label: '推荐' },
  { key: 'following', label: '关注' },
  { key: 'latest', label: '最新' },
];

/**
 * 社区（09 §2.2 `/learn/community`，按“打开就是内容”改版）：默认“推荐”，不登录也能看；
 * 上面一排切换推荐 / 关注 / 最新，下面一排按类型筛，声部用右侧的下拉。
 * 乐团、学校等内部讨论区放在“我的圈子”，各自一页。和官网社区首页是同一个内容流（FR-48）。
 */
export function CommunityHome({
  tab,
  type,
  section,
}: {
  tab: FeedTab;
  type?: FeedType;
  section?: string;
}) {
  const { me, loading } = useMe();
  const router = useRouter();
  const queryClient = useQueryClient();
  const spaces = useSpaces(me);
  const feed = useCommunityFeed(me, { tab, type, sectionCode: section });

  const go = (next: { tab?: FeedTab; type?: FeedType | null; section?: string | null }) => {
    const q = new URLSearchParams();
    const t = next.tab ?? tab;
    const ty = next.type === undefined ? type : next.type;
    const se = next.section === undefined ? section : next.section;
    if (t !== 'recommended') q.set('tab', t);
    if (ty) q.set('type', ty);
    if (se) q.set('section', se);
    const str = q.toString();
    router.replace(`/community${str ? `?${str}` : ''}`, { scroll: false });
  };

  const sections = (spaces.data ?? []).filter((s) => isSquare(s) && s.sectionCode);
  const circles = (spaces.data ?? []).filter((s) => !isSquare(s));
  // 我是版主的分区（B16）：有待审时在内容流上方提醒，桌面侧栏常驻
  const moderated = (spaces.data ?? []).filter((s) => s.canModerate);
  // 没有能发帖的分区（未成年人、被禁言）就不放“提问”，免得点进去才知道不行
  const canAsk = useCommunityWrites() && (!me || Boolean(spaces.data?.some((s) => s.canWrite)));
  const seen = new Set<string>();
  const items = (feed.data?.pages.flatMap((p) => p.items) ?? []).filter((item) => {
    const key = `${item.type}-${item.id}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const chip = (active: boolean) =>
    clsx(
      'h-8 shrink-0 rounded-full px-3.5 text-sm',
      active
        ? 'bg-navy font-semibold text-white'
        : 'bg-card text-muted shadow-[0_0_0_1px_var(--color-line)]',
    );

  return (
    <main className="pb-8">
      <AppBar
        title="社区"
        right={
          <span className="flex items-center">
            <Link
              href="/search"
              aria-label="搜索课程、问题和乐团"
              className="grid size-11 place-items-center text-navy"
            >
              <Search aria-hidden="true" className="size-5" />
            </Link>
            {canAsk && (
              <Link href="/community/ask" className="btn btn-flag btn-sm mr-2">
                <PenLine aria-hidden="true" className="size-4" />
                提问
              </Link>
            )}
          </span>
        }
      />

      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_18rem] lg:items-start lg:gap-6">
        <div className="min-w-0">
          <div className="sticky top-12 z-20 border-b border-line bg-paper/95 backdrop-blur">
            <div className="flex items-center gap-1 px-2 pt-1">
              <div role="tablist" aria-label="内容流" className="flex flex-1">
                {TABS.map((t) => (
                  <button
                    key={t.key}
                    type="button"
                    role="tab"
                    aria-selected={tab === t.key}
                    onClick={() => go({ tab: t.key })}
                    className={clsx(
                      'h-10 border-b-2 px-3 text-[0.9375rem]',
                      tab === t.key
                        ? 'border-teng font-semibold text-navy'
                        : 'border-transparent text-muted',
                    )}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
              {sections.length > 0 && (
                <select
                  aria-label="声部"
                  value={section ?? ''}
                  onChange={(event) => go({ section: event.target.value || null })}
                  className="mr-2 h-8 max-w-[8.5rem] rounded-full bg-card px-3 text-sm text-ink shadow-[0_0_0_1px_var(--color-line)]"
                >
                  <option value="">全部声部</option>
                  {sections.map((s) => (
                    <option key={s.id} value={s.sectionCode}>
                      {s.name}
                    </option>
                  ))}
                </select>
              )}
            </div>
            <div className="flex gap-2 overflow-x-auto px-4 pb-2.5 pt-1.5 [scrollbar-width:none]">
              <button
                type="button"
                aria-pressed={!type}
                onClick={() => go({ type: null })}
                className={chip(!type)}
              >
                全部
              </button>
              {FEED_TYPES.map((t) => (
                <button
                  key={t.type}
                  type="button"
                  aria-pressed={type === t.type}
                  onClick={() => go({ type: t.type })}
                  className={chip(type === t.type)}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          {moderated.length > 0 && <ModeratorStrip spaces={moderated} />}

          {circles.length > 0 && !type && !section && tab !== 'latest' && (
            <section aria-label="我的圈子" className="px-4 pt-3 lg:hidden">
              <div className="flex gap-2 overflow-x-auto [scrollbar-width:none]">
                {circles.map((c) => (
                  <Link
                    key={c.id}
                    href={`/community/s/${c.code}`}
                    className="card-flat flex shrink-0 items-center gap-2 px-3 py-2 text-sm"
                  >
                    <UsersRound aria-hidden="true" className="size-4 text-navy" />
                    <span className="max-w-[10rem] truncate font-semibold">{c.name}</span>
                    {CIRCLE_KIND[c.kind] && (
                      <span className="text-xs text-faint">{CIRCLE_KIND[c.kind]}</span>
                    )}
                  </Link>
                ))}
              </div>
            </section>
          )}

          {tab === 'following' && !loading && !me ? (
            <LoginCard body="登录后看你关注的乐团、声部、人和问题有什么新内容。" />
          ) : feed.isPending || (loading && tab === 'following') ? (
            <Skeleton rows={4} />
          ) : feed.isError && !feed.data ? (
            // 只有第一页失败才整页报错；“看更多”失败时保留已经看到的内容
            <ErrorState error={feed.error} retry={() => void feed.refetch()} />
          ) : items.length ? (
            <>
              <ul className="space-y-2.5 px-4 pt-3">
                {items.map((item) => (
                  <li key={`${item.type}-${item.id}`}>
                    <FeedCard item={item} />
                  </li>
                ))}
              </ul>
              <div className="px-4 pt-4 text-center">
                {feed.isFetchNextPageError ? (
                  <p className="text-sm text-muted">
                    {errorText(feed.error)}
                    <button
                      type="button"
                      onClick={() =>
                        void queryClient.resetQueries({ queryKey: ['community-feed'] })
                      }
                      className="ml-2 font-semibold text-navy underline underline-offset-4"
                    >
                      从头刷新
                    </button>
                  </p>
                ) : feed.hasNextPage ? (
                  <button
                    type="button"
                    disabled={feed.isFetchingNextPage}
                    onClick={() => void feed.fetchNextPage()}
                    className="btn btn-ghost w-full"
                  >
                    {feed.isFetchingNextPage ? '加载中…' : '看更多'}
                  </button>
                ) : (
                  <p className="text-sm text-faint">这些都看完了。</p>
                )}
              </div>
            </>
          ) : tab === 'following' ? (
            <Empty
              title="关注流还是空的"
              body="关注乐团、声部、人或问题后，新内容会出现在这里。"
              action={
                <button
                  type="button"
                  onClick={() => go({ tab: 'recommended' })}
                  className="btn btn-navy btn-sm"
                >
                  先看推荐
                </button>
              }
            />
          ) : (
            <Empty title="这里还没有内容" body="换个分类或声部看看。" />
          )}
        </div>

        <aside
          aria-label="社区侧栏"
          className="hidden space-y-4 pr-4 pt-3 lg:sticky lg:top-16 lg:block"
        >
          {moderated.length > 0 && <ModeratorPanel spaces={moderated} />}

          {canAsk && (
            <div className="card px-4 py-4">
              <p className="title text-base">遇到排练难题？</p>
              <p className="mt-1 text-xs leading-relaxed text-muted">
                按声部、水平和场景描述你的问题，同行与专家会针对性作答。
              </p>
              <Link href="/community/ask" className="btn btn-flag btn-sm mt-3 w-full">
                <PenLine aria-hidden="true" className="size-4" />
                发一个问题
              </Link>
            </div>
          )}

          {circles.length > 0 && (
            <section className="card-flat px-4 py-3.5">
              <h2 className="title text-sm text-navy">我的圈子</h2>
              <ul className="mt-2.5 divide-y divide-line">
                {circles.map((c) => (
                  <li key={c.id}>
                    <Link
                      href={`/community/s/${c.code}`}
                      className="flex items-center justify-between gap-2 py-2 text-sm hover:text-navy"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <UsersRound aria-hidden="true" className="size-4 shrink-0 text-navy" />
                        <span className="truncate font-medium">{c.name}</span>
                      </span>
                      {CIRCLE_KIND[c.kind] && (
                        <span className="shrink-0 text-xs text-faint">{CIRCLE_KIND[c.kind]}</span>
                      )}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="card-flat space-y-2 px-4 py-3.5 text-sm">
            <h2 className="title text-sm text-navy">快捷入口</h2>
            <Link href="/live" className="flex items-center gap-2 py-1 text-muted hover:text-navy">
              <Radio aria-hidden="true" className="size-4 text-navy" />
              直播课表与回放
            </Link>
            {!me?.isMinor && (
              <Link
                href="/opportunities"
                className="flex items-center gap-2 py-1 text-muted hover:text-navy"
              >
                <Sparkles aria-hidden="true" className="size-4 text-navy" />
                交流与招募
              </Link>
            )}
          </section>
        </aside>
      </div>
    </main>
  );
}
