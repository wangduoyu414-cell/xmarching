import { PageContainer } from '@ant-design/pro-components';
import { ArrowDownOutlined, ArrowUpOutlined, PlusOutlined, ReadOutlined } from '@ant-design/icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, App, Button, Drawer, Empty, Select, Space, Spin, Tag } from 'antd';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useAuth } from '../auth';
import { useDailyLeave } from '../content/useDailyLeave';
import type { DialogStatus } from '../content/useDialogLeave';
import { useApiErrorHandler } from '../errors';
import { useI18n } from '../i18n';
import { display, isRow, request, rowsOf, type Row } from '../management/model';
import { moveLesson, nextLessonSort, outlineSummary, timeLabel } from './course-workshop-model';
import { WorkshopForm, type WorkshopAction } from './WorkshopForm';
import { CourseStages, CourseSkills } from './WorkshopSettings';
import { LessonWorkspace } from './LessonWorkspace';
import './curriculum.css';

async function directory(resource: 'lessons' | 'course-stages', courseId: string) {
  const items: Row[] = [];
  for (let page = 1; ; page++) {
    const data = await request<Row>('get', resource, {
      query: {
        page,
        pageSize: 100,
        ...(resource === 'lessons' ? { courseId, sort: 'sort,createdAt' } : { targetId: courseId }),
      },
    });
    const rows = rowsOf(data);
    items.push(...rows);
    if (!rows.length || items.length >= Number(data.total) || rows.length < 100) return items;
  }
}

