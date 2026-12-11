'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@xmarching/api-types';
import { BookOpen, Bot, Send, UserCheck } from 'lucide-react';
import { useState } from 'react';
import { AppBar } from '@/components/AppBar';
import { LoginCard, Skeleton } from '@/components/States';
import { api, call, errorText, idempotencyKey } from '@/lib/client';
import { companionLessonOptions, defaultCompanionLessonId } from '@/lib/companion-options';
import { useMyLearning } from '@/lib/learn';
import { siteHref, useMe } from '@/lib/session';

interface Citation {
  title?: string;
  label?: string;
  author?: string;
  href?: string;
  url?: string;
  sourceType?: string;
  slug?: string;
}

interface Turn {
  role: 'user' | 'assistant';
  text: string;
  citations?: Citation[];
  handoffSuggested?: boolean;
}

const QUICK_PROMPTS = [
  { label: '问题诊断', text: '预备拍抢拍先检查什么' },
  { label: '练习计划', text: '每天怎样安排预备拍练习' },
  { label: '陪练引导', text: '带我慢速练预备拍' },
  { label: '本周回顾', text: '回顾本周预备拍练习' },
];

/** 服务端 AI 没有接通（503 UPSTREAM_UNAVAILABLE，正式环境默认关闭 AI 时即如此） */
class CompanionOfflineError extends Error {}

const isOffline = (err: unknown) =>
  err instanceof CompanionOfflineError ||
  (err instanceof ApiError && (err.status === 503 || err.code === 'UPSTREAM_UNAVAILABLE'));

/**
 * AI 伴学与带引用问答（WP2.10 / WP5.2 / FR-56）：
 * - 关联具体课时：POST /api/v1/companion/messages（SSE 流式：START/DELTA/CITATIONS/HANDOFF/DONE），
 *   可以“请老师答疑”（POST /api/v1/companion/handoff，B12 统一叫法）；
 * - 不关联课时（通用问答）：POST /api/v1/knowledge/ask（普通 JSON），不能请老师答疑。
 * 明确标注 AI 身份与引用来源。
 */
