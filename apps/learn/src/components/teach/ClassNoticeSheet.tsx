'use client';

import { clsx } from 'clsx';
import { Check, Copy, Download, RefreshCw, Send, X } from 'lucide-react';
import Image from 'next/image';
import { type KeyboardEvent, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  type ClassNotice,
  classNotice,
  type ClassNoticeData,
  type ClassNoticeKind,
  learnLink,
  posterFileName,
  wrapText,
} from '@/lib/class-notice';

/**
 * “发到班级群”按钮（B15）：点开底部抽屉，给一段可复制的文字和一张带二维码的海报。
 * 链接在点开时用当前站点地址拼，不写死域名。
 */
export function ClassNoticeButton<K extends ClassNoticeKind>({
  kind,
  path,
  data,
  tone = 'ghost',
  className,
}: {
  kind: K;
  /** 学堂里的路径，如 /homework/ID、/live/ID */
  path: string;
  data: Omit<ClassNoticeData[K], 'url'>;
  tone?: 'ghost' | 'navy';
  className?: string;
}) {
  const [notice, setNotice] = useState<ClassNotice | null>(null);
  return (
    <>
      <button
        type="button"
        onClick={() =>
          setNotice(
            classNotice(kind, {
              ...data,
              url: learnLink(window.location.origin, path),
            } as ClassNoticeData[K]),
          )
        }
        className={clsx('btn btn-sm', tone === 'navy' ? 'btn-navy' : 'btn-ghost', className)}
      >
        <Send aria-hidden="true" className="size-4" />
        发到班级群
      </button>
      {notice && <ClassNoticeSheet notice={notice} onClose={() => setNotice(null)} />}
    </>
  );
}

type Poster =
  { status: 'pending' } | { status: 'ready'; url: string; height: number } | { status: 'error' };

const FOCUSABLE = 'button:not([disabled]), a[href], textarea, [tabindex]:not([tabindex="-1"])';

