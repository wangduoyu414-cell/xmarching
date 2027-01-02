import { ApiError } from '@xmarching/api-types';
import { WorkExchange } from '@xmarching/community-ui/work-exchange';
import { activeWorkspace, makeWorkspace, type Workspace } from '@xmarching/community-ui/workspace';
import { Alert, Button, Checkbox, Input, Modal } from 'antd';
import { useEffect, useState } from 'react';
import {
  describeTemplate,
  type Template,
  parseDrafts,
  reason,
  type Kind,
  type DraftRow,
} from './create';
import { call, client } from '../api';
import { valid, type Row } from './model';

async function loadTemplate(kind: Kind, id: string): Promise<Template> {
  const params = { path: { id } };
  if (kind === 'article') {
    const { categoryCode } = await call(() =>
      client.GET('/api/admin/v1/articles/{id}', { params }),
    );
    return { kind, categoryCode };
  }
  if (kind === 'course') {
    const { track, level } = await call(() => client.GET('/api/admin/v1/courses/{id}', { params }));
    return { kind, track, level };
  }
  const { seasonId, timezone, country, city } = await call(() =>
    client.GET('/api/admin/v1/events/{id}', { params }),
  );
  return { kind, seasonId, timezone, country, city };
}

type Props = { kind: Kind; source: Row; check: () => Promise<void>; close: () => void };
type Draft = { job: Workspace; template: Template };
export function NewDrafts({ kind, source, check, close }: Props) {
  const [text, change] = useState('');
  const [draft, prepare] = useState<Draft>();
  const [items, edit] = useState<DraftRow[]>([]);
  const [review, setReview] = useState(false);
  const [approved, select] = useState<number[]>([]);
  const [receipts, report] = useState<Record<number, string>>({});
  const [locked, lock] = useState(false);
  const [busy, wait] = useState(false);
  const [expired, expire] = useState(false);
  const [error, fail] = useState('');
  const [confirm, context] = Modal.useModal();
  const done = Object.keys(receipts).length > 0 && !busy;
  const label = { article: '新闻', event: '赛事', course: '课程' }[kind];
  useEffect(() => {
    if (!draft) return;
    const timer = setTimeout(
      () => expire(true),
      Math.max(0, Date.parse(draft.job.expiresAt) - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [draft]);
  function leave() {
    if (busy) return;
    if (!done && !expired && (text || draft)) {
      confirm.confirm({
        title: locked ? '请先按网址标识核对已创建的草稿。确认关闭？' : '放弃本批尚未创建的内容？',
        okText: '放弃',
        cancelText: '继续编辑',
        onOk: close,
      });
    } else close();
  }
  async function next() {
    wait(true);
    fail('');
    try {
      const rows = parseDrafts(kind, text);
      await check();
      const template = await loadTemplate(kind, source.id);
      const receipt = await call(() =>
        client.POST('/api/admin/v1/assistance/{scene}/prepare', {
          params: { path: { scene: kind } },
          body: {
            items: [{ id: source.id, revision: source.revision }],
            drafts: rows.map(({ slug, title, startAt, endAt }) => ({
              slug,
              title,
              startAt,
              endAt,
            })),
          },
        }),
      );
      const job = makeWorkspace(
        `new_${kind}`,
        'zh-CN',
        rows.map(({ title, text }, i) => ({
          kind: 'text',
          label: '新建' + label + ' · ' + title,
          version: 1,
          text,
          max: 600,
          position: 'draft-' + (i + 1),
        })),
        Date.now(),
      );
      edit(rows);
      prepare({ job: { ...job, ...receipt }, template });
    } catch (e) {
      fail(
        e instanceof Error && !(e instanceof ApiError) && e.message !== 'ACCOUNT_CHANGED'
          ? e.message
          : reason(e),
      );
    } finally {
      wait(false);
    }
  }
  async function save() {
    if (!draft || busy || done) return;
    wait(true);
    fail('');
    try {
      await check();
      if (!activeWorkspace(draft.job, Date.now())) {
        expire(true);
        return;
      }
      lock(true);
      const changes = [...approved]
        .sort((a, b) => a - b)
        .map((i) => ({ row: i + 1, value: items[i].text.trim() }));
      const response = await call(() =>
        client.POST('/api/admin/v1/assistance/{scene}/create', {
          params: { path: { scene: kind } },
          body: { batch: draft.job.batch, changes },
        }),
      );
      report(
        Object.fromEntries(
          approved.map((i) => [
            i,
            response.saved.includes(i + 1) ? '已建草稿' : '已跳过，请核对网址标识与字段',
          ]),
        ),
      );
    } catch (e) {
      fail(reason(e));
    } finally {
      wait(false);
    }
  }
  return (
    <Modal
      open
      className="staff-assistant"
      width={620}
      title={'批量新建' + label + '草稿'}
      onCancel={leave}
      maskClosable={false}
      closable={!busy}
      keyboard={!busy}
      footer={
        <div className="staff-actions">
          <Button disabled={busy} onClick={leave}>
            {done ? '回到列表' : '取消'}
          </Button>
          {!draft ? (
            <Button type="primary" disabled={!text.trim()} loading={busy} onClick={next}>
              检查清单
            </Button>
          ) : (
            !done &&
            !expired &&
            (review ? (
              <Button type="primary" loading={busy} disabled={!approved.length} onClick={save}>
                {locked && !busy ? '重试并核对回执' : '创建草稿'} · {approved.length}
              </Button>
            ) : (
              <Button type="primary" onClick={() => setReview(true)}>
                手动核对
              </Button>
            ))
          )}
        </div>
      }
    >
      {context}
      <div className="staff-main">
        <p>参照记录 {source.title}</p>
        {error && <p role="alert">{error}</p>}
        {!draft ? (
          <>
            <p>
              从表格粘贴，或使用竖线分隔。每行一条，最多 20 条。网址标识仅用小写字母、数字和连字符。
            </p>
            <label>
              网址标识 | 标题 | 简述{kind === 'event' ? ' | 开始时间 | 结束时间' : ''}
              <Input.TextArea
                value={text}
                rows={6}
                maxLength={20000}
                disabled={busy}
                onChange={(e) => change(e.target.value)}
                placeholder={
                  'spring-a | 春季练习 | 整理合奏练习要点' +
                  (kind === 'event' ? ' | 2027-03-10T10:00+08:00 | 2027-03-10T16:00+08:00' : '')
                }
              />
            </label>
          </>
        ) : (
          <>
            <Alert type="info" showIcon message={describeTemplate(draft.template)} />
            {expired && !done ? (
              <p role="alert">本批已到期，请先在原列表按网址标识核对，再重新选择。</p>
            ) : !review ? (
              <>
                <p>
                  可将 {items.length} 条标题与简述交给本机助手。时间、网址标识和模板信息留在网站。
                </p>
                <WorkExchange
                  job={draft.job}
                  receive={(edits) => {
                    if (!activeWorkspace(draft.job, Date.now())) return;
                    edit((rows) =>
                      rows.map((row, i) => {
                        const proposed = edits.find((e) => e.row === i + 1);
                        return proposed?.kind === 'text' ? { ...row, text: proposed.value } : row;
                      }),
                    );
                    setReview(true);
                  }}
                />
              </>
            ) : (
              <>
                <p role="status">
                  {done
                    ? '逐项查看回执，创建成功的草稿可在原列表编辑。'
                    : busy
                      ? '正在逐条创建，请保持页面打开。'
                      : '逐项勾选后只创建新草稿，发布需另行确认。'}
                </p>
                {items.map((row, i) => (
                  <div className="staff-row staff-review" key={row.slug}>
                    <Checkbox
                      disabled={locked || busy || done || !valid(row.text, '')}
                      checked={approved.includes(i)}
                      onChange={(e) =>
                        select(
                          e.target.checked ? [...approved, i] : approved.filter((v) => v !== i),
                        )
                      }
                    >
                      {i + 1} · {row.title}
                    </Checkbox>
                    <p>{row.slug}</p>
                    {row.startAt && (
                      <p>
                        {row.startAt} 至 {row.endAt}
                      </p>
                    )}
                    {draft.job.items[i].kind === 'text' && draft.job.items[i].text !== row.text && (
                      <p>原简述 {draft.job.items[i].text || '未填写'}</p>
                    )}
                    <Input.TextArea
                      aria-label={row.title + '简述'}
                      value={row.text}
                      disabled={locked || busy || done}
                      maxLength={600}
                      autoSize={{ minRows: 2, maxRows: 6 }}
                      onChange={(e) => {
                        edit(
                          items.map((prev, k) =>
                            i === k ? { ...prev, text: e.target.value } : prev,
                          ),
                        );
                        select(approved.filter((v) => v !== i));
                      }}
                    />
                    {!valid(row.text, '') && <p>请填写单行纯文本简述。</p>}
                    {(receipts[i] || done) && (
                      <strong>{receipts[i] || (approved.includes(i) ? '未执行' : '未勾选')}</strong>
                    )}
                  </div>
                ))}
              </>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
