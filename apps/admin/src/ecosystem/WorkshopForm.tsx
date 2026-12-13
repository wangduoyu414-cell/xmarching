import { Alert } from 'antd';
import { useState } from 'react';
import { useI18n } from '../i18n';
import { useContentLocales } from '../content/content';
import { FormSheet } from '../management/Resources';
import { initialData, payload } from '../management/Fields';
import { fieldsFor, isRow, request, type Row } from '../management/model';
import type { DialogStatus } from '../content/useDialogLeave';

export type WorkshopAction =
  'newCourse' | 'course' | 'configure' | 'newLesson' | 'lesson' | 'guidance';
interface Props {
  action: WorkshopAction;
  course?: Row;
  lesson?: Row;
  teaching?: boolean;
  sort?: number;
  onState: (state: DialogStatus) => void;
  saved: (row: Row) => Promise<void>;
  close: () => void;
}
export function WorkshopForm({
  action,
  course,
  lesson,
  teaching,
  sort,
  onState,
  saved,
  close,
}: Props) {
  const { pick, locale } = useI18n();
  const { defaultLocale } = useContentLocales();
  const [slug] = useState(() => 'course-' + crypto.randomUUID().slice(0, 10).replaceAll('-', ''));
  const lessonForm = action === 'newLesson' || action === 'lesson' || action === 'guidance';
  const learnOnly = action === 'guidance' || action === 'configure';
  const creating = action === 'newCourse' || action === 'newLesson';
  const resource = lessonForm ? 'lessons' : 'courses';
  const detail = resource + '/{id}';
  const combined = lessonForm && teaching && !learnOnly;
  const route = learnOnly
    ? detail + '/learn-config'
    : (creating ? resource : detail) + (combined ? '/workshop' : '');
  const method = learnOnly ? 'put' : creating ? 'post' : 'patch';
  const labels = {
    newCourse: pick(['新建课程', 'Create course']),
    course: pick(['课程资料', 'Course details']),
    configure: pick(['开通方式与关联技能', 'Access and skills']),
    newLesson: pick(['新增课时', 'Create lesson']),
    lesson: pick(['编辑课时', 'Edit lesson']),
    guidance: pick(['课时类型与要领', 'Lesson type and tips']),
  };
  const source = fieldsFor(route, method);
  const order = lessonForm
    ? ['title', 'kind', 'stageId', 'summary', 'tips', 'mistakes', 'freePreview', 'coverFileId']
    : [
        'title',
        'track',
        'level',
        'teacherId',
        'summary',
        'coverFileId',
        'description',
        'slug',
        'access',
        'system',
        'priceRef',
        'skillNodeIds',
        'avatarId',
      ];
  const schema = {
    ...source,
    properties: Object.fromEntries(
      [...new Set([...order, ...Object.keys(source.properties ?? {})])]
        .filter((k) => source.properties?.[k])
        .map((k) => [k, source.properties![k]]),
    ),
  };
  const item = lessonForm ? lesson : course;
  const prepare = (record: Row) => {
    const config = action === 'configure' && isRow(record.learning) ? record.learning : record;
    return {
      ...initialData(schema, config),
      ...(action === 'configure' && !record.learning
        ? { system: String(record.track ?? ''), access: record.access ?? 'LOGIN' }
        : {}),
      ...(lessonForm ? { courseId: course!.id } : {}),
      ...(action === 'newLesson' ? { sort, ...(combined ? { kind: 'VIDEO' } : {}) } : {}),
      ...(action === 'newCourse' ? { slug, level: 'BEGINNER' } : {}),
      version: record.version,
    };
  };
  const omit = ['courseId', 'sort', 'durationSec'];
  if (action === 'course' && course?.learning) omit.push('access');
  return (
    <FormSheet
      title={labels[action]}
      resource={resource}
      initialLanguage={defaultLocale}
      schema={schema}
      hideLanguage={action === 'configure'}
      omit={omit}
      onEditState={onState}
      labels={{
        slug: ['网址短名（已自动生成，可修改）', 'URL slug'],
        system: ['课程体系名称', 'Curriculum name'],
        tips: ['动作要领', 'Practice tips'],
        mistakes: ['常见错误', 'Common mistakes'],
        avatarId: [
          '课程示范员编号（可选，课时造型在时间轴中设置）',
          'Course avatar ID (optional, set the lesson model on its timeline)',
        ],
        priceRef: ['付费或团体开通的价格编号', 'Price reference for paid or group access'],
      }}
      initial={prepare(creating ? {} : item!)}
      latest={
        creating
          ? undefined
          : async () =>
              prepare(await request<Row>('get', detail, { keys: { id: String(item!.id) } }))
      }
      close={close}
      submit={async (draft, baseline) => {
        const body = payload(schema, draft, method === 'patch' ? baseline : undefined);
        if (!creating) body.version = baseline.version;
        if (combined) {
          body.kind = draft.kind;
          body.stageId = draft.stageId ?? null;
        }
        if (action === 'configure') {
          if (!String(body.system ?? '').trim())
            throw new Error(pick(['请填写课程体系名称', 'Enter a curriculum name']));
          if (
            ['PAID', 'GROUP'].includes(String(body.access)) &&
            !String(body.priceRef ?? '').trim()
          )
            throw new Error(pick(['请填写对应的价格编号', 'A price reference is required']));
          body.skillNodeIds ??= [];
        }
        if (!learnOnly && (!isRow(draft.title) || !String(draft.title[defaultLocale] ?? '').trim()))
          throw new Error(
            pick([
              '请填写默认语言标题（' + defaultLocale + '）',
              'Enter the default title (' + defaultLocale + ')',
            ]),
          );
        const row = await request<Row>(method, route, {
          keys: creating ? {} : { id: String(item!.id) },
          body,
          idempotencyKey: crypto.randomUUID(),
        });
        await saved(row);
      }}
    >
      {action === 'configure' && (
        <Alert
          showIcon
          type="info"
          message={pick([
            '免费课无需登录。其他课程的试看也要求登录。启用学堂配置后，学堂开关关闭时该课程不会在前台显示。',
            'Free courses are public. Other previews require login. Configured courses are hidden when learning is disabled.',
          ])}
        />
      )}
      {action !== 'newCourse' && course?.status === 'PUBLISHED' && (
        <p lang={locale}>
          {pick([
            '此课程已上架，确认后资料立即更新。时间轴草稿仍需单独发布。',
            'Saved details are live immediately. Timeline drafts require separate publication.',
          ])}
        </p>
      )}
    </FormSheet>
  );
}
