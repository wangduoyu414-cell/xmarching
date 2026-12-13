'use client';

import { useMutation } from '@tanstack/react-query';
import { ApiError, type ResponseData } from '@xmarching/api-types';
import { clsx } from 'clsx';
import { Check, Copy, Download, ExternalLink, RefreshCw, Share2, X } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  communityApi,
  communityCall,
  communityErrorText,
  communityIdempotencyKey,
  type ErrorLabels,
} from './api';

export type ShareCardTargetType =
  | 'TEAM'
  | 'SHOW'
  | 'PERSON'
  | 'ORG'
  | 'GEAR'
  | 'POST'
  | 'ANNUAL_REVIEW'
  | 'CERTIFICATE'
  | 'CREDIT'
  | 'PARTICIPATION_CARD';

export type ShareCardTemplate = 'ARCHIVE' | 'PARTICIPATION';
export type ShareCardResult = ResponseData<'/api/v1/share-cards', 'post'>;

export interface SharePosterLabels {
  button?: string;
  modalTitle?: string;
  generating?: string;
  close?: string;
  retry?: string;
  copyLink?: string;
  copied?: string;
  downloadPoster?: string;
  openVerify?: string;
  saveHint?: string;
  verifyCodeLabel?: string;
  errors?: ErrorLabels;
}

export interface SharePosterButtonProps {
  targetType: ShareCardTargetType;
  targetId: string;
  /** ARCHIVE（默认档案海报）或 PARTICIPATION（仅 PARTICIPATION_CARD 使用） */
  template?: ShareCardTemplate;
  /** 弹窗标题副文案（例如对象名称） */
  title?: string;
  /** 当前是否已登录（未登录点击走 onRequireLogin） */
  authenticated: boolean;
  onRequireLogin?: () => void;
  labels?: SharePosterLabels;
  size?: 'sm' | 'md';
  variant?: 'ghost' | 'flag';
  className?: string;
}

/**
 * 分享海报按钮 + 预览弹窗（WP1.6 / FR-57）：
 * 调 POST /api/v1/share-cards，直接使用后端返回的 file.url 与 shareUrl，绝不手拼核验链接。
 * 遇到 503 POSTER_BUSY 清晰提示排队等待并支持一键重试。
 */
