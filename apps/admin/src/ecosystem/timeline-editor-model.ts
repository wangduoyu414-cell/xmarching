import {
  isUniformColor,
  isVideoLesson,
  parseQuizCues,
  parseTextCues,
  stageAvatar,
  stageRole,
  type StageRole,
  type TimelineV1,
} from '@xmarching/timeline';
import type { Row } from '../management/model';
import { describeJsonParseError, parseTimelinePreview } from './timeline-preview-model';

const FORMAT = 'XM_TIMELINE_V1';
export type Draft = { format: typeof FORMAT; cues: Row[]; data?: Row };
export type CueKind = 'TEXT' | 'QUIZ';
const record = (v: unknown): v is Row => !!v && typeof v === 'object' && !Array.isArray(v);
const rowList = (v: unknown): v is Row[] => Array.isArray(v) && v.every(record);
export const list = (v: unknown): Row[] => (rowList(v) ? v : []);
export const serialize = (value: unknown) => JSON.stringify(value, null, 2);
export const savedSource = (row?: Row) =>
  serialize({ format: FORMAT, cues: row?.cues ?? [], data: row?.data ?? undefined });

// JSON 导入、粘贴与表单共用入口。原始编队文件也可以附带 cues，不用先手工包一层。
export function readDraft(
  text: string,
  locale: string,
): { draft: Draft; error?: never } | { error: string; draft?: never } {
  const en = locale === 'en';
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (e) {
    return { error: describeJsonParseError(e instanceof Error ? e.message : '', text, locale) };
  }
  if (!record(value)) return { error: en ? 'Use a JSON object.' : '时间轴必须是 JSON 对象。' };
  const { format = FORMAT, cues = [], data, ...raw } = value;
  if (format !== FORMAT)
    return { error: en ? 'Unsupported timeline format.' : '仅支持 XM_TIMELINE_V1 时间轴。' };
  const body = 'data' in value ? data : Object.keys(raw).length ? raw : undefined;
  if (body != null && (!record(body) || (body.segments !== undefined && !rowList(body.segments)))) {
    return { error: en ? 'Check the beat data and segments.' : '请检查拍点数据和拍段列表格式。' };
  }
  if (!rowList(cues) || cues.some((c) => c.payload != null && !rowList(c.payload))) {
    return { error: en ? 'Check the cue list and payloads.' : '请检查互动点列表和题目数据格式。' };
  }
  return { draft: { format, cues, data: record(body) ? body : undefined } };
}

export function field(cue: Row, key: string): string {
  const value = list(cue.payload)
    .filter((row) => row.key === key)
    .at(-1)?.value;
  return typeof value === 'string' ? value : '';
}

// 导入文件前先验证整份内容。高级编辑仍允许临时不完整的文本。
export function readImport(text: string, locale: string): ReturnType<typeof readDraft> {
  const parsed = readDraft(text, locale);
  if (!parsed.draft) return parsed;
  const { data, cues } = parsed.draft;
  if (!data && !cues.length)
    return {
      error:
        locale === 'en' ? 'The file contains no segments or cues.' : '导入文件没有拍段或互动点。',
    };
  if (data) {
    const result = parseTimelinePreview(serialize(data), locale);
    if (!result.ok) return { error: result.error };
  }
  const issue = validateCues(cues, 0, locale);
  return issue ? { error: issue } : parsed;
}

export function nextSegmentId(segments: Row[]) {
  const ids = new Set(segments.map((s) => s.id));
  let i = 1;
  while (ids.has('S' + i)) i++;
  return 'S' + i;
}

export function segmentIdIssue(segments: Row[], locale: string) {
  const seen = new Set<string>();
  for (const [i, { id }] of segments.entries()) {
    if (id === undefined) continue;
    const prefix = locale === 'en' ? 'Segment ' + (i + 1) + ' · ' : '第 ' + (i + 1) + ' 段 · ';
    if (typeof id !== 'string' || !id || id.trim() !== id || id.length > 200)
      return (
        prefix +
        (locale === 'en'
          ? 'Use an ID of 1–200 characters without surrounding spaces.'
          : '拍段编号需为 1–200 个字符，首尾不能有空格。')
      );
    if (seen.has(id))
      return (
        prefix +
        (locale === 'en'
          ? 'Duplicate ID. Segments sharing this ID are excluded from homework.'
          : '拍段编号重复。使用此编号的拍段不会列入作业选项。')
      );
    seen.add(id);
  }
}

// 保留其它轨道、文件引用、多语言及授权；只替换本次修改的键。
export function withFields(cue: Row, patch: Record<string, string>): Row {
  const payload = [...list(cue.payload)];
  for (const [key, value] of Object.entries(patch)) {
    const index = payload.map((item) => item.key).lastIndexOf(key);
    if (index < 0) payload.push({ key, value });
    else payload[index] = { ...payload[index], value };
  }
  return { ...cue, payload };
}

