import { payload } from '../management/Fields';
import { PageContainer } from '@ant-design/pro-components';
import {
  Alert,
  App,
  Button,
  Card,
  Col,
  Descriptions,
  Input,
  Row as GridRow,
  Select,
  Slider,
  Space,
  Tabs,
  Typography,
} from 'antd';
import { useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@xmarching/api-types';
import { useAuth } from '../auth';
import { useApiErrorHandler } from '../errors';
import { useI18n } from '../i18n';
import { FormSheet, ResourceTable } from '../management/Resources';
import { display, fieldsFor, isRow, request, rowsOf, type Row } from '../management/model';
import { Timeline3DPreview } from './Timeline3DPreview';

const source = (r?: Row) =>
  JSON.stringify(
    { format: 'XM_TIMELINE_V1', cues: r?.cues ?? [], ...(r?.data ? { data: r.data } : {}) },
    null,
    2,
  );
function TimelineEditor({
  lessonId,
  row,
  changed,
}: {
  lessonId: string;
  row?: Row;
  changed: () => Promise<void>;
}) {
  const { pick, locale } = useI18n(),
    { can } = useAuth(),
    { message } = App.useApp(),
    error = useApiErrorHandler();
  const [edit, setEdit] = useState<{ text: string; version: unknown }>(),
    [busy, setBusy] = useState(false),
    [second, setSecond] = useState(0);
  const upload = useRef<HTMLInputElement>(null);
  const savedText = useMemo(() => source(row), [row]);
  const text = edit?.text ?? savedText;
  const conflict = !!edit && edit.version !== row?.version;
  const setText = (value: string) =>
    setEdit(
      value === savedText
        ? undefined
        : { text: value, version: edit ? edit.version : row?.version },
    );
  const parsed = useMemo(() => {
    try {
      const v: unknown = JSON.parse(text);
      return isRow(v) ? v : undefined;
    } catch {
      return undefined;
    }
  }, [text]);
  const cues = rowsOf(parsed?.cues),
    data = isRow(parsed?.data) ? parsed.data : undefined;
  const segments = rowsOf(data?.segments),
    bpm = Number(data?.bpm ?? 60);
  const max = Math.max(
    1,
    Number(row?.durationSec ?? 0),
    ...cues.map((c) => (Number(c.atMs) + Number(c.durationMs ?? 0)) / 1000),
    ...segments.map((s) => (Number(s.to) * 60) / bpm),
  );
  const active = [
    ...cues.filter(
      (c) =>
        second * 1000 >= Number(c.atMs) &&
        second * 1000 <= Number(c.atMs) + Number(c.durationMs ?? 1000),
    ),
    ...segments.filter(
      (s) => (second * bpm) / 60 >= Number(s.from) && (second * bpm) / 60 < Number(s.to),
    ),
  ];
  async function run(publish = false) {
    setBusy(true);
    try {
      if (publish && row)
        await request('post', 'timelines/{id}/publish', {
          keys: { id: String(row.id) },
          body: { version: row.version },
          idempotencyKey: crypto.randomUUID(),
        });
      else {
        if (!parsed) throw new Error(pick(['请输入有效的 JSON', 'Enter valid JSON']));
        await request(row ? 'patch' : 'post', row ? 'timelines/{id}' : 'timelines', {
          keys: row ? { id: String(row.id) } : {},
          body: {
            ...parsed,
            lessonId,
            ...(row ? { version: row.version, data: parsed.data ?? null } : {}),
          },
          idempotencyKey: crypto.randomUUID(),
        });
      }
      message.success(pick(['已保存', 'Saved']));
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
  return (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      <Alert
        type="info"
        showIcon
        message={pick([
          '先保存草稿，再预览和审核。学员会继续使用已发布版本，直到新稿审核发布。',
          'Save a draft, then preview and review it. Learners keep the published version until you approve and publish the draft.',
        ])}
      />
      {conflict && (
        <Alert
          type="warning"
          showIcon
          message={pick([
            '服务器已有新版本。下方保留了你的编辑，请先复制要保留的内容，再加载最新版核对。',
            'A newer version is available. Copy any edits you want to keep before loading the latest version.',
          ])}
          action={
            <Button onClick={() => setEdit(undefined)}>
              {pick(['放弃本地改动并加载最新版', 'Discard edits and reload'])}
            </Button>
          }
        />
      )}
      <Descriptions
        items={[
          {
            key: 'state',
            label: pick(['状态', 'Status']),
            children: display(row?.status ?? 'DRAFT', locale),
          },
          {
            key: 'version',
            label: pick(['服务器版本', 'Saved version']),
            children: String(row?.version ?? '—'),
          },
          {
            key: 'publishedVersion',
            label: pick(['学员可见版本', 'Published version']),
            children: String(row?.publishedVersion ?? pick(['尚未发布', 'Unpublished'])),
          },
          {
            key: 'duration',
            label: pick(['时长（秒）', 'Duration (seconds)']),
            children: String(row?.durationSec ?? '—'),
          },
        ]}
      />
      {can('ecosystem_learning:write') && (
        <Space wrap>
          <Button disabled={busy} onClick={() => upload.current?.click()}>
            {pick(['导入 JSON 文件', 'Import JSON'])}
          </Button>
          <input
            hidden
            ref={upload}
            type="file"
            accept=".json,application/json"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (!f) return;
              try {
                if (f.size > 1024 * 1024)
                  throw new Error(pick(['文件不能超过 1 MiB', 'File must not exceed 1 MiB']));
                const v = JSON.parse(await f.text());
                setText(source(isRow(v) && ('cues' in v || 'data' in v) ? v : { data: v }));
              } catch (err) {
                error(err);
              }
            }}
          />
          <Button
            type="primary"
            loading={busy}
            disabled={!parsed || conflict}
            onClick={() => void run()}
          >
            {pick(['保存草稿', 'Save draft'])}
          </Button>
          <Button
            loading={busy}
            disabled={!row || !!edit || row.status === 'PUBLISHED'}
            onClick={() => void run(true)}
          >
            {pick(['审核并发布', 'Approve and publish'])}
          </Button>
        </Space>
      )}
      <GridRow gutter={[16, 16]}>
        <Col xs={24} lg={12}>
          <Input.TextArea
            aria-label={pick(['时间轴 JSON', 'Timeline JSON'])}
            value={text}
            onChange={(e) => setText(e.target.value)}
            readOnly={busy || !can('ecosystem_learning:write')}
            autoSize={{ minRows: 10, maxRows: 24 }}
            spellCheck={false}
          />
          {!parsed && <Alert type="error" message={pick(['JSON 格式有误', 'Invalid JSON'])} />}
        </Col>
        <Col xs={24} lg={12}>
          <Timeline3DPreview text={text} />
        </Col>
      </GridRow>
      <Card size="small" title={pick(['按拍预览', 'Count preview'])}>
        <Typography.Text>
          {pick(['当前秒 / 拍：', 'Seconds / count: '])}
          {second.toFixed(1)} / {((second * bpm) / 60).toFixed(1)}
        </Typography.Text>
        <Slider
          min={0}
          max={Number.isFinite(max) ? max : 1}
          step={0.1}
          value={second}
          onChange={setSecond}
        />
        {active.length ? (
          active.map((v, i) => (
            <div key={i}>{display(v.label ?? v.cue ?? v.id ?? v.kind ?? v.type, locale)}</div>
          ))
        ) : (
          <Typography.Text type="secondary">
            {pick(['此时没有提示或动作片段', 'No cue or movement segment at this time'])}
          </Typography.Text>
        )}
      </Card>
    </Space>
  );
}
function Workshop({ courseId }: { courseId: string }) {
  const { pick, locale } = useI18n(),
    { can } = useAuth(),
    cache = useQueryClient();
  const [config, setConfig] = useState(false),
    [lessonConfig, setLessonConfig] = useState(false),
    [lessonId, setLessonId] = useState<string>(),
    [lessonSearch, setLessonSearch] = useState('');
  const changed = async () => {
    await cache.invalidateQueries({ queryKey: ['desk'] });
  };
  const course = useQuery({
    queryKey: ['desk', 'curriculum', courseId],
    queryFn: () => request<Row>('get', 'courses/{id}/learn-config', { keys: { id: courseId } }),
  });
  const lessons = useQuery({
    queryKey: ['desk', 'curriculum-lessons', courseId, lessonSearch],
    queryFn: () =>
      request('get', 'lessons', { query: { courseId, q: lessonSearch, pageSize: 100 } }),
  });
  const lesson = rowsOf(lessons.data).find((r) => r.id === lessonId);
  const timelines = useQuery({
    queryKey: ['desk', 'curriculum-timeline', lessonId],
    enabled: !!lessonId,
    queryFn: () => request('get', 'timelines', { query: { targetId: lessonId, pageSize: 1 } }),
  });
  const timeline = rowsOf(timelines.data)[0];
  return (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      {course.isError && <Alert type="error" message={course.error.message} />}
      <Space wrap>
        <Typography.Text>
          {pick(['课程体系：', 'System: '])}
          {display(course.data?.system, locale)} ·{' '}
          {course.data?.access === 'PAID'
            ? pick(['付费开通', 'Paid access'])
            : display(course.data?.access, locale)}
        </Typography.Text>
        {can('ecosystem_learning:write') && (
          <Button disabled={!course.data} onClick={() => setConfig(true)}>
            {pick(['设置课程体系与开通方式', 'Configure curriculum and access'])}
          </Button>
        )}
      </Space>
      <Tabs
        items={[
          {
            key: 'stages',
            label: pick(['课程阶段', 'Stages']),
            children: (
              <ResourceTable
                key={courseId}
                resource={{
                  list: 'course-stages',
                  detail: 'course-stages/{id}',
                  columns: ['title', 'sort', 'unlockRule'],
                  write: 'ecosystem_learning:write',
                  idempotent: true,
                  filters: [],
                  createPreset: () => ({ courseId, sort: 0, unlockRule: 'OPEN' }),
                  actions: [
                    {
                      title: ['为学员解锁', 'Unlock for a learner'],
                      route: 'course-stages/{id}/unlock',
                      method: 'post',
                      permission: 'ecosystem_learning:write',
                      idempotent: true,
                      fields: ['userId', 'reason'],
                    },
                  ],
                }}
                initialFilters={{ targetId: courseId }}
              />
            ),
          },
          {
            key: 'timeline',
            label: pick(['课时与时间轴', 'Lessons and timeline']),
            children: (
              <Space direction="vertical" size="middle" style={{ width: '100%' }}>
                <Select
                  style={{ minWidth: 280 }}
                  showSearch
                  filterOption={false}
                  aria-label={pick(['课时', 'Lesson'])}
                  placeholder={pick(['选择课时', 'Choose a lesson'])}
                  value={lessonId}
                  onChange={setLessonId}
                  onSearch={setLessonSearch}
                  loading={lessons.isFetching}
                  options={rowsOf(lessons.data).map((r) => ({
                    value: String(r.id),
                    label: display(r.title, locale),
                  }))}
                />
                {lessons.isError && <Alert type="error" message={lessons.error.message} />}
                {lesson && (
                  <Space>
                    <Typography.Text>{display(lesson.kind, locale)}</Typography.Text>
                    {can('ecosystem_learning:write') && (
                      <Button onClick={() => setLessonConfig(true)}>
                        {pick(['课时配置与要领', 'Lesson settings and tips'])}
                      </Button>
                    )}
                  </Space>
                )}
                {timelines.isError && <Alert type="error" message={timelines.error.message} />}
                {lessonId && timelines.data !== undefined && (
                  <TimelineEditor
                    key={lessonId}
                    lessonId={lessonId}
                    row={timeline}
                    changed={changed}
                  />
                )}
              </Space>
            ),
          },
        ]}
      />
      {config && course.data && (
        <FormSheet
          title={pick(['课程体系与开通方式', 'Curriculum and access'])}
          schema={fieldsFor('courses/{id}/learn-config', 'put')}
          initial={course.data}
          close={() => setConfig(false)}
          submit={async (body) => {
            await request('put', 'courses/{id}/learn-config', {
              keys: { id: courseId },
              body: {
                ...payload(fieldsFor('courses/{id}/learn-config', 'put'), body),
                version: course.data.version,
              },
              idempotencyKey: crypto.randomUUID(),
            });
            await changed();
          }}
        />
      )}
      {lessonConfig && lesson && (
        <FormSheet
          title={pick(['课时配置与要领', 'Lesson settings and tips'])}
          schema={fieldsFor('lessons/{id}/learn-config', 'put')}
          initial={lesson}
          close={() => setLessonConfig(false)}
          submit={async (body) => {
            await request('put', 'lessons/{id}/learn-config', {
              keys: { id: lessonId! },
              body: {
                ...payload(fieldsFor('lessons/{id}/learn-config', 'put'), body),
                version: lesson.version,
              },
              idempotencyKey: crypto.randomUUID(),
            });
            await changed();
          }}
        />
      )}
    </Space>
  );
}
export function CurriculumPage() {
  const { pick, locale } = useI18n(),
    { can } = useAuth();
  const [courseId, setCourseId] = useState<string>(),
    [q, setQ] = useState('');
  const courses = useQuery({
    queryKey: ['desk', 'curriculum-courses', q],
    enabled: can('course:read'),
    queryFn: () => request('get', 'courses', { query: { q, pageSize: 100 } }),
  });
  return (
    <PageContainer title={pick(['课程工坊', 'Curriculum workshop'])}>
      <Space direction="vertical" size="middle" style={{ width: '100%' }}>
        <Alert
          type="info"
          showIcon
          message={pick([
            '课程和课时的标题、视频及上架仍在“在线课程”管理；在这里设置阶段、时间轴和技能。新学堂开关默认关闭。',
            'Manage titles, videos and course publication in Online courses. Configure stages, timelines and skills here. Learning starts disabled.',
          ])}
        />
        <Tabs
          items={[
            {
              key: 'courses',
              label: pick(['课程工坊', 'Workshop']),
              children: !can('course:read') ? (
                <Alert
                  type="warning"
                  message={pick([
                    '此工作台还需要在线课程的读取权限',
                    'Course read permission is also required',
                  ])}
                />
              ) : (
                <Space direction="vertical" size="middle" style={{ width: '100%' }}>
                  <Select
                    style={{ minWidth: 320 }}
                    showSearch
                    filterOption={false}
                    aria-label={pick(['课程', 'Course'])}
                    placeholder={pick(['选择课程', 'Choose a course'])}
                    value={courseId}
                    onSearch={setQ}
                    onChange={setCourseId}
                    loading={courses.isFetching}
                    options={rowsOf(courses.data).map((r) => ({
                      value: String(r.id),
                      label: display(r.title, locale),
                    }))}
                  />
                  {courses.isError && <Alert type="error" message={courses.error.message} />}
                  {courseId && <Workshop key={courseId} courseId={courseId} />}
                </Space>
              ),
            },
            {
              key: 'skills',
              label: pick(['技能树', 'Skills']),
              children: (
                <ResourceTable
                  resource={{
                    list: 'skill-nodes',
                    detail: 'skill-nodes/{id}',
                    columns: ['code', 'name', 'level', 'sectionCode', 'prerequisites'],
                    write: 'ecosystem_learning:write',
                    idempotent: true,
                    filters: ['q', 'category'],
                    createPreset: () => ({ level: 'L1', prerequisites: [] }),
                  }}
                />
              ),
            },
          ]}
        />
      </Space>
    </PageContainer>
  );
}
