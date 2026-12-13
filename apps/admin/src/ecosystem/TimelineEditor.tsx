import { ApiError } from '@xmarching/api-types';
import { isVideoLesson } from '@xmarching/timeline';
import {
  Alert,
  App,
  Button,
  ConfigProvider,
  Input,
  Popconfirm,
  Space,
  Tabs,
  Tag,
  Typography,
} from 'antd';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '../auth';
import { useApiErrorHandler } from '../errors';
import { useI18n } from '../i18n';
import { display, request, type Row } from '../management/model';
import { Timeline3DPreview, type PreviewControls } from './Timeline3DPreview';
import { CueFields, SegmentFields, StageFields } from './TimelineFields';
import { parseTimelinePreview } from './timeline-preview-model';
import {
  list,
  newCue,
  placeCue,
  practiceTemplate,
  publicationIssue,
  readDraft,
  readImport,
  savedSource,
  segmentIdIssue,
  serialize,
  timelineEndMs,
  validateCues,
  type CueKind,
} from './timeline-editor-model';
import './timeline-editor.css';

type Props = {
  lessonId: string;
  lesson: Row;
  row?: Row;
  changed: () => Promise<void>;
  onDirtyChange?: (dirty: boolean) => void;
  onBusyChange?: (busy: boolean) => void;
  previewOnly?: boolean;
  videoUrl?: string;
  videoPending?: boolean;
};

