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
import { editableResults, resultSubmission, type ResultWorkspace } from './workspace';

export function ResultEditor({
  id,
  snapshot,
  names,
  close,
  saved,
  reload,
}: {
  id: string;
  snapshot: ResultWorkspace;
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
  const rowTitle = (r: Row, i: number) => {
    const teamId = String(r.teamId ?? '');
    const code = String(r.divisionCode ?? '');
    return [
      i + 1,
      names.teams.get(teamId) || teamId || pick(['新成绩', 'New result']),
      names.divisions.get(code) || code || pick(['不分组别', 'Overall']),
    ].join(' · ');
  };
  const list = items.map((r, i) => ({ value: i, label: rowTitle(r, i) }));
  const skipped = snapshot.lastImport?.errors.length ?? 0;
  const importWarning = skipped
    ? pick([
        `最近导入有 ${skipped} 行未写入。请核对工作稿中的队伍与分数。`,
        `${skipped} rows were skipped on import. Check the teams and scores before publishing.`,
      ])
    : '';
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
    const seen = new Set<string>();
    for (const [i, r] of items.entries()) {
      const key = String(r.divisionCode ?? '').toLowerCase() + ':' + r.teamId;
      if (
        seen.has(key) ||
        !r.teamId ||
        !Number.isInteger(r.place) ||
        Number(r.place) < 1 ||
        typeof r.totalScore !== 'number' ||
        r.totalScore < 0 ||
        r.totalScore > 999.999
      ) {
        select(i);
        setError(
          seen.has(key)
            ? pick(['同一组别中每支队伍只能有一条成绩。', 'Use one result per team and division.'])
            : pick(['请核对队伍、名次和总分。', 'Check the team, place and total score.']),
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
    if (submission.issue === 'reason') {
      setError(pick(['请填写公开更正说明。', 'Enter a public correction notice.']));
      return;
    }
    const { body } = submission;
    setBusy(true);
    try {
      if (body.published) {
        const ids = new Set(body.items.map((r) => r.teamId));
        const restricted =
          snapshot.publication?.filter((r) => ids.has(r.teamId) && !r.visible) ?? [];
        if (restricted.length) {
          setError(
            pick([
              '以下队伍暂不可公开，请先核对授权。',
              'Check publication permission for these teams.',
            ]) +
              ' ' +
              restricted.map((r) => r.name).join('、'),
          );
          return;
        }
        const ok = await modal.confirm({
          title: pick([
            `确认整场发布 ${body.items.length} 条成绩？`,
            `Publish all ${body.items.length} results?`,
          ]),
          width: 780,
          okText: pick(['确认发布', 'Publish']),
          cancelText: pick(['返回编辑', 'Keep editing']),
          content: (
            <>
              {importWarning && <Alert type="warning" showIcon message={importWarning} />}
              <p>
                {pick([
                  '官网榜单、节目与团队荣誉将采用此次发布的成绩。首次公布时间和问询期限保持不变。',
                  'The public standings and linked records will reflect these results. The original release date and inquiry window are preserved.',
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
          ? pick(['整场成绩已发布', 'All results published'])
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
      } else {
        if (e instanceof ApiError && Array.isArray(e.details)) {
          const row = /^items\.(\d+)\./.exec(String(e.details[0]?.field));
          if (row && items[Number(row[1])]) select(Number(row[1]));
        }
        setError((e as Error).message);
      }
    } finally {
      setBusy(false);
    }
  };
  const change = (row: Row, field: string) => {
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
            disabled={stale || (!initial.length && !items.length)}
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
              <ResultDiff official={conflict.working} next={items} names={names} compareDraft />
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
                { value: 'true', label: pick(['发布全部成绩', 'Publish all results']) },
              ]}
            />
          </Form.Item>
          {publication && importWarning && (
            <Alert type="warning" showIcon message={importWarning} />
          )}
          {publication && correcting && (
            <Form.Item
              required
              label={pick([
                '公开更正说明（请勿填写私人问询信息）',
                'Public correction notice (exclude private information)',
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
              {current && (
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
                  optionFilterProp="label"
                  value={index}
                  options={list}
                  onChange={select}
                />
              </Form.Item>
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
                      typeof current.divisionCode === 'string' ? current.divisionCode : undefined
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
            </div>
          )}
        </Form>
      </div>
    </Drawer>
  );
}
