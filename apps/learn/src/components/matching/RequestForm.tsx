'use client';

import { useMutation, useQuery } from '@tanstack/react-query';
import { ApiError } from '@xmarching/api-types';
import { clsx } from 'clsx';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { AppBar } from '@/components/AppBar';
import { LoginCard, Skeleton } from '@/components/States';
import { EvidencePicker, type Uploaded } from '@/components/records/Evidence';
import { api, call, errorText, idempotencyKey } from '@/lib/client';
import {
  type Answer,
  AUDIENCE,
  type Field,
  type MatchingRequest,
  useCategories,
} from '@/lib/matching';
import { useRegions } from '@/lib/region';
import { useMe } from '@/lib/session';
import { useScopes } from '@/lib/teach';

type Buyer = { type: 'TEAM' | 'SCHOOL'; id: string; name: string };

/** 北京时间的今天（YYYY-MM-DD），交期不能早于今天 */
function beijingToday(): string {
  return new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 10);
}

/**
 * 发需求（09 §4.5）：选以哪个乐团或学校的名义发、品类，按品类模板填必填项，再写数量、交期、预算、地区。
 * 可以匿名（只显示一个称呼，例如“北京某中学乐团”）；先存草稿再发布。
 */
export function RequestForm() {
  const { me, loading } = useMe();
  const router = useRouter();
  const scopes = useScopes(me);
  const categories = useCategories();
  const regions = useRegions();
  const templates = useQuery({
    queryKey: ['rfq-templates'],
    queryFn: () =>
      call(() => api.GET('/api/v1/rfq-templates', { params: { query: { pageSize: 50 } } })),
    enabled: Boolean(me),
    select: (page) => page.items.filter((t) => t.enabled),
  });
  const buyers: Buyer[] = (scopes.data ?? []).flatMap<Buyer>((r) =>
    r.role === 'TEAM_ADMIN' && r.scopeType === 'TEAM'
      ? [{ type: 'TEAM' as const, id: r.scopeId, name: r.name || r.label || '乐团' }]
      : r.role === 'SCHOOL_ADMIN' && r.scopeType === 'SCHOOL'
        ? [{ type: 'SCHOOL' as const, id: r.scopeId, name: r.name || r.label || '学校' }]
        : [],
  );
  const key = useRef(idempotencyKey());
  const [buyerKey, setBuyerKey] = useState('');
  const [category, setCategory] = useState('');
  const [answers, setAnswers] = useState<Record<string, Answer>>({});
  const [files, setFiles] = useState<Uploaded[]>([]);
  const [form, setForm] = useState({
    quantity: '1',
    deliveryDate: '',
    budgetMin: '',
    budgetMax: '',
    regionCode: 'CN-BJ',
    audience: 'ALL' as MatchingRequest['audience'],
    anonymous: false,
    displayName: '',
  });
  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) =>
    setForm((f) => ({ ...f, [k]: v }));
  const buyer = buyers.find((b) => `${b.type}:${b.id}` === buyerKey) ?? buyers[0];
  const template = templates.data?.find((t) => t.categoryCode === category) ?? templates.data?.[0];
  const answer = (field: Field, patch: Partial<Answer>) =>
    setAnswers((a) => ({ ...a, [field.key]: { ...a[field.key], ...patch, key: field.key } }));
  const filled = (field: Field) => {
    const a = answers[field.key];
    if (!a) return false;
    return Boolean(
      a.text?.trim() ||
      a.number != null ||
      a.choices?.length ||
      a.date ||
      a.fileIds?.length ||
      (a.width != null && a.height != null),
    );
  };
  const yuanToFen = (v: string) => (v.trim() ? Math.round(Number(v) * 100) : undefined);
  const min = yuanToFen(form.budgetMin);
  const max = yuanToFen(form.budgetMax);
  const valid = Boolean(
    buyer &&
    template &&
    template.fields.every((f) => !f.required || filled(f)) &&
    Number(form.quantity) >= 1 &&
    form.deliveryDate >= beijingToday() &&
    (min == null || max == null || min <= max) &&
    (!form.anonymous || form.displayName.trim()),
  );

  const create = useMutation({
    mutationFn: async (publish: boolean) => {
      const draft = await call(() =>
        api.POST('/api/v1/requests', {
          params: { header: { 'Idempotency-Key': key.current } },
          body: {
            buyerType: buyer!.type,
            buyerId: buyer!.id,
            categoryCode: template!.categoryCode,
            templateVersion: template!.version,
            fields: template!.fields.filter(filled).map((f) => answers[f.key]),
            quantity: Number(form.quantity),
            deliveryDate: form.deliveryDate,
            ...(min != null ? { budgetMin: min } : {}),
            ...(max != null ? { budgetMax: max } : {}),
            currency: 'CNY',
            regionCode: form.regionCode,
            attachments: files.map((f) => f.id),
            audience: form.audience,
            anonymous: form.anonymous,
            ...(form.anonymous ? { displayName: form.displayName.trim() } : {}),
          },
        }),
      );
      if (!publish) return draft;
      return call(() =>
        api.POST('/api/v1/requests/{id}/publish', {
          params: { path: { id: draft.id }, header: { 'Idempotency-Key': idempotencyKey() } },
          body: { version: draft.version },
        }),
      );
    },
    onSuccess: (r) => router.replace(`/requests/${r.id}`),
  });

  if (loading || scopes.isPending || templates.isPending) return <Skeleton rows={4} />;
  if (!me) return <LoginCard body="登录后发需求。" />;
  const field = 'mt-1 block w-full rounded-[3px] bg-surface px-3 text-base font-normal';
  if (!buyers.length)
    return (
      <main>
        <AppBar title="发需求" back="/requests" />
        <p className="mx-4 mt-4 rounded-[4px] bg-surface px-4 py-4 text-sm text-muted">
          以乐团或学校的名义发需求，需要乐团管理员或学校管理员身份。
        </p>
      </main>
    );

  return (
    <main className="pb-10">
      <AppBar title="发需求" back="/requests" />
      <form
        className="space-y-4 px-4 pt-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (valid) create.mutate(true);
        }}
      >
        {buyers.length > 1 && (
          <label className="block text-sm font-semibold">
            以谁的名义
            <select
              value={buyer ? `${buyer.type}:${buyer.id}` : ''}
              onChange={(e) => setBuyerKey(e.target.value)}
              className={`${field} h-11`}
            >
              {buyers.map((b) => (
                <option key={`${b.type}:${b.id}`} value={`${b.type}:${b.id}`}>
                  {b.type === 'TEAM' ? '乐团' : '学校'} · {b.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <fieldset>
          <legend className="text-sm font-semibold">品类</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {(templates.data ?? []).map((t) => (
              <button
                key={t.categoryCode}
                type="button"
                aria-pressed={template?.categoryCode === t.categoryCode}
                onClick={() => {
                  setCategory(t.categoryCode);
                  setAnswers({});
                }}
                className={clsx(
                  'h-9 rounded-[3px] px-3 text-sm font-semibold',
                  template?.categoryCode === t.categoryCode
                    ? 'bg-navy text-white'
                    : 'bg-card text-muted shadow-[0_0_0_1px_var(--color-line)]',
                )}
              >
                {categories.data?.get(t.categoryCode) ?? t.categoryCode}
              </button>
            ))}
          </div>
        </fieldset>
        {template?.fields.map((f) => (
          <TemplateField
            key={`${template.categoryCode}-${f.key}`}
            field={f}
            value={answers[f.key]}
            onChange={(p) => answer(f, p)}
          />
        ))}
        <div className="grid grid-cols-2 gap-3">
          <label className="block text-sm font-semibold">
            数量
            <input
              type="number"
              min={1}
              inputMode="numeric"
              value={form.quantity}
              onChange={(e) => set('quantity', e.target.value)}
              className={`${field} h-11`}
            />
          </label>
          <label className="block text-sm font-semibold">
            最晚交付
            <input
              type="date"
              min={beijingToday()}
              value={form.deliveryDate}
              onChange={(e) => set('deliveryDate', e.target.value)}
              className={`${field} h-11`}
            />
          </label>
          <label className="block text-sm font-semibold">
            预算下限（元，可不填）
            <input
              type="number"
              min={0}
              inputMode="decimal"
              value={form.budgetMin}
              onChange={(e) => set('budgetMin', e.target.value)}
              className={`${field} h-11`}
            />
          </label>
          <label className="block text-sm font-semibold">
            预算上限（元，可不填）
            <input
              type="number"
              min={0}
              inputMode="decimal"
              value={form.budgetMax}
              onChange={(e) => set('budgetMax', e.target.value)}
              className={`${field} h-11`}
            />
          </label>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <label className="block text-sm font-semibold">
            地区
            <select
              value={form.regionCode}
              onChange={(e) => set('regionCode', e.target.value)}
              className={`${field} h-11`}
            >
              {(regions.data ?? [{ code: 'CN-BJ', name: '北京' }]).map((r) => (
                <option key={r.code} value={r.code}>
                  {r.name}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm font-semibold">
            给谁报价
            <select
              value={form.audience}
              onChange={(e) => set('audience', e.target.value as MatchingRequest['audience'])}
              className={`${field} h-11`}
            >
              {(['ALL', 'REGION'] as const).map((a) => (
                <option key={a} value={a}>
                  {AUDIENCE[a]}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div>
          {template && template.requiredAttachments.length > 0 && (
            <p className="mb-1 text-sm">需要附上：{template.requiredAttachments.join('、')}</p>
          )}
          <EvidencePicker
            files={files}
            onChange={setFiles}
            purpose="MATCHING_ATTACHMENT"
            label="添加附件（参考图、尺寸表，图片或 PDF）"
            max={10}
          />
        </div>
        <label className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            checked={form.anonymous}
            onChange={(e) => set('anonymous', e.target.checked)}
            className="mt-1 size-4"
          />
          <span>匿名发布（机构只看到你写的称呼，定标后中标方才知道是谁）</span>
        </label>
        {form.anonymous && (
          <input
            value={form.displayName}
            onChange={(e) => set('displayName', e.target.value)}
            maxLength={40}
            aria-label="匿名时显示的称呼"
            placeholder="例如：北京某中学乐团"
            className={`${field} h-11`}
          />
        )}
        {form.deliveryDate && form.deliveryDate < beijingToday() && (
          <p className="text-sm text-zhu">交付日期不能早于今天。</p>
        )}
        {create.isError && (
          <p className="text-sm text-zhu">
            {create.error instanceof ApiError && create.error.code === 'NOT_FOUND'
              ? '所选地区还没开通，或者这个品类暂时不接受需求。'
              : errorText(create.error)}
          </p>
        )}
        <div className="flex gap-2">
          <button
            type="submit"
            disabled={!valid || create.isPending}
            className="btn btn-flag disabled:opacity-50"
          >
            {create.isPending ? '提交中…' : '发布'}
          </button>
          <button
            type="button"
            disabled={!valid || create.isPending}
            onClick={() => create.mutate(false)}
            className="btn btn-ghost disabled:opacity-50"
          >
            存草稿
          </button>
        </div>
        <p className="text-xs text-muted">发布后进入报价期；报价期内可以随时结束或取消。</p>
      </form>
    </main>
  );
}

/** 按模板渲染一个字段：文字、数字、单选、多选、日期、文件、尺寸 */
function TemplateField({
  field,
  value,
  onChange,
}: {
  field: Field;
  value?: Answer;
  onChange: (patch: Partial<Answer>) => void;
}) {
  const label = (
    <span>
      {field.label}
      {field.unit && <span className="font-normal text-muted">（{field.unit}）</span>}
      {!field.required && <span className="font-normal text-muted">（可不填）</span>}
    </span>
  );
  const box = 'mt-1 block w-full rounded-[3px] bg-surface px-3 text-base font-normal';
  const num = (v: string) => (v.trim() === '' ? undefined : Number(v));
  switch (field.type) {
    case 'TEXT':
      return (
        <label className="block text-sm font-semibold">
          {label}
          <textarea
            rows={3}
            maxLength={2000}
            value={value?.text ?? ''}
            onChange={(e) => onChange({ text: e.target.value })}
            className={`${box} py-2`}
          />
        </label>
      );
    case 'NUMBER':
      return (
        <label className="block text-sm font-semibold">
          {label}
          <input
            type="number"
            inputMode="decimal"
            value={value?.number ?? ''}
            onChange={(e) => onChange({ number: num(e.target.value) })}
            className={`${box} h-11`}
          />
        </label>
      );
    case 'DATE':
      return (
        <label className="block text-sm font-semibold">
          {label}
          <input
            type="date"
            value={value?.date ?? ''}
            onChange={(e) => onChange({ date: e.target.value || undefined })}
            className={`${box} h-11`}
          />
        </label>
      );
    case 'SINGLE_SELECT':
    case 'MULTI_SELECT': {
      const multi = field.type === 'MULTI_SELECT';
      const chosen = value?.choices ?? [];
      return (
        <fieldset>
          <legend className="text-sm font-semibold">{label}</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {(field.options ?? []).map((o) => {
              const on = chosen.includes(o.value);
              return (
                <button
                  key={o.value}
                  type="button"
                  aria-pressed={on}
                  onClick={() =>
                    onChange({
                      choices: multi
                        ? on
                          ? chosen.filter((c) => c !== o.value)
                          : [...chosen, o.value]
                        : [o.value],
                    })
                  }
                  className={clsx(
                    'h-9 rounded-[3px] px-3 text-sm font-semibold',
                    on
                      ? 'bg-navy text-white'
                      : 'bg-card text-muted shadow-[0_0_0_1px_var(--color-line)]',
                  )}
                >
                  {o.label}
                </button>
              );
            })}
          </div>
        </fieldset>
      );
    }
    case 'DIMENSIONS':
      return (
        <fieldset>
          <legend className="text-sm font-semibold">{label}</legend>
          <div className="mt-1 grid grid-cols-3 gap-2">
            {(
              [
                ['width', '宽'],
                ['height', '高'],
                ['depth', '厚（可不填）'],
              ] as const
            ).map(([k, name]) => (
              <input
                key={k}
                type="number"
                inputMode="decimal"
                aria-label={name}
                placeholder={name}
                value={value?.[k] ?? ''}
                onChange={(e) => onChange({ [k]: num(e.target.value) })}
                className="h-11 w-full rounded-[3px] bg-surface px-3 text-base"
              />
            ))}
          </div>
        </fieldset>
      );
    case 'FILE':
      return (
        <div className="text-sm font-semibold">
          {label}
          <div className="mt-1 font-normal">
            <EvidencePicker
              files={(value?.fileIds ?? []).map((id, i) => ({ id, name: `文件 ${i + 1}` }))}
              onChange={(files) => onChange({ fileIds: files.map((f) => f.id) })}
              purpose="MATCHING_ATTACHMENT"
              label="上传文件"
              max={5}
            />
          </div>
        </div>
      );
    default:
      return null;
  }
}