export function TimelineEditor({
  lessonId,
  lesson,
  row,
  changed,
  onDirtyChange,
  onBusyChange,
  previewOnly,
  videoUrl,
  videoPending,
}: Props) {
  const { pick, locale } = useI18n();
  const { can } = useAuth();
  const { message, modal } = App.useApp();
  const error = useApiErrorHandler();
  const writable = can('ecosystem_learning:write');
  const [edit, setEdit] = useState<{ text: string; version: unknown }>();
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState('cues');
  const [cueIndex, setCueIndex] = useState(0);
  const [segmentIndex, setSegmentIndex] = useState(0);
  const [duration, setDuration] = useState<{ url?: string; ms: number }>();
  const upload = useRef<HTMLInputElement>(null);
  const preview = useRef<PreviewControls>(null);
  const savedText = useMemo(() => savedSource(row), [row]);
  const text = edit?.text ?? savedText;
  const dirty = !!edit;
  const conflict = dirty && edit.version !== row?.version;
  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [onDirtyChange, dirty]);
  useEffect(() => {
    onBusyChange?.(busy);
  }, [onBusyChange, busy]);
  const parsed = useMemo(() => readDraft(text, locale), [text, locale]);
  const { draft } = parsed;
  const data = draft?.data;
  const cues = draft?.cues ?? [];
  const segments = list(data?.segments);
  const selected = Math.max(0, Math.min(cueIndex, cues.length - 1));
  const video = isVideoLesson(lesson.kind);
  const durationMs = duration && duration.url === videoUrl ? duration.ms : 0;
  // 单独缓存拍点表，编辑题目或提示不重建 Three.js 场景。
  const body = JSON.stringify(data);
  const result = useMemo(
    () => (body ? parseTimelinePreview(body, locale) : undefined),
    [body, locale],
  );
  const timeline = result?.ok ? result.timeline : undefined;
  const bpm = Number(data?.bpm) || 80;
  const limit = timelineEndMs(lesson, timeline, durationMs);
  const empty = !cues.length && !data;
  const issue =
    parsed.error || (result && !result.ok ? result.error : validateCues(cues, limit, locale));
  const segmentWarning = !video && segmentIdIssue(segments, locale);
  const publishWarning = draft && publicationIssue(lesson, draft, locale, videoPending);
  const canPublish =
    !!row && row.status === 'DRAFT' && !dirty && !issue && !empty && !publishWarning;
  const seek = (ms: number) => preview.current?.seek(ms);
  const stamp = () => preview.current?.stamp() ?? 0;
  function setText(value: string) {
    if (!writable || busy) return;
    setEdit(
      value === savedText
        ? undefined
        : { text: value, version: edit ? edit.version : row?.version },
    );
  }
  function replace(value: string) {
    setText(value);
    setCueIndex(0);
    setSegmentIndex(0);
    setTab('cues');
    seek(0);
  }
  function putCue(index: number, cue: Row) {
    if (!draft || !writable || busy) return;
    const next = placeCue(cues, index, cue);
    setCueIndex(next.index);
    setTab('cues');
    setText(serialize({ ...draft, cues: next.cues }));
  }
  function addCue(kind: CueKind) {
    const atMs = stamp();
    putCue(cues.length, newCue(kind, atMs, locale === 'en'));
  }

  async function run(publish = false) {
    if (!writable || !draft || busy || conflict || issue || (publish && !canPublish)) return;
    setBusy(true);
    try {
      if (publish && row)
        await request('post', 'timelines/{id}/publish', {
          keys: { id: String(row.id) },
          body: { version: row.version },
          idempotencyKey: crypto.randomUUID(),
        });
      else
        await request(row ? 'patch' : 'post', row ? 'timelines/{id}' : 'timelines', {
          keys: row ? { id: String(row.id) } : {},
          body: {
            ...draft,
            lessonId,
            ...(row ? { version: row.version, data: data ?? null } : {}),
          },
          idempotencyKey: crypto.randomUUID(),
        });
      message.success(
        publish ? pick(['已发布', 'Published']) : pick(['草稿已保存', 'Draft saved']),
      );
      await changed();
      setEdit(undefined);
    } catch (e) {
      error(e);
      if (
        e instanceof ApiError &&
        (e.code === 'VERSION_CONFLICT' || (!row && e.code === 'INVALID_STATE_TRANSITION'))
      )
        await changed();
    } finally {
      setBusy(false);
    }
  }

  async function importFile(file: File) {
    if (!writable || busy) return;
    if (file.size > 1024 * 1024) {
      message.error(pick(['文件不能超过 1 MiB', 'File must not exceed 1 MiB']));
      return;
    }
    setBusy(true);
    try {
      const value = readImport(await file.text(), locale);
      if (!value.draft) {
        message.error(value.error);
        return;
      }
      if (
        (dirty || !empty) &&
        !(await modal.confirm({
          title: pick(['用导入文件替换当前时间轴？', 'Replace the current timeline?']),
          content: dirty
            ? pick(['尚未保存的修改将被覆盖。', 'Unsaved edits will be lost.'])
            : file.name,
          okText: pick(['替换', 'Replace']),
          cancelText: pick(['保留当前内容', 'Keep current content']),
        }))
      )
        return;
      replace(serialize(value.draft));
    } catch (e) {
      error(e);
    } finally {
      setBusy(false);
    }
  }

  const common = { writable, bpm, seek };
  return (
    <section
      className="xm-tl-editor xm-tl-stack"
      aria-label={pick(['互动时间轴', 'Interactive timeline'])}
    >
      {!previewOnly && (
        <>
          <div className="xm-tl-toolbar">
            <Space wrap>
              <Tag>{display(row?.status ?? 'DRAFT', locale)}</Tag>
              <Typography.Text>
                {pick(['服务器版本', 'Saved version'])} {String(row?.version ?? '—')}
              </Typography.Text>
              <Typography.Text>
                {pick(['学员可见版本', 'Published version'])}{' '}
                {String(row?.publishedVersion ?? pick(['尚未发布', 'Unpublished']))}
              </Typography.Text>
              {dirty && <Tag color="orange">{pick(['未保存', 'Unsaved'])}</Tag>}
            </Space>
            {writable && (
              <Space wrap>
                {dirty && !conflict && (
                  <Popconfirm
                    title={pick(['放弃未保存的改动？', 'Discard unsaved edits?'])}
                    onConfirm={() => replace(savedText)}
                  >
                    <Button disabled={busy}>{pick(['还原', 'Revert'])}</Button>
                  </Popconfirm>
                )}
                <Button
                  type={canPublish ? 'default' : 'primary'}
                  loading={busy}
                  disabled={!!issue || empty || !dirty || conflict}
                  onClick={() => void run()}
                >
                  {pick(['保存草稿', 'Save draft'])}
                </Button>
                <Button
                  type={canPublish ? 'primary' : 'default'}
                  disabled={!canPublish || busy}
                  onClick={() => void run(true)}
                >
                  {pick(['审核并发布', 'Approve and publish'])}
                </Button>
              </Space>
            )}
          </div>
          {conflict ? (
            <Alert
              type="warning"
              showIcon
              message={pick([
                '服务器已有新版本。请先在高级 JSON 中复制本地改动，再加载最新版核对。',
                'A newer version is available. Copy local edits from JSON before reloading.',
              ])}
              action={
                <Button disabled={busy} onClick={() => replace(savedText)}>
                  {pick(['放弃本地改动并加载最新版', 'Discard edits and reload'])}
                </Button>
              }
            />
          ) : (
            <Typography.Text type="secondary">
              {pick([
                '试播使用当前编辑内容。审核发布前，学员仍看到已发布版本。',
                'Preview uses local edits. Learners keep the published version until approval.',
              ])}
            </Typography.Text>
          )}
        </>
      )}
      {issue && <Alert type="error" showIcon message={issue} />}
      {!previewOnly && segmentWarning && <Alert type="warning" showIcon message={segmentWarning} />}
      {!previewOnly && publishWarning && (!empty || video || lesson.kind === 'QUIZ') && (
        <Alert type="info" showIcon message={publishWarning} />
      )}
      {!previewOnly && empty && draft && writable && (
        <Space wrap>
          <Button
            disabled={busy}
            onClick={() => replace(serialize(practiceTemplate(lesson, locale)))}
          >
            {pick(['载入四拍练习模板', 'Load four-beat practice template'])}
          </Button>
          <Typography.Text type="secondary">
            {pick([
              '也可直接在空稿中添加互动点或拍段。',
              'Or start with an empty draft and add cues or segments.',
            ])}
          </Typography.Text>
        </Space>
      )}
      <div className={previewOnly ? 'xm-tl-full' : 'xm-tl-workspace'}>
        <div className="xm-tl-fields" hidden={previewOnly}>
          <Tabs
            activeKey={tab === 'cast' && !data ? 'cues' : tab}
            onChange={setTab}
            items={[
              { key: 'cues', label: pick(['互动点', 'Cues']) + ' (' + cues.length + ')' },
              { key: 'segments', label: pick(['拍段', 'Segments']) + ' (' + segments.length + ')' },
              ...(!video && data ? [{ key: 'cast', label: pick(['角色', 'Cast']) }] : []),
              { key: 'json', label: pick(['高级 JSON', 'JSON']) },
            ]}
          />
          {tab === 'json' ? (
            <div className="xm-tl-stack">
              {writable && (
                <>
                  <Button disabled={busy} onClick={() => upload.current?.click()}>
                    {pick(['导入 JSON 文件', 'Import JSON'])}
                  </Button>
                  <input
                    ref={upload}
                    hidden
                    type="file"
                    accept=".json,application/json"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (file) void importFile(file);
                    }}
                  />
                </>
              )}
              <Input.TextArea
                aria-label={pick(['时间轴 JSON', 'Timeline JSON'])}
                value={text}
                onChange={(e) => setText(e.target.value)}
                readOnly={!writable || busy}
                autoSize={{ minRows: 12, maxRows: 26 }}
                spellCheck={false}
              />
            </div>
          ) : draft ? (
            <ConfigProvider componentDisabled={!writable || busy}>
              {tab === 'cast' && data && !video ? (
                <StageFields
                  kind={lesson.kind}
                  data={data}
                  change={(next) => setText(serialize({ ...draft, data: next }))}
                />
              ) : tab === 'segments' ? (
                <SegmentFields
                  {...common}
                  data={data}
                  video={video}
                  selected={Math.max(0, Math.min(segmentIndex, segments.length - 1))}
                  select={setSegmentIndex}
                  change={(next) => setText(serialize({ ...draft, data: next }))}
                />
              ) : (
                <div className="xm-tl-stack">
                  {!data && !video && (
                    <Typography.Text type="secondary">
                      {pick([
                        '没有拍段时，学员按顺序直接答题。添加拍段后可按时间触发。',
                        'Without segments, learners answer in order. Add a segment for timed questions.',
                      ])}
                    </Typography.Text>
                  )}
                  {writable && (
                    <Space wrap>
                      <Button disabled={busy || cues.length >= 200} onClick={() => addCue('TEXT')}>
                        {pick(['添加提示', 'Add tip'])}
                      </Button>
                      <Button disabled={busy || cues.length >= 200} onClick={() => addCue('QUIZ')}>
                        {pick(['添加单选题', 'Add question'])}
                      </Button>
                      <Typography.Text type="secondary">
                        {pick(['在当前播放位置插入', 'Insert at playhead'])}
                      </Typography.Text>
                    </Space>
                  )}
                  <CueFields
                    {...common}
                    cues={cues}
                    selected={selected}
                    select={setCueIndex}
                    stamp={stamp}
                    change={(cue) => putCue(selected, cue)}
                    remove={() => {
                      setText(serialize({ ...draft, cues: cues.filter((_, i) => i !== selected) }));
                      setCueIndex(Math.max(0, selected - 1));
                    }}
                  />
                </div>
              )}
            </ConfigProvider>
          ) : (
            <Button onClick={() => setTab('json')}>{pick(['查看高级 JSON', 'Review JSON'])}</Button>
          )}
        </div>
        {draft && (
          <Timeline3DPreview
            ref={preview}
            lesson={lesson}
            videoUrl={videoUrl}
            onCueSelect={
              previewOnly
                ? undefined
                : (index) => {
                    setCueIndex(index);
                    setTab('cues');
                  }
            }
            cues={cues}
            timeline={timeline}
            durationMs={durationMs}
            onDuration={(ms) => setDuration({ url: videoUrl, ms })}
          />
        )}
      </div>
    </section>
  );
}