/** 手机上是贴底抽屉，≥640px 是居中对话框；打开时锁住页面滚动，关闭后焦点回到按钮 */
export function ClassNoticeSheet({
  notice,
  onClose,
}: {
  notice: ClassNotice;
  onClose: () => void;
}) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const [copied, setCopied] = useState<'idle' | 'ok' | 'manual'>('idle');
  const [poster, setPoster] = useState<Poster>({ status: 'pending' });
  const [attempt, setAttempt] = useState(0);
  const [saveHint, setSaveHint] = useState(false);
  // 微信内置浏览器不支持下载，只能长按图片保存
  const [wechat] = useState(() => /MicroMessenger/i.test(navigator.userAgent));

  useEffect(() => {
    const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    panelRef.current?.focus();
    return () => {
      document.body.style.overflow = overflow;
      trigger?.focus();
    };
  }, []);

  useEffect(() => {
    let alive = true;
    drawPoster(notice).then(
      (result) => alive && setPoster({ status: 'ready', ...result }),
      () => alive && setPoster({ status: 'error' }),
    );
    return () => {
      alive = false;
    };
  }, [notice, attempt]);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      onClose();
      return;
    }
    if (event.key !== 'Tab' || !panelRef.current) return;
    const items = [...panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement;
    if (event.shiftKey && (active === first || active === panelRef.current)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  };

  const fileName = posterFileName(notice);

  return createPortal(
    <div
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[60] flex items-end justify-center bg-black/45 transition-opacity duration-200 starting:opacity-0 motion-reduce:transition-none sm:items-center sm:p-4"
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onKeyDown={onKeyDown}
        className={clsx(
          'max-h-[92dvh] w-full overflow-y-auto border-t-2 border-navy bg-card px-5 pt-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-lift outline-none',
          'rounded-t-[var(--radius-card)] sm:max-w-lg sm:rounded-[var(--radius-card)] sm:pb-5',
          'transition duration-200 ease-out starting:translate-y-4 starting:opacity-0 motion-reduce:transition-none',
        )}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id={titleId} className="text-base font-bold leading-snug text-navy">
              发到班级群
            </h2>
            <p className="mt-1 text-sm leading-relaxed text-muted">
              复制这段文字，或者把海报存下来，发到班级群里。
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className="-m-1.5 grid size-9 shrink-0 place-items-center rounded-[3px] text-muted hover:bg-surface hover:text-ink"
          >
            <X aria-hidden="true" className="size-5" />
          </button>
        </div>

        <h3 className="mt-4 text-sm font-semibold text-ink">一段文字</h3>
        <textarea
          ref={textRef}
          readOnly
          value={notice.text}
          // 每行之外再留几行给手机上折行的标题和链接
          rows={Math.min(8, notice.text.split('\n').length + 3)}
          aria-label="发到班级群的文字"
          onFocus={(event) => event.currentTarget.select()}
          className="mt-1.5 block w-full resize-none rounded-[3px] bg-surface px-3 py-2.5 text-base leading-relaxed text-ink sm:text-sm"
        />
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <button
            type="button"
            onClick={() => void copyText(notice.text, textRef.current).then(setCopied)}
            className="btn btn-navy btn-sm"
          >
            {copied === 'ok' ? (
              <Check aria-hidden="true" className="size-4" />
            ) : (
              <Copy aria-hidden="true" className="size-4" />
            )}
            {copied === 'ok' ? '已复制' : '复制文字'}
          </button>
          <p
            role="status"
            className={clsx('text-sm', copied === 'manual' ? 'text-teng-deep' : 'text-lv-deep')}
          >
            {copied === 'ok'
              ? '到班级群里粘贴就行。'
              : copied === 'manual'
                ? '没能自动复制：文字已选中，长按它选“复制”。'
                : ''}
          </p>
        </div>

        <h3 className="mt-5 text-sm font-semibold text-ink">一张海报</h3>
        <figure className="mt-1.5 rounded-[4px] bg-surface p-3">
          {poster.status === 'ready' ? (
            <Image
              src={poster.url}
              alt={`${notice.label}海报：${notice.title}`}
              width={POSTER_WIDTH}
              height={poster.height}
              unoptimized
              className="mx-auto h-auto max-h-[44dvh] w-auto rounded-[3px] shadow-card"
            />
          ) : poster.status === 'error' ? (
            <div className="px-2 py-8 text-center text-sm text-muted">
              <p>海报没能生成，可以先复制文字发到群里。</p>
              <button
                type="button"
                onClick={() => {
                  setPoster({ status: 'pending' });
                  setAttempt((n) => n + 1);
                }}
                className="btn btn-ghost btn-sm mt-3"
              >
                <RefreshCw aria-hidden="true" className="size-4" />
                重新生成
              </button>
            </div>
          ) : (
            <div
              aria-hidden="true"
              className="mx-auto aspect-[3/4] max-h-[44dvh] animate-pulse rounded-[3px] bg-line/60"
            />
          )}
        </figure>
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5">
          {poster.status === 'ready' &&
            (wechat ? (
              <button
                type="button"
                onClick={() => setSaveHint(true)}
                className="btn btn-ghost btn-sm"
              >
                <Download aria-hidden="true" className="size-4" />
                保存图片
              </button>
            ) : (
              <a href={poster.url} download={fileName} className="btn btn-ghost btn-sm">
                <Download aria-hidden="true" className="size-4" />
                保存图片
              </a>
            ))}
          <p role="status" className="text-sm text-muted">
            {poster.status !== 'ready'
              ? ''
              : wechat
                ? saveHint
                  ? '在微信里要长按上面的海报，选“保存图片”或“发送给朋友”。'
                  : '长按海报可以保存或转发。'
                : '手机上也可以长按海报保存。'}
          </p>
        </div>

        <p className="mt-4 text-xs leading-relaxed text-faint">
          文字和海报里只有这份{notice.label}本身的信息，不含学生的名字；扫码要登录学堂才能看到内容。
        </p>
      </div>
    </div>,
    document.body,
  );
}

/**
 * 复制：先用剪贴板接口；微信内置浏览器常常不给权限，就选中文本框用 execCommand；
 * 都不行就把文字选中，请人长按手动复制。
 */
async function copyText(text: string, area: HTMLTextAreaElement | null): Promise<'ok' | 'manual'> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return 'ok';
    }
  } catch {
    // 没有权限，走下面的退路
  }
  if (!area) return 'manual';
  // iOS 上只读的文本框选不中，临时放开
  area.readOnly = false;
  area.focus();
  area.select();
  area.setSelectionRange(0, text.length);
  const ok = execCopy();
  area.readOnly = true;
  return ok ? 'ok' : 'manual';
}

function execCopy(): boolean {
  try {
    return document.execCommand('copy');
  } catch {
    return false;
  }
}

const POSTER_WIDTH = 750;
const PAD = 56;
const QR_SIZE = 320;

