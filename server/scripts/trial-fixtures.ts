import { createHash } from 'node:crypto';
import { TrialError, type TrialScenario } from './trial-safety';

export const trialModels = [
  'user',
  'region',
  'school',
  'team',
  'scopeRole',
  'schoolAffiliation',
  'guardianBinding',
  'teamMember',
  'season',
  'show',
  'homework',
  'checkIn',
  'homeworkSubmission',
  'teamRehearsal',
  'rehearsalSeat',
  'event',
  'registration',
  'eventScheduleItem',
  'eventScheduleChange',
  'eventScheduleReceipt',
  'eventResult',
  'notification',
] as const;
export type TrialModel = (typeof trialModels)[number];
export type TrialRecord = {
  key: string;
  model: TrialModel;
  where: Record<string, unknown>;
  match: Record<string, unknown>;
  data: Record<string, unknown>;
  ownership: Record<string, unknown>;
  unique: Record<string, unknown>[];
};
export function trialId(scenario: TrialScenario, name: string) {
  let value = BigInt(
    '0x' +
      createHash('sha256')
        .update(`xmarching:trial:v1:${scenario}:${name}`)
        .digest('hex')
        .slice(0, 32),
  );
  const alphabet = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  let id = '';
  for (let index = 0; index < 26; index++) {
    id = alphabet[Number(value & 31n)] + id;
    value >>= 5n;
  }
  return id;
}
export const trialManifestKey = (scenario: TrialScenario) => `trial.fixture.${scenario}.v1`;

