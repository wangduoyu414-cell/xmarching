import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, App, Button, Drawer, Form, Input, Popconfirm, Select, Space } from 'antd';
import { ApiError } from '@xmarching/api-types';
import { useAuth } from '../../auth';
import { useDailyLeave } from '../../content/useDailyLeave';
import { LanguageSelect } from '../../events/EventFields';
import { useI18n } from '../../i18n';
import { initialData, payload, RecordFields } from '../Fields';
import { fieldsFor, fieldSpec, request, type Row } from '../model';
import { ResultDiff } from './ResultDiff';
import type { ResultNames } from './ResultTables';
import {
  editableResults,
  importReceipts,
  proposedResults,
  publicationReview,
  restoreRestricted,
  resultKey,
  resultSubmission,
  validScore,
  type ResultWorkspace,
} from './workspace';

export function ResultEditor({
  id,
  snapshot,
  canPublish,
  names,
  close,
  saved,
  reload,
}: {
  id: string;
  snapshot: ResultWorkspace;
  canPublish: boolean;
  names: ResultNames;
  close: () => void;
  saved: () => Promise<void>;
  reload: (latest: ResultWorkspace) => void;
}) {
  const { pick } = useI18n();
  const { can } = useAuth();
  const { modal, message } = App.useApp();
  const [reason, setReason] = useState('');
  const [language, setLanguage] = useState('zh-CN');
  const schema = fieldsFor('events/{id}/results', 'put');
  const rowSchema = fieldSpec(schema.properties?.items?.items ?? {});
  const initial = useMemo(() => editableResults(snapshot.working), [snapshot.working]);
  const [items, setItems] = useState<Row[]>(initial);
  const [index, select] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [conflict, setConflict] = useState<ResultWorkspace>();
  const [stale, setStale] = useState(false);
  const correcting = snapshot.official.length > 0;
  const [publication, setPublication] = useState(false);
  const leave = useDailyLeave(initial !== items || !!reason, busy);
  const start = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (error || stale) start.current?.scrollIntoView({ block: 'start' });
  }, [error, stale]);
  const current = items[index];
  const review = useMemo(() => publicationReview(snapshot, items), [snapshot, items]);
  const privateCount = review.originals.size;
  const protectedRow =
    current &&
    review.originals.has(resultKey(current)) &&
    items.findIndex((item) => resultKey(item) === resultKey(current)) === index;
  const protectionNote = pick([
    `${privateCount} 条已发榜成绩现已停止公开。系统将保留原记录，你可以更正其他成绩。`,
    `${privateCount} previously published results are now private. Those records will be kept unchanged while you correct other entries.`,
  ]);
  const restoreNote = pick([
    '工作稿改动或遗漏了已停止公开的成绩。发布前请先恢复这些记录。',
    'The draft changed or omitted private results. Restore those records before publishing.',
  ]);
  const list = useMemo(
    () =>
      items.map((r, i) => {
        const teamId = String(r.teamId ?? '');
        const code = String(r.divisionCode ?? '');
        const title = [
          i + 1,
          names.teams.get(teamId) || teamId || pick(['新成绩', 'New result']),
          names.divisions.get(code) || code || pick(['不分组别', 'Overall']),
        ].join(' · ');
        return { value: i, label: title, search: [title, teamId, code].join(' ') };
      }),
    [items, names, pick],
  );
  const { primary, latest, source } = importReceipts(snapshot);
  const importWarning = [
    primary?.errors.length &&
      (source === 'mine'
        ? pick([
            `我最近上传的文件有 ${primary.errors.length} 行未写入。`,
            `${primary.errors.length} skipped in my latest upload.`,
          ])
        : pick([
            `本场最近一次导入有 ${primary.errors.length} 行未写入。`,
            `${primary.errors.length} skipped in the latest event import.`,
          ])),
    latest?.errors.length &&
      pick([
        `本场最近一次导入有 ${latest.errors.length} 行未写入。`,
        `${latest.errors.length} skipped in the latest event import.`,
      ]),
  ]
    .filter(Boolean)
    .join(' ');
  const unavailable = pick([
    '赛事公开后才能发榜。现在可以保存工作稿。',
    'Results can be published when the event is public. You can save a draft now.',
  ]);
  const readLatest = async () => {
    const next = await request<ResultWorkspace>('get', 'events/{id}/results/workspace', {
      keys: { id },
    });
    setConflict(next);
    await saved();
  };
  const submit = async () => {
    if (busy || stale) return;
    setError('');
    if (publication && !canPublish) {
      setError(unavailable);
      return;
    }
    const seen = new Set<string>();
    for (const [i, r] of items.entries()) {
      const key = resultKey(r);
      if (
        seen.has(key) ||
        !r.teamId ||
        !Number.isInteger(r.place) ||
        Number(r.place) < 1 ||
        Number(r.place) > 2147483647
      ) {
        select(i);
        setError(
          seen.has(key)
            ? pick(['同一组别中每支队伍只能有一条成绩。', 'Use one result per team and division.'])
            : pick(['请核对队伍和名次。', 'Check the team and place.']),
        );
        return;
      }
      if (
        !validScore(r.totalScore) ||
        !Array.isArray(r.captions) ||
        r.captions.some((caption) => !validScore(caption?.score))
      ) {
        select(i);
        setError(
          pick([
            '总分和分项分数须在 0 到 999.999 之间，最多保留三位小数。',
            'Total and caption scores must be between 0 and 999.999 with up to three decimal places.',
          ]),
        );
        return;
      }
      seen.add(key);
    }
    const submission = resultSubmission(
      snapshot,
      payload(schema, { items }).items,
      publication,
      reason,
    );
    if (submission.issue === 'items') {
      setError(pick(['请至少保留一条有效成绩。', 'Keep at least one valid result.']));
      return;
    }
    if (submission.issue === 'restore') {
      setError(restoreNote);
      return;
    }
    if (submission.issue === 'restricted') {
      setError(
        pick([
          '以下队伍的新增成绩尚未获准公开，请核对授权。',
          'New results for these teams need publication permission.',
        ]) +
          ' ' +
          submission.teams.join('、'),
      );
      return;
    }
    if (submission.issue === 'unchanged') {
      setError(
        pick([
          '本次提交与正式成绩相同，无需再次发布。',
          'These results are already public. There are no changes to publish.',
        ]),
      );
      return;
    }
    if (submission.issue === 'reason') {
      setError(pick(['请填写公开更正说明。', 'Enter a public correction notice.']));
      return;
    }
    const { body } = submission;
    setBusy(true);
    try {
      if (body.published) {
        const visibleCount = body.items.length - privateCount;
        const ok = await modal.confirm({
          title: pick([
            privateCount
              ? `确认本场公布 ${visibleCount} 条成绩？`
              : `确认整场发布 ${visibleCount} 条成绩？`,
            `Publish ${visibleCount} results for this event?`,
          ]),
          width: 780,
          okText: pick(['确认发布', 'Publish']),
          cancelText: pick(['返回编辑', 'Keep editing']),
          content: (
            <>
              {privateCount > 0 && <Alert type="info" showIcon message={protectionNote} />}
              {importWarning && <Alert type="warning" showIcon message={importWarning} />}
              <p>
                {correcting
                  ? pick([
                      '官网榜单、节目与团队荣誉将采用此次发布的成绩。首次公布时间和问询期限保持不变。',
                      'The public standings and linked records will reflect these results. The original release date and inquiry window are preserved.',
                    ])
                  : pick([
                      '发布后，成绩将出现在官网榜单。成绩问询期限从首次发榜时开始计算。',
                      'Publication makes the standings public and starts the inquiry window.',
                    ])}
              </p>
              {correcting && <p style={{ overflowWrap: 'anywhere' }}>{body.correctionReason}</p>}
              <ResultDiff official={snapshot.official} next={body.items} names={names} />
            </>
          ),
        });
        if (!ok) return;
      } else if (!body.items.length && initial.length) {
        if (
          !(await modal.confirm({
            title: pick(['确认清空全部未发布成绩？', 'Remove all unpublished results?']),
            okButtonProps: { danger: true },
          }))
        )
          return;
      }
      await request('put', 'events/{id}/results', { keys: { id }, body });
      await saved();
      message.success(
        publication
          ? privateCount
            ? pick([
                '获准公开的成绩已发布，受限记录继续保密',
                'Authorized results published. Restricted records remain private.',
              ])
            : pick(['整场成绩已发布', 'All results published'])
          : pick(['工作稿已保存，官网成绩未变', 'Draft saved. Public results are unchanged.']),
      );
      close();
    } catch (e) {
      if (e instanceof ApiError && e.code === 'VERSION_CONFLICT') {
        setStale(true);
        try {
          await readLatest();
        } catch (failure) {
          setError((failure as Error).message);
        }
      } else if (e instanceof ApiError && e.code === 'EXPORT_TOO_LARGE') {
        setError(
          pick([
            '整场成绩展开后超过限制。请精简奖项或分项名称，将成绩数据控制在 8 MiB 以内。',
            'The results are too large. Shorten award or caption names to stay below 8 MiB.',
          ]),
        );
      } else {
        if (e instanceof ApiError && Array.isArray(e.details)) {
          const row = /^items\.(\d+)\./.exec(String(e.details[0]?.field));
          if (row && items[Number(row[1])]) select(Number(row[1]));
          if (e.details[0]?.field === 'publication') {
            await saved();
            setError(
              pick([
                '未能发布。请核对最新的队伍公开许可，保留已停止公开的正式成绩。',
                'Publication failed. Check current permissions and keep previously published private results unchanged.',
              ]),
            );
            return;
          }
          if (e.details[0]?.field === 'published') {
            await saved();
            setPublication(false);
            setError(unavailable);
            return;
          }
        }
        setError((e as Error).message);
      }
    } finally {
      setBusy(false);
    }
  };
  const change = (row: Row, field: string) => {
    if (protectedRow) return;
    const value =
      field === 'teamId' && row.teamId !== current.teamId ? { ...row, showId: undefined } : row;
    setItems(items.map((r, i) => (i === index ? value : r)));
    setError('');
  };
  const options = [...names.divisions].map(([code, title]) => ({
    value: code,
    label: title + ' · ' + code,
  }));
  return (
    <Drawer
      rootClassName="event-sheet"
      open
      width="min(660px,100vw)"
      title={pick(['成绩与发布状态', 'Results and publication'])}
      onClose={() => leave(close)}
      footer={
        <Space wrap>
          <Button disabled={busy} onClick={() => leave(close)}>
            {pick(['关闭', 'Close'])}
          </Button>
          <Button
            type="primary"
            disabled={stale || (publication && !canPublish) || (!initial.length && !items.length)}
            loading={busy}
            onClick={submit}
          >
            {publication
              ? pick(['核对并发布', 'Review and publish'])
              : pick(['保存工作稿', 'Save draft'])}
          </Button>
        </Space>
      }
    >
      <div className="result-edit" ref={start}>
        {error && <Alert type="error" showIcon message={error} />}
        {stale && (
          <>
            <Alert
              type="warning"
              showIcon
              message={pick([
                '成绩已更新，本次未保存。你的输入仍保留在下方。',
                'The results changed. Your edits were not saved and remain below.',
              ])}
              action={
                conflict ? (
                  <Popconfirm
                    title={pick([
                      '放弃本地输入并打开最新工作稿？',
                      'Discard your edits and open the latest draft?',
                    ])}
                    onConfirm={() => reload(conflict)}
                  >
                    <Button>{pick(['打开最新稿', 'Open latest draft'])}</Button>
                  </Popconfirm>
                ) : (
                  <Button
                    disabled={busy}
                    onClick={() => readLatest().catch((e) => setError(e.message))}
                  >
                    {pick(['重试', 'Retry'])}
                  </Button>
                )
              }
            />
            {conflict && (
              <ResultDiff
                official={conflict.working}
                next={proposedResults(snapshot, items)}
                names={names}
                compareDraft
              />
            )}
          </>
        )}
        <Form component="div" layout="vertical" disabled={busy}>
          <Form.Item label={pick(['整场成绩的发布状态', 'Publication for every result'])}>
            <Select
              aria-label={pick(['整场成绩的发布状态', 'Publication for every result'])}
              value={String(publication)}
              onChange={(v) => setPublication(v === 'true')}
              options={[
                { value: 'false', label: pick(['全部保存为草稿', 'Save all as draft']) },
                {
                  value: 'true',
                  disabled: !canPublish,
                  label: privateCount
                    ? pick(['发布获准公开的成绩', 'Publish authorized results'])
                    : pick(['发布全部成绩', 'Publish all results']),
                },
              ]}
            />
          </Form.Item>
          {!canPublish && <Alert type="info" showIcon message={unavailable} />}
          {privateCount > 0 && (
            <Alert
              showIcon
              type={review.needsRestore ? 'warning' : 'info'}
              message={review.needsRestore ? restoreNote : protectionNote}
              action={
                review.needsRestore && (
                  <Popconfirm
                    title={pick([
                      '恢复受限成绩的正式版？其他队伍的输入会保留。',
                      'Restore the original private results and keep edits for other teams?',
                    ])}
                    onConfirm={() => {
                      const restored = restoreRestricted(items, review.originals);
                      if (restored.length > 5000) {
                        setError(
                          pick([
                            '恢复后将超过 5,000 条，请先移除多余的新成绩。',
                            'Restoring would exceed 5,000 entries. Remove extra new entries first.',
                          ]),
                        );
                        return;
                      }
                      setItems(restored);
                      setError('');
                    }}
                  >
                    <Button disabled={busy || stale}>
                      {pick(['恢复受限成绩', 'Restore private results'])}
                    </Button>
                  </Popconfirm>
                )
              }
            />
          )}
          {publication && importWarning && (
            <Alert type="warning" showIcon message={importWarning} />
          )}
          {publication && correcting && (
            <Form.Item
              required
              label={pick([
                '公开更正说明（请勿填写不公开的队名或私人问询信息）',
                'Public correction notice (omit private team names and inquiry details)',
              ])}
            >
              <Input.TextArea
                aria-label={pick(['公开更正说明', 'Public correction notice'])}
                maxLength={400}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                showCount
              />
            </Form.Item>
          )}
          <div className="result-entry-nav">
            <strong>{pick([`成绩明细 · ${items.length} 条`, `Entries · ${items.length}`])}</strong>
            <Space wrap>
              <Button
                disabled={busy || items.length >= 5000}
                onClick={() => {
                  setItems([...items, initialData(rowSchema)]);
                  select(items.length);
                  setError('');
                }}
              >
                {pick(['添加成绩', 'Add result'])}
              </Button>
              {current && !protectedRow && (
                <Popconfirm
                  title={pick(['从工作稿移除此条成绩？', 'Remove this result from the draft?'])}
                  onConfirm={() => {
                    setItems(items.filter((_, i) => i !== index));
                    select(Math.max(0, Math.min(index, items.length - 2)));
                    setError('');
                  }}
                >
                  <Button disabled={busy} danger>
                    {pick(['移除本条', 'Remove entry'])}
                  </Button>
                </Popconfirm>
              )}
            </Space>
          </div>
          {current && (
            <div key={index}>
              <Form.Item label={pick(['选择要编辑的成绩', 'Select a result to edit'])}>
                <Select
                  showSearch
                  aria-label={pick(['选择要编辑的成绩', 'Select a result to edit'])}
                  optionFilterProp="search"
                  value={index}
                  options={list}
                  onChange={select}
                />
              </Form.Item>
              {protectedRow ? (
                <Alert
                  showIcon
                  type="info"
                  message={pick([
                    `本条仅供核对 · 名次 ${current.place} · 总分 ${current.totalScore}`,
                    `Read-only result · Place ${current.place} · Score ${current.totalScore}`,
                  ])}
                />
              ) : (
                <>
                  <Form.Item label={pick(['内容语言', 'Content language'])}>
                    <LanguageSelect value={language} onChange={setLanguage} disabled={busy} />
                  </Form.Item>
                  {!!options.length && (
                    <Form.Item label={pick(['组别', 'Division'])}>
                      <Select
                        aria-label={pick(['组别', 'Division'])}
                        allowClear
                        placeholder={pick(['不分组别', 'Overall'])}
                        value={
                          typeof current.divisionCode === 'string'
                            ? current.divisionCode
                            : undefined
                        }
                        options={options}
                        onChange={(code) =>
                          change({ ...current, divisionCode: code ?? null }, 'divisionCode')
                        }
                      />
                    </Form.Item>
                  )}
                  {!can('team:read') && (
                    <Form.Item label={pick(['队伍编号', 'Team ID'])} required>
                      <Input
                        value={String(current.teamId ?? '')}
                        aria-label={pick(['队伍编号', 'Team ID'])}
                        maxLength={26}
                        onChange={(e) =>
                          change({ ...current, teamId: e.target.value.trim() }, 'teamId')
                        }
                      />
                    </Form.Item>
                  )}
                  <RecordFields
                    schema={rowSchema}
                    omit={[
                      ...(options.length ? ['divisionCode'] : []),
                      ...(!can('team:read') ? ['teamId'] : []),
                      ...(!can('ecosystem_graph:read') ? ['showId'] : []),
                    ]}
                    language={language}
                    value={current}
                    onChange={change}
                  />
                </>
              )}
            </div>
          )}
        </Form>
      </div>
    </Drawer>
  );
}
