import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Alert, Button, Collapse, Space, Spin, Tag } from 'antd';
import { EyeOutlined, EditOutlined } from '@ant-design/icons';
import { isVideoLesson } from '@xmarching/timeline';
import { useI18n } from '../i18n';
import { useAuth } from '../auth';
import { display, isRow, request, rowsOf, type Row } from '../management/model';
import { VideoPanel } from '../management/VideoPanel';
import { TimelineEditor } from './TimelineEditor';
import { LegacyVideoPreview } from './Timeline3DPreview';
import { timeLabel } from './course-workshop-model';

interface Props {
  lesson: Row;
  course: Row;
  stage?: Row;
  preview: boolean;
  setPreview: (value: boolean) => void;
  busy: boolean;
  onDirtyChange: (v: boolean) => void;
  onBusyChange: (v: boolean) => void;
  edit: () => void;
  configure: () => void;
  refresh: () => Promise<void>;
}

function Guidance({ lesson }: { lesson: Row }) {
  const { pick, locale } = useI18n();
  return (
    <>
      {isRow(lesson.summary) && <p>{display(lesson.summary, locale)}</p>}
      <div className="cw-guidance">
        {(['tips', 'mistakes'] as const).map((key) => {
          const items = lesson[key];
          return (
            Array.isArray(items) &&
            items.length > 0 && (
              <section key={key}>
                <h4>
                  {key === 'tips'
                    ? pick(['动作要领', 'Practice tips'])
                    : pick(['常见错误', 'Common mistakes'])}
                </h4>
                <ul>
                  {items.map((item, i) => (
                    <li key={i}>{display(item, locale)}</li>
                  ))}
                </ul>
              </section>
            )
          );
        })}
      </div>
    </>
  );
}