export function trialFixtures(scenario: TrialScenario, anchor: string) {
  const when = Date.parse(anchor);
  if (!Number.isFinite(when)) throw new TrialError('Invalid trial anchor.');
  const at = (days: number, minutes = 0) => new Date(when + days * 86400000 + minutes * 60000);
  const id = (name: string) => trialId(scenario, name);
  const zh = (text: string) => ({ 'zh-CN': text });
  const records: TrialRecord[] = [];
  const add = (
    model: TrialModel,
    key: string,
    data: Record<string, unknown>,
    ownership: Record<string, unknown>,
    unique: Record<string, unknown>[] = [],
    composite?: { where: Record<string, unknown>; match: Record<string, unknown> },
  ) => {
    const row = { ...(composite ? {} : { id: id(key) }), ...data };
    const match = composite?.match ?? { id: row.id };
    records.push({
      model,
      key,
      data: row,
      where: composite?.where ?? match,
      match,
      ownership,
      unique,
    });
    return row.id as string;
  };
  const user = (key: string, minor = false) => {
    const username = `trial_${scenario}_${key}`;
    return add(
      'user',
      'user:' + key,
      {
        username,
        nickname: `演练 ${key}`.slice(0, 30),
        locale: 'zh-CN',
        status: 'ACTIVE',
        isMinor: minor,
        birthDate: new Date(minor ? '2013-01-01' : '1990-01-01'),
        registerChannel: 'EMAIL',
        registeredIp: '127.0.0.1',
        createdAt: at(-3),
      },
      { username },
      [{ username }],
    );
  };
  const teacher = user('teacher'),
    parent = scenario === 'teaching' ? user('parent') : undefined;
  const region = `TRIAL_${scenario.toUpperCase()}`;
  add(
    'region',
    'region',
    { code: region, name: `[隔离演练] ${scenario}`, enabled: true },
    { code: region },
    [],
    { where: { code: region }, match: { code: region } },
  );
  const teams: string[] = [];
  for (let index = 0; index < 2; index++) {
    const schoolId = add(
      'school',
      `school:${index}`,
      {
        name: `[隔离演练] 学校 ${index + 1}`,
        aliases: [],
        regionCode: region,
        type: 'SECONDARY',
        status: 'ACTIVE',
        source: 'TRIAL',
      },
      { regionCode: region, source: 'TRIAL' },
    );
    const slug = `trial-${scenario}-team-${index + 1}`;
    const teamId = add(
      'team',
      `team:${index}`,
      {
        slug,
        name: zh(`[隔离演练] 乐团 ${index + 1}`),
        schoolId,
        country: 'CN',
        city: zh('隔离演练'),
        type: 'SCHOOL',
        socials: {},
        status: 'PUBLISHED',
      },
      { slug, schoolId },
      [{ slug }],
    );
    teams.push(teamId);
    add(
      'scopeRole',
      `teacher-role:${index}`,
      {
        userId: teacher,
        role: 'TEAM_COACH',
        scopeType: 'TEAM',
        scopeId: teamId,
        status: 'ACTIVE',
        label: `trial:${scenario}`,
        assignedBy: teacher,
      },
      { userId: teacher, scopeId: teamId },
    );
  }
  const year = scenario === 'teaching' ? 2098 : 2099;
  const seasonId = add(
    'season',
    'season',
    {
      year,
      name: zh(`[隔离演练] ${scenario}`),
      isCurrent: false,
      notice: {},
      scheduleNote: {},
      status: 'PUBLISHED',
    },
    { year },
    [{ year }],
  );
  const showId = add(
    'show',
    'show',
    {
      teamId: teams[0],
      seasonId,
      title: zh('[隔离演练] 同一节目'),
      source: 'TRIAL',
      sourceKey: `trial:${scenario}:show`,
      status: 'CONFIRMED',
    },
    { teamId: teams[0], sourceKey: `trial:${scenario}:show` },
    [{ sourceKey: `trial:${scenario}:show` }],
  );

  if (scenario === 'teaching') {
    const students: { userId: string; memberId: string }[] = [];
    for (let index = 0; index < 12; index++) {
      const userId = user(`student${String(index + 1).padStart(2, '0')}`, index < 2);
      const memberId = add(
        'teamMember',
        `member:${index}`,
        {
          teamId: teams[0],
          userId,
          role: 'MEMBER',
          sectionCode: index < 6 ? 'BRASS' : 'PERCUSSION',
          status: 'CONFIRMED',
          joinMethod: 'TRIAL',
          confirmedBy: teacher,
        },
        { teamId: teams[0], userId },
      );
      add(
        'schoolAffiliation',
        `affiliation:${index}`,
        { userId, schoolId: id('school:0'), enrollYear: 2026, status: 'ACTIVE', via: 'TRIAL' },
        { userId, schoolId: id('school:0') },
        [{ userId_schoolId: { userId, schoolId: id('school:0') } }],
      );
      students.push({ userId, memberId });
    }
    const other = user('otherStudent');
    add(
      'teamMember',
      'other-member',
      { teamId: teams[1], userId: other, role: 'MEMBER', status: 'CONFIRMED', joinMethod: 'TRIAL' },
      { teamId: teams[1], userId: other },
    );
    add(
      'guardianBinding',
      'binding',
      {
        childUserId: students[0].userId,
        guardianUserId: parent,
        relationship: '监护人',
        status: 'APPROVED',
        boundAt: at(-2),
      },
      { childUserId: students[0].userId, guardianUserId: parent },
      [{ childUserId_guardianUserId: { childUserId: students[0].userId, guardianUserId: parent } }],
    );
    const homeworkId = add(
      'homework',
      'homework',
      {
        scopeType: 'TEAM',
        scopeId: teams[0],
        title: '[隔离演练] 基础练习',
        instructions: '合成打卡样本：7 人已确认，2 人重交待看，2 人待重交，1 人未交。',
        kind: 'CHECKIN',
        dueAt: at(7),
        createdAt: at(-3),
        createdBy: teacher,
        creatorType: 'user',
        remindedAt: at(0),
        status: 'OPEN',
      },
      { scopeId: teams[0], createdBy: teacher },
    );
    for (let index = 0; index < 11; index++) {
      const { userId } = students[index];
      const retry = index >= 7 && index < 9;
      for (let attempt = 1; attempt <= (retry ? 2 : 1); attempt++) {
        const checkInId = add(
          'checkIn',
          `checkin:${index}:${attempt}`,
          {
            userId,
            date: at(attempt - 3)
              .toISOString()
              .slice(0, 10),
            scopeKey: `TEAM:${teams[0]}`,
            teamId: teams[0],
            method: 'MANUAL',
            completion: 100,
            proof: 'SELF',
            stampCodes: [],
            createdAt: at(attempt - 3),
          },
          { userId, teamId: teams[0] },
        );
        const status = index < 7 ? 'GRADED' : attempt === 2 ? 'SUBMITTED' : 'RETURNED';
        add(
          'homeworkSubmission',
          `submission:${index}:${attempt}`,
          {
            homeworkId,
            userId,
            attempt,
            checkInId,
            status,
            submittedAt: at(attempt - 3, index),
            retainUntil: at(180),
            mediaStatus: 'NONE',
            ...(index < 7 ? { grade: 85, feedback: '已确认基础练习。', gradedBy: teacher } : {}),
            ...(status === 'RETURNED' ? { returnReason: '请再做一次基础练习。' } : {}),
            ...(attempt === 2
              ? {
                  previousSubmissionId: id(`submission:${index}:1`),
                  priorRequirement: '请再做一次基础练习。',
                }
              : {}),
          },
          { homeworkId, userId, attempt },
          [{ homeworkId_userId_attempt: { homeworkId, userId, attempt } }],
        );
      }
    }
    for (let round = 0; round < 2; round++) {
      const rehearsalId = add(
        'teamRehearsal',
        `rehearsal:${round}`,
        {
          teamId: teams[0],
          showId,
          title: '[隔离演练] 合排',
          venue: '本机演练场',
          edition: `教学第 ${round + 1} 版`,
          startsAt: at(2 + round),
          createdBy: teacher,
        },
        { teamId: teams[0], showId },
      );
      for (const [index, { userId, memberId }] of students.entries()) {
        const moved = round === 1 && index < 2;
        const position = `第 ${moved ? 2 - index : index + 1} 位`;
        const match = { rehearsalId, memberId };
        add(
          'rehearsalSeat',
          `seat:${round}:${index}`,
          {
            ...match,
            userId,
            position,
            previous: moved ? `第 ${index + 1} 位` : null,
            confirmation: moved ? null : 'READY',
            intent: index === 11 ? 'NO' : 'YES',
            attendance: null,
          },
          { ...match, userId },
          [],
          { where: { rehearsalId_memberId: match }, match },
        );
      }
    }
  } else {
    const eventId = id('event'),
      itemId = id('schedule');
    const slug = 'trial-event-round';
    add(
      'event',
      'event',
      {
        slug,
        seasonId,
        name: zh('[隔离演练] 双队赛程'),
        summary: {},
        description: {},
        startAt: at(3),
        endAt: at(3, 180),
        timezone: 'Asia/Shanghai',
        country: 'CN',
        city: zh('隔离演练'),
        venue: zh('本机场地'),
        divisions: [{ code: 'OPEN', name: zh('公开组') }],
        priceBase: 0,
        priceOverrides: {},
        notes: {},
        seo: {},
        allowInvitationLetter: false,
        featured: false,
        status: 'PUBLISHED',
        publishedAt: at(-1),
        resultsPublishedAt: at(0),
        registrationMode: 'ONLINE',
        version: 2,
      },
      { slug, seasonId },
      [{ slug }],
    );
    const leaders: string[] = [];
    for (let index = 0; index < 2; index++) {
      const userId = user(`leader${index + 1}`);
      leaders.push(userId);
      add(
        'teamMember',
        `leader-member:${index}`,
        {
          teamId: teams[index],
          userId,
          role: 'TEAM_OFFICIAL',
          status: 'CONFIRMED',
          joinMethod: 'TRIAL',
        },
        { teamId: teams[index], userId },
      );
      add(
        'scopeRole',
        `leader-role:${index}`,
        {
          userId,
          role: 'TEAM_ADMIN',
          scopeType: 'TEAM',
          scopeId: teams[index],
          status: 'ACTIVE',
          assignedBy: teacher,
        },
        { userId, scopeId: teams[index] },
      );
      const no = id(`registration:${index}`).slice(-20);
      add(
        'registration',
        `registration:${index}`,
        {
          no,
          targetType: 'EVENT',
          targetId: eventId,
          userId,
          teamId: teams[index],
          teamName: `[隔离演练] 乐团 ${index + 1}`,
          teamNameKey: `trial-event-team-${index + 1}`,
          country: 'CN',
          city: '隔离演练',
          leaderName: `演练领队 ${index + 1}`,
          leaderPhoneCountryCode: '+86',
          leaderPhone: '00000000000',
          leaderEmail: `leader${index + 1}@example.invalid`,
          memberCount: 12,
          divisionCode: 'OPEN',
          needInvitationLetter: false,
          attachments: [],
          quote: { finalBase: 0 },
          status: 'CONFIRMED',
          submittedAt: at(-2),
          approvedAt: at(-1),
          locale: 'zh-CN',
          sourceCode: 'TRIAL',
          activeKey: `EVENT:${eventId}:${userId}`,
          publication: {
            mode: 'NAME',
            decidedAt: at(-1).toISOString(),
            reference: 'Synthetic trial consent: team name and result only',
          },
        },
        { targetId: eventId, userId, no },
        [{ no }],
      );
      add(
        'eventResult',
        `result:${index}`,
        {
          eventId,
          teamId: teams[index],
          divisionCode: 'OPEN',
          place: index + 1,
          totalScore: String(91 - index),
          captions: [],
          published: true,
          sort: index,
        },
        { eventId, teamId: teams[index] },
        [{ eventId_divisionCode_teamId: { eventId, divisionCode: 'OPEN', teamId: teams[index] } }],
      );
    }
    add(
      'eventScheduleItem',
      'schedule',
      { eventId, startAt: at(3, -20), title: zh('检录'), sort: 0 },
      { eventId },
    );
    const snap = (minute: number) => ({
      startAt: at(3, minute).toISOString(),
      endAt: null,
      title: zh('检录'),
      description: null,
      teamId: null,
    });
    for (let revision = 1; revision <= 2; revision++) {
      const changeId = add(
        'eventScheduleChange',
        `change:${revision}`,
        {
          eventId,
          itemId,
          version: revision,
          timezone: 'Asia/Shanghai',
          before: snap(-(revision - 1) * 10),
          after: snap(-revision * 10),
          createdAt: at(-1, revision),
        },
        { eventId, itemId, version: revision },
        [{ eventId_version: { eventId, version: revision } }],
      );
      for (let index = 0; index < 2; index++) {
        const registrationId = id(`registration:${index}`),
          match = { changeId, registrationId };
        add(
          'eventScheduleReceipt',
          `receipt:${revision}:${index}`,
          {
            ...match,
            userId: leaders[index],
            teamId: teams[index],
            notifiedAt: at(-1, revision),
            acknowledgedAt: index === 0 ? at(-1, revision + 1) : null,
            supersededAt: revision === 1 ? at(-1, 2) : null,
          },
          { ...match, userId: leaders[index] },
          [],
          { where: { changeId_registrationId: match }, match },
        );
        add(
          'notification',
          `notice:${revision}:${index}`,
          {
            userId: leaders[index],
            key: 'event_schedule_change',
            title: '[隔离演练] 检录改期',
            body: '请核对本场检录时间，演出时间不变。',
            link: `/learn/events/registrations/${id(`registration:${index}`).slice(-20)}`,
            readAt: index === 0 ? at(0) : null,
            data: { trial: scenario, changeId, registrationId },
          },
          { userId: leaders[index], key: 'event_schedule_change' },
        );
      }
    }
  }
  return { scenario, anchor, records };
}
