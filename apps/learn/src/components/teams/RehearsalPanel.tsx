'use client';

import { useState, useEffect, type Dispatch, type SetStateAction } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Section, ErrorState } from '@/components/States';
import { api, call, idempotencyKey, disabledFeature } from '@/lib/client';
import { sectionLabel } from '@/lib/learn';
import {
  intents,
  positions,
  actual,
  timeText,
  beijingInput,
  counts,
  rehearsalSummary,
  rehearsalRoster,
  type RehearsalFilter,
  type Rehearsal,
  type RehearsalBoard,
  type Seat,
} from '@/lib/rehearsal';

const action =
  'min-h-11 rounded-[4px] bg-navy px-3 py-2 text-sm font-semibold text-white disabled:opacity-50';
const alt = 'min-h-11 rounded-[4px] border border-line px-3 py-2 text-sm font-semibold text-navy';
const field =
  'mt-1 min-h-11 w-full min-w-0 rounded-[4px] border border-line bg-card px-2 text-base text-navy';
type Base = { teamId: string; refresh: () => Promise<void> };
function MutationError({ error, refresh }: { error: Error | null; refresh: Base['refresh'] }) {
  return error ? (
    <div role="alert" className="mt-2 text-sm text-zhu">
      {error.message}{' '}
      <button type="button" className={alt} onClick={() => void refresh()}>
        刷新场次
      </button>
    </div>
  ) : null;
}
function Reply({ teamId, session, seat, refresh }: Base & { session: Rehearsal; seat: Seat }) {
  const [intent, setIntent] = useState<keyof typeof intents | null>(
    seat.intent as keyof typeof intents | null,
  );
  const [confirmation, setConfirmation] = useState<keyof typeof positions | null>(
    seat.confirmation as keyof typeof positions | null,
  );
  const save = useMutation({
    mutationFn: () =>
      call(() =>
        api.POST('/api/v1/teams/{id}/rehearsals/{session}/reply', {
          params: {
            path: { id: teamId, session: session.id },
            header: { 'Idempotency-Key': idempotencyKey() },
          },
          body: {
            version: session.version,
            seatVersion: seat.version,
            confirmation: confirmation!,
            intent: intent!,
          },
        }),
      ),
    onSuccess: refresh,
  });
  const done =
    !!intent && !!confirmation && seat.intent === intent && seat.confirmation === confirmation;
  return (
    <div className="mt-2 space-y-2 text-sm">
      {seat.previous && <p className="text-muted">原位置 · {seat.previous}</p>}
      <p className="rounded-[4px] bg-surface p-3 font-semibold">我的位置 · {seat.position}</p>
      <fieldset disabled={save.isPending}>
        <legend className="mb-1">位置看明白了吗？</legend>
        <div className="flex flex-wrap gap-2">
          {(Object.keys(positions) as (keyof typeof positions)[]).map((k) => (
            <button
              key={k}
              aria-pressed={confirmation === k}
              className={confirmation === k ? action : alt}
              onClick={() => setConfirmation(k)}
            >
              {positions[k]}
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset disabled={save.isPending}>
        <legend className="mb-1">预计能到场吗？</legend>
        <div className="flex flex-wrap gap-2">
          {(Object.keys(intents) as (keyof typeof intents)[]).map((k) => (
            <button
              key={k}
              aria-pressed={intent === k}
              className={intent === k ? action : alt}
              onClick={() => setIntent(k)}
            >
              {intents[k]}
            </button>
          ))}
        </div>
      </fieldset>
      <p className="text-xs text-muted">预计出席和实际点名分别记录。需要请假时请另行申请。</p>
      <button
        className={action + ' w-full'}
        disabled={!intent || !confirmation || done || save.isPending}
        onClick={() => save.mutate()}
      >
        {done ? '已回复，改动选项可更新' : save.isPending ? '正在发送…' : '发送两项回复'}
      </button>
      <MutationError error={save.error} refresh={refresh} />
    </div>
  );
}

function RollCall({ teamId, seat, session, refresh }: Base & { seat: Seat; session: Rehearsal }) {
  const mark = useMutation({
    mutationFn: (attendance: keyof typeof actual) =>
      call(() =>
        api.POST('/api/v1/manage/teams/{id}/rehearsals/{session}/roll-call', {
          params: {
            path: { id: teamId, session: session.id },
            header: { 'Idempotency-Key': idempotencyKey() },
          },
          body: {
            version: session.version,
            seatVersion: seat.version,
            memberId: seat.memberId,
            attendance,
          },
        }),
      ),
    onSuccess: refresh,
  });
  return (
    <>
      <div className="mt-2 flex flex-wrap gap-2">
        {(Object.keys(actual) as (keyof typeof actual)[]).map((k) => (
          <button
            key={k}
            className={(seat.attendance ?? 'UNMARKED') === k ? action : alt}
            aria-pressed={(seat.attendance ?? 'UNMARKED') === k}
            disabled={mark.isPending || (seat.attendance ?? 'UNMARKED') === k}
            onClick={() => mark.mutate(k)}
          >
            {actual[k]}
          </button>
        ))}
      </div>
      <MutationError error={mark.error} refresh={refresh} />
    </>
  );
}
function PlanForm({
  teamId,
  session,
  members,
  refresh,
  close,
}: Base & { session?: Rehearsal; members: RehearsalBoard['members']; close: () => void }) {
  const [title, setTitle] = useState(session?.title ?? ''),
    [time, setTime] = useState(session ? beijingInput(session.startsAt) : ''),
    [venue, setVenue] = useState(session?.venue ?? ''),
    [edition, setEdition] = useState(session?.edition ?? '第 1 版');
  const [selected, setSelected] = useState(
    () =>
      new Map(
        session?.seats.map((s) => [s.memberId, s.position]) ??
          members.map((m) => [m.memberId, '原位'] as const),
      ),
  );
  const [confirmed, setConfirmed] = useState(false);
  const [cancel, setCancel] = useState(false);
  const changed = session?.seats.filter((s) => selected.get(s.memberId) !== s.position).length ?? 0;
  const upcoming =
    session && (time !== beijingInput(session.startsAt) || venue.trim() !== session.venue);
  const countNew = [...selected.keys()].filter(
    (id) => !session?.seats.some((s) => s.memberId === id),
  ).length;
  const save = useMutation({
    mutationFn: () =>
      call(() =>
        api.POST('/api/v1/manage/teams/{id}/rehearsals', {
          params: { path: { id: teamId }, header: { 'Idempotency-Key': idempotencyKey() } },
          body: {
            id: session?.id,
            version: session?.version,
            showId: session?.showId ?? undefined,
            title,
            edition,
            venue,
            cancelled: cancel,
            startsAt: new Date(time + ':00+08:00').toISOString(),
            seats: Array.from(selected, ([memberId, position]) => ({ memberId, position })),
          },
        }),
      ),
    onSuccess: async () => {
      await refresh();
      close();
    },
  });
  function setSeat(id: string, text?: string) {
    setConfirmed(false);
    setSelected((prev) => {
      const next = new Map(prev);
      if (text === undefined) next.delete(id);
      else next.set(id, text);
      return next;
    });
  }
  const valid =
    title.trim() &&
    venue.trim() &&
    edition.trim() &&
    time &&
    selected.size > 0 &&
    selected.size <= 500 &&
    [...selected.values()].every((v) => v.trim());
  return (
    <form
      className="mt-3 space-y-3 rounded-[4px] border border-line p-3 text-sm"
      onSubmit={(e) => {
        e.preventDefault();
        if (confirmed && valid && !save.isPending) save.mutate();
      }}
    >
      <h3 className="font-semibold">{session ? '调整本场排练' : '安排一次排练'}</h3>
      <fieldset
        className="min-w-0 space-y-3"
        disabled={save.isPending || cancel}
        onChange={() => setConfirmed(false)}
      >
        <label className="block">
          节目或练习内容
          <input
            className={field}
            value={title}
            required
            maxLength={120}
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>
        <label className="block">
          集合时间（北京时间）
          <input
            className={field}
            type="datetime-local"
            value={time}
            required
            onChange={(e) => setTime(e.target.value)}
          />
        </label>
        <label className="block">
          地点
          <input
            className={field}
            value={venue}
            required
            maxLength={120}
            onChange={(e) => setVenue(e.target.value)}
          />
        </label>
        <label className="block">
          本场采用的排练版
          <input
            className={field}
            required
            value={edition}
            maxLength={64}
            onChange={(e) => setEdition(e.target.value)}
          />
        </label>
        <p>参加队员 · {selected.size} 人，最多 500 人</p>
        <div className="max-h-72 overflow-auto">
          {members.map((m) => (
            <div key={m.memberId} className="border-t border-line py-2">
              <label className="flex min-h-10 items-center gap-2">
                <input
                  type="checkbox"
                  checked={selected.has(m.memberId)}
                  onChange={(e) =>
                    setSeat(
                      m.memberId,
                      e.target.checked
                        ? (session?.seats.find((s) => s.memberId === m.memberId)?.position ??
                            '原位')
                        : undefined,
                    )
                  }
                />
                {m.name} · {m.sectionCode ? sectionLabel(m.sectionCode) : '未分组'} ·{' '}
                {m.memberId.slice(-4)}
              </label>
              {selected.has(m.memberId) && (
                <input
                  className={field}
                  required
                  aria-label={m.name + '的位置及提示'}
                  maxLength={160}
                  value={selected.get(m.memberId)}
                  onChange={(e) => setSeat(m.memberId, e.target.value)}
                  placeholder="如 铜管 07 · 向右两步"
                />
              )}
            </div>
          ))}
        </div>
      </fieldset>
      {session && (
        <label className="flex min-h-10 items-center gap-2 text-zhu">
          <input
            type="checkbox"
            checked={cancel}
            disabled={save.isPending}
            onChange={(e) => {
              setCancel(e.target.checked);
              setConfirmed(false);
            }}
          />
          取消整场排练并通知队员
        </label>
      )}
      <p role="status" className="rounded-[4px] bg-surface p-2">
        {cancel
          ? '取消后本场无法再回复或点名。'
          : session
            ? '新加入 ' +
              countNew +
              ' 人，调整位置或移出 ' +
              changed +
              ' 人。' +
              (upcoming ? '时间或地点变动，请所有人重新回复出席。' : '出席意向保持不变。') +
              (session.title !== title.trim()
                ? '内容变动，所有人重新确认位置。'
                : '未调整的位置保留确认。')
            : '将通知选中的队员核对位置和回复出席。'}
      </p>
      <label className="flex min-h-10 items-center gap-2">
        <input
          type="checkbox"
          checked={confirmed}
          disabled={save.isPending}
          onChange={(e) => setConfirmed(e.target.checked)}
        />
        我已核对本次变更与通知范围
      </label>
      <div className="flex flex-wrap gap-2">
        <button className={action} type="submit" disabled={!confirmed || !valid || save.isPending}>
          {save.isPending ? '保存中…' : cancel ? '确认取消排练' : '保存并通知'}
        </button>
        <button className={alt} type="button" disabled={save.isPending} onClick={close}>
          返回
        </button>
      </div>
      <MutationError error={save.error} refresh={refresh} />
    </form>
  );
}
type RosterView = { filter: RehearsalFilter; section: string; open?: boolean };
const defaultView: RosterView = { filter: 'all', section: '' };
function Roster({
  session,
  started,
  view,
  setView,
  ...base
}: Base & {
  session: Rehearsal;
  started: boolean;
  view: RosterView;
  setView: Dispatch<SetStateAction<RosterView>>;
}) {
  const { filter, section } = view;
  const sections = [
    ...new Set(session.seats.flatMap((s) => (s.sectionCode ? [s.sectionCode] : []))),
  ];
  const currentSection = sections.includes(section) ? section : '';
  const scoped = rehearsalRoster(session.seats, 'all', currentSection);
  const c = counts(scoped);
  const options = [
    ['all', '全部', scoped.length],
    ['yes', '预计到场', c.yes],
    ['pending', '意向待定', c.pending],
    ['no', '不能到', c.no],
    ['position', '位置待核', c.position],
    ...(started
      ? [
          ['arrived', '实际到场', c.arrived],
          ['absent', '实际缺席', c.absent],
          ['unmarked', '未点名', c.unmarked],
        ]
      : []),
  ] as [RehearsalFilter, string, number][];
  const shown = rehearsalRoster(session.seats, filter, currentSection);
  const expanded = view.open ?? session.seats.length <= 8;
  return (
    <div className="mt-3 text-sm">
      <button
        type="button"
        className={alt + ' w-full'}
        aria-expanded={expanded}
        onClick={() => setView({ ...view, open: !expanded })}
      >
        {expanded ? '收起' : '展开'}名单 · {session.seats.length} 人
        {started && ' · 未点名 ' + counts(session.seats).unmarked}
      </button>
      {expanded && (
        <div className="mt-2">
          <label className="block font-semibold">
            按声部看本场名单
            <select
              className={field}
              value={currentSection}
              onChange={(event) => setView({ ...view, section: event.target.value })}
            >
              <option value="">全部声部 · {session.seats.length} 人</option>
              {sections.map((code) => (
                <option key={code} value={code}>
                  {sectionLabel(code)} · {rehearsalRoster(session.seats, 'all', code).length} 人
                </option>
              ))}
            </select>
          </label>
          <p>
            预计到场 {c.yes} 人 ·{' '}
            {started
              ? '实际到场 ' + c.arrived + ' 人，缺席 ' + c.absent + ' 人'
              : '点名将在开始后开放'}
          </p>
          <div className="my-2 flex flex-wrap gap-2">
            {options.map(([key, title, num]) => (
              <button
                key={key}
                aria-pressed={filter === key}
                className={filter === key ? action : alt}
                onClick={() => setView({ ...view, filter: key })}
              >
                {title} {num}
              </button>
            ))}
          </div>
          <ul className="max-h-96 overflow-auto">
            {shown.map((s) => (
              <li key={s.memberId} className="border-t border-line py-3">
                <p>
                  <b>{s.name}</b> · {s.sectionCode ? sectionLabel(s.sectionCode) : '未分组'} ·{' '}
                  {s.memberId.slice(-4)}
                </p>
                <p className="my-1 break-words">{s.position}</p>
                <p className="text-muted">
                  {intents[s.intent as keyof typeof intents] ?? '未回复'} ·{' '}
                  {positions[s.confirmation as keyof typeof positions] ?? '位置待确认'}
                </p>
                {started && <RollCall {...base} seat={s} session={session} />}
              </li>
            ))}
          </ul>
          {!shown.length && (
            <p role="status" className="text-muted">
              {filter === 'unmarked' ? '当前名单已全部点名' : '此项没有队员'}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
export function RehearsalPanel({
  teamId,
  manage = false,
  focus,
}: {
  teamId: string;
  manage?: boolean;
  focus?: string;
}) {
  const board = useRehearsalBoard({ teamId, manage, focus });
  return <RehearsalView board={board} />;
}

export function useRehearsalBoard({
  teamId,
  manage,
  focus,
  enabled = true,
  actorId,
}: {
  teamId: string;
  manage: boolean;
  focus?: string;
  enabled?: boolean;
  actorId?: string;
}) {
  const cache = useQueryClient();
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!enabled) return;
    const update = () => setNow(Date.now());
    const timer = window.setInterval(update, 15000);
    window.addEventListener('focus', update);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', update);
    };
  }, [enabled]);
  const [editing, setEditing] = useState<string | null>(null);
  const [chosen, choose] = useState(focus);
  const [view, setView] = useState(defaultView);
  const query = useQuery({
    queryKey: ['rehearsals', teamId, manage, focus, actorId],
    enabled,
    retry: false,
    queryFn: ({ signal }) =>
      manage
        ? call(() =>
            api.GET('/api/v1/manage/teams/{id}/rehearsals', {
              params: { path: { id: teamId } },
              signal,
            }),
          )
        : call(() =>
            api.GET('/api/v1/teams/{id}/rehearsals', {
              params: { path: { id: teamId }, query: { focus } },
              signal,
            }),
          ),
  });
  const refresh = () => {
    setNow(Date.now());
    return cache.invalidateQueries({ queryKey: ['rehearsals', teamId] });
  };
  const summary =
    manage && query.isSuccess ? rehearsalSummary(query.data.sessions, now) : undefined;
  const select = (id: string, unmarked = false) => {
    choose(id);
    setView(unmarked ? { filter: 'unmarked', section: '', open: true } : defaultView);
  };
  return {
    teamId,
    manage,
    focus,
    now,
    editing,
    setEditing,
    chosen,
    select,
    query,
    refresh,
    summary,
    view,
    setView,
  };
}

export function RehearsalView({ board }: { board: ReturnType<typeof useRehearsalBoard> }) {
  const {
    teamId,
    manage,
    focus,
    now,
    editing,
    setEditing,
    chosen,
    select,
    query,
    refresh,
    view,
    setView,
  } = board;
  if (disabledFeature(query.error)) return null;
  if (query.isError)
    return (
      <Section title="排练安排">
        <ErrorState error={query.error} retry={() => void refresh()} />
      </Section>
    );
  if (!query.data) return null;
  const { sessions, members } = query.data;
  const current =
    sessions.find((s) => s.id === chosen) ?? sessions.find((s) => !s.cancelled) ?? sessions[0];
  if (!current && !manage && !focus) return null;
  const started = current && Date.parse(current.startsAt) <= now;
  const base = { refresh, teamId };
  return (
    <Section
      title={manage ? '安排合排与点名' : '我的排练'}
      more={
        <button className="min-h-11 px-2 text-sm text-muted" onClick={() => void refresh()}>
          {query.isFetching ? '同步中…' : '刷新'}
        </button>
      }
    >
      {focus && !sessions.some((s) => s.id === focus) && (
        <p className="mb-2 text-sm text-muted">这份通知对应的场次已不在近期安排中。</p>
      )}
      {manage && !editing && (
        <button
          className={alt + ' mb-2'}
          disabled={!members.length}
          onClick={() => setEditing('new')}
        >
          {members.length ? '＋ 新建排练' : '先邀请队员加入乐团'}
        </button>
      )}
      {manage && editing ? (
        <PlanForm
          key={editing}
          {...base}
          members={members}
          session={sessions.find((s) => s.id === editing)}
          close={() => setEditing(null)}
        />
      ) : (
        current && (
          <>
            {sessions.length > 1 && (
              <select
                aria-label="选择排练场次"
                className={field + ' mb-2'}
                value={current.id}
                onChange={(e) => select(e.target.value)}
              >
                {sessions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.cancelled ? '已取消 · ' : ''}
                    {timeText(s.startsAt)} · {s.title}
                    {manage &&
                      !s.cancelled &&
                      Date.parse(s.startsAt) <= now &&
                      ' · 未点名 ' + counts(s.seats).unmarked}
                  </option>
                ))}
              </select>
            )}
            <article className="min-w-0 break-words rounded-[4px] bg-card p-4 shadow-[0_0_0_1px_var(--color-line)]">
              <h3 className="font-semibold">
                {current.title} · {current.edition}
              </h3>
              <p className="mt-1 text-sm text-muted">
                {timeText(current.startsAt)}（北京） · {current.venue}
              </p>
              {current.cancelled ? (
                <p className="mt-2 font-semibold text-zhu">本次排练已取消</p>
              ) : manage ? (
                <>
                  <Roster
                    key={current.id}
                    {...base}
                    session={current}
                    started={started}
                    view={view}
                    setView={setView}
                  />
                  {!started && current.seats.length > 0 && (
                    <button className={alt + ' mt-2 w-full'} onClick={() => setEditing(current.id)}>
                      调整排练、位置或取消场次
                    </button>
                  )}
                </>
              ) : (
                current.seats.map((seat) =>
                  started ? (
                    <p key={seat.memberId} className="mt-2 text-sm">
                      {seat.position} ·{' '}
                      {actual[seat.attendance as keyof typeof actual] ?? '尚未点名'}
                    </p>
                  ) : (
                    <Reply
                      key={current.id + ':' + current.version + ':' + seat.version}
                      {...base}
                      session={current}
                      seat={seat}
                    />
                  ),
                )
              )}
            </article>
          </>
        )
      )}
    </Section>
  );
}
