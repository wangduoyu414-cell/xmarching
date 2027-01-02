import { useEffect, useRef, useState, type ComponentType } from 'react';
import { Alert, Button, Checkbox, Drawer, Empty, Input, Pagination, Space, Tag } from 'antd';
import { ApiError, unwrap } from '@xmarching/api-types';
import { WorkExchange } from '@xmarching/community-ui/work-exchange';
import { activeWorkspace, workLimit, type Workspace } from '@xmarching/community-ui/workspace';
import { call, client } from '../api';
import { useI18n } from '../i18n';
import { navigationOwner } from '../navigation-memory';
import { useDailyLeave } from './useDailyLeave';
import {
  eligiblePosition,
  matchesSave,
  samePosition,
  websiteChanges,
  websiteWork,
  type Change,
} from './website-work';
import { fieldLabel, matchesContent, type Field, type Value } from './website-fields';
import './WebsiteAgent.css';

type Props = {
  fields: Field[];
  locale: string;
  owner: string;
  full: boolean;
  close: () => void;
  refresh: () => Promise<Field[]>;
  Preview: ComponentType<{ field: Field; value?: Value; compact?: boolean }>;
};

const pageSize = 10;
export function WebsiteAgent({ fields, locale, owner, full, close, refresh, Preview }: Props) {
  const { pick, locale: ui, t } = useI18n();
  const [filter, search] = useState('');
  const [page, turn] = useState(1);
  const [selection, choose] = useState<Field[]>([]);
  const [job, begin] = useState<Workspace>();
  const [changes, review] = useState<Change[]>([]);
  const [checked, check] = useState<string[]>([]);
  const [results, report] = useState<Map<string, string>>();
  const [conflicts, setConflicts] = useState<Field[]>([]);
  const [conflictSlots, setConflictSlots] = useState<string[]>([]);
  const [confirmed, mark] = useState<string[]>([]);
  const [pending, setPending] = useState<Change[]>([]);
  const [done, progress] = useState(0);
  const summary = useRef<HTMLDivElement>(null);
  const notice = useRef<HTMLDivElement>(null);
  const [error, fault] = useState('');
  useEffect(() => {
    if (results) summary.current?.focus();
    else if (error) notice.current?.focus();
  }, [results, error]);
  const [busy, wait] = useState(false);
  const [expired, expire] = useState(false);
  const alive = useRef(false);
  const askClose = useDailyLeave(!!job && !results && !expired, busy);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  useEffect(() => {
    if (!job) return;
    const timer = setTimeout(
      () => expire(true),
      Math.max(0, Date.parse(job.expiresAt) - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [job]);
  const positions = fields.filter(
    (f) => eligiblePosition(f, full) && matchesContent(f, filter, 'all'),
  );
  const currentPage = Math.min(page, Math.max(1, Math.ceil(positions.length / pageSize)));
  const chosen = changes.filter((change) => checked.includes(change.field.slot));
  const replacing = chosen.filter((c) => c.field.draft).length;
  const connectionError = (e: unknown) => e instanceof ApiError && e.code === 'NETWORK_ERROR';
  const identity = async () => {
    const me = await call(() => client.GET('/api/admin/v1/auth/me'));
    if (!alive.current || navigationOwner(me) !== owner)
      throw new Error(
        pick(['账号或权限有变，请重新进入。', 'Account or access changed. Reopen this page.']),
      );
  };
  async function start() {
    if (busy || !selection.length) return;
    wait(true);
    fault('');
    try {
      const latest = await refresh();
      await identity();
      if (
        selection.some(
          (f) =>
            !samePosition(
              f,
              latest.find((row) => row.slot === f.slot),
            ),
        )
      ) {
        choose([]);
        fault(
          pick([
            '所选内容已变化，请按新版本重新选择。',
            'Content changed. Select the current versions.',
          ]),
        );
        return;
      }
      try {
        begin(websiteWork(locale, selection, full, Date.now()));
      } catch {
        fault(
          pick([
            '清单过大或含不可用位置，请减少所选项。',
            'Reduce the selection or remove unavailable items.',
          ]),
        );
      }
    } catch (err) {
      fault(connectionError(err) ? t('error.network') : (err as Error).message);
    } finally {
      wait(false);
    }
  }
  async function recheck() {
    if (!results || !pending.length || busy) return;
    wait(true);
    fault('');
    try {
      await identity();
      const rows = await refresh();
      await identity();
      const status = new Map(results);
      const verified = [...confirmed];
      const remaining = pending.filter((change) => {
        const slot = change.field.slot;
        const current = rows.find((row) => row.slot === slot);
        if (!matchesSave(change, current)) {
          status.set(
            slot,
            pick([
              '当前版本或内容与建议不符，请查看草稿。',
              'Version or content differs. Check the draft.',
            ]),
          );
          return true;
        }
        status.set(
          slot,
          pick(['草稿与建议一致', 'Draft matches']) + ' · v' + (change.field.version + 1),
        );
        verified.push(slot);
        return false;
      });
      const compare = new Set([...conflictSlots, ...remaining.map((c) => c.field.slot)]);
      setConflicts(rows.filter((row) => compare.has(row.slot) && !verified.includes(row.slot)));
      mark(verified);
      setPending(remaining);
      report(status);
    } catch (err) {
      fault(connectionError(err) ? t('error.network') : (err as Error).message);
    } finally {
      wait(false);
    }
  }
  async function save() {
    if (!job || !chosen.length || busy || results) return;
    if (!activeWorkspace(job, Date.now())) {
      expire(true);
      return;
    }
    wait(true);
    fault('');
    const status = new Map<string, string>();
    let sent = false;
    let retain = false;
    const saved: Change[] = [];
    const verified: string[] = [];
    let stop = pick(['未执行，请重新选取。', 'Skipped. Start a new batch.']);
    const verify = pick(['结果待核对，请重新核对草稿。', 'Unverified. Check the draft again.']);
    const stale = pick(['版本或来源已变，未保存。', 'Content changed. Skipped.']);
    try {
      const latest = await refresh();
      const current = (f: Field) => latest.find((row) => row.slot === f.slot);
      for (const change of chosen) {
        progress(status.size + 1);
        const { field, source, body } = change;
        const fresh = current(field);
        if (!samePosition(field, fresh) || (source && !samePosition(source, current(source)))) {
          status.set(field.slot, stale);
          continue;
        }
        await identity();
        if (!activeWorkspace(job, Date.now())) {
          stop = pick([
            '本批已过期，未执行。请重新选取。',
            'Batch expired. Skipped. Start a new batch.',
          ]);
          expire(true);
          break;
        }
        try {
          sent = true;
          const next = await unwrap(
            client.PUT('/api/admin/v1/website-content/{locale}/{slot}', {
              params: { path: { locale, slot: field.slot } },
              body,
            }),
          );
          status.set(field.slot, verify);
          if (!matchesSave(change, next)) break;
          saved.push(change);
        } catch (err) {
          if (err instanceof ApiError && err.code === 'VERSION_CONFLICT') {
            status.set(field.slot, stale);
            continue;
          }
          if (err instanceof ApiError && err.status === 400) {
            const detail = Array.isArray(err.details) ? err.details[0]?.message : undefined;
            status.set(field.slot, String(detail ?? err.message));
            continue;
          }
          status.set(
            field.slot,
            err instanceof ApiError && (err.status === 401 || err.status === 403)
              ? err.message
              : verify,
          );
          break;
        }
      }
      await identity();
      const readback = await refresh();
      setConflicts(readback.filter((row) => status.get(row.slot) === stale));
      for (const c of saved) {
        if (
          matchesSave(
            c,
            readback.find((f) => f.slot === c.field.slot),
          )
        ) {
          verified.push(c.field.slot);
          status.set(
            c.field.slot,
            pick(['已保存并回读草稿', 'Draft verified']) + ' · v' + (c.field.version + 1),
          );
        }
      }
    } catch (err) {
      retain = !sent && connectionError(err);
      fault(
        retain
          ? pick([
              '连接中断，尚未提交。勾选已保留，联网后可在有效期内再次确认保存。',
              'Offline. Nothing submitted. Your selection is kept. Reconnect and confirm before expiry.',
            ])
          : connectionError(err)
            ? pick([
                '连接中断。请联网后核对草稿，核对时不会重复提交。',
                'Connection lost. Check drafts after reconnecting. Checking never submits changes.',
              ])
            : (err as Error).message,
      );
    } finally {
      if (!retain) {
        for (const c of chosen) if (!status.has(c.field.slot)) status.set(c.field.slot, stop);
        setConflictSlots(
          chosen.filter((c) => status.get(c.field.slot) === stale).map((c) => c.field.slot),
        );
        setPending(chosen.filter((c) => status.get(c.field.slot) === verify));
        mark(verified);
        report(status);
      }
      progress(0);
      wait(false);
    }
  }
  return (
    <Drawer
      open
      width="min(760px, 100vw)"
      className="wc-editor wc-agent"
      title={pick(['Agent 批量改稿', 'Agent draft review']) + ' · ' + locale}
      closable={!busy}
      keyboard={!busy}
      maskClosable={!busy}
      onClose={() => askClose(close)}
      footer={
        <div className="wc-overview">
          <span role="status">
            {results
              ? pick(['官网未发布改动', 'No publication'])
              : job
                ? changes.length
                  ? pick(['已勾选', 'Checked']) + ' ' + chosen.length + ' / ' + changes.length
                  : pick(['等待本批建议', 'Waiting for proposal'])
                : pick(['已选择', 'Selected']) + ' ' + selection.length + ' / ' + workLimit}
          </span>
          <Space wrap>
            <Button autoInsertSpace={false} disabled={busy} onClick={() => askClose(close)}>
              {results ? pick(['完成', 'Done']) : pick(['关闭', 'Close'])}
            </Button>
            {results && !!pending.length && (
              <Button type="primary" loading={busy} onClick={recheck}>
                {pick(['重新核对草稿', 'Check drafts again'])}
              </Button>
            )}
            {!job && (
              <Button type="primary" loading={busy} disabled={!selection.length} onClick={start}>
                {pick(['生成本批清单', 'Prepare task'])}
              </Button>
            )}
            {!!changes.length && !results && (
              <Button
                type="primary"
                disabled={!chosen.length || expired}
                loading={busy}
                onClick={save}
              >
                {busy
                  ? pick(['正在保存', 'Saving']) + ' ' + done + ' / ' + chosen.length
                  : pick(['确认保存草稿', 'Save drafts']) + ' · ' + chosen.length}
              </Button>
            )}
          </Space>
        </div>
      }
    >
      {error && (
        <div ref={notice} tabIndex={-1}>
          <Alert type="error" message={error} />
        </div>
      )}
      {!job && (
        <>
          <p>
            {pick([
              '选择要交给本机 Agent 的位置。清单包含现有草稿、所选文案或故事、图片说明及对应的公开赛事选项。图片使用行号，原图留在站内。',
              'Select positions for the local agent. Includes current drafts, copy, stories, image descriptions and applicable public event choices. Images stay on the site.',
            ])}
          </p>
          <Input
            aria-label={pick(['查找可选位置', 'Find positions'])}
            placeholder={pick(['在当前筛选结果中查找', 'Find in current results'])}
            value={filter}
            allowClear
            onChange={(e) => {
              search(e.target.value);
              turn(1);
            }}
          />
          {!!selection.length && (
            <div className="wca-picked">
              {selection.map((f) => (
                <Tag
                  key={f.slot}
                  closable={!busy}
                  onClose={() => choose(selection.filter((item) => item.slot !== f.slot))}
                >
                  {fieldLabel(f)}
                </Tag>
              ))}
            </div>
          )}
          {!positions.length && (
            <Empty
              description={pick([
                '当前筛选下没有可选位置。请调整筛选或结束恢复原稿操作。',
                'No eligible positions. Check filters or pending resets.',
              ])}
            />
          )}
          {positions.slice((currentPage - 1) * pageSize, currentPage * pageSize).map((f) => {
            const picked = selection.some((item) => item.slot === f.slot);
            return (
              <Checkbox
                className="wca-row"
                key={f.slot}
                checked={picked}
                disabled={busy || (!picked && selection.length >= workLimit)}
                onChange={() =>
                  choose(
                    picked ? selection.filter((item) => item.slot !== f.slot) : [...selection, f],
                  )
                }
              >
                <strong>{fieldLabel(f)}</strong>
                <small>
                  {f.slot} · v{f.version}
                  {f.draft && pick([' · 已有草稿', ' · Existing draft'])}
                </small>
                <Preview field={f} value={f.draft ?? f.live} compact />
              </Checkbox>
            );
          })}
          <Pagination
            current={currentPage}
            total={positions.length}
            pageSize={pageSize}
            hideOnSinglePage
            showSizeChanger={false}
            simple
            onChange={turn}
          />
        </>
      )}
      {job && !results && (
        <>
          <p>
            {pick(['批次', 'Batch'])} {job.batch.slice(0, 8)} · {selection.length}{' '}
            {pick(['项，有效至', 'items, valid until'])}{' '}
            {new Date(job.expiresAt).toLocaleTimeString()}
          </p>
          {expired && (
            <Alert
              type="warning"
              message={pick(['本批已过期。请关闭后重新选择。', 'Expired. Close and start again.'])}
            />
          )}
          {!changes.length && !expired && (
            <>
              <p>
                {pick([
                  '保持本页打开。让本机 xmarching-workspace 处理清单，载入建议后逐项核对。保存只更新草稿。',
                  'Keep this panel open. Use xmarching-workspace locally, then review each suggestion. Saving only updates drafts.',
                ])}
              </p>
              <WorkExchange
                job={job}
                english={ui === 'en'}
                receive={(edits) => {
                  const next = websiteChanges(job, selection, edits);
                  fault(next.length ? '' : pick(['未发现内容变化。', 'No changes found.']));
                  review(next);
                }}
              />
              <ol className="wca-list">
                {selection.map((f) => (
                  <li key={f.slot}>
                    {fieldLabel(f)} · {f.slot}
                  </li>
                ))}
              </ol>
            </>
          )}
          {!!changes.length && (
            <Alert
              type={replacing ? 'warning' : 'info'}
              message={
                replacing
                  ? pick(['将替换已有草稿', 'Existing drafts to replace']) + ' · ' + replacing
                  : pick([
                      '勾选同意的建议。未勾选的位置保持原样。',
                      'Check suggestions to accept. Unchecked positions stay unchanged.',
                    ])
              }
            />
          )}
        </>
      )}
      {results && (
        <div ref={summary} tabIndex={-1} className="wca-receipt" role="status">
          <b>
            {confirmed.length === chosen.length
              ? pick(['全部草稿已核对', 'All drafts verified'])
              : confirmed.length
                ? pick(['部分草稿已核对', 'Some drafts verified'])
                : pick(['暂无已核对草稿', 'No drafts verified'])}{' '}
            · {confirmed.length} / {chosen.length}
          </b>
          <span>
            {pick(['未选择', 'Not selected'])} {changes.length - chosen.length} ·{' '}
            {pick(['需复查', 'Check again'])} {chosen.length - confirmed.length}
          </span>
        </div>
      )}
      {changes.map(({ field, preview }) => (
        <section className="wca-diff" key={field.slot}>
          <Checkbox
            checked={checked.includes(field.slot)}
            disabled={busy || !!results || expired}
            onChange={(e) =>
              check(
                e.target.checked
                  ? [...checked, field.slot]
                  : checked.filter((slot) => slot !== field.slot),
              )
            }
          >
            <strong>{fieldLabel(field)}</strong> · v{field.version}
          </Checkbox>
          <small>{field.slot}</small>
          {results && (
            <p
              role="status"
              className={
                confirmed.includes(field.slot)
                  ? 'wca-saved'
                  : results.has(field.slot)
                    ? 'wca-warn'
                    : 'wca-held'
              }
            >
              {results.get(field.slot) ?? pick(['未选择，保持原样', 'Not selected'])}
            </p>
          )}
          <div className="wca-pair">
            <div>
              <h4>
                {results
                  ? pick(['选取时内容', 'At selection'])
                  : field.draft
                    ? pick(['已有草稿 · 保存将替换', 'Existing draft · will be replaced'])
                    : pick(['原内容', 'Before'])}
              </h4>
              <Preview field={field} value={field.draft ?? field.live} />
            </div>
            <div>
              <h4>{pick(['Agent 建议', 'Proposed'])}</h4>
              <Preview field={field} value={preview} />
            </div>
          </div>
          {conflicts
            .filter((row) => row.slot === field.slot)
            .map((row) => (
              <div key={row.slot}>
                <h4>
                  {row.draft
                    ? pick(['当前草稿', 'Current draft'])
                    : pick(['当前内容', 'Current content'])}{' '}
                  · v{row.version}
                </h4>
                <Preview field={row} value={row.draft ?? row.live} />
              </div>
            ))}
        </section>
      ))}
    </Drawer>
  );
}
