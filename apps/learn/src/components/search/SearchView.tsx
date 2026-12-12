'use client';

import { useCommunityWrites } from '@/lib/features';
import { useQuery } from '@tanstack/react-query';
import { clsx } from 'clsx';
import {
  BookOpen,
  Building2,
  ChevronLeft,
  Drum,
  type LucideIcon,
  MessageSquare,
  PlayCircle,
  Search,
  UserRound,
  UsersRound,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Fragment, useEffect, useState } from 'react';
import { Empty, ErrorState, Skeleton } from '@/components/States';
import { api, call } from '@/lib/client';
import { highlightParts } from '@/lib/highlight';
import { appPath } from '@/lib/learn';
import type { SearchType } from '@/lib/search';

/** 课程、课时、问答在学堂里打开，其余去官网 */
const TYPES: { type: SearchType; label: string; icon: LucideIcon }[] = [
  { type: 'COURSE', label: '课程', icon: BookOpen },
  { type: 'LESSON', label: '课时', icon: PlayCircle },
  { type: 'QUESTION', label: '问答', icon: MessageSquare },
  { type: 'TEAM', label: '乐团', icon: UsersRound },
  { type: 'PERSON', label: '人物', icon: UserRound },
  { type: 'ORG', label: '机构', icon: Building2 },
  { type: 'GEAR', label: '装备', icon: Drum },
];
const META: Partial<Record<string, (typeof TYPES)[number]>> = Object.fromEntries(
  TYPES.map((t) => [t.type, t]),
);

const RECENT_KEY = 'learn.search.recent';
function readRecent(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string').slice(0, 8) : [];
  } catch {
    return [];
  }
}
function saveRecent(list: string[]) {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, 8)));
  } catch {
    // 无痕模式等存不了就算了
  }
}

/**
 * 学堂搜索：一个框搜课程、课时、问答、乐团、人物、机构和装备，按账号的权限过滤（未成年人规则在后端）。
 * 搜过的词记在这台设备上，方便再点。
 */