/** 用 Canvas 画海报：标题、班级、时间、二维码和链接；颜色取设计变量，字体取页面字体 */
async function drawPoster(notice: ClassNotice): Promise<{ url: string; height: number }> {
  const css = getComputedStyle(document.documentElement);
  const token = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
  const navy = token('--color-navy', '#1a3a5c');
  const ink = token('--color-ink', '#1a3a5c');
  const muted = token('--color-muted', '#4a5f75');
  const faint = token('--color-faint', '#5e7184');
  const line = token('--color-line', '#dce3ec');
  const accent =
    notice.kind === 'LIVE'
      ? token('--color-zhu', '#d6402e')
      : token('--color-teng-deep', '#c48a16');
  const family = getComputedStyle(document.body).fontFamily || 'sans-serif';
  await document.fonts?.ready;

  const encoder = await import('qrcode');
  const qr = document.createElement('canvas');
  await encoder.toCanvas(qr, notice.url, {
    width: QR_SIZE,
    margin: 1,
    errorCorrectionLevel: 'M',
  });

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas unavailable');
  const width = POSTER_WIDTH - PAD * 2;
  const lines = (text: string, font: string, max: number) => {
    ctx.font = font;
    return wrapText(text, width, max, (s) => ctx.measureText(s).width);
  };
  const F = {
    brand: `700 34px ${family}`,
    corner: `400 26px ${family}`,
    label: `600 26px ${family}`,
    title: `700 46px ${family}`,
    group: `400 28px ${family}`,
    time: `600 30px ${family}`,
    note: `400 24px ${family}`,
    caption: `400 26px ${family}`,
    url: `400 22px ${family}`,
  };
  const title = lines(notice.title, F.title, 3);
  const group = notice.group ? lines(notice.group, F.group, 2) : [];
  // 时间整行放得下就连“北京时间”一起写；放不下就把“北京时间”另起一行写小字，免得被拆开
  ctx.font = F.time;
  const timeFits = Boolean(notice.time) && ctx.measureText(notice.time).width <= width;
  const time = !notice.when
    ? []
    : timeFits
      ? [notice.time]
      : lines(`${notice.timeLabel}：${notice.when}`, F.time, 2);
  const timeNote = notice.when && !timeFits ? '北京时间' : '';
  const url = lines(notice.url, F.url, 2);

  const HEADER = 120;
  const height =
    HEADER +
    56 + // 标签上方
    44 + // 标签
    28 +
    title.length * 62 +
    (group.length ? 8 + group.length * 40 : 0) +
    (time.length ? 18 + time.length * 42 + (timeNote ? 36 : 0) : 0) +
    36 + // 分隔线上方
    40 + // 分隔线下方
    QR_SIZE +
    22 +
    40 + // 扫码说明
    url.length * 32 +
    48 +
    10; // 底边
  canvas.width = POSTER_WIDTH;
  canvas.height = height;
  ctx.textBaseline = 'top';

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, POSTER_WIDTH, height);

  ctx.fillStyle = navy;
  ctx.fillRect(0, 0, POSTER_WIDTH, HEADER);
  ctx.fillStyle = '#ffffff';
  ctx.font = F.brand;
  ctx.textAlign = 'left';
  ctx.fillText('XMarching 学堂', PAD, 42);
  ctx.globalAlpha = 0.7;
  ctx.font = F.corner;
  ctx.textAlign = 'right';
  ctx.fillText('班级通知', POSTER_WIDTH - PAD, 48);
  ctx.globalAlpha = 1;
  ctx.textAlign = 'left';

  let y = HEADER + 56;
  ctx.font = F.label;
  const labelWidth = ctx.measureText(notice.label).width + 28;
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2;
  ctx.strokeRect(PAD + 1, y + 1, labelWidth - 2, 42);
  ctx.fillStyle = accent;
  ctx.fillText(notice.label, PAD + 14, y + 8);
  y += 44 + 28;

  ctx.fillStyle = ink;
  ctx.font = F.title;
  for (const text of title) {
    ctx.fillText(text, PAD, y);
    y += 62;
  }
  if (group.length) {
    y += 8;
    ctx.fillStyle = muted;
    ctx.font = F.group;
    for (const text of group) {
      ctx.fillText(text, PAD, y);
      y += 40;
    }
  }
  if (time.length) {
    y += 18;
    ctx.fillStyle = ink;
    ctx.font = F.time;
    for (const text of time) {
      ctx.fillText(text, PAD, y);
      y += 42;
    }
    if (timeNote) {
      ctx.fillStyle = muted;
      ctx.font = F.note;
      ctx.fillText(timeNote, PAD, y);
      y += 36;
    }
  }

  y += 36;
  ctx.fillStyle = line;
  ctx.fillRect(PAD, y, width, 2);
  y += 40;

  ctx.drawImage(qr, (POSTER_WIDTH - QR_SIZE) / 2, y, QR_SIZE, QR_SIZE);
  y += QR_SIZE + 22;

  ctx.textAlign = 'center';
  ctx.fillStyle = muted;
  ctx.font = F.caption;
  ctx.fillText('微信扫一扫，或长按识别二维码打开学堂', POSTER_WIDTH / 2, y);
  y += 40;
  ctx.fillStyle = faint;
  ctx.font = F.url;
  for (const text of url) {
    ctx.fillText(text, POSTER_WIDTH / 2, y);
    y += 32;
  }

  ctx.fillStyle = navy;
  ctx.fillRect(0, height - 10, POSTER_WIDTH, 10);

  return { url: canvas.toDataURL('image/png'), height };
}
