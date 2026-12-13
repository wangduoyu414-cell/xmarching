import { DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import { Button, Input, InputNumber, Popconfirm, Radio, Select, Space, Typography } from 'antd';
import { useState } from 'react';
import { STAGE_ROLES, stageColor, stageRole, stageLabel, stageModeOf } from '@xmarching/timeline';
import { useI18n } from '../i18n';
import { isRow, type Row } from '../management/model';
import { UniformColorField } from './UniformColorField';
import {
  changeStageRole,
  changeUniformColor,
  field,
  list,
  memberRole,
  nextSegmentId,
  optionsOf,
  removeOption,
  toBeat,
  toMs,
  uniformSection,
  withFields,
} from './timeline-editor-model';

type EditorProps = {
  selected: number;
  select: (i: number) => void;
  seek: (ms: number) => void;
  bpm: number;
  writable: boolean;
};

function QuizFields({ cue, change }: { cue: Row; change: (cue: Row) => void }) {
  const { pick } = useI18n();
  const options = optionsOf(cue);
  const set = (key: string, value: string) => change(withFields(cue, { [key]: value }));
  return (
    <>
      <label>
        {pick(['题干', 'Question'])}
        <Input.TextArea
          autoSize={{ minRows: 2, maxRows: 4 }}
          maxLength={200}
          value={field(cue, 'question')}
          onChange={(e) => set('question', e.target.value)}
        />
      </label>
      <div>
        <Typography.Text>
          {pick(['选项 · 勾选正确答案', 'Options · mark one correct answer'])}
        </Typography.Text>
        {options.map((option, i) => (
          <div key={i} className="xm-tl-option">
            <Radio
              aria-label={pick(['设为正确答案', 'Correct option']) + ' ' + (i + 1)}
              checked={Number(field(cue, 'correctIndex')) === i}
              onChange={() => set('correctIndex', String(i))}
            />
            <Input
              value={option}
              maxLength={200}
              aria-label={pick(['选项', 'Option']) + ' ' + (i + 1)}
              onChange={(e) =>
                set(
                  'options',
                  JSON.stringify(options.map((v, index) => (index === i ? e.target.value : v))),
                )
              }
            />
            <Button
              type="text"
              disabled={options.length <= 2 ? true : undefined}
              aria-label={pick(['删除选项', 'Delete option']) + ' ' + (i + 1)}
              icon={<DeleteOutlined />}
              onClick={() => change(removeOption(cue, i))}
            />
          </div>
        ))}
        <Button
          size="small"
          type="link"
          icon={<PlusOutlined />}
          disabled={options.length >= 200 ? true : undefined}
          onClick={() => set('options', JSON.stringify([...options, '']))}
        >
          {pick(['添加选项', 'Add option'])}
        </Button>
      </div>
      <label>
        {pick(['答案解析', 'Explanation'])}
        <Input.TextArea
          maxLength={200}
          value={field(cue, 'explanation')}
          autoSize={{ minRows: 2, maxRows: 5 }}
          onChange={(e) => set('explanation', e.target.value)}
        />
      </label>
      <Typography.Text type="secondary">
        {pick(['答案向学员公开，仅供练习。', 'Answers are visible to learners for practice.'])}
      </Typography.Text>
    </>
  );
}

export function CueFields({
  cues,
  bpm,
  selected,
  select,
  seek,
  writable,
  stamp,
  change,
  remove,
}: EditorProps & {
  cues: Row[];
  stamp: () => number;
  change: (cue: Row) => void;
  remove: () => void;
}) {
  const { pick } = useI18n();
  const cue = cues[selected];
  const [unit, setUnit] = useState<'sec' | 'beat'>('sec');
  if (!cue)
    return (
      <Typography.Text type="secondary">
        {pick([
          '在试播中定位，再添加提示或单选题。',
          'Seek in the preview, then add a tip or a question.',
        ])}
      </Typography.Text>
    );
  const quiz = cue.kind === 'QUIZ';
  const setTime = (atMs: number) => {
    change({ ...cue, atMs });
    seek(atMs);
  };
  const at = Number(cue.atMs) || 0;
  return (
    <div className="xm-tl-stack">
      <Select
        aria-label={pick(['选择互动点', 'Select cue'])}
        disabled={false}
        value={selected}
        options={cues.map((item, i) => ({
          value: i,
          label:
            i +
            1 +
            ' · ' +
            (Number(item.atMs) / 1000).toFixed(2) +
            's · ' +
            (item.kind === 'QUIZ'
              ? field(item, 'question') || pick(['单选题', 'Question'])
              : String(
                  item.label ||
                    field(item, 'text') ||
                    (item.kind === 'TEXT' ? pick(['提示', 'Tip']) : item.kind),
                )),
        }))}
        onChange={(i) => {
          select(i);
          seek(Number(cues[i].atMs) || 0);
        }}
      />
      <Space wrap>
        <Radio.Group
          size="small"
          optionType="button"
          value={unit}
          onChange={(e) => setUnit(e.target.value)}
          options={[
            { value: 'sec', label: pick(['按秒', 'Seconds']) },
            { value: 'beat', label: pick(['按拍', 'Beats']) },
          ]}
        />
        <InputNumber
          aria-label={pick(['出现时间', 'Start time'])}
          min={0}
          precision={3}
          value={unit === 'sec' ? at / 1000 : toBeat(at, bpm)}
          step={unit === 'sec' ? 0.1 : 1}
          onChange={(v) => {
            if (v !== null) setTime(unit === 'sec' ? Math.round(v * 1000) : toMs(v, bpm));
          }}
        />
        {writable && (
          <Button size="small" onClick={() => setTime(stamp())}>
            {pick(['设为当前播放位置', 'Use playhead'])}
          </Button>
        )}
      </Space>
      {!quiz && (
        <label>
          {pick(['显示时长（秒）', 'Duration (s)'])}
          <InputNumber
            min={0}
            precision={3}
            step={0.5}
            value={(Number(cue.durationMs) || 4000) / 1000}
            onChange={(v) => {
              if (v !== null) change({ ...cue, durationMs: Math.round(v * 1000) });
            }}
          />
        </label>
      )}
      <label>
        {quiz ? pick(['题目标题', 'Quiz title']) : pick(['提示内容', 'Tip'])}
        <Input
          maxLength={200}
          value={String(cue.label ?? '')}
          onChange={(e) => change({ ...cue, label: e.target.value })}
        />
      </label>
      {cue.kind === 'TEXT' && (
        <label>
          {pick(['补充说明（可选）', 'Additional details (optional)'])}
          <Input.TextArea
            maxLength={200}
            autoSize={{ minRows: 2, maxRows: 5 }}
            value={field(cue, 'text')}
            onChange={(e) => change(withFields(cue, { text: e.target.value }))}
          />
        </label>
      )}
      {quiz && <QuizFields cue={cue} change={change} />}
      {writable && (
        <Popconfirm title={pick(['删除此互动点？', 'Remove this cue?'])} onConfirm={remove}>
          <Button type="text" danger icon={<DeleteOutlined />}>
            {pick(['删除互动点', 'Remove cue'])}
          </Button>
        </Popconfirm>
      )}
    </div>
  );
}

export function StageFields({
  data,
  kind,
  change,
}: {
  data: Row;
  kind: unknown;
  change: (next: Row) => void;
}) {
  const { pick, locale } = useI18n();
  const members = isRow(data.tracks) ? list(data.tracks.performers) : [];
  const drill = stageModeOf(kind, members.length) === 'drill';
  const [selected, setSelected] = useState(0);
  const index = Math.min(selected, members.length - 1);
  const rawAvatar =
    typeof data.avatar === 'string' && data.avatar.trim()
      ? data.avatar
      : members.length === 1
        ? members[0]?.section
        : undefined;
  if (drill && !members.length)
    return (
      <Typography.Text type="secondary">
        {pick([
          '请先导入含席位的队形或载入练习模板。',
          'Load a formation with seats or the practice template first.',
        ])}
      </Typography.Text>
    );
  const role = drill ? memberRole(members[index]) : stageRole(String(rawAvatar ?? 'drummer-01'));
  const override = (drill ? members[index] : data).uniformColor;
  const sectionSize = drill ? uniformSection(members, index).size : 0;
  return (
    <div className="xm-tl-stack">
      {drill && (
        <>
          <Typography.Text strong>{pick(['编辑席位', 'Selected seat'])}</Typography.Text>
          <Select
            aria-label={pick(['选择席位', 'Select a seat'])}
            disabled={false}
            value={index}
            showSearch
            optionFilterProp="label"
            onChange={setSelected}
            options={members.map((member, i) => ({
              value: i,
              label: [
                member.id,
                member.section !== memberRole(member) && member.section,
                stageLabel(memberRole(member), locale),
              ]
                .filter(Boolean)
                .join(' · '),
            }))}
          />
        </>
      )}
      <Typography.Text strong>{pick(['角色与器材', 'Role and equipment'])}</Typography.Text>
      <div className="xm-role-options" role="group" aria-label={pick(['示范角色', 'Performer'])}>
        {STAGE_ROLES.map((item) => (
          <Button
            key={item}
            type={item === role ? 'primary' : 'default'}
            aria-pressed={item === role}
            onClick={() => {
              if (item !== role) change(changeStageRole(data, item, drill ? index : undefined));
            }}
          >
            <span
              aria-hidden
              style={{ backgroundColor: '#' + stageColor(item).toString(16).padStart(6, '0') }}
            />
            {stageLabel(item, locale)}
          </Button>
        ))}
      </div>
      <Typography.Text type="secondary">
        {drill
          ? pick([
              '仅更换所选席位的角色与器材，保留原有位置、动作和拍点。',
              'The selected seat keeps its positions, actions and counts.',
            ])
          : pick([
              '角色随拍段示范。可在预览中旋转查看姿态。',
              'The performer follows the counts. Drag the preview to inspect the pose.',
            ])}
      </Typography.Text>
      <UniformColorField
        key={(drill ? index : 'solo') + '-' + role}
        role={role}
        seat={drill ? String(members[index].id ?? index + 1) : undefined}
        override={override}
        sectionSize={sectionSize}
        change={(hex, sameSection) =>
          change(changeUniformColor(data, hex, drill ? index : undefined, sameSection))
        }
      />
    </div>
  );
}

export function SegmentFields({
  data,
  video,
  bpm,
  selected,
  select,
  seek,
  writable,
  change,
}: EditorProps & {
  data?: Row;
  video: boolean;
  change: (data?: Row) => void;
}) {
  const { pick, locale } = useI18n();
  const segments = list(data?.segments);
  const endBeat = segments.reduce((end, s) => Math.max(end, Number(s.to) || 0), 1);
  const segment = segments[selected];
  const localized = isRow(segment?.cue) ? segment.cue : {};
  function jump(i: number) {
    select(i);
    seek(toMs(Number(segments[i].from) || 0, bpm));
  }
  const update = (patch: Row) =>
    change({
      ...data,
      segments: segments.map((s, i) => (i === selected ? { ...s, ...patch } : s)),
    });
  function add(nextBpm: number) {
    const from = Number(segments.at(-1)?.to) || 0;
    change({
      bpm: nextBpm,
      meter: '4/4',
      ...data,
      segments: [
        ...segments,
        { id: nextSegmentId(segments), from, to: from + 8, type: 'exercise' },
      ],
    });
    select(segments.length);
    seek(toMs(from, nextBpm));
  }
  return (
    <div className="xm-tl-stack">
      <Space wrap>
        <label>
          {pick(['速度（BPM）', 'Tempo (BPM)'])}
          <InputNumber
            min={20}
            max={300}
            value={Number(data?.bpm ?? bpm)}
            onChange={(v) => {
              if (v !== null) {
                if (data) change({ ...data, bpm: v });
                else add(v);
              }
            }}
          />
        </label>
        {writable && (
          <Button
            icon={<PlusOutlined />}
            disabled={segments.length >= 200 ? true : undefined}
            onClick={() => add(bpm)}
          >
            {pick(['添加拍段', 'Add segment'])}
          </Button>
        )}
      </Space>
      <Typography.Text type="secondary">
        {pick([
          '从第 0 拍开始，结束拍不计入本段。调速不会移动已设的互动时间。',
          'Counts start at zero and exclude the end. Tempo changes keep cue times fixed.',
        ])}
      </Typography.Text>
      {segment && (
        <>
          <div className="xm-tl-segments">
            {segments.map((s, i) => {
              const start = Math.max(0, Number(s.from) || 0);
              const end = Number(s.to) || 0;
              if (start >= end) return null;
              const range = start + ' – ' + end;
              return (
                <button
                  key={i}
                  type="button"
                  aria-pressed={selected === i}
                  aria-label={pick(['拍段', 'Segment']) + ' ' + (i + 1) + ' · ' + range}
                  title={range}
                  onClick={() => jump(i)}
                  style={{
                    left: (100 * start) / endBeat + '%',
                    width: (100 * (end - start)) / endBeat + '%',
                  }}
                >
                  {i + 1}
                </button>
              );
            })}
          </div>
          <Select
            aria-label={pick(['选择拍段', 'Select segment'])}
            disabled={false}
            value={selected}
            options={segments.map((s, i) => ({
              value: i,
              label:
                i +
                1 +
                ' · ' +
                s.from +
                ' – ' +
                s.to +
                ' · ' +
                ([s.id, isRow(s.cue) ? (s.cue[locale] ?? s.cue['zh-CN']) : undefined]
                  .filter(Boolean)
                  .join(' · ') || String(s.type)),
            }))}
            onChange={jump}
          />
          <label>
            {pick(['拍段编号', 'Segment ID'])}
            <Input
              maxLength={200}
              value={String(segment.id ?? '')}
              onChange={(e) => update({ id: e.target.value || undefined })}
              placeholder={nextSegmentId(segments)}
            />
          </label>
          {!segment.id && writable && (
            <Button onClick={() => update({ id: nextSegmentId(segments) })}>
              {pick(['自动补编号', 'Assign an ID'])}
            </Button>
          )}
          {!video && (
            <Typography.Text type="secondary">
              {pick([
                '发布后，可按唯一编号布置拍段作业。无编号的拍段不会列入作业选项。',
                'After publication, only segments with a unique ID are available for homework.',
              ])}
            </Typography.Text>
          )}
          <Space wrap>
            <label>
              {pick(['起始拍', 'Start'])}
              <InputNumber
                precision={0}
                min={0}
                max={19999}
                value={Number(segment.from)}
                onChange={(v) => {
                  if (v !== null) update({ from: v });
                }}
              />
            </label>
            <label>
              {pick(['结束拍', 'End'])}
              <InputNumber
                precision={0}
                min={1}
                max={20000}
                value={Number(segment.to)}
                onChange={(v) => {
                  if (v !== null) update({ to: v });
                }}
              />
            </label>
            <label>
              {pick(['类型', 'Type'])}
              <Select
                value={String(segment.type ?? '')}
                style={{ minWidth: 106 }}
                options={[
                  { value: 'prep', label: pick(['预备', 'Prep']) },
                  { value: 'exercise', label: pick(['练习', 'Exercise']) },
                  { value: 'hold', label: pick(['保持', 'Hold']) },
                ]}
                onChange={(type) => update({ type })}
              />
            </label>
          </Space>
          <label>
            {pick(['本段口令（中文）', 'Segment cue (English)'])}
            <Input
              maxLength={2000}
              value={String(localized[locale] ?? '')}
              placeholder={String(localized['zh-CN'] ?? segment.id ?? '')}
              onChange={(e) => update({ cue: { ...localized, [locale]: e.target.value } })}
            />
          </label>
          {writable && (
            <Popconfirm
              title={pick([
                '删除此拍段？其他拍段保持原位。',
                'Delete this segment? Other segments keep their positions.',
              ])}
              onConfirm={() => {
                const remaining = segments.filter((_, i) => i !== selected);
                const simple = Object.keys(data ?? {}).every((key) =>
                  ['bpm', 'meter', 'segments'].includes(key),
                );
                change(!remaining.length && simple ? undefined : { ...data, segments: remaining });
                select(Math.max(0, selected - 1));
              }}
            >
              <Button type="text" danger icon={<DeleteOutlined />}>
                {pick(['删除拍段', 'Remove segment'])}
              </Button>
            </Popconfirm>
          )}
        </>
      )}
    </div>
  );
}