export function SearchView({ q, type }: { q: string; type?: SearchType }) {
  const router = useRouter();
  const canAsk = useCommunityWrites();
  const [text, setText] = useState(q);
  const [recent, setRecent] = useState<string[]>([]);
  useEffect(() => {
    // 只在浏览器里读本机记录；服务端渲染时没有 localStorage
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 读一次本机存储
    setRecent(readRecent());
  }, []);
  const result = useQuery({
    queryKey: ['learn-search', q, type ?? null],
    queryFn: () =>
      call(() =>
        api.GET('/api/v1/search', {
          params: {
            query: { q, scope: 'learn', ...(type ? { type } : {}), pageSize: 30 },
          },
        }),
      ),
    enabled: q.length > 0,
    staleTime: 60_000,
  });

  const go = (nextQ: string, nextType?: SearchType | null) => {
    const s = new URLSearchParams();
    const value = nextQ.trim();
    if (value) s.set('q', value);
    const t = nextType === undefined ? type : nextType;
    if (t && value) s.set('type', t);
    router.replace(`/search${s.size ? `?${s}` : ''}`, { scroll: false });
    if (value) {
      const list = [value, ...recent.filter((x) => x !== value)];
      setRecent(list.slice(0, 8));
      saveRecent(list);
    }
  };

  const facets = result.data?.facets.types ?? {};
  const total = Object.values(facets).reduce((a, b) => a + b, 0);

  return (
    <main className="pb-8">
      <header className="sticky top-0 z-30 flex h-14 items-center gap-1 border-b border-line bg-white/95 px-2 backdrop-blur">
        <button
          type="button"
          aria-label="返回"
          onClick={() => (window.history.length > 1 ? router.back() : router.push('/'))}
          className="grid size-11 shrink-0 place-items-center text-navy"
        >
          <ChevronLeft aria-hidden="true" className="size-6" />
        </button>
        <form
          role="search"
          className="relative min-w-0 flex-1"
          onSubmit={(event) => {
            event.preventDefault();
            go(text, null);
          }}
        >
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-faint"
          />
          <input
            type="search"
            value={text}
            onChange={(event) => setText(event.target.value)}
            autoFocus={!q}
            enterKeyHint="search"
            aria-label="搜索课程、问答、乐团"
            placeholder="搜课程、问答、乐团、人物"
            className="h-10 w-full rounded-full bg-surface pl-9 pr-9 text-base"
          />
          {text && (
            <button
              type="button"
              aria-label="清空"
              onClick={() => {
                setText('');
                go('', null);
              }}
              className="absolute right-1 top-1/2 grid size-8 -translate-y-1/2 place-items-center text-faint"
            >
              <X aria-hidden="true" className="size-4" />
            </button>
          )}
        </form>
        <button
          type="submit"
          onClick={() => go(text, null)}
          className="h-11 shrink-0 px-3 text-sm font-semibold text-navy"
        >
          搜索
        </button>
      </header>

      {!q ? (
        <div className="px-4 pt-4">
          {recent.length > 0 && (
            <section>
              <h2 className="flex items-center justify-between text-xs font-semibold text-muted">
                最近搜过
                <button
                  type="button"
                  onClick={() => {
                    setRecent([]);
                    saveRecent([]);
                  }}
                  className="h-8 px-1 font-normal text-faint"
                >
                  清除
                </button>
              </h2>
              <ul className="mt-1 flex flex-wrap gap-2">
                {recent.map((r) => (
                  <li key={r}>
                    <button
                      type="button"
                      onClick={() => {
                        setText(r);
                        go(r, null);
                      }}
                      className="h-8 rounded-full bg-card px-3 text-sm shadow-[0_0_0_1px_var(--color-line)]"
                    >
                      {r}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <p className="mt-6 text-sm leading-relaxed text-muted">
            可以搜课程、课时、问答、乐团、人物、机构和装备。
          </p>
        </div>
      ) : (
        <>
          {total > 0 && (
            <div className="flex gap-2 overflow-x-auto px-4 pt-3 [scrollbar-width:none]">
              <Chip active={!type} onClick={() => go(q, null)}>
                全部
              </Chip>
              {TYPES.filter((t) => (facets[t.type] ?? 0) > 0 || type === t.type).map((t) => (
                <Chip key={t.type} active={type === t.type} onClick={() => go(q, t.type)}>
                  {t.label}
                  <span className="ml-1 font-num text-xs opacity-70">{facets[t.type] ?? 0}</span>
                </Chip>
              ))}
            </div>
          )}
          {result.isPending ? (
            <Skeleton rows={4} />
          ) : result.isError ? (
            <ErrorState error={result.error} retry={() => void result.refetch()} />
          ) : result.data.items.length ? (
            <>
              <ul className="mt-3 divide-y divide-line bg-white">
                {result.data.items.map((item) => (
                  <li key={`${item.type}-${item.id}`}>
                    <Hit item={item} />
                  </li>
                ))}
              </ul>
              {result.data.truncated && (
                <p className="px-4 pt-3 text-center text-xs text-faint">
                  只显示最相关的前 {result.data.items.length} 条，换个更具体的词试试。
                </p>
              )}
            </>
          ) : (
            <Empty
              title="没有找到"
              body={
                canAsk
                  ? '可以换个说法，或去社区提问，写清声部、水平和场景。'
                  : '可以换个关键词，或浏览社区已公开的问答。'
              }
              action={
                canAsk && (
                  <Link href="/community/ask" className="btn btn-navy btn-sm">
                    去提问
                  </Link>
                )
              }
            />
          )}
        </>
      )}
    </main>
  );
}

function Chip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={clsx(
        'h-8 shrink-0 rounded-full px-3.5 text-sm',
        active
          ? 'bg-navy font-semibold text-white'
          : 'bg-card text-muted shadow-[0_0_0_1px_var(--color-line)]',
      )}
    >
      {children}
    </button>
  );
}

type Item = {
  type: string;
  id: string;
  title: string;
  summary: string;
  learnHref?: string;
  highlight: { title?: string; summary?: string };
};

function Marked({ html }: { html: string }) {
  return highlightParts(html).map((part, index) =>
    part.hit ? (
      <mark key={index} className="bg-teng/30 px-0.5 text-inherit">
        {part.text}
      </mark>
    ) : (
      <Fragment key={index}>{part.text}</Fragment>
    ),
  );
}

function Hit({ item }: { item: Item }) {
  const meta = META[item.type];
  const Icon = meta?.icon ?? Search;
  const href = item.learnHref ?? '';
  const inner = (
    <>
      <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-[4px] bg-surface text-navy">
        <Icon aria-hidden="true" className="size-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold leading-snug">
          {item.highlight.title ? <Marked html={item.highlight.title} /> : item.title}
        </span>
        {(item.highlight.summary || item.summary) && (
          <span className="mt-0.5 line-clamp-2 block text-sm text-muted">
            {item.highlight.summary ? <Marked html={item.highlight.summary} /> : item.summary}
          </span>
        )}
        <span className="mt-0.5 block text-xs text-faint">{meta?.label}</span>
      </span>
    </>
  );
  const cls = 'flex gap-3 px-4 py-3 active:bg-surface';
  // 课程、课时、问答在学堂里；乐团、人物、机构、装备的页面在官网，整页跳转
  return /^\/learn(\/|$)/.test(href) ? (
    <Link href={appPath(href)} className={cls}>
      {inner}
    </Link>
  ) : href ? (
    <a href={href} className={cls}>
      {inner}
    </a>
  ) : (
    <div className={cls}>{inner}</div>
  );
}