type Dialog = WorkshopAction | 'stages' | 'skills';
export function CurriculumPage() {
  const { pick, locale } = useI18n(),
    { can } = useAuth(),
    { modal, message } = App.useApp(),
    error = useApiErrorHandler();
  const cache = useQueryClient();
  const [params] = useSearchParams();
  const [search, setSearch] = useState('');
  const [mode, setMode] = useState<'edit' | 'preview'>('edit');
  const [expanded, setExpanded] = useState(false);
  const [dialog, setDialog] = useState<Dialog>();
  const [dialogState, setDialogState] = useState<DialogStatus>('idle');
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [updating, setUpdating] = useState(false);
  const busy = saving || updating || dialogState === 'busy';
  const leave = useDailyLeave(dirty || dialogState === 'dirty', busy);
  const read = can('course:read'),
    write = can('course:write'),
    teach = can('ecosystem_learning:write');
  const loadList = (q: string) => request<Row>('get', 'courses', { query: { q, pageSize: 100 } });
  const courses = useQuery({
    queryKey: ['desk', 'curriculum-courses', ''],
    enabled: read,
    queryFn: () => loadList(''),
  });
  const results = useQuery({
    queryKey: ['desk', 'curriculum-courses', search],
    enabled: read && !!search,
    queryFn: () => loadList(search),
  });
  const [local, setLocal] = useState<{
    origin: string;
    courseId: string;
    lessonId?: string;
    snapshot?: Row;
  }>();
  const selection = local?.origin === params.toString() ? local : undefined;
  const courseId =
    selection?.courseId ?? params.get('courseId') ?? String(rowsOf(courses.data)[0]?.id ?? '');
  const current = useQuery({
    queryKey: ['desk', 'curriculum', courseId],
    enabled: read && !!courseId,
    queryFn: () => request<Row>('get', 'courses/{id}', { keys: { id: courseId } }),
  });
  const course = current.data;
  const config = isRow(course?.learning) ? course.learning : undefined;
  const lessons = useQuery({
    queryKey: ['desk', 'curriculum-lessons', courseId],
    enabled: read && !!courseId,
    queryFn: () => directory('lessons', courseId),
  });
  const stages = useQuery({
    queryKey: ['desk', 'curriculum-stages', courseId],
    enabled: read && !!config,
    queryFn: () => directory('course-stages', courseId),
  });
  const items = lessons.data ?? [];
  const selectedId = selection ? selection.lessonId : params.get('lessonId');
  const index = selectedId ? items.findIndex((row) => row.id === selectedId) : 0;
  const unavailable = !!selectedId && !!lessons.data && index === -1;
  // A background refetch can remove the current lesson while an editor is still open.
  const keepSnapshot = dirty || saving || dialog === 'lesson' || dialog === 'guidance';
  const lesson = items[index] ?? (unavailable && keepSnapshot ? selection?.snapshot : undefined);
  // Pin the first selection before children render so reordering cannot move an open editor.
  if (lesson && selection?.snapshot !== lesson) {
    setLocal({
      origin: params.toString(),
      courseId,
      lessonId: String(lesson.id),
      snapshot: lesson,
    });
  }
  const stageOf = (row: Row) => stages.data?.find((stage) => stage.id === row.stageId);
  const preview = mode === 'preview';
  const summary = outlineSummary(items);
  const published = course?.status === 'PUBLISHED';
  const changed = async () => {
    await cache.invalidateQueries({ queryKey: ['desk'] });
  };
  const choose = (id: string, lessonId?: string) => {
    if (id === courseId && (!lessonId || lessonId === lesson?.id)) {
      setExpanded(false);
      return;
    }
    leave(() => {
      if (id !== courseId) setMode('edit');
      setExpanded(false);
      setLocal({ origin: params.toString(), courseId: id, lessonId });
      setDirty(false);
      setSearch('');
    });
  };
  const saveForm = async (row: Row) => {
    await changed();
    if (dialog === 'newLesson' || dialog === 'newCourse') {
      setLocal({
        origin: params.toString(),
        courseId: dialog === 'newCourse' ? String(row.id) : courseId,
        lessonId: dialog === 'newLesson' ? String(row.id) : undefined,
      });
      setMode('edit');
      setExpanded(false);
    }
  };
  const update = async (fn: () => Promise<unknown>) => {
    setUpdating(true);
    try {
      await fn();
      await changed();
      message.success(pick(['已更新', 'Updated']));
    } catch (e) {
      error(e);
      await changed();
    } finally {
      setUpdating(false);
    }
  };
  function reorder(offset: -1 | 1) {
    const changes = moveLesson(items, index, offset);
    if (!changes.length || changes.length > 200 || changes.some((item) => item.sort > 2147483647)) {
      message.warning(
        pick([
          '本次涉及的课时过多，请在在线课程中分批调整排序。',
          'Change sort values in smaller groups in Online courses.',
        ]),
      );
      return;
    }
    setLocal({ origin: params.toString(), courseId, lessonId: String(lesson.id) });
    void update(() => request('put', 'lessons/sort', { body: { items: changes } }));
  }
  function publish() {
    modal.confirm({
      title: pick(
        published
          ? ['确认下架课程？', 'Take this course offline?']
          : ['确认上架课程？', 'Publish this course?'],
      ),
      content: (
        <>
          <strong>{display(course?.title, locale)}</strong>
          {published ? (
            <p>
              {pick([
                '学员暂时无法继续学习此课程。',
                'Learners will lose access until it is republished.',
              ])}
            </p>
          ) : (
            <p>
              {pick([
                `可学习 ${summary.ready} 节，未就绪 ${summary.missing} 节。仅已发布的时间轴对学员生效。`,
                `${summary.ready} playable, ${summary.missing} not ready. Only published timelines are included.`,
              ])}
            </p>
          )}
        </>
      ),
      okButtonProps: { danger: published },
      onOk: () =>
        update(() =>
          request('post', published ? 'courses/{id}/offline' : 'courses/{id}/publish', {
            keys: { id: courseId },
          }),
        ),
    });
  }
  const list = search ? results : courses;
  const errors = [courses, current, lessons, stages, ...(search ? [results] : [])].filter(
    (q) => q.isError,
  );
  const choice = rowsOf(list.data);
  if (course && !choice.some((c) => c.id === courseId)) choice.unshift(course);
  return (
    <PageContainer className="event-desk" title={pick(['课程工坊', 'Curriculum workshop'])}>
      {!read ? (
        <Alert
          showIcon
          type="warning"
          message={pick([
            '课程工坊还需要在线课程的读取权限',
            'Course read permission is also required',
          ])}
        />
      ) : (
        <div className={'cw' + (preview && lesson ? ' cw-in-preview' : '')}>
          <div className="cw-top">
            <Select
              className="cw-select"
              showSearch
              filterOption={false}
              placeholder={pick(['选择课程', 'Choose a course'])}
              aria-label={pick(['课程', 'Course'])}
              loading={list.isFetching}
              disabled={busy}
              value={courseId || undefined}
              onChange={(id) => choose(id)}
              onSearch={setSearch}
              onBlur={() => setSearch('')}
              options={choice.map((c) => ({
                value: String(c.id),
                label: display(c.title, locale),
              }))}
            />
            <Space wrap>
              {preview && !lesson && (
                <Button onClick={() => setMode('edit')}>
                  {pick(['返回编辑', 'Back to editor'])}
                </Button>
              )}
              {!preview && write && (
                <Button
                  icon={<PlusOutlined />}
                  disabled={busy || dirty}
                  onClick={() => setDialog('newCourse')}
                >
                  {pick(['新建课程', 'New course'])}
                </Button>
              )}
              {!preview && (
                <Button onClick={() => setDialog('skills')}>{pick(['技能树', 'Skills'])}</Button>
              )}
              <Link to="/learning/courses">{pick(['全部课程', 'All courses'])}</Link>
            </Space>
          </div>
          {errors.map((entry, i) => (
            <Alert
              key={i}
              type="error"
              showIcon
              message={entry.error?.message}
              action={
                <Button onClick={() => void entry.refetch()}>{pick(['重试', 'Retry'])}</Button>
              }
            />
          ))}
          {!courseId && !courses.isPending && !courses.isError && (
            <Empty
              description={pick(['还没有课程，请先新建课程。', 'Create a course to get started.'])}
            />
          )}
          {(courses.isPending || (courseId && (current.isPending || lessons.isPending))) && (
            <Spin />
          )}
          {course && (
            <div className="cw-main">
              <div className="cw-banner">
                <div>
                  <Space wrap size={[4, 4]}>
                    <Tag color={published ? 'success' : undefined}>
                      {display(course.status, locale)}
                    </Tag>
                    <strong>
                      {config?.access === 'PAID'
                        ? pick(['付费开通', 'Paid access'])
                        : display(config?.access ?? course.access, locale)}
                    </strong>
                    <span>
                      {pick([
                        `· ${summary.ready}/${items.length} 课时就绪`,
                        `· ${summary.ready}/${items.length} lessons ready`,
                      ])}
                    </span>
                    {summary.duration > 0 && <span> · {timeLabel(summary.duration)}</span>}
                  </Space>
                  {preview && <p>{display(course.title, locale)}</p>}
                </div>
                {!preview && (
                  <Space wrap size={[8, 8]}>
                    {write && (
                      <Button disabled={busy} onClick={() => setDialog('course')}>
                        {pick(['课程资料', 'Course details'])}
                      </Button>
                    )}
                    {teach && (
                      <Button disabled={busy} onClick={() => setDialog('configure')}>
                        {pick(['开通方式与技能', 'Access and skills'])}
                      </Button>
                    )}
                    {config && (
                      <Button onClick={() => setDialog('stages')}>
                        {pick(['阶段管理', 'Stages'])}
                      </Button>
                    )}
                    {write && (
                      <Button
                        type={published ? 'default' : 'primary'}
                        disabled={
                          busy || dirty || lessons.isError || (!published && !summary.ready)
                        }
                        onClick={publish}
                      >
                        {pick(
                          published ? ['下架课程', 'Take offline'] : ['上架课程', 'Publish course'],
                        )}
                      </Button>
                    )}
                  </Space>
                )}
              </div>
              {!preview &&
                !!items.length &&
                (!summary.ready || !!summary.missing || !!summary.unguided) && (
                  <div className="cw-note">
                    {summary.missing > 0 && (
                      <span>
                        {pick([
                          `${summary.missing} 节待补充视频或发布互动内容。至少一节就绪后可上架。`,
                          `${summary.missing} lessons need a video or published interaction. One playable lesson is required.`,
                        ])}
                      </span>
                    )}
                    {summary.unguided > 0 && (
                      <span>
                        {pick([
                          `${summary.unguided} 节可补充动作要领或常见错误。`,
                          `${summary.unguided} lessons could use tips or common mistakes.`,
                        ])}
                      </span>
                    )}
                    {summary.missing > 0 && (
                      <Button
                        type="link"
                        size="small"
                        onClick={() => choose(courseId, String(items.find((r) => !r.ready)?.id))}
                      >
                        {pick(['定位未就绪课时', 'Find unready lesson'])}
                      </Button>
                    )}
                  </div>
                )}
              <div className="cw-body">
                <nav
                  className={'cw-outline' + (expanded ? ' cw-expanded' : '')}
                  aria-label={pick(['课时目录', 'Lessons'])}
                >
                  <div className="cw-heading">
                    <strong className="cw-outline-title">
                      <ReadOutlined /> {pick(['课时目录', 'Lessons'])}
                    </strong>
                    <Button
                      className="cw-outline-toggle"
                      type="text"
                      icon={<ReadOutlined />}
                      aria-expanded={expanded}
                      aria-controls="cw-directory"
                      onClick={() => setExpanded(!expanded)}
                    >
                      {expanded ? pick(['收起目录', 'Collapse']) : pick(['课时目录', 'Lessons'])}
                      {index >= 0 && items.length > 0
                        ? ' · ' + (index + 1) + '/' + items.length
                        : ''}
                    </Button>
                    {!preview && write && (
                      <Button
                        size="small"
                        type="primary"
                        disabled={busy || dirty || !lessons.data}
                        icon={<PlusOutlined />}
                        onClick={() => setDialog('newLesson')}
                      >
                        {pick(['新增课时', 'Add lesson'])}
                      </Button>
                    )}
                  </div>
                  <ol id="cw-directory">
                    {items.map((row, i) => {
                      const stage = stageOf(row);
                      return (
                        <li key={String(row.id)}>
                          {stage && (i === 0 || row.stageId !== items[i - 1].stageId) && (
                            <div className="cw-stage">{display(stage.title, locale)}</div>
                          )}
                          <button
                            className="cw-item"
                            type="button"
                            aria-current={row.id === lesson?.id ? 'step' : undefined}
                            onClick={() => choose(courseId, String(row.id))}
                            disabled={busy}
                          >
                            <span>{String(i + 1).padStart(2, '0')}</span>
                            <span>
                              <strong>{display(row.title, locale)}</strong>
                              <small>
                                {row.kind === 'VIDEO'
                                  ? pick(['视频', 'Video'])
                                  : display(row.kind, locale)}{' '}
                                ·{' '}
                                {row.ready
                                  ? timeLabel(row.durationSec)
                                  : pick(['未就绪', 'Not ready'])}
                              </small>
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ol>
                  {!preview && write && items.length > 1 && !unavailable && (
                    <div className="cw-sort">
                      <Button
                        disabled={busy || dirty || index === 0}
                        icon={<ArrowUpOutlined />}
                        onClick={() => reorder(-1)}
                      >
                        {pick(['上移', 'Move up'])}
                      </Button>
                      <Button
                        disabled={busy || dirty || index === items.length - 1}
                        icon={<ArrowDownOutlined />}
                        onClick={() => reorder(1)}
                      >
                        {pick(['下移', 'Move down'])}
                      </Button>
                    </div>
                  )}
                </nav>
                <div className="cw-content">
                  {unavailable && (
                    <Alert
                      type="warning"
                      message={pick([
                        '此课时已不在当前目录，请保留编辑内容并核对最新目录。',
                        'The lesson is no longer listed. Keep your edits and check the directory.',
                      ])}
                    />
                  )}
                  {lesson ? (
                    <LessonWorkspace
                      key={String(lesson.id)}
                      lesson={lesson}
                      course={course}
                      stage={stageOf(lesson)}
                      preview={preview}
                      setPreview={(v) => setMode(v ? 'preview' : 'edit')}
                      busy={busy}
                      onDirtyChange={setDirty}
                      onBusyChange={setSaving}
                      refresh={changed}
                      edit={() => setDialog(write ? 'lesson' : 'guidance')}
                      configure={() => setDialog('configure')}
                    />
                  ) : (
                    !unavailable &&
                    lessons.data && (
                      <Empty
                        description={pick([
                          '从第一节课开始。添加课时后，可以上传视频或制作互动内容。',
                          'Add a lesson to upload a video or create interactions.',
                        ])}
                      >
                        {!config && teach && (
                          <Button onClick={() => setDialog('configure')}>
                            {pick(['先设置开通方式', 'Set access first'])}
                          </Button>
                        )}
                      </Empty>
                    )
                  )}
                </div>
              </div>
            </div>
          )}
          {dialog === 'skills' || dialog === 'stages' ? (
            <Drawer
              open
              width="min(820px,100vw)"
              title={
                dialog === 'skills' ? pick(['技能树', 'Skills']) : pick(['阶段管理', 'Stages'])
              }
              onClose={() => setDialog(undefined)}
            >
              {dialog === 'skills' ? <CourseSkills /> : <CourseStages courseId={courseId} />}
            </Drawer>
          ) : (
            dialog && (
              <WorkshopForm
                action={dialog}
                course={course}
                lesson={lesson}
                teaching={!!config && teach}
                sort={nextLessonSort(items)}
                onState={setDialogState}
                saved={saveForm}
                close={() => setDialog(undefined)}
              />
            )
          )}
        </div>
      )}
    </PageContainer>
  );
}