export function optionsOf(cue: Row): string[] {
  const value = field(cue, 'options');
  try {
    const options: unknown = JSON.parse(value);
    if (Array.isArray(options)) return options.map((option) => String(option));
  } catch {
    if (value) return value.split(/[|,]/).map((s) => s.trim());
  }
  return ['', ''];
}

export function removeOption(cue: Row, index: number): Row {
  const options = optionsOf(cue);
  const correct = Number(field(cue, 'correctIndex'));
  return withFields(cue, {
    options: JSON.stringify(options.filter((_, i) => i !== index)),
    correctIndex: String(correct === index ? -1 : correct > index ? correct - 1 : correct),
  });
}

export function placeCue(cues: Row[], index: number, cue: Row) {
  const sorted = [...cues];
  sorted[index] = cue;
  sorted.sort((a, b) => Number(a.atMs) - Number(b.atMs));
  return { cues: sorted, index: sorted.indexOf(cue) };
}

export const toMs = (beat: number, bpm: number) => Math.round((beat * 60000) / bpm);
export const toBeat = (ms: number, bpm: number) => (ms * bpm) / 60000;
export function videoDurationMs(lesson: Row) {
  const video = record(lesson.video) ? lesson.video : undefined;
  const sec = video?.durationSec;
  return typeof sec === 'number' && Number.isFinite(sec) && sec > 0 ? sec * 1000 : 0;
}

export function publicationIssue(lesson: Row, draft: Draft, locale: string, pending = false) {
  const en = locale === 'en';
  if (isVideoLesson(lesson.kind)) {
    const video = record(lesson.video) ? lesson.video : undefined;
    if (pending || lesson.ready !== true || video?.status !== 'READY' || !videoDurationMs(lesson))
      return en
        ? 'Video not ready or original duration missing. Save a draft, then upload or refresh the video above after transcoding.'
        : '视频未就绪或缺少原片时长。可先保存草稿，在上方上传视频，转码完成后刷新视频状态再发布。';
  }
  const hasQuiz = parseQuizCues(draft.cues).length > 0;
  if (lesson.kind === 'QUIZ' && !hasQuiz)
    return en ? 'Add a question before publishing this quiz.' : '测验课时发布前需至少一道单选题。';
  if (!draft.data && !hasQuiz && !parseTextCues(draft.cues).length)
    return en
      ? 'Save a draft or add a visible tip, question or beat sheet before publishing.'
      : '可先保存草稿。发布前请添加学员可见的文字提示、单选题或拍段。';
}

export function newCue(kind: CueKind, atMs: number, en: boolean): Row {
  return kind === 'TEXT'
    ? { kind, atMs, durationMs: 4000, label: '' }
    : withFields(
        { kind, atMs, durationMs: 4000, label: en ? 'Quick quiz' : '随堂自测' },
        {
          question: '',
          options: '["",""]',
          correctIndex: '0',
          explanation: '',
        },
      );
}

export function practiceTemplate(lesson: Row, locale: string): Draft {
  const en = locale === 'en';
  const video = isVideoLesson(lesson.kind);
  const drill = lesson.kind === 'DRILL_3D';
  const duration = video ? videoDurationMs(lesson) : 0;
  return {
    format: FORMAT,
    cues: [
      {
        ...newCue('TEXT', 0, en),
        label: en ? 'Listen for four beats before stepping.' : '先听四拍，再开始踏步。',
      },
      withFields(newCue('QUIZ', duration ? Math.min(6000, Math.floor(duration / 2)) : 6000, en), {
        question: en ? 'How many beats are in a bar of 4/4?' : '4/4 拍每小节有几拍？',
        options: JSON.stringify(en ? ['Two', 'Four', 'Eight'] : ['两拍', '四拍', '八拍']),
        correctIndex: '1',
        explanation: en
          ? 'Each bar contains four quarter-note beats.'
          : '以四分音符为一拍，每小节四拍。',
      }),
    ],
    data: video
      ? undefined
      : {
          bpm: 80,
          meter: '4/4',
          segments: [
            {
              id: 'S1',
              from: 0,
              to: 4,
              type: 'prep',
              cue: { 'zh-CN': '预备，听拍', en: 'Listen to the count-in' },
            },
            {
              from: 4,
              to: 20,
              type: 'exercise',
              id: 'march_in_place',
              cue: { 'zh-CN': '踏步，保持节奏', en: 'March in time' },
            },
          ],
          ...(drill
            ? {
                field: { width: 12, depth: 8, unit: 'm' },
                sets: [
                  { id: 'A', count: 0 },
                  { id: 'Start', count: 4 },
                  { id: 'B', count: 20 },
                ],
                tracks: {
                  performers: [-3, -1, 1, 3].map((x, i) => ({
                    id: 'p' + i,
                    section: ['PERCUSSION', 'BRASS', 'WOODWIND', 'GUARD'][i],
                    positions: { A: [x, -2], Start: [x, -2], B: [x, 2] },
                  })),
                },
              }
            : {}),
        },
  };
}

