import { Input, InputNumber, Select, Space, Switch, Typography } from 'antd';
import type { components } from '@xmarching/api-types';

type Schemas = components['schemas'];
export type PolicyValue = Schemas['PolicyValueDto'];
export type PolicyKey = Schemas['PolicyKeyDto'];
const fieldNames: Record<string, string> = {
  completionPercent: '打卡完成度（%）',
  makeupDays: '补卡期限（天）',
  trainingDays: '训练日',
  image: '图片',
  audio: '语音',
  video: '视频',
  file: '文件',
  link: '链接',
  download: '下载',
  forward: '转发',
  screenshotNotice: '截屏提醒',
  watermark: '水印',
  counts: '显示反应数',
  comments: '评论',
  enabled: '启用',
  firstUseConsent: '首次使用需同意',
  guardianUnder14: '14 岁以下需监护同意',
  retentionDays: '保存天数',
  viewers: '可见范围',
  uploadRaw: '上传原始录音',
  bulletComments: '弹幕',
  preReview: '先审后发',
  micInviteOnly: '连麦需邀请',
  school: '显示学校',
  realName: '真实姓名',
  schoolName: '带学校名',
  upload: '上传',
  purchase: '购买',
  learningReport: '学习报告',
  dmContactList: '私聊对象名单',
  general: '综合',
  brass: '铜管',
  woodwind: '木管',
  percussion: '打击乐',
  guard: '旗舞',
  drill: '行进编导',
  submitDays: '提交期限（天）',
  answerDays: '答复期限（天）',
  news: '新闻草稿',
  cards: '知识卡草稿',
  grading: '点评初评',
  weeklyReport: '周报草稿',
  humanApproval: '人工审定',
  weekday: '星期（1 至 7）',
  time: '时间',
  timezone: '时区',
};
const choices: Record<string, string> = {
  WEEKDAYS: '周一至周五',
  WEEKENDS: '周六、周日',
  EVERY_DAY: '每天',
  OFF: '关闭',
  ON: '开启',
  PRIVATE: '仅自己',
  SECTION: '同声部',
  TEAM: '同乐团',
  SCHOOL: '同校',
  ALL: '全部',
  PUBLIC: '公开',
  VERIFY: '需验证',
  TEACHER_APPROVAL: '需老师批准',
  TEAM_TEACHERS: '本团老师',
  VERIFIED_TEACHERS: '认证老师',
  COURSE_ONLY: '仅课程内容',
  OPEN: '开放提问',
  GUARDIAN: '监护人确认',
  PARTIES_ONLY: '仅事项内',
  VERIFIED_MANAGERS: '认证管理员',
  AFFILIATED_GUARDIAN: '校团相关并需监护同意',
  DOT: '只显示点',
  NICKNAME: '昵称',
  MATCH_ONLY: '仅撮合',
  PLATFORM_PAY: '平台收款',
  VERIFIED_TRUST_1: '实名且等级 1 以上成年人',
  ADULTS: '成年人',
  COMMERCIAL: '仅商演',
  REGISTRATION: '按报名记录',
};
const label = (value: string) => choices[value] ?? value;
const minute = (value: number) =>
  `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`;
export function describePolicy(value: PolicyValue): string {
  if (value.kind === 'BOOL') return value.boolean ? '开启' : '关闭';
  if (value.kind === 'ENUM') return label(value.choice!);
  if (value.kind === 'NUMBER' || value.kind === 'DURATION') return String(value.number);
  if (value.kind === 'TIME_RANGE') {
    if (value.windows)
      return value.windows.length
        ? value.windows.map((w) => `${minute(w.startMinute)}–${minute(w.endMinute)}`).join('、')
        : '关闭';
    return value.start === value.end ? '关闭' : `${value.start}–${value.end}（北京时间）`;
  }
  return value
    .fields!.map(
      (f) =>
        `${fieldNames[f.key] ?? f.key}：${f.value === 'true' ? '开' : f.value === 'false' ? '关' : label(f.value)}`,
    )
    .join('；');
}

export function PolicyValueControl({
  definition,
  value,
  onChange,
}: {
  definition: PolicyKey;
  value?: PolicyValue;
  onChange?: (value: PolicyValue) => void;
}) {
  const current = value ?? definition.minorDefault;
  if (current.kind === 'BOOL')
    return (
      <Switch
        aria-label="策略值"
        checked={current.boolean}
        onChange={(boolean) => onChange?.({ kind: 'BOOL', boolean })}
      />
    );
  if (current.kind === 'ENUM')
    return (
      <Select
        aria-label="策略值"
        value={current.choice}
        options={definition.options.map((v) => ({ value: v, label: label(v) }))}
        onChange={(choice) => onChange?.({ kind: 'ENUM', choice })}
      />
    );
  if (current.kind === 'NUMBER' || current.kind === 'DURATION')
    return (
      <InputNumber
        aria-label="策略值"
        value={current.number}
        min={definition.min ?? 0}
        max={definition.max}
        precision={definition.integer ? 0 : undefined}
        onChange={(number) => {
          if (number !== null) onChange?.({ kind: current.kind, number });
        }}
      />
    );
  if (current.kind === 'TIME_RANGE')
    return (
      <Space wrap>
        <Input
          aria-label="免打扰开始时间"
          type="time"
          value={current.start}
          onChange={(e) =>
            onChange?.({
              kind: 'TIME_RANGE',
              start: e.target.value,
              end: current.end!,
              timezone: 'Asia/Shanghai',
            })
          }
        />
        <span>至</span>
        <Input
          aria-label="免打扰结束时间"
          type="time"
          value={current.end}
          onChange={(e) =>
            onChange?.({
              kind: 'TIME_RANGE',
              start: current.start!,
              end: e.target.value,
              timezone: 'Asia/Shanghai',
            })
          }
        />
        <Typography.Text type="secondary">北京时间；起止相同表示关闭本层时段</Typography.Text>
      </Space>
    );
  return (
    <Space direction="vertical" style={{ width: '100%' }}>
      {definition.fields.map((rule) => {
        const currentField = current.fields!.find((f) => f.key === rule.key)?.value ?? '';
        const change = (newValue: string) =>
          onChange?.({
            kind: 'OBJECT',
            fields: definition.fields.map((f) => ({
              key: f.key,
              value:
                f.key === rule.key ? newValue : current.fields!.find((p) => p.key === f.key)!.value,
            })),
          });
        const name = fieldNames[rule.key] ?? rule.key;
        return (
          <Space key={rule.key} wrap>
            <Typography.Text>{name}</Typography.Text>
            {rule.kind === 'BOOL' ? (
              <Switch
                aria-label={name}
                checked={currentField === 'true'}
                disabled={rule.fixed !== undefined}
                onChange={(v) => change(String(v))}
              />
            ) : rule.kind === 'ENUM' ? (
              <Select
                aria-label={name}
                value={currentField}
                options={rule.options!.map((v) => ({ value: v, label: label(v) }))}
                onChange={change}
              />
            ) : rule.kind === 'NUMBER' ? (
              <InputNumber
                aria-label={name}
                min={rule.min}
                max={rule.max}
                precision={0}
                value={Number(currentField)}
                onChange={(v) => {
                  if (v !== null) change(String(v));
                }}
              />
            ) : (
              <Input
                aria-label={name}
                type={rule.kind === 'TIME' ? 'time' : 'text'}
                value={currentField}
                onChange={(e) => change(e.target.value)}
              />
            )}
            {rule.fixed !== undefined && (
              <Typography.Text type="secondary">始终要求</Typography.Text>
            )}
          </Space>
        );
      })}
    </Space>
  );
}
