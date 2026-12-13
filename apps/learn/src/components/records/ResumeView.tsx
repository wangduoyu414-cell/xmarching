'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@xmarching/api-types';
import { clsx } from 'clsx';
import {
  ArrowUpRight,
  ChevronRight,
  Copy,
  Download,
  Layers,
  Milestone,
  ShieldCheck,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { AppBar } from '@/components/AppBar';
import { Empty, ErrorState, LoginCard, Skeleton } from '@/components/States';
import { beijingToday } from '@/lib/checkin';
import { api, call, errorText, idempotencyKey, type Me } from '@/lib/client';
import { isAvailable, useFeatures } from '@/lib/features';
import {
  allowed,
  CREDIT_ROLE,
  DAY,
  entryLabel,
  inResumeYear,
  RESUME_SECTIONS,
  type Resume,
  type ResumeExport,
  type ResumeItem,
  resumeSourcePath,
  resumeTimeline,
  resumeYear,
  resumeYears,
  sectionOfKind,
  VERIFICATION_TYPE,
  VISIBILITIES,
  VISIBILITY,
  type Visibility,
} from '@/lib/records';
import { siteHref, useMe, useSiteLocale } from '@/lib/session';
import { ME_LINKS } from '@/lib/me-menu';
import { useConfirm } from '@xmarching/community-ui';
import { YearReview } from './YearReview';

/**
 * 我的履历（09 §3.8、§4.8）：自动汇集的记录，每条带来源，可以逐条选谁能看；
 * 导出海报或 PDF，带核验二维码。越敢让人带走，人越愿意留下——但核验只能在这里做。
 */
export function ResumeView() {
  const { me, loading, error } = useMe();
  const features = useFeatures();
  const available = isAvailable(features.data, 'graph');
  const resume = useQuery({
    queryKey: ['resume', me?.id],
    queryFn: ({ signal }) =>
      call(() => api.GET('/api/v1/me/resume', { params: { query: { lang: 'zh-CN' } }, signal })),
    enabled: Boolean(me && !error && !features.isPending && available),
    gcTime: 0,
  });

  return (
    <main className="pb-10">
      <AppBar title="我的履历" back="/me" />
      {loading || features.isPending ? (
        <Skeleton />
      ) : error ? (
        <ErrorState error={error} />
      ) : !me ? (
        <LoginCard body="登录后查看自动汇集的履历：乐团经历、参演、署名、证书。" />
      ) : !available ? (
        <Empty title="履历暂未开放" />
      ) : resume.isPending ? (
        <Skeleton rows={4} />
      ) : resume.isError ? (
        <ErrorState error={resume.error} retry={() => void resume.refetch()} />
      ) : (
        <Suspense fallback={<Skeleton />}>
          <Archive key={me.id} resume={resume.data} me={me} />
        </Suspense>
      )}
    </main>
  );
}

const archivePath = ME_LINKS.resume.href;

function Archive({ resume, me }: { resume: Resume; me: Me }) {
  const params = useSearchParams();
  const router = useRouter();
  const features = useFeatures();
  const locale = useSiteLocale();
  const [thisYear] = useState(() => Number(beijingToday().slice(0, 4)));
  const [page, setPage] = useState(1);
  const history = useQuery({
    queryKey: ['resume-exports', me.id, page],
    queryFn: ({ signal }) =>
      call(() =>
        api.GET('/api/v1/me/resume/exports', { params: { query: { page, pageSize: 20 } }, signal }),
      ),
    gcTime: 0,
  });
  const byYear = params.get('view') !== 'sections';
  const raw = params.getAll('year');
  const year =
    byYear && raw.length === 1 && /^\d{4}$/.test(raw[0]) ? resumeYear(Number(raw[0])) : null;
  const visible =
    year == null ? resume.items : resume.items.filter((item) => inResumeYear(item, year));
  const years = resumeYears(resume.items);
  const yearbook = isAvailable(features.data, 'yearbook');
  const reviewable = (n: number) => yearbook && n >= 2000 && n <= Math.min(2100, thisYear);
  const groups = byYear
    ? year
      ? [[year, visible] as const]
      : resumeTimeline(visible)
    : bySection(visible);
  const hrefFor = (item: ResumeItem) => {
    const path = resumeSourcePath(item);
    if (!path) return null;
    if (path.startsWith('/learn/courses/') && !isAvailable(features.data, 'learning')) return null;
    if (
      path.startsWith('/community/opportunities/') &&
      (me.isMinor || !isAvailable(features.data, 'matching'))
    )
      return null;
    return path.startsWith('/learn/') ? path : siteHref(path, locale);
  };
  return (
    <>
      <nav
        aria-label="履历视图"
        className="mx-4 mt-4 flex flex-wrap items-center gap-x-3 border-b border-line-strong lg:mt-6 lg:gap-x-6"
      >
        {(
          [
            ['成长时间线', archivePath, byYear, Milestone],
            ['按类别', archivePath + '?view=sections', !byYear, Layers],
          ] as const
        ).map(([label, href, active, Icon]) => (
          <Link
            key={href}
            href={href}
            scroll={false}
            aria-current={active ? 'page' : undefined}
            className={clsx(
              'inline-flex min-h-11 items-center gap-1.5 border-b-[3px] font-semibold transition-colors lg:text-lg',
              active
                ? 'border-teng text-navy'
                : 'border-transparent text-muted hover:border-line-strong hover:text-navy',
            )}
          >
            <Icon className="hidden size-4 min-[375px]:block" aria-hidden="true" />
            {label}
          </Link>
        ))}
        {byYear && yearbook && !year && (
          <Link
            href={ME_LINKS.annual.href}
            className="ml-auto inline-flex min-h-11 items-center text-sm font-semibold text-navy hover:text-qing"
          >
            年度回顾 <ChevronRight aria-hidden="true" className="size-4" />
          </Link>
        )}
      </nav>
      {byYear && (years.length > 0 || year) && (
        <label className="mx-4 mt-4 flex items-center gap-3 text-sm font-semibold lg:mt-5">
          履历年份
          <select
            className="h-11 cursor-pointer rounded-btn border border-line-strong bg-white px-3 text-navy transition-colors hover:border-navy"
            value={year ?? ''}
            onChange={(e) =>
              router.replace(archivePath + (e.target.value ? '?year=' + e.target.value : ''), {
                scroll: false,
              })
            }
          >
            <option value="">全部年份</option>
            {year && !years.includes(year) && <option value={year}>{year} 年</option>}
            {years.map((n) => (
              <option key={n} value={n}>
                {n} 年
              </option>
            ))}
          </select>
        </label>
      )}
      {visible.length > 0 && (
        <p className="px-4 pt-3 text-sm leading-relaxed text-muted">
          {byYear &&
            !year &&
            visible.some((i) => i.toYear && i.toYear > i.year) &&
            '跨年经历按起始年列一次。'}
          可逐条设置谁能看。
          {resume.maxVisibility !== 'PUBLIC' &&
            '当前账号最多可设为“' + VISIBILITY[resume.maxVisibility] + '”。'}
        </p>
      )}
      {year && reviewable(year) && <YearReview userId={me.id} year={year} />}
      {visible.length === 0 ? (
        <Empty
          title={year ? year + ' 年没有可列入履历的记录' : '履历还是空的'}
          body="加入乐团、学完课程、参演或确认署名后，相应记录会自动汇集到这里。"
          action={
            <Link className="btn btn-ghost" href={ME_LINKS.credits.href}>
              查看待确认的署名
            </Link>
          }
        />
      ) : (
        <>
          <div key={byYear ? (year ?? 'all') : 'sections'} className="academy-reveal mt-5 px-4">
            {groups.map(([group, rows]) => (
              <section
                key={group ?? 'undated'}
                className={clsx(
                  'pb-6',
                  byYear &&
                    'relative ml-1 border-l border-teng-deep/65 pl-4 lg:ml-2 lg:grid lg:grid-cols-[8.5rem_minmax(0,1fr)] lg:gap-4 lg:pl-6',
                )}
              >
                <div
                  className={clsx(
                    'mb-2 flex min-h-11 items-center justify-between gap-2',
                    byYear && 'lg:flex-col lg:items-start lg:justify-start lg:gap-0',
                  )}
                >
                  <h2 className="title text-lg">
                    {byYear && (
                      <span
                        aria-hidden="true"
                        className="absolute -left-px top-3.5 h-3.5 w-4 bg-zhu [clip-path:polygon(0_0,100%_0,75%_50%,100%_100%,0_100%)]"
                      />
                    )}
                    {typeof group === 'number' ? (
                      <span className="font-num text-3xl leading-tight tabular-nums text-navy lg:text-4xl">
                        {group}
                      </span>
                    ) : (
                      (group ?? '年份未注明')
                    )}
                    <span className="ml-2 text-sm font-normal text-muted">{rows.length} 条</span>
                  </h2>
                  {!year && typeof group === 'number' && (
                    <Link
                      href={archivePath + '?year=' + group}
                      aria-label={
                        '查看 ' + group + (reviewable(group) ? ' 年训练与荣誉' : ' 年履历')
                      }
                      className="inline-flex min-h-11 items-center text-sm font-semibold text-navy hover:text-qing"
                    >
                      {reviewable(group) ? '训练与荣誉' : '只看这一年'}{' '}
                      <ChevronRight aria-hidden="true" className="size-4" />
                    </Link>
                  )}
                </div>
                <ul className="divide-y divide-line border-y border-line-strong bg-white">
                  {rows.map((item) => (
                    <Entry
                      key={item.key}
                      item={item}
                      max={resume.maxVisibility}
                      href={hrefFor(item)}
                      userId={me.id}
                    />
                  ))}
                </ul>
              </section>
            ))}
          </div>
          <ExportPanel
            key={JSON.stringify([
              year,
              resume.maxVisibility,
              visible.map((item) => [
                item.key,
                item.version,
                item.visibility,
                item.source.revision,
              ]),
            ])}
            resume={{ ...resume, items: visible }}
            userId={me.id}
            year={year}
            history={history.isSuccess ? history.data.items : undefined}
            onCreated={() => setPage(1)}
          />
        </>
      )}
      {history.isError ? (
        <p className="px-4 pt-4 text-sm text-muted">
          暂时无法读取导出记录。
          <button
            type="button"
            className="min-h-11 text-navy underline"
            onClick={() => void history.refetch()}
          >
            重试
          </button>
        </p>
      ) : history.isPending ? (
        <Skeleton rows={1} />
      ) : (
        <>
          <Exports userId={me.id} items={history.data.items} />
          {history.data.total > history.data.pageSize && (
            <nav
              aria-label="导出记录分页"
              className="mx-4 mt-2 flex items-center justify-between text-sm"
            >
              <button
                type="button"
                className="btn btn-ghost"
                disabled={page <= 1}
                onClick={() => setPage(page - 1)}
              >
                上一页
              </button>
              <span>
                {page} / {Math.ceil(history.data.total / history.data.pageSize)}
              </span>
              <button
                type="button"
                className="btn btn-ghost"
                disabled={page * history.data.pageSize >= history.data.total}
                onClick={() => setPage(page + 1)}
              >
                下一页
              </button>
            </nav>
          )}
        </>
      )}
    </>
  );
}

function bySection(items: ResumeItem[]) {
  const groups = new Map<string, ResumeItem[]>();
  for (const item of [...items].sort((a, b) => b.year - a.year)) {
    const title = sectionOfKind(item.kind);
    const rows = groups.get(title);
    if (rows) rows.push(item);
    else groups.set(title, [item]);
  }
  const order = [...RESUME_SECTIONS.map((s) => s.title), '其他'].filter((t) => groups.has(t));
  return order.map((title) => [title, groups.get(title)!] as const);
}

function Entry({
  item,
  max,
  href,
  userId,
}: {
  item: ResumeItem;
  max: Visibility;
  href: string | null;
  userId: string;
}) {
  const queryClient = useQueryClient();
  const change = useMutation({
    mutationFn: (visibility: Visibility) =>
      call(() =>
        api.PATCH('/api/v1/me/resume/items/{key}', {
          params: { path: { key: item.key }, header: { 'Idempotency-Key': idempotencyKey() } },
          body: { visibility, version: item.version },
        }),
      ),
    onSuccess: async () => {
      if (item.kind === 'PARTICIPATION_CARD')
        void queryClient.invalidateQueries({ queryKey: ['my-participation-cards', userId] });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['resume', userId] }),
        queryClient.invalidateQueries({ queryKey: ['resume-exports', userId] }),
      ]);
    },
  });
  const title =
    item.kind === 'VERIFICATION' && Object.hasOwn(VERIFICATION_TYPE, item.title)
      ? VERIFICATION_TYPE[item.title as keyof typeof VERIFICATION_TYPE]
      : item.title;
  const role =
    item.role && Object.hasOwn(CREDIT_ROLE, item.role)
      ? CREDIT_ROLE[item.role as keyof typeof CREDIT_ROLE]
      : item.role;
  const start = resumeYear(item.year),
    end = resumeYear(item.toYear);
  return (
    <li className="px-3 pb-1 pt-3 transition-colors focus-within:bg-teng-soft/20 sm:px-4 sm:pt-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 [overflow-wrap:anywhere]">
          <p className="text-xs text-muted">
            <span className="font-semibold text-field">{entryLabel(item.kind)}</span>
            {start && ' · ' + start + (end && end > start ? '–' + end : '')}
            {role && ' · ' + role}
          </p>
          <p className="mt-1 font-semibold leading-snug">{title}</p>
        </div>
        <select
          value={item.visibility}
          disabled={change.isPending}
          aria-label={`“${title}”谁能看`}
          onChange={(event) => change.mutate(event.target.value as Visibility)}
          className="h-11 shrink-0 cursor-pointer rounded-btn border border-line bg-paper px-1 text-[0.8125rem] transition-colors hover:border-navy sm:px-2 sm:text-sm"
        >
          {VISIBILITIES.filter((v) => allowed(v, max) || v === item.visibility).map((v) => (
            <option key={v} value={v}>
              {VISIBILITY[v]}
            </option>
          ))}
        </select>
      </div>
      <p className="text-xs text-muted [overflow-wrap:anywhere]">
        {href ? (
          <a
            href={href}
            className="inline-flex min-h-11 items-center gap-1 text-navy underline underline-offset-2 hover:text-qing"
          >
            来源 · {item.source.label}
            <ArrowUpRight className="size-3 shrink-0" aria-hidden="true" />
          </a>
        ) : (
          <span className="block py-2">来源 · {item.source.label}</span>
        )}
      </p>
      {change.isError && (
        <p className="mt-1 text-xs text-zhu">
          {change.error instanceof ApiError && change.error.code === 'POLICY_DENIED'
            ? '公开要先有公开的人物页：先认领自己的人物页并设为公开。'
            : errorText(change.error)}
        </p>
      )}
    </li>
  );
}