/** Changing a model never re-creates the dancer, seat path, choreography or license. */
export function changeStageRole(data: Row, role: StageRole, index?: number): Row {
  if (index === undefined) return { ...data, avatar: stageAvatar(role) };
  const tracks = data.tracks;
  if (!record(tracks) || !Array.isArray(tracks.performers) || !record(tracks.performers[index]))
    return data;
  const performers = tracks.performers.map((item, i) =>
    i === index ? { ...item, section: role } : item,
  );
  return { ...data, tracks: { ...tracks, performers } };
}

export function memberRole(member: Row) {
  return stageRole(typeof member.section === 'string' ? member.section : 'PERCUSSION');
}

// 渲染角色会抹去分组后缀、把自定义名称归为 MARCHER。批量操作只合并已知的旧乐器别名。
const instrumentAlias =
  /^(?:TRUMPET|MELLOPHONE|HORN|TUBA|TROMBONE|FLUTE|CLARINET|SAX(?:OPHONE)?|DRUMMER|SNARE|BATTERY|FLAG|DRUM_MAJOR|FRONT_ENSEMBLE|MARIMBA|XYLOPHONE)(?:-\d{2})?$/;
function sectionKey(member: Row) {
  const section = typeof member.section === 'string' ? member.section.trim().toUpperCase() : '';
  return instrumentAlias.test(section) ? memberRole(member) : section;
}

export function uniformSection(members: Row[], index: number) {
  const result = new Set<number>();
  if (!members[index]) return result;
  const key = sectionKey(members[index]);
  members.forEach((member, i) => {
    if (i === index || (key && sectionKey(member) === key)) result.add(i);
  });
  return result;
}

export function uniformInputHex(text: string) {
  const hex = '#' + text.trim().replace(/^#/, '');
  return isUniformColor(hex) ? hex.toUpperCase() : undefined;
}

/** 单人改示范员，队形默认只改当前席位。恢复默认移除覆盖值，以后换角色仍可沿用角色配色。 */
export function changeUniformColor(
  data: Row,
  color: string | undefined,
  index?: number,
  sameSection = false,
): Row {
  if (color !== undefined && !isUniformColor(color)) return data;
  function paint(item: Row): Row {
    const next = { ...item };
    if (color === undefined) delete next.uniformColor;
    else next.uniformColor = color.toUpperCase();
    return next;
  }
  if (index === undefined) return paint(data);
  const tracks = data.tracks;
  if (!record(tracks)) return data;
  const members = list(tracks.performers);
  const seat = members[index];
  if (!seat) return data;
  const scope = sameSection ? uniformSection(members, index) : new Set([index]);
  const performers = members.map((member, i) => (scope.has(i) ? paint(member) : member));
  return { ...data, tracks: { ...tracks, performers } };
}

export function validateCues(cues: Row[], limitMs: number, locale: string) {
  const en = locale === 'en';
  if (cues.length > 200) return en ? 'Use at most 200 cues.' : '互动点最多 200 个。';
  let last = 0;
  for (const [i, cue] of cues.entries()) {
    const prefix = en ? 'Cue ' + (i + 1) + ' · ' : '第 ' + (i + 1) + ' 个互动点 · ';
    const { atMs, durationMs = 0 } = cue;
    if (
      typeof atMs !== 'number' ||
      typeof durationMs !== 'number' ||
      !Number.isInteger(atMs) ||
      !Number.isInteger(durationMs) ||
      atMs < 0 ||
      durationMs < 0 ||
      atMs + durationMs > 86400000
    )
      return (
        prefix +
        (en ? 'Check time and duration (24 h max).' : '请检查时间和时长，总长不能超过 24 小时。')
      );
    if (atMs < last) return prefix + (en ? 'Sort cues by time.' : '请按时间先后排列。');
    if (limitMs > 0 && atMs >= limitMs) {
      const seconds = Number((limitMs / 1000).toFixed(6));
      return (
        prefix +
        (en
          ? 'Move this cue before the lesson ends at ' + seconds + ' s.'
          : '请将此互动点移至课时结束前（' + seconds + ' 秒）。')
      );
    }
    last = atMs;
    if (list(cue.payload).some((item) => String(item.value).length > 200))
      return (
        prefix +
        (en
          ? 'Each field, including the combined options, is limited to 200 characters.'
          : '每个字段最多 200 字符，选项合并后也需在此范围内。')
      );
    if (cue.kind === 'TEXT' && !String(cue.label ?? '').trim() && !field(cue, 'text').trim())
      return prefix + (en ? 'Enter a tip.' : '请填写提示内容。');
    if (cue.kind === 'QUIZ' && !parseQuizCues([cue]).length)
      return (
        prefix +
        (en
          ? 'Enter a question, at least two distinct nonempty options and a correct answer.'
          : '请填写题干和至少两个不同的非空选项，并指定正确答案。')
      );
  }
}

export function timelineEndMs(lesson: Row, timeline?: TimelineV1, measuredMs = 0) {
  if (isVideoLesson(lesson.kind)) {
    const source = videoDurationMs(lesson);
    return source && measuredMs ? Math.min(source, measuredMs) : source || measuredMs;
  }
  return timeline ? (timeline.totalBeats * 60000) / timeline.bpm : 0;
}
