import {
  ArrowRightOutlined,
  CheckCircleOutlined,
  DownloadOutlined,
  ReloadOutlined,
} from '@ant-design/icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { App, Button, Checkbox, Drawer, Input, Select, Spin } from 'antd';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { activeWorkspace, type ProposedEdit } from '@xmarching/community-ui/workspace';
import { WorkExchange } from '@xmarching/community-ui/work-exchange';
import { call, client } from '../api';
import { useAuth } from '../auth';
import { NewDrafts } from './NewDrafts';
import { navigationOwner } from '../navigation-memory';
import {
  categories,
  createBatch,
  exportReport,
  isCopy,
  problem,
  tasks,
  valid,
  type Batch,
  type Result,
  type Scene,
} from './model';
import './assistant.css';

type Props = { owner: string; scenes: Scene[]; close: () => void };
export default function Assistant({ owner, scenes, close }: Props) {
  const { pathname } = useLocation();
  const { can } = useAuth();
  const [creating, setCreating] = useState(false);
  const { modal } = App.useApp();
  const [scene, select] = useState(
    () =>
      scenes.find((key) => tasks[key][2] === pathname) ??
      (scenes.includes('report') ? 'report' : scenes[0]),
  );
  const [page, paginate] = useState(1);
  const [chosen, choose] = useState<string[]>([]);
  const [batch, setBatch] = useState<Batch>();
  const [values, edit] = useState<Record<number, string>>({});
  const [approved, approve] = useState<number[]>([]);
  const [result, finish] = useState<Result>();
  const [busy, wait] = useState(false);
  const [expired, expire] = useState(false);
  const [error, fail] = useState('');
  const [reviewing, review] = useState(false);
  const [title, description, path] = tasks[scene];
  const copy = isCopy(scene);
  const kind = scene === 'article' || scene === 'event' || scene === 'course' ? scene : undefined;
  const canCreate =
    kind && (can(kind + ':write') || (kind === 'article' && can('article:content')));
  const cache = useQueryClient();
  const top = useRef<HTMLDivElement>(null);
  const job = batch?.job;
  const pageData = useQuery({
    queryKey: ['assistance', 'records', owner, scene, page],
    queryFn: async ({ signal }) => {
      await checkAccount();
      return call(
        () =>
          client.GET('/api/admin/v1/assistance/{scene}', {
            params: { path: { scene }, query: { page } },
            cache: 'no-store',
            signal,
          }),
        signal,
      );
    },
    enabled: !batch && !creating,
    retry: false,
    refetchOnWindowFocus: false,
    gcTime: 0,
  });
  const rows = pageData.data?.items ?? [];
  const selection = rows.filter((r) => chosen.includes(r.revision));
  const selected = approved.filter((n) => valid(values[n] ?? '', batch?.rows[n - 1].text ?? ''));
  useEffect(() => {
    if (!job || result) return;
    const timer = setTimeout(
      () => expire(true),
      Math.max(0, Date.parse(job.expiresAt) - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [job, result]);
  useEffect(() => {
    top.current?.scrollIntoView({ block: 'start' });
  }, [job, reviewing, result, scene, page]);
  async function checkAccount() {
    const me = await call(() => client.GET('/api/admin/v1/auth/me', { cache: 'no-store' }));
    if (navigationOwner(me) !== owner) throw new Error('ACCOUNT_CHANGED');
  }
  function reset() {
    choose([]);
    setBatch(undefined);
    edit({});
    approve([]);
    finish(undefined);
    expire(false);
    review(false);
    fail('');
  }
  function confirmExit(done: () => void) {
    if (busy) return;
    if (!batch || result || expired) {
      done();
      return;
    }
    modal.confirm({
      title: '结束本批工作？',
      content: '未保存的编辑将丢失，助手不会自动提交。',
      okText: '结束本批',
      cancelText: '继续核对',
      onOk: done,
    });
  }
  async function start() {
    wait(true);
    fail('');
    try {
      await checkAccount();
      const items = selection.map(({ id, revision }) => ({ id, revision }));
      const receipt = await call(() =>
        client.POST('/api/admin/v1/assistance/{scene}/prepare', {
          params: { path: { scene } },
          body: { items },
        }),
      );
      setBatch(createBatch(scene, selection, receipt));
    } catch (e) {
      fail(problem(e));
    } finally {
      wait(false);
    }
  }
  function preview(edits: ProposedEdit[]) {
    if (!job || busy || reviewing || !activeWorkspace(job, Date.now())) return;
    const data: Record<number, string> = {};
    for (const e of edits) if (e.kind === 'text') data[e.row] = e.value;
    edit(data);
    approve([]);
    review(true);
    fail('');
  }
  async function save() {
    if (!job || busy || !selected.length || !activeWorkspace(job, Date.now())) return;
    wait(true);
    fail('');
    try {
      await checkAccount();
      const changes = selected
        .sort((a, b) => a - b)
        .map((row) => ({ row, value: values[row].trim() }));
      const response = await call(() =>
        client.POST('/api/admin/v1/assistance/{scene}/save', {
          params: { path: { scene } },
          body: { batch: job.batch, changes },
        }),
      );
      finish(response);
      void cache.invalidateQueries({ queryKey: ['assistance', 'records', owner] });
    } catch (e) {
      fail(problem(e));
    } finally {
      wait(false);
    }
  }
  function back() {
    reset();
    void pageData.refetch();
  }
  const options = categories
    .map(([label, keys]) => ({
      label,
      options: keys
        .filter((k) => scenes.includes(k))
        .map((value) => ({ value, label: tasks[value][0] })),
    }))
    .filter((group) => group.options.length);
  const step = result ? 3 : reviewing ? 2 : batch ? 1 : 0;
  return (
    <Drawer
      open
      title="工作助手"
      className="staff-assistant"
      width="min(700px,100vw)"
      onClose={() => {
        if (!creating) confirmExit(close);
      }}
      closable={!busy && !creating}
      keyboard={!busy && !creating}
      maskClosable={!busy && !creating}
      footer={
        <div className="staff-footer">
          {error && <p role="alert">{error}</p>}
          <div className="staff-actions">
            {!batch ? (
              <>
                <span>已选 {selection.length} / 20</span>
                <Button
                  type="primary"
                  disabled={!selection.length || pageData.isError || pageData.isFetching}
                  loading={busy}
                  onClick={start}
                >
                  生成清单 <ArrowRightOutlined />
                </Button>
              </>
            ) : result || expired ? (
              <>
                <Button onClick={back}>刷新列表</Button>
                <Button type="primary" onClick={close}>
                  完成
                </Button>
              </>
            ) : (
              <>
                <Button disabled={busy} onClick={() => confirmExit(back)}>
                  重新选择
                </Button>
                {reviewing ? (
                  <Button
                    type="primary"
                    loading={busy}
                    disabled={!selected.length || selected.length !== approved.length}
                    onClick={save}
                  >
                    {copy ? '保存改稿' : '保存个人意见'} · {selected.length}
                  </Button>
                ) : (
                  <Button
                    type="primary"
                    onClick={() =>
                      preview(
                        batch.rows.map((r, i) => ({
                          kind: 'text',
                          value: r.suggestion,
                          row: i + 1,
                        })),
                      )
                    }
                  >
                    {copy ? '手动改写' : '按规则生成建议'}
                  </Button>
                )}
              </>
            )}
          </div>
        </div>
      }
    >
      <div className="staff-main" ref={top} tabIndex={-1}>
        <ol className="staff-steps">
          {['选记录', '交给助手', '逐项核对', '查看回执'].map((label, i) => (
            <li key={label} aria-current={step === i ? 'step' : undefined} data-past={step > i}>
              <b>{i + 1}</b>
              {label}
            </li>
          ))}
        </ol>
        {!batch ? (
          <div className="staff-actions">
            <Select
              aria-label="选择工作场景"
              virtual={false}
              popupClassName="staff-menu"
              listHeight={220}
              value={scene}
              disabled={busy}
              options={options}
              onChange={(s) => {
                reset();
                select(s);
                paginate(1);
              }}
            />
            <Button
              icon={<ReloadOutlined />}
              loading={pageData.isFetching}
              disabled={busy}
              onClick={back}
            >
              刷新
            </Button>
          </div>
        ) : (
          <h2>
            {title} · {batch.rows.length} 项
          </h2>
        )}
        <p className="staff-intent">
          {!batch && description + '。'}
          {copy ? '只保存中文摘要改稿，公开版本保持原样。' : '意见仅本人可见，原业务状态保持不变。'}
          {reviewing && !result && '编辑后需重新勾选。'}
        </p>
        {!batch ? (
          <>
            {pageData.isError ? (
              <p role="alert">{problem(pageData.error)}</p>
            ) : pageData.isPending ? (
              <Spin />
            ) : rows.length ? (
              <>
                <div className="staff-actions">
                  <Checkbox
                    checked={selection.length === rows.length}
                    indeterminate={!!selection.length && selection.length !== rows.length}
                    disabled={busy}
                    onChange={(e) => choose(e.target.checked ? rows.map((r) => r.revision) : [])}
                  >
                    选择本页
                  </Checkbox>
                  <span>
                    第 {page} 页 · {rows.length} 项
                  </span>
                </div>
                <div className="staff-list">
                  {rows.map((r) => (
                    <div
                      className="staff-row"
                      key={r.id}
                      data-selected={chosen.includes(r.revision)}
                    >
                      <Checkbox
                        checked={chosen.includes(r.revision)}
                        disabled={busy}
                        onChange={(e) =>
                          choose(
                            e.target.checked
                              ? [...chosen, r.revision]
                              : chosen.filter((x) => x !== r.revision),
                          )
                        }
                      >
                        <strong>{r.title || '未填写中文标题'}</strong>
                        <span className="staff-meta">{r.fact}</span>
                        {copy && <span className="staff-original">{r.text || '尚无中文摘要'}</span>}
                        {r.note && !copy && (
                          <span className="staff-note">
                            {r.stale ? '原记录已变化 · 上次意见' : '我的意见'} {r.note}
                          </span>
                        )}
                      </Checkbox>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <p className="staff-empty">暂无可处理的{title}记录</p>
            )}
            {canCreate && kind && selection.length === 1 && !pageData.isError && (
              <Button onClick={() => setCreating(true)} disabled={busy}>
                参照所选记录批量新建草稿
              </Button>
            )}
            {creating && canCreate && kind && selection.length === 1 && (
              <NewDrafts
                source={selection[0]}
                kind={kind}
                check={checkAccount}
                close={() => {
                  setCreating(false);
                  back();
                  top.current?.focus({ preventScroll: true });
                }}
              />
            )}
            {(page > 1 || pageData.data?.more) && (
              <div className="staff-actions">
                <Button
                  disabled={busy || page < 2}
                  onClick={() => {
                    choose([]);
                    paginate(page - 1);
                  }}
                >
                  上一页
                </Button>
                <span>换页后重新选择</span>
                <Button
                  disabled={busy || !pageData.data?.more}
                  onClick={() => {
                    choose([]);
                    paginate(page + 1);
                  }}
                >
                  下一页
                </Button>
              </div>
            )}
          </>
        ) : result ? (
          <>
            <div className="staff-receipt" role="status">
              <CheckCircleOutlined /> 已保存 {result.saved.length} 项 · 跳过 {result.skipped.length}{' '}
              项
            </div>
            {result.skipped.length > 0 && (
              <p>
                第 {result.skipped.join('、')}{' '}
                项已变化或与原稿相同。请刷新后重选，旧改稿请在原业务页面核对版本。
              </p>
            )}
            {result.saved.map((n) => (
              <div className="staff-row" key={n}>
                <strong>
                  {n} · {batch.rows[n - 1].title}
                </strong>
                <p>{values[n]}</p>
              </div>
            ))}
          </>
        ) : expired ? (
          <p role="alert">已超过 30 分钟，请刷新列表后重新选择。</p>
        ) : reviewing ? (
          <>
            {batch.rows.map((r, i) => {
              const n = i + 1,
                value = values[n] ?? '',
                ready = valid(value, r.text);
              return (
                <div
                  className="staff-row staff-review"
                  data-selected={approved.includes(n)}
                  key={r.id}
                >
                  <Checkbox
                    checked={approved.includes(n)}
                    disabled={!ready || busy}
                    onChange={(e) =>
                      approve(e.target.checked ? [...approved, n] : approved.filter((k) => k !== n))
                    }
                  >
                    <strong>
                      {n} · {r.title}
                    </strong>
                  </Checkbox>
                  {!copy && <span className="staff-meta">{r.fact}</span>}
                  {copy ? (
                    <span className="staff-original">原摘要 {r.text || '未填写'}</span>
                  ) : (
                    r.note && (
                      <details>
                        <summary>
                          {r.stale ? '原记录已变化 · 查看上次意见' : '查看上次意见'}
                        </summary>
                        <p>{r.note}</p>
                      </details>
                    )
                  )}
                  <Input.TextArea
                    aria-label={'第 ' + n + ' 项建议'}
                    value={value}
                    disabled={busy}
                    maxLength={600}
                    autoSize={{ minRows: 2, maxRows: 7 }}
                    placeholder={copy ? '填写新的中文摘要' : '填写个人复核意见'}
                    onChange={(e) => {
                      edit({ ...values, [n]: e.target.value });
                      approve(approved.filter((k) => k !== n));
                    }}
                  />
                  {!ready && value && (
                    <span role="alert">请使用与原稿不同的单行纯文本，去掉尖括号和控制字符。</span>
                  )}
                </div>
              );
            })}
          </>
        ) : (
          <>
            <p>
              清单有效至 {new Date(batch.job.expiresAt).toLocaleTimeString('zh-CN')}。
              {copy
                ? '交接标题和当前中文摘要。'
                : '交接所选记录的状态和必要统计，个人意见留在网站。'}
            </p>
            <WorkExchange key={batch.job.batch} job={batch.job} receive={preview} />
            <details>
              <summary>检查交给本机 Agent 的内容</summary>
              {batch.job.items.map((r) => (
                <p key={r.row}>
                  {r.row} · {r.label} {r.kind === 'text' && r.text}
                </p>
              ))}
            </details>
          </>
        )}
        {!batch || result ? (
          <Link to={path} onClick={close} className="staff-link">
            前往原业务页面 <ArrowRightOutlined />
          </Link>
        ) : null}
        {batch && !expired && !copy && (
          <Button
            icon={<DownloadOutlined />}
            onClick={() => exportReport(scene, batch.rows, values)}
          >
            导出本批核对清单
          </Button>
        )}
      </div>
    </Drawer>
  );
}