export function CompanionView({ initialLessonId }: { initialLessonId?: string }) {
  const { me, loading } = useMe();
  const queryClient = useQueryClient();
  const learning = useMyLearning(me);
  const lessonOptions = companionLessonOptions(learning.data, initialLessonId);
  // null = 还没选：在学课程加载完之前先按默认项显示，第一次发问或手动切换后固定下来
  const [chosenLessonId, setChosenLessonId] = useState<string | null>(initialLessonId || null);
  const lessonId = chosenLessonId ?? defaultCompanionLessonId(lessonOptions, initialLessonId);
  const [offline, setOffline] = useState(false);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [streamErr, setStreamErr] = useState('');
  const [handoffReason, setHandoffReason] = useState('希望能请带队老师针对我的练习节奏再点拨一下');

  const usage = useQuery({
    queryKey: ['companion-usage'],
    queryFn: () => call(() => api.GET('/api/v1/companion/usage')),
    enabled: Boolean(me),
    retry: false,
  });

  const handoff = useMutation({
    mutationFn: () => {
      if (!sessionId) throw new Error('请先向伴学发起一次提问');
      return call(() =>
        api.POST('/api/v1/companion/handoff', {
          params: { header: { 'Idempotency-Key': idempotencyKey() } },
          body: { sessionId, reason: handoffReason.trim() || '请求老师答疑' },
        }),
      );
    },
  });

  /** 切换关联课时（含通用问答）：重置会话，避免把课时会话与通用会话的 sessionId 混发 */
  const switchLesson = (next: string) => {
    if (next === lessonId) return;
    setChosenLessonId(next);
    setSessionId(null);
    setTurns([]);
    setStreamErr('');
    handoff.reset();
  };

  /** 通用问答：普通 JSON 接口，一次返回回答与引用 */
  const askGeneral = async (message: string) => {
    const turn = await call(() =>
      api.POST('/api/v1/knowledge/ask', {
        params: { header: { 'Idempotency-Key': idempotencyKey() } },
        body: { message, ...(sessionId ? { sessionId } : {}) },
      }),
    );
    setSessionId(turn.sessionId);
    setTurns((prev) => {
      const copy = [...prev];
      const last = copy[copy.length - 1];
      if (last && last.role === 'assistant') {
        copy[copy.length - 1] = {
          ...last,
          text: turn.answer,
          citations: turn.citations.map((c) => ({
            title: c.title,
            author: c.authorName,
            href: c.href,
          })),
        };
      }
      return copy;
    });
    void queryClient.invalidateQueries({ queryKey: ['companion-usage'] });
  };

  const sendMessage = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || streaming || offline) return;
    if (chosenLessonId === null) setChosenLessonId(lessonId);
    setStreamErr('');
    setInput('');
    setStreaming(true);
    setTurns((prev) => [...prev, { role: 'user', text: trimmed }, { role: 'assistant', text: '' }]);

    try {
      if (!lessonId) {
        await askGeneral(trimmed);
        return;
      }
      const res = await fetch('/api/v1/companion/messages', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'text/event-stream',
          'Accept-Language': 'zh-CN',
          'X-Requested-With': 'xmarching-web',
          'Idempotency-Key': idempotencyKey(),
        },
        body: JSON.stringify({
          lessonId,
          message: trimmed,
          ...(sessionId ? { sessionId } : {}),
        }),
      });
      if (!res.ok || !res.body) {
        if (res.status === 503) throw new CompanionOfflineError();
        const errBody = await res.text().catch(() => '');
        throw new Error(errBody || `请求失败（HTTP ${res.status}）`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let currentEvent = 'message';

      const handleEvent = (ev: string, rawData: string) => {
        let parsed: Record<string, unknown>;
        try {
          parsed = JSON.parse(rawData) as Record<string, unknown>;
        } catch {
          parsed = { text: rawData };
        }
        const kind = (typeof parsed.type === 'string' ? parsed.type : ev).toUpperCase();
        if (typeof parsed.sessionId === 'string') setSessionId(parsed.sessionId);

        if (kind === 'DELTA') {
          const delta =
            typeof parsed.text === 'string'
              ? parsed.text
              : typeof parsed.delta === 'string'
                ? parsed.delta
                : '';
          if (delta) {
            setTurns((prev) => {
              const copy = [...prev];
              const last = copy[copy.length - 1];
              if (last && last.role === 'assistant') {
                copy[copy.length - 1] = { ...last, text: last.text + delta };
              }
              return copy;
            });
          }
        } else if (kind === 'CITATIONS') {
          const list = Array.isArray(parsed.citations)
            ? (parsed.citations as Citation[])
            : Array.isArray(parsed.items)
              ? (parsed.items as Citation[])
              : [];
          setTurns((prev) => {
            const copy = [...prev];
            const last = copy[copy.length - 1];
            if (last && last.role === 'assistant') {
              copy[copy.length - 1] = { ...last, citations: list };
            }
            return copy;
          });
        } else if (kind === 'HANDOFF') {
          setTurns((prev) => {
            const copy = [...prev];
            const last = copy[copy.length - 1];
            if (last && last.role === 'assistant') {
              copy[copy.length - 1] = { ...last, handoffSuggested: true };
            }
            return copy;
          });
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() ?? '';
        for (const line of lines) {
          if (line.startsWith('event:')) {
            currentEvent = line.slice(6).trim();
          } else if (line.startsWith('data:')) {
            const payload = line.slice(5).trim();
            if (payload) handleEvent(currentEvent, payload);
          } else if (line.trim() === '') {
            currentEvent = 'message';
          }
        }
      }
    } catch (err) {
      if (isOffline(err)) {
        setOffline(true);
        // 去掉还没有内容的回答气泡，改由输入框上方的提示说明
        setTurns((prev) => {
          const last = prev[prev.length - 1];
          return last && last.role === 'assistant' && !last.text ? prev.slice(0, -1) : prev;
        });
      } else if (err instanceof ApiError) {
        setStreamErr(errorText(err));
      } else {
        setStreamErr(err instanceof Error ? err.message : '伴学服务暂不可用，请稍后重试。');
      }
    } finally {
      setStreaming(false);
    }
  };

  if (loading) return <Skeleton rows={3} />;
  if (!me) {
    return (
      <main>
        <AppBar title="AI 伴学" back="/" />
        <LoginCard body="登录后可以问 AI 伴学。它根据课程要点和知识卡回答，并标出出处。" />
      </main>
    );
  }

  return (
    <main className="pb-10">
      <AppBar title="AI 伴学" back="/" />
      <div className="space-y-4 px-4 pt-4">
        <div className="card-flat flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs">
          <div className="flex items-start gap-2">
            <Bot aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-navy" />
            <p className="leading-relaxed text-muted">
              <b className="text-navy">AI 伴学助手（自动生成）</b>
              ：只根据你能看的课程要点和公开的知识卡回答，会标出出处；资料不够时会直说。想让老师指点，可以请老师答疑。
            </p>
          </div>
          {usage.data && (
            <span className="shrink-0 font-num text-muted">
              今日已用 {usage.data.used} / {usage.data.dailyLimit}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <label className="flex min-w-0 items-center gap-2 font-semibold text-navy">
            <span>关联课时：</span>
            <select
              value={lessonId}
              disabled={streaming}
              onChange={(e) => switchLesson(e.target.value)}
              className="h-9 min-w-0 max-w-[15rem] rounded-[3px] border border-line bg-white px-2.5 font-normal text-ink"
            >
              {lessonOptions.map((option) => (
                <option key={option.value || 'general'} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="flex flex-wrap gap-2">
          {QUICK_PROMPTS.map((qp) => (
            <button
              key={qp.label}
              type="button"
              disabled={streaming || offline}
              onClick={() => void sendMessage(qp.text)}
              className="rounded-full border border-line bg-white px-3 py-1.5 text-xs font-semibold text-navy hover:border-navy disabled:opacity-50"
            >
              {qp.label}：{qp.text}
            </button>
          ))}
        </div>

        <div className="card min-h-[16rem] space-y-4 p-4 text-sm">
          {turns.length === 0 ? (
            <p className="py-8 text-center text-muted">
              点上面的快捷问题，或者直接输入你在练习中遇到的困惑。
            </p>
          ) : (
            turns.map((turn, idx) => (
              <div
                key={idx}
                className={turn.role === 'user' ? 'ml-auto max-w-[85%] text-right' : 'max-w-[92%]'}
              >
                <span className="text-[11px] font-semibold text-faint">
                  {turn.role === 'user' ? '我' : 'AI 伴学'}
                </span>
                <div
                  className={
                    turn.role === 'user'
                      ? 'mt-1 inline-block rounded-[4px] bg-navy px-3.5 py-2 text-left text-white'
                      : 'mt-1 rounded-[4px] border border-line bg-surface/60 px-3.5 py-2.5 text-ink'
                  }
                >
                  <p className="whitespace-pre-line leading-relaxed">
                    {turn.text || (streaming ? '思考中…' : '')}
                  </p>
                  {turn.citations && turn.citations.length > 0 && (
                    <div className="mt-2.5 border-t border-line pt-2 text-xs">
                      <p className="flex items-center gap-1 font-semibold text-navy">
                        <BookOpen aria-hidden="true" className="size-3.5" />
                        引用来源
                      </p>
                      <ul className="mt-1 space-y-1">
                        {turn.citations.map((c, ci) => {
                          const title = c.title || c.label || `参考资料 ${ci + 1}`;
                          const href =
                            c.href ||
                            c.url ||
                            (c.slug ? siteHref(`/community/cards/${c.slug}`) : null);
                          return (
                            <li key={ci}>
                              {href ? (
                                <a href={href} className="text-navy underline underline-offset-2">
                                  {title}
                                </a>
                              ) : (
                                <span className="text-muted">{title}</span>
                              )}
                              {c.author && <span className="ml-1 text-faint">· {c.author}</span>}
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  )}
                </div>
              </div>
            ))
          )}
        </div>

        {offline && (
          <p className="card-flat px-4 py-3 text-xs leading-relaxed text-muted">
            AI 伴学暂时没有接通，可以先在课时页向老师提问。
          </p>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendMessage(input);
          }}
          className="flex gap-2"
        >
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            maxLength={500}
            placeholder="例如：预备拍抢拍先检查什么？"
            className="h-11 flex-1 rounded-[3px] border border-line bg-white px-3 text-sm"
          />
          <button
            type="submit"
            disabled={!input.trim() || streaming || offline}
            className="btn btn-flag btn-sm h-11 px-4 disabled:opacity-50"
          >
            <Send aria-hidden="true" className="size-4" />
            发送
          </button>
        </form>
        {streamErr && <p className="text-xs text-zhu">{streamErr}</p>}

        {sessionId && !lessonId && (
          <p className="text-xs text-faint">选好具体的课时，才能请这门课的老师答疑。</p>
        )}
        {sessionId && lessonId && (
          <section className="card-flat space-y-2.5 p-4 text-sm">
            <p className="flex items-center gap-1.5 font-semibold text-navy">
              <UserCheck aria-hidden="true" className="size-4" />
              想请老师看看？
            </p>
            <div className="flex flex-wrap gap-2">
              <input
                value={handoffReason}
                aria-label="想请老师看什么"
                onChange={(e) => setHandoffReason(e.target.value)}
                maxLength={200}
                className="h-9 min-w-[14rem] flex-1 rounded-[3px] border border-line bg-white px-3 text-xs"
              />
              <button
                type="button"
                disabled={handoff.isPending || handoff.isSuccess}
                onClick={() => handoff.mutate()}
                className="btn btn-navy btn-sm h-9 disabled:opacity-50"
              >
                {handoff.isSuccess
                  ? '已发给老师'
                  : handoff.isPending
                    ? '正在发给老师…'
                    : '请老师答疑'}
              </button>
            </div>
            {handoff.isError && <p className="text-xs text-zhu">{errorText(handoff.error)}</p>}
            {handoff.isSuccess && (
              <p className="text-xs text-lv-deep">
                已经把这段对话发给老师。老师回复后会通知你，也可以在“我的 → 请老师答疑”里看。
              </p>
            )}
          </section>
        )}
      </div>
    </main>
  );
}