export function LessonWorkspace({
  lesson,
  course,
  stage,
  preview,
  setPreview,
  busy,
  onDirtyChange,
  onBusyChange,
  edit,
  configure,
  refresh,
}: Props) {
  const { pick, locale } = useI18n(),
    { can } = useAuth();
  const lessonId = String(lesson.id);
  const video = isVideoLesson(lesson.kind);
  const media = isRow(lesson.video) ? lesson.video : null;
  const canEdit = can('course:write');
  const canTeach = can('ecosystem_learning:write');
  const configured = isRow(course.learning);
  const [uploading, setUploading] = useState(false);
  const [editorBusy, setEditorBusy] = useState(false);
  useEffect(() => {
    onBusyChange(editorBusy || uploading);
  }, [editorBusy, uploading, onBusyChange]);
  const timelines = useQuery({
    queryKey: ['desk', 'curriculum-timeline', lessonId],
    enabled: configured,
    queryFn: () => request('get', 'timelines', { query: { targetId: lessonId, pageSize: 1 } }),
  });
  const timeline = rowsOf(timelines.data)[0];
  const [requested, setRequested] = useState<string>();
  const asset = JSON.stringify([lessonId, media?.videoId]);
  const canPreview = video && canEdit && !!lesson.ready;
  const connected = canPreview && (preview || requested === asset);
  const source = useQuery({
    queryKey: ['course-preview', lessonId, media?.videoId],
    enabled: connected,
    queryFn: () => request<Row>('get', 'lessons/{id}/video/preview', { keys: { id: lessonId } }),
    gcTime: 0,
    staleTime: 12 * 60 * 1000,
    refetchOnWindowFocus: false,
    retry: false,
  });
  const mediaStatus = lesson.ready
    ? pick(['可播放', 'Ready'])
    : video
      ? media?.status && media.status !== 'READY'
        ? display(media.status, locale)
        : pick(['视频未就绪', 'Video not ready'])
      : pick(['待发布时间轴', 'Timeline needed']);
  return (
    <section
      className={'cw-lesson' + (preview ? ' cw-learner' : '')}
      aria-label={pick(['当前课时', 'Selected lesson'])}
    >
      <div className="cw-heading">
        <div className="cw-title">
          <div className="cw-sub">
            {stage ? display(stage.title, locale) + ' · ' : ''}
            {lesson.kind === 'VIDEO'
              ? pick(['视频', 'Video'])
              : display(lesson.kind, locale)} · {timeLabel(lesson.durationSec)}
          </div>
          <h2>{display(lesson.title, locale)}</h2>
          <Space wrap size={[4, 4]}>
            {!preview && <Tag color={lesson.ready ? 'success' : 'warning'}>{mediaStatus}</Tag>}
            {lesson.freePreview === true && <Tag>{pick(['允许试看', 'Preview enabled'])}</Tag>}
            {stage?.unlockRule === 'PREVIOUS_COMPLETED' && lesson.freePreview !== true && (
              <Tag>{pick(['需完成上一阶段', 'Previous stage required'])}</Tag>
            )}
          </Space>
        </div>
        <Space wrap>
          {!preview && (canEdit || (canTeach && configured)) && (
            <Button disabled={busy} icon={<EditOutlined aria-hidden="true" />} onClick={edit}>
              {pick(['编辑课时', 'Edit lesson'])}
            </Button>
          )}
          <Button
            disabled={busy || uploading}
            icon={<EyeOutlined aria-hidden="true" />}
            onClick={() => setPreview(!preview)}
          >
            {preview ? pick(['返回编辑', 'Back to editor']) : pick(['学员视角', 'Learner preview'])}
          </Button>
        </Space>
      </div>
      {preview && (
        <div className="cw-note">
          {pick([
            '预览当前内容，包含尚未发布的修改。试播和答题不写入学习记录。',
            'Preview includes draft changes. Playback and answers do not affect progress.',
          ])}
        </div>
      )}
      {!preview && video && canEdit && (
        <Collapse
          size="small"
          defaultActiveKey={!lesson.ready ? ['video'] : []}
          items={[
            {
              key: 'video',
              label: media?.videoId
                ? pick(['管理课时视频', 'Manage video'])
                : pick(['添加课时视频', 'Add lesson video']),
              children: (
                <VideoPanel
                  work={lesson}
                  base="lessons"
                  permission="course:write"
                  onPending={setUploading}
                />
              ),
            },
          ]}
        />
      )}
      {canPreview && !connected && (
        <div>
          <Button onClick={() => setRequested(asset)}>
            {pick(['加载课时视频', 'Load lesson video'])}
          </Button>
        </div>
      )}
      {connected && source.isError && (
        <Alert
          type="warning"
          message={pick(['无法加载视频预览', 'Could not load video'])}
          action={
            <Button size="small" onClick={() => void source.refetch()}>
              {pick(['重试', 'Retry'])}
            </Button>
          }
        />
      )}
      {!preview && connected && typeof source.data?.url === 'string' && (
        <div>
          <Button
            size="small"
            type="link"
            loading={source.isFetching}
            onClick={() => void source.refetch()}
          >
            {pick(['重新加载原片', 'Reload preview'])}
          </Button>
        </div>
      )}
      {connected && source.data?.mode === 'PRIVATE' && (
        <Alert
          type="info"
          message={pick([
            '受限回放或私有加密视频请在获授权的学员端验片。这里可模拟时间轴。',
            'Verify protected recordings in an authorized learner account. Timeline simulation is available here.',
          ])}
        />
      )}
      {video && !canEdit && (
        <div className="cw-note">
          {pick([
            '原片预览需要课程编辑权限。',
            'Course editing permission is required to preview the video.',
          ])}
        </div>
      )}
      {configured && timelines.isError && (
        <Alert
          type="error"
          message={timelines.error.message}
          action={
            <Button onClick={() => void timelines.refetch()}>{pick(['重试', 'Retry'])}</Button>
          }
        />
      )}
      {configured ? (
        timelines.data === undefined ? (
          timelines.isPending ? (
            <Spin />
          ) : null
        ) : (
          <TimelineEditor
            lessonId={lessonId}
            lesson={lesson}
            row={timeline}
            changed={refresh}
            videoPending={uploading}
            videoUrl={
              connected && typeof source.data?.url === 'string' ? source.data.url : undefined
            }
            onDirtyChange={onDirtyChange}
            onBusyChange={setEditorBusy}
            previewOnly={preview}
          />
        )
      ) : (
        <>
          {!preview && (
            <Alert
              type="info"
              message={pick([
                '先设置开通方式，再为本课增加互动、阶段和要领。',
                'Set access to enable interactions, stages and tips.',
              ])}
              action={
                canTeach ? (
                  <Button onClick={configure}>{pick(['设置开通方式', 'Configure access'])}</Button>
                ) : undefined
              }
            />
          )}
          {connected && typeof source.data?.url === 'string' && (
            <LegacyVideoPreview videoUrl={source.data.url} />
          )}
        </>
      )}
      <Guidance lesson={lesson} />
    </section>
  );
}
