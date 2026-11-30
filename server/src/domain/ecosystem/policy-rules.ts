import { BizException } from '../../common/errors/biz.exception';
import { validPolicyValue } from './policy-value';
import { PolicyDefinition } from './policy.catalog';
import { PolicySourceDto, PolicyValueDto } from './shared.dto';

export interface PolicyFieldRule {
  key: string;
  kind: 'BOOL' | 'ENUM' | 'NUMBER' | 'TIME' | 'TIMEZONE';
  merge: 'AND' | 'OR' | 'MIN' | 'MAX' | 'RANK' | 'REPLACE';
  options?: string[];
  min?: number;
  max?: number;
  fixed?: string;
}
const field = (key: string, protection = false): PolicyFieldRule => ({
  key,
  kind: 'BOOL',
  merge: protection ? 'OR' : 'AND',
});
const rank = (key: string, options: string[]): PolicyFieldRule => ({
  key,
  kind: 'ENUM',
  merge: 'RANK',
  options,
});
const numeric = (key: string, min: number, max: number): PolicyFieldRule => ({
  key,
  kind: 'NUMBER',
  merge: 'MIN',
  min,
  max,
});
export const POLICY_FIELDS: Record<string, PolicyFieldRule[]> = {
  'cloudBand.limits': [
    numeric('maxRendersPerDay', 1, 24),
    numeric('maxTracks', 1, 8),
    numeric('maxDurationSeconds', 1, 120),
    numeric('retentionDays', 1, 180),
  ],
  'knowledge.review': [numeric('days', 1, 730)],
  'market.commerce': [numeric('paymentHours', 1, 720), numeric('paymentFeeBps', 0, 10000)],
  'assessment.storage': [numeric('rawRetentionDays', 1, 180)],
  'matching.payments': [numeric('paymentHours', 1, 720)],
  'ai.usage': [
    numeric('dailyMessages', 0, 500),
    numeric('retentionDays', 1, 365),
    numeric('maxInputChars', 100, 2000),
  ],
  'im.operations': [
    numeric('retentionDays', 1, 365),
    numeric('confidentialDays', 1, 365),
    numeric('maxGroupMembers', 2, 100),
  ],
  'live.limits': [
    numeric('capacity', 1, 1000),
    { ...numeric('attendanceSeconds', 1, 86400), merge: 'MAX' },
  ],
  'org.subscription': [
    numeric('graceDays', 0, 365),
    numeric('paymentHours', 1, 720),
    numeric('firstReminderDays', 1, 365),
    numeric('secondReminderDays', 1, 365),
    numeric('lastReminderDays', 1, 365),
  ],
  'community.contributions': [
    ...['level1', 'level2', 'level3', 'level4'].map((k) => numeric(k, 1, 100000)),
    ...[
      'postPoints',
      'answerPoints',
      'usefulPoints',
      'expertPoints',
      'creditPoints',
      'reportPoints',
      'violationPoints',
    ].map((k) => numeric(k, 0, 1000)),
    numeric('answerMinutes', 0, 60),
    numeric('muteHours', 1, 8760),
    ...['expertWeight', 'teacherWeight', 'memberWeight', 'acceptedWeight', 'endorseWeight'].map(
      (k) => numeric(k, 1, 1000),
    ),
  ],
  'learning.commerce': [
    numeric('maxMonths', 1, 3),
    numeric('redeemMonths', 1, 3),
    numeric('paymentMinutes', 1, 1440),
    numeric('maxBatchCodes', 1, 1000),
    numeric('maxGroupSeats', 1, 1000),
  ],
  'learning.attendance': [
    { ...numeric('completionPercent', 1, 100), merge: 'MAX' },
    numeric('makeupDays', 0, 90),
    {
      key: 'trainingDays',
      kind: 'ENUM',
      merge: 'REPLACE',
      options: ['WEEKDAYS', 'WEEKENDS', 'EVERY_DAY'],
    },
  ],
  'school.inviteDefaults': [numeric('validityHours', 1, 8760), numeric('maxUses', 1, 10000)],
  'guardian.requests': [
    numeric('invitationMinutes', 1, 60),
    numeric('requestHours', 1, 720),
    numeric('maxGuardians', 1, 5),
  ],
  'chat.media': ['image', 'audio', 'video', 'file', 'link'].map((k) => field(k)),
  'channel.confidential': [
    field('download'),
    field('forward'),
    field('screenshotNotice', true),
    field('watermark', true),
  ],
  'ui.reactions': [field('counts'), field('comments')],
  'camera.followAlong': [
    field('enabled'),
    field('firstUseConsent', true),
    field('guardianUnder14', true),
  ],
  'homework.video': [
    field('enabled'),
    numeric('retentionDays', 1, 3650),
    rank('viewers', ['PRIVATE', 'TEAM_TEACHERS', 'TEAM']),
  ],
  'assessment.audio': [field('enabled'), field('uploadRaw')],
  'live.interaction': [
    field('bulletComments'),
    field('preReview', true),
    field('micInviteOnly', true),
  ],
  'profile.identityDisplay': [field('school'), rank('realName', ['PRIVATE', 'TEAM', 'PUBLIC'])],
  'share.poster': [field('enabled'), field('schoolName')],
  'market.access': [field('upload'), rank('purchase', ['OFF', 'GUARDIAN', 'ON'])],
  'guardian.visibility': [field('learningReport'), field('dmContactList')],
  'community.sections': ['general', 'brass', 'woodwind', 'percussion', 'guard', 'drill'].map((k) =>
    field(k),
  ),
  'results.inquiry': [
    field('enabled'),
    numeric('submitDays', 1, 365),
    numeric('answerDays', 1, 365),
  ],
  'ai.drafts': [
    ...['news', 'cards', 'grading', 'weeklyReport'].map((k) => field(k)),
    { ...field('humanApproval', true), fixed: 'true' },
  ],
  'digest.schedule': [
    numeric('weekday', 1, 7),
    { key: 'time', kind: 'TIME', merge: 'REPLACE' },
    { key: 'timezone', kind: 'TIMEZONE', merge: 'REPLACE' },
  ],
};
const timePattern = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
function invalid(key: string): never {
  throw new BizException('VALIDATION_FAILED', 400, [
    { field: 'value', message: `Invalid value for ${key}` },
  ]);
}
export function validatePolicy(def: PolicyDefinition, value: PolicyValueDto): void {
  if (!validPolicyValue(value) || value.kind !== def.minor.kind) invalid(def.key);
  if (value.kind === 'ENUM' && !def.options.includes(value.choice!)) invalid(def.key);
  if (value.kind === 'NUMBER' || value.kind === 'DURATION') {
    if (
      value.number! < (def.min ?? 0) ||
      value.number! > (def.max ?? Number.MAX_SAFE_INTEGER) ||
      (def.integer && !Number.isInteger(value.number))
    )
      invalid(def.key);
  }
  if (value.kind === 'TIME_RANGE' && value.timezone !== 'Asia/Shanghai') invalid(def.key);
  if (value.kind !== 'OBJECT') return;
  const rules = POLICY_FIELDS[def.key];
  if (!rules || value.fields!.length !== rules.length) invalid(def.key);
  if (def.key === 'community.contributions') {
    const n = Object.fromEntries(value.fields!.map((f) => [f.key, Number(f.value)]));
    if (!(n.level1 < n.level2 && n.level2 < n.level3 && n.level3 < n.level4)) invalid(def.key);
  }
  for (const rule of rules) {
    const v = value.fields!.find((f) => f.key === rule.key)?.value;
    if (v === undefined || (rule.fixed !== undefined && v !== rule.fixed)) invalid(def.key);
    if (rule.kind === 'BOOL' && v !== 'true' && v !== 'false') invalid(def.key);
    if (rule.kind === 'ENUM' && !rule.options!.includes(v)) invalid(def.key);
    if (
      rule.kind === 'NUMBER' &&
      (!/^\d+$/.test(v) ||
        !Number.isSafeInteger(Number(v)) ||
        Number(v) < rule.min! ||
        Number(v) > rule.max!)
    )
      invalid(def.key);
    if (rule.kind === 'TIME' && !timePattern.test(v)) invalid(def.key);
    if (rule.kind === 'TIMEZONE') {
      try {
        new Intl.DateTimeFormat('en', { timeZone: v });
      } catch {
        invalid(def.key);
      }
    }
  }
}
const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
const clock = (minute: number) =>
  `${String(Math.floor(minute / 60) % 24).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
export function quietWindows(
  values: PolicyValueDto[],
): { startMinute: number; endMinute: number }[] {
  const intervals = values
    .flatMap((v) => {
      if (v.windows) return v.windows;
      const start = minutes(v.start!),
        end = minutes(v.end!);
      if (start === end) return [];
      return start < end
        ? [{ startMinute: start, endMinute: end }]
        : [
            { startMinute: 0, endMinute: end },
            { startMinute: start, endMinute: 1440 },
          ];
    })
    .filter((i) => i.startMinute < i.endMinute)
    .sort((a, b) => a.startMinute - b.startMinute);
  const merged: typeof intervals = [];
  for (const interval of intervals) {
    const last = merged.at(-1);
    if (last && interval.startMinute <= last.endMinute)
      last.endMinute = Math.max(last.endMinute, interval.endMinute);
    else merged.push({ ...interval });
  }
  return merged;
}
function mergeObject(def: PolicyDefinition, a: PolicyValueDto, b: PolicyValueDto): PolicyValueDto {
  return {
    kind: 'OBJECT',
    fields: POLICY_FIELDS[def.key].map((rule) => {
      const x = a.fields!.find((f) => f.key === rule.key)!.value,
        y = b.fields!.find((f) => f.key === rule.key)!.value;
      let value = y;
      if (rule.merge === 'AND') value = String(x === 'true' && y === 'true');
      if (rule.merge === 'OR') value = String(x === 'true' || y === 'true');
      if (rule.merge === 'MIN') value = String(Math.min(Number(x), Number(y)));
      if (rule.merge === 'MAX') value = String(Math.max(Number(x), Number(y)));
      if (rule.merge === 'RANK')
        value = rule.options![Math.min(rule.options!.indexOf(x), rule.options!.indexOf(y))];
      return { key: rule.key, value };
    }),
  };
}
export function mergePolicy(
  def: PolicyDefinition,
  a: PolicyValueDto,
  b: PolicyValueDto,
): PolicyValueDto {
  if (def.merge === 'OVERRIDE') return b;
  if (def.merge === 'RANK')
    return {
      kind: 'ENUM',
      choice: def.options[Math.min(def.options.indexOf(a.choice!), def.options.indexOf(b.choice!))],
    };
  if (def.merge === 'OBJECT_STRICT') return mergeObject(def, a, b);
  if (def.merge === 'QUIET_UNION') {
    const windows = quietWindows([a, b]);
    // The legacy pair is a display hint. Consumers enforce the exact union in windows,
    // including a full day (0..1440), which must never be mistaken for the empty 00:00 pair.
    return {
      kind: 'TIME_RANGE',
      timezone: 'Asia/Shanghai',
      start: windows.length ? clock(windows[0].startMinute) : '00:00',
      end: windows.length ? clock(windows.at(-1)!.endMinute) : '00:00',
      windows,
    };
  }
  if (a.kind === 'BOOL')
    return {
      kind: 'BOOL',
      boolean: def.merge === 'MAX' ? a.boolean! || b.boolean! : a.boolean! && b.boolean!,
    };
  return {
    kind: a.kind,
    number: def.merge === 'MAX' ? Math.max(a.number!, b.number!) : Math.min(a.number!, b.number!),
  };
}
export function resolvePolicySources(
  def: PolicyDefinition,
  isMinor: boolean,
  sources: PolicySourceDto[],
): PolicyValueDto {
  let value = isMinor ? def.minor : def.adult;
  // A locked platform restriction is an age-specific ceiling, not an editable default.
  if (def.locked && isMinor) return value;
  const applicable = sources.filter((s) => s.applied !== false);
  if (!applicable.length)
    return def.merge === 'QUIET_UNION' ? { ...value, windows: quietWindows([value]) } : value;
  value = applicable[0].value;
  for (const source of applicable.slice(1)) value = mergePolicy(def, value, source.value);
  return def.merge === 'QUIET_UNION' ? { ...value, windows: quietWindows([value]) } : value;
}
