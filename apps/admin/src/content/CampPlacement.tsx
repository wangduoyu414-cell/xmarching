import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Alert, App, Button, DatePicker, Modal, Select, Space, Input } from 'antd';
import dayjs from 'dayjs';
import { useI18n } from '../i18n';
import { useApiErrorHandler } from '../errors';
import { request } from '../management/model';
import { useContentLocales, pickText, type LText } from './content';
import { useDialogGuard, type ReportDialogStatus } from './useDialogLeave';

interface Entry {
  articleId: string;
  title: string;
  eligible: boolean;
  locale?: string;
  startAt?: string;
  endAt?: string;
}
interface Slot {
  version: number;
  entries: Entry[];
  configured: boolean;
}
interface Candidate {
  id: string;
  title: LText;
  activity: unknown;
}
const route = 'articles/placements/camp-examples';
export function CampPlacement({ report }: { report: ReportDialogStatus }) {
  const { pick } = useI18n();
  const [slot, setSlot] = useState<Slot>();
  const { message } = App.useApp();
  const { locales, defaultLocale } = useContentLocales();
  const [dirty, edit] = useState(false);
  const [busy, setBusy] = useState(false);
  const [search, filter] = useState('');
  const [page, setPage] = useState(1);
  const errors = useApiErrorHandler();
  const leave = useDialogGuard(report, dirty, busy);
  const candidates = useQuery({
    queryKey: ['daily-content', 'article', 'examples', search, page],
    enabled: !!slot,
    gcTime: 0,
    queryFn: () =>
      request<{ items: Candidate[]; total: number }>('get', 'articles', {
        query: { q: search || undefined, page, pageSize: 20, status: 'PUBLISHED', channel: 'NEWS' },
      }),
  });
  const open = async () => {
    setBusy(true);
    try {
      setSlot(await request<Slot>('get', route));
    } catch (e) {
      errors(e);
    } finally {
      setBusy(false);
    }
  };
  const close = () => {
    setSlot(undefined);
    edit(false);
    filter('');
    setPage(1);
  };
  const save = async () => {
    if (!slot) return;
    setBusy(true);
    try {
      await request('put', route, {
        body: {
          version: slot.version,
          entries: slot.entries.map(({ articleId, locale, startAt, endAt }) => ({
            articleId,
            locale,
            startAt,
            endAt,
          })),
        },
      });
      void message.success(pick(['展示位置已更新', 'Placement updated']));
      close();
    } catch (e) {
      errors(e);
    } finally {
      setBusy(false);
    }
  };
  const entries = slot?.entries ?? [];
  const change = (items: Entry[]) => {
    if (slot) {
      setSlot({ ...slot, entries: items });
      edit(true);
    }
  };
  const patch = (i: number, values: Partial<Entry>) =>
    change(entries.map((e, index) => (index === i ? { ...e, ...values } : e)));
  const move = (i: number, d: number) => {
    const next = [...entries];
    next.splice(i + d, 0, ...next.splice(i, 1));
    change(next);
  };
  return (
    <>
      <Button loading={!slot && busy} onClick={open}>
        {pick(['学习营展示位置', 'Camp examples'])}
      </Button>
      {slot && (
        <Modal
          className="news-modal"
          title={pick(['学堂 · 学习营示例', 'Academy · Camp examples'])}
          open
          width={790}
          maskClosable={false}
          onCancel={() => leave(close)}
          confirmLoading={busy}
          okButtonProps={{
            disabled: entries.some((e) => !e.eligible) || (!dirty && slot.configured),
          }}
          okText={
            entries.length
              ? pick(['保存展示设置', 'Update placement'])
              : pick(['确认清空展示', 'Confirm empty placement'])
          }
          onOk={save}
        >
          <Alert
            type="info"
            showIcon
            message={pick([
              (slot.configured ? '已独立配置。' : '当前沿用标签。首次保存后按此处设置展示。') +
                '依次选取时段内前三篇有效资讯，时间按本机时区填写。移出展示会保留原稿。',
              'Shows the first three eligible stories in order. Times are local. Removing a story keeps the original.',
            ])}
          />
          <Space direction="vertical" style={{ display: 'flex', marginTop: 12 }}>
            <Input.Search
              allowClear
              maxLength={200}
              placeholder={pick(['按标题查找已发布资讯', 'Find published news'])}
              onSearch={(v) => {
                filter(v.trim());
                setPage(1);
              }}
            />
            <Space wrap>
              <Select
                style={{ width: 'min(360px,62vw)' }}
                loading={candidates.isFetching}
                placeholder={pick(['添加不带报名活动的资讯', 'Add news without registration'])}
                value={null}
                disabled={busy || entries.length >= 20}
                options={candidates.data?.items
                  .filter((r) => !r.activity && !entries.some((e) => e.articleId === r.id))
                  .map((r) => ({ value: r.id, label: pickText(r.title, defaultLocale) }))}
                onChange={(id) => {
                  const row = candidates.data?.items.find((r) => r.id === id);
                  if (row)
                    change([
                      ...entries,
                      {
                        articleId: row.id,
                        title: pickText(row.title, defaultLocale),
                        eligible: true,
                      },
                    ]);
                }}
              />
              <Button disabled={page <= 1} onClick={() => setPage(page - 1)}>
                {pick(['上一页', 'Previous'])}
              </Button>
              <Button
                disabled={page * 20 >= (candidates.data?.total ?? 0)}
                onClick={() => setPage(page + 1)}
              >
                {pick(['下一页', 'Next'])}
              </Button>
            </Space>
            {candidates.isError && <Alert type="error" message={candidates.error.message} />}
          </Space>
          <div className="news-results">
            {entries.map((e, i) => (
              <section key={e.articleId}>
                <Space wrap>
                  <b>
                    {i + 1}. {e.title}
                  </b>
                  {!e.eligible && (
                    <span>{pick(['已不可用，请移除', 'Unavailable. Remove this item.'])}</span>
                  )}
                  <Button
                    aria-label={pick([`上移第 ${i + 1} 篇`, `Move story ${i + 1} up`])}
                    size="small"
                    disabled={!i || busy}
                    onClick={() => move(i, -1)}
                  >
                    {pick(['上移', 'Up'])}
                  </Button>
                  <Button
                    size="small"
                    disabled={i === entries.length - 1 || busy}
                    onClick={() => move(i, 1)}
                  >
                    {pick(['下移', 'Down'])}
                  </Button>
                  <Button
                    size="small"
                    disabled={busy}
                    onClick={() => change(entries.filter((x) => x !== e))}
                  >
                    {pick(['移出展示', 'Remove from display'])}
                  </Button>
                </Space>
                <Space wrap style={{ marginTop: 10, display: 'flex' }}>
                  <Select
                    style={{ width: 145 }}
                    allowClear
                    placeholder={pick(['所有语言', 'All languages'])}
                    disabled={busy}
                    value={e.locale}
                    options={locales.map((l) => ({ value: l.code, label: l.name }))}
                    onChange={(locale) => patch(i, { locale })}
                  />
                  {(['startAt', 'endAt'] as const).map((k) => (
                    <DatePicker
                      key={k}
                      showTime
                      disabled={busy}
                      placeholder={
                        k === 'startAt'
                          ? pick(['不限开始时间', 'No start date'])
                          : pick(['不限结束时间', 'No end date'])
                      }
                      value={e[k] ? dayjs(e[k]) : null}
                      onChange={(v) => patch(i, { [k]: v?.toISOString() })}
                    />
                  ))}
                </Space>
              </section>
            ))}
          </div>
          {!entries.length && (
            <Alert
              type="warning"
              message={pick([
                '保存后隐藏示例区，仍保留所有原稿。',
                'Saving hides the section and keeps all stories.',
              ])}
            />
          )}
        </Modal>
      )}
    </>
  );
}
