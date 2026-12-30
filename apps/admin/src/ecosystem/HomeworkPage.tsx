import { TeachingReportsPanel } from './TeachingReportsPanel';
import { HomeworkEditor } from './HomeworkEditor';
import { sectionDisplay } from './homework-editor-model';
import { eventTime } from '../events/EventFields';
import { ReferenceSelect } from '../management/Fields';
import { PageContainer } from '@ant-design/pro-components';
import {
  Alert,
  App,
  Button,
  Card,
  Flex,
  Input,
  InputNumber,
  List,
  Select,
  Space,
  Tabs,
  Typography,
} from 'antd';
import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../auth';
import { useI18n } from '../i18n';
import { useApiErrorHandler } from '../errors';
import { uploadFile } from '../content/content';
import { ResourceTable } from '../management/Resources';
import { display, isRow, request, rowsOf, type Row } from '../management/model';
const permission = 'ecosystem_learning:write';
type Mark = { kind: 'circle' | 'arrow'; x: number; y: number; x2?: number; y2?: number };
function readMarks(raw: unknown): Mark[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((s) => {
    try {
      const m: unknown = JSON.parse(String(s));
      return isRow(m) && ['circle', 'arrow'].includes(String(m.kind)) ? [m as Mark] : [];
    } catch {
      return [];
    }
  });
}
function ReviewPanel({ row }: { row: Row }) {
  const { pick } = useI18n(),
    { can } = useAuth(),
    { message } = App.useApp(),
    error = useApiErrorHandler();
  const video = useRef<HTMLVideoElement>(null),
    file = useRef<HTMLInputElement>(null),
    start = useRef<{ x: number; y: number } | null>(null);
  const [body, setBody] = useState(''),
    [seconds, setSeconds] = useState(0),
    [end, setEnd] = useState<number | null>(null),
    [count, setCount] = useState<number | null>(null),
    [set, setSet] = useState(''),
    [tags, setTags] = useState<string[]>([]),
    [marks, setMarks] = useState<Mark[]>([]),
    [drawing, setDrawing] = useState<'circle' | 'arrow' | null>(null),
    [audio, setAudio] = useState<string>(),
    [busy, setBusy] = useState(false);
  const id = String(row.id),
    keys = { id };
  const media = useQuery({
    queryKey: ['desk', 'homework-media', id],
    queryFn: () => request<Row>('get', 'homework-submissions/{id}/media', { keys }),
  });
  const comments = useQuery({
    queryKey: ['desk', 'homework-comments', id],
    queryFn: () =>
      request<Row>('get', 'homework-submissions/{id}/comments', { keys, query: { pageSize: 100 } }),
  });
  const skills = useQuery({
    queryKey: ['desk', 'homework-skills'],
    queryFn: () => request<Row>('get', 'skill-nodes', { query: { pageSize: 100 } }),
  });
  async function save() {
    setBusy(true);
    try {
      await request('post', 'homework-submissions/{id}/comments', {
        keys,
        idempotencyKey: crypto.randomUUID(),
        body: {
          body,
          anchor: {
            startMs: Math.round(seconds * 1000),
            ...(end == null ? {} : { endMs: Math.round(end * 1000) }),
            ...(count == null ? {} : { count }),
            ...(set ? { set } : {}),
            shapes: marks.map((m) => JSON.stringify(m)),
          },
          skillTags: tags,
          ...(audio ? { audioFileId: audio } : {}),
        },
      });
      setBody('');
      setAudio(undefined);
      setMarks([]);
      await comments.refetch();
      message.success(pick(['点评已保存', 'Review saved']));
    } catch (e) {
      error(e);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      {(media.isError || comments.isError) && (
        <Alert type="error" message={(media.error ?? comments.error)?.message} />
      )}
      {media.data?.mock === true && (
        <Alert
          type="info"
          message={pick([
            '转码处于模拟模式，下方播放上传原文件。',
            'Transcoding is simulated; the player uses the original upload.',
          ])}
        />
      )}
      {typeof media.data?.url === 'string' &&
        (String(media.data.mime).startsWith('video/') ? (
          <div style={{ position: 'relative' }}>
            <video
              ref={video}
              src={media.data.url}
              controls
              playsInline
              style={{ width: '100%', display: 'block' }}
              onTimeUpdate={() => {
                if (!drawing) setSeconds(video.current?.currentTime ?? 0);
              }}
            />
            <svg
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              aria-label={pick(['视频标注', 'Video annotations'])}
              style={{
                position: 'absolute',
                inset: 0,
                width: '100%',
                height: '100%',
                pointerEvents: drawing ? 'auto' : 'none',
                touchAction: drawing ? 'none' : 'auto',
              }}
              onPointerDown={(e) => {
                if (!drawing) return;
                const r = e.currentTarget.getBoundingClientRect();
                start.current = {
                  x: ((e.clientX - r.left) / r.width) * 100,
                  y: ((e.clientY - r.top) / r.height) * 100,
                };
                e.currentTarget.setPointerCapture(e.pointerId);
              }}
              onPointerUp={(e) => {
                if (!drawing || !start.current) return;
                const r = e.currentTarget.getBoundingClientRect();
                const clamp = (v: number) => Math.max(0, Math.min(100, Math.round(v * 100) / 100));
                setMarks((a) => [
                  ...a.slice(0, 29),
                  {
                    kind: drawing,
                    x: clamp(start.current!.x),
                    y: clamp(start.current!.y),
                    x2: clamp(((e.clientX - r.left) / r.width) * 100),
                    y2: clamp(((e.clientY - r.top) / r.height) * 100),
                  },
                ]);
                start.current = null;
              }}
            >
              <defs>
                <marker
                  id={'arrow-' + id}
                  markerWidth="6"
                  markerHeight="6"
                  refX="5"
                  refY="3"
                  orient="auto"
                >
                  <path d="M0,0 L6,3 L0,6" fill="currentColor" />
                </marker>
              </defs>
              {marks.map((m, i) =>
                m.kind === 'circle' ? (
                  <circle
                    key={i}
                    cx={m.x}
                    cy={m.y}
                    r="5"
                    stroke="currentColor"
                    strokeWidth="0.6"
                    fill="none"
                  />
                ) : (
                  <line
                    key={i}
                    x1={m.x}
                    y1={m.y}
                    x2={m.x2}
                    y2={m.y2}
                    stroke="currentColor"
                    strokeWidth="0.6"
                    markerEnd={`url(#arrow-${id})`}
                  />
                ),
              )}
            </svg>
          </div>
        ) : (
          <audio controls src={media.data.url} />
        ))}
      <Button onClick={() => void media.refetch()}>
        {pick(['刷新播放链接', 'Refresh playback'])}
      </Button>
      <List
        dataSource={rowsOf(comments.data?.items)}
        renderItem={(c) => (
          <List.Item>
            <Space direction="vertical">
              <Button
                type="link"
                onClick={() => {
                  const a = isRow(c.anchor) ? c.anchor : {};
                  const t = Number(a.startMs ?? 0) / 1000;
                  setSeconds(t);
                  if (video.current) {
                    video.current.pause();
                    video.current.currentTime = t;
                  }
                  setMarks(readMarks(a.shapes));
                }}
              >
                {String(c.authorName)} · {Number(isRow(c.anchor) ? c.anchor.startMs : 0) / 1000}s
              </Button>
              <Typography.Text style={{ whiteSpace: 'pre-wrap' }}>{String(c.body)}</Typography.Text>
              {Array.isArray(c.skillTags) && (
                <Typography.Text type="secondary">
                  {c.skillTags
                    .map((tag) =>
                      String(rowsOf(skills.data?.items).find((s) => s.code === tag)?.name ?? tag),
                    )
                    .join(' · ')}
                </Typography.Text>
              )}
              {typeof c.audioUrl === 'string' && <audio controls src={c.audioUrl} />}
            </Space>
          </List.Item>
        )}
      />
      {can(permission) && (
        <Card title={pick(['按拍点评', 'Time-anchored review'])}>
          <Space direction="vertical" style={{ width: '100%' }}>
            <Space wrap>
              <InputNumber
                aria-label={pick(['开始秒数', 'Start seconds'])}
                min={0}
                value={seconds}
                onChange={(n) => setSeconds(n ?? 0)}
                prefix={pick(['秒', 's'])}
              />
              <InputNumber
                aria-label={pick(['结束秒数', 'End seconds'])}
                min={seconds}
                value={end}
                onChange={setEnd}
                placeholder={pick(['结束秒数（可选）', 'End seconds (optional)'])}
              />
              <InputNumber
                aria-label={pick(['拍点', 'Count'])}
                min={0}
                value={count}
                onChange={setCount}
                placeholder={pick(['拍点', 'Count'])}
              />
              <Input
                aria-label={pick(['组别标记', 'Set'])}
                value={set}
                onChange={(e) => setSet(e.target.value)}
                placeholder={pick(['组别标记（可选）', 'Set (optional)'])}
              />
            </Space>
            <Space wrap>
              {(['circle', 'arrow'] as const).map((kind) => (
                <Button
                  key={kind}
                  type={drawing === kind ? 'primary' : 'default'}
                  onClick={() => {
                    video.current?.pause();
                    setDrawing(drawing === kind ? null : kind);
                  }}
                >
                  {kind === 'circle'
                    ? pick(['画圈', 'Circle'])
                    : pick(['拖动画箭头', 'Draw arrow'])}
                </Button>
              ))}
              <Button onClick={() => setMarks([])}>{pick(['清除标注', 'Clear marks'])}</Button>
            </Space>
            <Input.TextArea
              aria-label={pick(['点评内容', 'Review text'])}
              rows={3}
              maxLength={20000}
              value={body}
              onChange={(e) => setBody(e.target.value)}
            />
            <Select
              mode="multiple"
              style={{ width: '100%' }}
              aria-label={pick(['技能标签', 'Skills'])}
              placeholder={pick(['技能标签', 'Skills'])}
              value={tags}
              onChange={setTags}
              options={rowsOf(skills.data?.items).map((s) => ({
                value: String(s.code),
                label: String(s.name),
              }))}
            />
            {can('file:write') && (
              <>
                <Button disabled={busy} onClick={() => file.current?.click()}>
                  {audio
                    ? pick(['更换录音', 'Replace audio'])
                    : pick(['上传语音点评', 'Upload audio feedback'])}
                </Button>
                <input
                  ref={file}
                  hidden
                  type="file"
                  accept="audio/mpeg,audio/mp4,audio/webm,audio/wav"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (!f) return;
                    setBusy(true);
                    try {
                      setAudio((await uploadFile(f, 'HOMEWORK_FEEDBACK')).id);
                    } catch (e) {
                      error(e);
                    } finally {
                      setBusy(false);
                    }
                  }}
                />
              </>
            )}
            <Button
              type="primary"
              loading={busy}
              disabled={!body.trim() && !audio}
              onClick={() => void save()}
            >
              {pick(['保存点评', 'Save review'])}
            </Button>
          </Space>
        </Card>
      )}
    </Space>
  );
}
export function HomeworkPage() {
  const { pick, locale } = useI18n(),
    { can } = useAuth();
  const [campId, setCampId] = useState<string>(),
    [teamId, setTeamId] = useState<string>(),
    [homeworkId, setHomeworkId] = useState<string>();
  return (
    <PageContainer title={pick(['作业与点评', 'Homework and reviews'])}>
      <Tabs
        defaultActiveKey="homework"
        items={[
          {
            key: 'teaching-reports',
            label: pick(['学期汇报', 'Teaching reports']),
            children: <TeachingReportsPanel />,
          },
          {
            key: 'homework',
            label: pick(['布置作业', 'Assignments']),
            children: (
              <ResourceTable
                key={campId ?? teamId ?? 'all-teams'}
                initialFilters={{ teamId, campId }}
                resource={{
                  list: 'homework',
                  detail: 'homework/{id}',
                  editor: HomeworkEditor,
                  write: permission,
                  idempotent: true,
                  filters: ['status'],
                  labels: {
                    kind: ['作业类型', 'Homework type'],
                    scopeId: ['乐团或学习营编号', 'Team or camp ID'],
                    recipients: ['接收范围', 'Recipients'],
                    dueAt: ['截止时间（北京）', 'Due (Beijing)'],
                    requiresRecordingConsent: ['需监护人确认录制', 'Guardian consent required'],
                    practiceTarget: ['练习目标', 'Practice target'],
                    instructions: ['作业要求', 'Instructions'],
                  },
                  columns: ['title', 'recipients', 'dueAt', 'kind', 'status'],
                  presentation: (row) => ({
                    ...row,
                    recipients: [
                      row.teamName ?? row.campTitle ?? row.scopeId,
                      typeof row.sectionCode === 'string'
                        ? sectionDisplay(row.sectionCode, locale)
                        : row.scopeType === 'CAMP'
                          ? pick(['全营', 'Entire camp'])
                          : pick(['全团', 'Entire team']),
                    ].join(' · '),
                    dueAt:
                      typeof row.dueAt === 'string'
                        ? eventTime(row.dueAt, 'Asia/Shanghai').slice(0, 16).replace('T', ' ')
                        : undefined,
                    kind:
                      row.kind === 'VIDEO'
                        ? pick(['视频', 'Video'])
                        : row.kind === 'AUDIO'
                          ? pick(['录音', 'Audio'])
                          : pick(['打卡', 'Check-in']),
                    imageUrls: undefined,
                  }),
                  createPreset: (q) => ({
                    scopeType: q.campId ? 'CAMP' : 'TEAM',
                    scopeId: q.campId ?? q.teamId,
                    kind: 'VIDEO',
                  }),
                }}
                extra={
                  <Flex wrap gap={10} align="center">
                    {can('team:read') && (
                      <div style={{ width: 'min(230px, 100%)' }}>
                        <Typography.Text type="secondary">
                          {pick(['按乐团筛选', 'Filter by team'])}
                        </Typography.Text>
                        <ReferenceSelect
                          resource="teams"
                          labelText={pick(['选择乐团', 'Choose a team'])}
                          value={teamId}
                          onChange={(v) => {
                            setCampId(undefined);
                            setTeamId(v ? String(v) : undefined);
                          }}
                        />
                      </div>
                    )}
                    <div style={{ width: 'min(230px, 100%)' }}>
                      <Typography.Text type="secondary">
                        {pick(['按学习营筛选', 'Filter by camp'])}
                      </Typography.Text>
                      <ReferenceSelect
                        resource="camps"
                        labelText={pick(['选择学习营', 'Choose a camp'])}
                        value={campId}
                        onChange={(v) => {
                          setTeamId(undefined);
                          setCampId(v ? String(v) : undefined);
                        }}
                      />
                    </div>
                    {can(permission) && (
                      <Typography.Text type="secondary">
                        {pick([
                          '新建时沿用所选范围，布置前核对人数。',
                          'New assignments use this group. Review recipients before assigning.',
                        ])}
                      </Typography.Text>
                    )}
                  </Flex>
                }
                rowChildren={(h) => (
                  <Card title={display(h.title, locale)}>
                    {Array.isArray(h.imageUrls) && (
                      <Flex wrap gap={10} style={{ marginBottom: 12 }}>
                        {h.imageUrls.map(
                          (url, i) =>
                            typeof url === 'string' &&
                            /^https?:\/\//.test(url) && (
                              <a key={i} href={url} target="_blank" rel="noreferrer">
                                {pick(['查看私有配图 ', 'View private image '])}
                                {i + 1} ↗
                              </a>
                            ),
                        )}
                      </Flex>
                    )}
                    <ResourceTable
                      initialFilters={{ homeworkId: String(h.id) }}
                      resource={{
                        list: 'homework-submissions',
                        detail: 'homework-submissions/{id}',
                        columns: ['userName', 'status', 'grade', 'submittedAt'],
                        filters: ['status'],
                      }}
                      rowChildren={(s) => <ReviewPanel row={s} />}
                    />
                  </Card>
                )}
              />
            ),
          },
          {
            key: 'submissions',
            label: pick(['批改与点评', 'Submissions']),
            children: (
              <ResourceTable
                key={homeworkId ?? 'all-homework'}
                initialFilters={{ homeworkId }}
                extra={
                  <div style={{ width: 'min(320px, 100%)' }}>
                    <Typography.Text type="secondary">
                      {pick(['按作业筛选', 'Filter by assignment'])}
                    </Typography.Text>
                    <ReferenceSelect
                      resource="homework"
                      labelText={pick(['选择作业', 'Choose homework'])}
                      value={homeworkId}
                      onChange={(v) => setHomeworkId(v ? String(v) : undefined)}
                    />
                  </div>
                }
                resource={{
                  list: 'homework-submissions',
                  detail: 'homework-submissions/{id}',
                  columns: [
                    'userName',
                    'homeworkTitle',
                    'attempt',
                    'status',
                    'grade',
                    'submittedAt',
                  ],
                  filters: ['status'],
                  actions: [
                    {
                      title: ['评分', 'Grade'],
                      allowed: (r) => r.status !== 'RETURNED',
                      route: 'homework-submissions/{id}/grade',
                      method: 'post',
                      permission,
                      idempotent: true,
                      fields: ['grade', 'feedback'],
                      prepare: (r) => ({ version: r.version }),
                    },
                    {
                      title: ['退回重交', 'Return for resubmission'],
                      route: 'homework-submissions/{id}/return',
                      method: 'post',
                      permission,
                      idempotent: true,
                      fields: ['reason'],
                      allowed: (r) => r.attempt === 1 && r.status !== 'RETURNED',
                      prepare: (r) => ({ version: r.version }),
                    },
                  ],
                }}
                rowChildren={(s) => <ReviewPanel row={s} />}
              />
            ),
          },
        ]}
      />
    </PageContainer>
  );
}