export function SharePosterButton({
  targetType,
  targetId,
  template = targetType === 'PARTICIPATION_CARD' ? 'PARTICIPATION' : 'ARCHIVE',
  title,
  authenticated,
  onRequireLogin,
  labels = {},
  size = 'sm',
  variant = 'ghost',
  className,
}: SharePosterButtonProps) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [manualCopy, setManualCopy] = useState(false);
  const titleId = useId();

  const generate = useMutation({
    mutationFn: () =>
      communityCall(() =>
        communityApi.POST('/api/v1/share-cards', {
          params: { header: { 'Idempotency-Key': communityIdempotencyKey() } },
          body: { targetType, targetId, template },
        }),
      ),
    onError: (err) => {
      if (err instanceof ApiError && err.status === 401) {
        setOpen(false);
        onRequireLogin?.();
      }
    },
  });

  const handleOpen = () => {
    if (!authenticated) {
      onRequireLogin?.();
      return;
    }
    setOpen(true);
    setCopied(false);
    setManualCopy(false);
    if (!generate.data && !generate.isPending) {
      generate.mutate();
    }
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const card = generate.data;

  const copyShareUrl = async () => {
    if (!card?.shareUrl) return;
    try {
      await navigator.clipboard.writeText(card.shareUrl);
      setCopied(true);
      setManualCopy(false);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setManualCopy(true);
    }
  };

  const buttonText = labels.button ?? '生成分享海报';
  const modalTitle = labels.modalTitle ?? (title ? `${title} · 分享海报` : '分享海报');

  return (
    <>
      <button
        type="button"
        onClick={handleOpen}
        className={clsx(
          'btn cursor-pointer',
          size === 'sm' && 'btn-sm',
          variant === 'flag' ? 'btn-flag' : 'btn-ghost',
          className,
        )}
      >
        <Share2 aria-hidden="true" className="size-4 shrink-0" />
        <span>{buttonText}</span>
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="presentation"
            onClick={(event) => {
              if (event.target === event.currentTarget) setOpen(false);
            }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby={titleId}
              className="card relative max-h-[90dvh] w-full max-w-md overflow-y-auto p-5"
            >
              <div className="flex items-start justify-between gap-3">
                <h2 id={titleId} className="text-base font-bold leading-snug text-navy">
                  {modalTitle}
                </h2>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label={labels.close ?? '关闭'}
                  className="-m-1.5 grid size-9 shrink-0 place-items-center rounded-[3px] text-muted hover:bg-surface hover:text-ink"
                >
                  <X aria-hidden="true" className="size-5" />
                </button>
              </div>

              <div className="mt-4">
                {generate.isPending ? (
                  <div className="flex flex-col items-center justify-center rounded-[4px] border border-line bg-surface px-4 py-12 text-center">
                    <div
                      aria-hidden="true"
                      className="size-7 animate-spin rounded-full border-2 border-navy border-t-transparent"
                    />
                    <p className="mt-3 text-sm text-muted">
                      {labels.generating ?? '正在生成带核验二维码的海报…'}
                    </p>
                  </div>
                ) : generate.isError ? (
                  <div className="rounded-[4px] border border-line bg-surface px-4 py-5 text-sm">
                    <p role="alert" className="leading-relaxed text-zhu-text">
                      {communityErrorText(generate.error, labels.errors)}
                    </p>
                    <button
                      type="button"
                      onClick={() => generate.mutate()}
                      className="btn btn-ghost btn-sm mt-3"
                    >
                      <RefreshCw aria-hidden="true" className="size-4" />
                      {labels.retry ?? '重新生成'}
                    </button>
                  </div>
                ) : card ? (
                  <div className="space-y-4">
                    {card.file.url && (
                      <figure className="overflow-hidden rounded-[4px] border border-line bg-surface">
                        <img
                          src={card.file.url}
                          alt={modalTitle}
                          className="mx-auto max-h-[52dvh] w-auto object-contain"
                        />
                      </figure>
                    )}

                    <div className="flex flex-wrap gap-2">
                      {card.file.url && (
                        <a
                          href={card.file.url}
                          download
                          target="_blank"
                          rel="noreferrer"
                          className="btn btn-flag btn-sm flex-1"
                        >
                          <Download aria-hidden="true" className="size-4" />
                          {labels.downloadPoster ?? '保存海报'}
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => void copyShareUrl()}
                        className="btn btn-ghost btn-sm flex-1"
                      >
                        {copied ? (
                          <Check aria-hidden="true" className="size-4 text-lv-deep" />
                        ) : (
                          <Copy aria-hidden="true" className="size-4" />
                        )}
                        {copied
                          ? (labels.copied ?? '已复制链接')
                          : (labels.copyLink ?? '复制分享链接')}
                      </button>
                    </div>

                    {manualCopy && (
                      <input
                        type="text"
                        readOnly
                        aria-label={labels.copyLink ?? '分享链接'}
                        value={card.shareUrl}
                        onFocus={(event) => event.target.select()}
                        className="h-10 w-full rounded-[3px] border border-line bg-surface px-3 text-xs text-ink"
                      />
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3 text-xs text-muted">
                      <span>{labels.saveHint ?? '手机上也可以长按海报图片直接保存。'}</span>
                      <a
                        href={card.shareUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-navy underline-offset-2 hover:underline"
                      >
                        {labels.openVerify ?? '打开分享与核验页'}
                        <ExternalLink aria-hidden="true" className="size-3.5" />
                      </a>
                    </div>

                    {card.verifyCode && (
                      <p className="font-num text-xs text-faint">
                        {labels.verifyCodeLabel ?? '核验码'}：{card.verifyCode}
                      </p>
                    )}
                  </div>
                ) : null}
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