type Format = 'PDF' | 'POSTER';

/** PDF 最多 100 条，海报最多 10 条。切换格式或选项时需要重新选择公开核验。 */
function ExportPanel({
  resume,
  userId,
  year,
  history,
  onCreated,
}: {
  resume: Resume;
  userId: string;
  year: number | null;
  history?: ResumeExport[];
  onCreated: () => void;
}) {
  const queryClient = useQueryClient();
  const [format, setFormat] = useState<Format>('PDF');
  const [picked, setPicked] = useState<string[]>(() => resume.items.map((i) => i.key));
  const [open, setOpen] = useState(false);
  const selected = new Set(picked);
  const chosen = resume.items.filter((i) => selected.has(i.key));
  const canPublic =
    resume.maxVisibility === 'PUBLIC' &&
    chosen.length > 0 &&
    chosen.every((i) => i.visibility === 'PUBLIC');
  const [publicVerify, setPublicVerify] = useState(false);
  const create = useMutation({
    mutationFn: () =>
      call(() =>
        api.POST('/api/v1/me/resume/exports', {
          params: { header: { 'Idempotency-Key': idempotencyKey() } },
          body: {
            itemKeys: picked,
            format,
            visibility: publicVerify && canPublic ? 'PUBLIC' : 'PRIVATE',
            lang: 'zh-CN',
          },
        }),
      ),
    onSuccess: async () => {
      onCreated();
      await queryClient.invalidateQueries({ queryKey: ['resume-exports', userId] });
    },
  });
  const limit = format === 'POSTER' ? 10 : 100;
  const generated =
    create.data && history?.find((item) => item.id === create.data?.id && item.valid);
  const updateSelection = (keys: string[]) => {
    setPicked(keys);
    setPublicVerify(false);
    create.reset();
  };

  return (
    <section className="mt-6 px-4">
      <div className="card px-4 py-4">
        <h2 className="title text-[1.0625rem]">导出{year ? year + ' 年' : ''}履历卡</h2>
        <p className="mt-1 text-sm text-muted">
          带核验二维码：别人扫码能看到这些记录当前是否仍然有效。
        </p>
        <div className="mt-3 flex gap-2">
          {(
            [
              ['PDF', 'PDF'],
              ['POSTER', '海报（最多 10 条）'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-pressed={format === key}
              disabled={create.isPending}
              onClick={() => {
                if (key === format) return;
                setFormat(key);
                updateSelection(key === 'POSTER' ? picked.slice(0, 10) : picked);
              }}
              className={clsx(
                'min-h-11 rounded-[3px] px-3 text-sm font-semibold',
                format === key
                  ? 'bg-navy text-white'
                  : 'bg-card text-muted shadow-[0_0_0_1px_var(--color-line)]',
              )}
            >
              {label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="mt-1 min-h-11 text-sm font-semibold text-navy underline underline-offset-4"
        >
          选条目（已选 {picked.length} 条）
        </button>
        {open && (
          <ul className="mt-2 space-y-1">
            {resume.items.map((item) => (
              <li key={item.key}>
                <label className="flex min-h-11 items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    disabled={create.isPending}
                    checked={selected.has(item.key)}
                    onChange={(event) =>
                      updateSelection(
                        event.target.checked
                          ? [...picked, item.key]
                          : picked.filter((k) => k !== item.key),
                      )
                    }
                    className="size-4"
                  />
                  <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                    {entryLabel(item.kind)} · {item.title}
                  </span>
                  <span className="shrink-0 text-xs text-faint">{VISIBILITY[item.visibility]}</span>
                </label>
              </li>
            ))}
          </ul>
        )}
        <fieldset
          disabled={create.isPending}
          className="mt-3 space-y-1.5 text-sm"
          onChange={() => create.reset()}
        >
          <legend className="sr-only">核验页显示什么</legend>
          <label className="flex items-start gap-2">
            <input
              type="radio"
              name="verify"
              checked={!publicVerify || !canPublic}
              onChange={() => setPublicVerify(false)}
              className="mt-1"
            />
            <span>核验页只证明这些记录当前有效，不显示你的个人信息</span>
          </label>
          <label className={clsx('flex items-start gap-2', !canPublic && 'text-faint')}>
            <input
              type="radio"
              name="verify"
              disabled={!canPublic}
              checked={publicVerify && canPublic}
              onChange={() => setPublicVerify(true)}
              className="mt-1"
            />
            <span>
              核验页链到我的公开人物页
              {!canPublic && '（所选条目都设为“公开”、人物页公开后才能选）'}
            </span>
          </label>
        </fieldset>
        {picked.length > limit && (
          <p className="mt-2 text-sm text-zhu">最多可选 {limit} 条，请少选几条。</p>
        )}
        {create.isError && <p className="mt-2 text-sm text-zhu">{errorText(create.error)}</p>}
        <button
          type="button"
          disabled={!picked.length || picked.length > limit || create.isPending}
          onClick={() => create.mutate()}
          className="btn btn-flag mt-3 disabled:opacity-50"
        >
          {create.isPending ? '生成中…' : '生成'}
        </button>
        {generated && <ExportResult key={generated.id} item={generated} />}
      </div>
    </section>
  );
}

function ExportResult({ item }: { item: { downloadPath: string; verifyUrl: string } }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="mt-3 rounded-[4px] bg-surface px-3 py-3 text-sm">
      <p className="flex items-center gap-1.5 font-semibold text-lv-deep">
        <ShieldCheck aria-hidden="true" className="size-4" />
        已生成
      </p>
      <p className="mt-1 break-all text-xs text-muted">核验链接：{item.verifyUrl}</p>
      <div className="mt-2 flex flex-wrap gap-3">
        <a
          href={item.downloadPath}
          className="inline-flex min-h-11 items-center gap-1 font-semibold text-navy"
        >
          <Download aria-hidden="true" className="size-4" />
          下载
        </a>
        <button
          type="button"
          onClick={() => {
            void navigator.clipboard?.writeText(item.verifyUrl).then(() => setCopied(true));
          }}
          className="inline-flex min-h-11 items-center gap-1 font-semibold text-navy"
        >
          <Copy aria-hidden="true" className="size-4" />
          {copied ? '已复制' : '复制核验链接'}
        </button>
      </div>
    </div>
  );
}

/** 导出记录：随时可以收回，收回后核验页显示失效 */
function Exports({ userId, items }: { userId: string; items: ResumeExport[] }) {
  const confirm = useConfirm();
  const queryClient = useQueryClient();
  const revoke = useMutation({
    mutationFn: (id: string) =>
      call(() =>
        api.POST('/api/v1/me/resume/exports/{id}/revoke', {
          params: { path: { id }, header: { 'Idempotency-Key': idempotencyKey() } },
        }),
      ),
    onSuccess: async () => queryClient.invalidateQueries({ queryKey: ['resume-exports', userId] }),
  });
  if (!items.length) return null;
  return (
    <section className="mt-6 px-4">
      <h2 className="title text-[1.0625rem]">导出记录</h2>
      <ul className="card-flat mt-2 divide-y divide-line">
        {items.map((x) => (
          <li key={x.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
            <span className="min-w-0">
              <span className="font-semibold">{x.format === 'PDF' ? 'PDF' : '海报'}</span>
              <span className="ml-2 text-xs text-muted">
                {DAY.format(new Date(x.createdAt))} · {x.valid ? '核验有效' : '核验失效'}
              </span>
            </span>
            {x.valid && (
              <span className="flex shrink-0 gap-3">
                <a
                  href={x.downloadPath}
                  className="inline-flex min-h-11 items-center font-semibold text-navy"
                >
                  下载
                </a>
                <button
                  type="button"
                  disabled={revoke.isPending}
                  onClick={async () => {
                    if (
                      (await confirm({
                        title: '收回这张履历卡？',
                        body: '收回后，扫这张履历卡的核验码会显示“已失效”。',
                        confirmText: '收回',
                        tone: 'danger',
                      })) &&
                      queryClient.getQueryData<Me>(['me'])?.id === userId
                    )
                      revoke.mutate(x.id);
                  }}
                  className="text-muted"
                >
                  收回
                </button>
              </span>
            )}
          </li>
        ))}
      </ul>
      {revoke.isError && <p className="mt-2 text-sm text-zhu">{errorText(revoke.error)}</p>}
    </section>
  );
}
