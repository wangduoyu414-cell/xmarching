import { createHash } from 'node:crypto';

export function scenarioId(key) {
  return (
    '0000000001' +
    createHash('sha256')
      .update('xmarching-local-scenarios-v1:' + key)
      .digest('hex')
      .slice(0, 16)
      .toUpperCase()
  );
}

const localized = (zh, en) => ({ 'zh-CN': zh, ...(en ? { en } : {}) });
const hour = 3600000;
const dayInChina = (at) => new Date(+at + 8 * hour).toISOString().slice(0, 10);
const dayFromEvent = (start, lead) =>
  new Date(+new Date(dayInChina(start) + 'T00:00:00Z') - lead * 24 * hour);
const id = scenarioId;
export const rehearsalCategory = 'LOCAL_REHEARSAL';
export const rehearsalTemplate = {
  fields: [
    { key: 'title', label: '需求名称', type: 'TEXT', required: true },
    { key: 'requirements', label: '场地与时段', type: 'TEXT', required: true },
  ],
  requiredAttachments: [],
};

export function registrationTerms(eventId, userId, teamName, rate) {
  const teamNameKey = teamName.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
  return {
    teamName,
    teamNameKey,
    activeKey: 'EVENT:' + eventId + ':' + userId,
    teamActiveKey: 'EVENT:' + eventId + ':' + teamNameKey,
    publication: { mode: 'NONE' },
    quote: {
      feeUnit: 'PER_TEAM',
      unitPriceBase: 0,
      quantity: 1,
      subtotalBase: 0,
      discountRate: null,
      discountSource: 'NONE',
      finalBase: 0,
      display: { currency: 'CNY', amount: 0 },
      rateSnapshotId: rate.id,
      rateUpdatedAt: rate.asOf.toISOString(),
    },
  };
}

function editorial({ admin, student, images, at, add }) {
  const training = id('training');
  const article = {
    categoryCode: 'TRAINING',
    createdBy: admin,
    status: 'PUBLISHED',
    pinned: false,
    seo: {},
    tags: ['合排', '本地练习'],
    createdAt: at(-49),
    publishedAt: at(-48),
  };
  add('article', {
    ...article,
    id: training,
    slug: 'local-scenario-open-rehearsal',
    coverFileId: images[0],
    title: localized(
      '合排开放课 · 从四人队形到全团合奏，铜管与行进打击乐的起步、换位及收拍练习（本地演练）',
      'Open rehearsal · From four musicians to a full ensemble',
    ),
    summary: localized(
      '分组完成三轮练习，每轮结束后记录一个需要调整的动作。附场地安排、器材清单与课后练习。',
    ),
    content: localized(
      [
        '<p>本地演练资料。第一轮不带乐器，按口令走位。第二轮加入铜管，固定呼吸点。第三轮加入打击乐，比较转向前后的拍点。</p>',
        '<h2>到场后先确认三件事</h2>',
        '<ol><li>在排练厅入口找到声部和站位编号，按编号与同组队员集合。</li><li>将乐器箱沿墙摆放，预留一条通往出口的通道。</li><li>检查谱夹和节拍器，先试走两趟，再进入合排区。</li></ol>',
        '<h2>第一轮 · 保持间距</h2><p>四人排成一列，观察相邻队员的肩线。预备四拍后同时起步，第五拍停在标记线上。后排只看前排肩线，记录自己容易赶拍的位置。</p>',
        '<h2>第二轮 · 统一呼吸</h2><p>铜管声部在原地练习一个长音。两拍吸气，四拍吹奏，两拍收音。加入滑步后，再比较号口高度和音量变化。</p>',
        '<blockquote>当动作和声音同时需要调整时，先统一脚步，再恢复吹奏。</blockquote>',
        '<h2>第三轮 · 转向和收拍</h2><p>大鼓给出八拍，指挥在第七拍发出转向提示。内侧队员缩小步幅，外侧队员保持行进速度。最后一拍先收脚，再放下乐器。</p>',
        '<h2>课后记录</h2><ul><li>写下最难对齐的一拍。</li><li>记录第二次练习时的调整方法。</li><li>把仍需老师确认的问题带到下次排练。</li></ul>',
      ].join(''),
    ),
    activity: {
      startAt: at(336).toISOString(),
      endAt: at(340).toISOString(),
      timezone: 'Asia/Shanghai',
      location: localized('联合排练厅 · 西侧入口集合，铜管在一层，打击乐在二层'),
      priceBase: 0,
      priceOverrides: null,
      quota: 30,
      registrationMode: 'ONLINE',
      registrationClosesAt: at(264).toISOString(),
      collectParticipants: true,
      maxPerEnrollment: 4,
    },
  });
  add('article', {
    ...article,
    id: id('visit'),
    categoryCode: 'STUDY_TOUR',
    slug: 'local-scenario-visit',
    title: localized('排练厅参观 · 小组研学（本地演练）'),
    summary: localized('按声部观察排练，具体安排请咨询带队老师。'),
    content: localized('<p>参观者从侧台进入，在指定区域旁听。结束后由带队老师组织交流。</p>'),
    activity: {
      startAt: at(408).toISOString(),
      endAt: at(410).toISOString(),
      timezone: 'Asia/Shanghai',
      location: localized('合排厅侧台'),
      priceBase: null,
      priceOverrides: null,
      quota: null,
      registrationMode: 'CONTACT',
      registrationClosesAt: null,
      collectParticipants: false,
    },
  });
  const enrollment = id('enrollment');
  const people = ['演练队员甲', '演练队员乙'].map((name) => ({
    name,
    birthDate: null,
    gender: null,
    idType: null,
    idCipher: null,
    idMasked: null,
  }));
  const reason = '排练时间有变化，待确认后重新登记。';
  add('enrollment', {
    id: enrollment,
    no: 'LOCALTRAIN000001',
    articleId: training,
    userId: student,
    contactName: '演练领队',
    contactPhoneCountry: '+1',
    contactPhone: '2025550142',
    organization: '本地合排体验组',
    participantCount: people.length,
    participants: people,
    submittedAt: at(-32),
    createdAt: at(-32),
    locale: 'zh-CN',
    status: 'CANCELLED',
    cancelledBy: 'USER',
    cancelReason: reason,
    quote: { unitPriceBase: 0, quantity: people.length, finalBase: 0, currency: 'CNY' },
  });
  for (const [action, fromStatus, toStatus, offset] of [
    ['SUBMIT', null, 'SUBMITTED', -32],
    ['CANCEL', 'SUBMITTED', 'CANCELLED', -30],
  ]) {
    add('statusLog', {
      id: id('training:' + action),
      entityType: 'ENROLLMENT',
      entityId: enrollment,
      action,
      fromStatus,
      toStatus,
      actorType: 'USER',
      actorId: student,
      createdAt: at(offset),
      ...(fromStatus ? { remark: reason } : {}),
    });
  }
  add('aboutStat', {
    id: id('stat'),
    label: localized('本地演练 · 合排小组'),
    value: '4',
    enabled: false,
    createdBy: admin,
  });
  add('glossaryTerm', {
    id: id('term'),
    sourceLocale: 'zh-CN',
    term: '八拍预备练习',
    translations: { en: 'Eight-count preparation' },
    note: '本地演练 · 铜管与行进步法',
    enabled: false,
  });
}

function operations({ admin, images, drafts, at, add }) {
  const queue = [
    ['核对冬训营开营时间', '冬训营集合通知', '请在上午九点到排练厅集合，提前十分钟整理器材。'],
    ['检查巡游短片封面', '赛季巡游回顾', '巡游从场地西入口出发，铜管与打击乐声部分列两侧。'],
    ['校对通知中的场地名称', '排练地点调整', '原定室外训练改到一号排练厅，集合时间保持不变。'],
    ['补齐旗舞课的标题和图注', '旗舞初级班练习指南', '先练习旗杆绕轴旋转，再将练习拆成两个四拍。'],
    [
      '整理四人队形课的课前说明',
      '四人队形课前准备',
      '先记住本人编号和相邻队员的位置，按口令慢速走位。',
    ],
    ['复核训练基地图片权限', '实训基地开放日', '参观分组出发，拍摄前先与现场工作人员确认。'],
  ];
  if (drafts)
    queue.forEach(([task, title, body], index) => {
      add('opsTask', {
        id: id('manual:' + index),
        source: 'SYSTEM',
        refType: 'MANUAL',
        refId: id('manual-ref:' + index),
        title: task,
        priority: index < 2 ? 3 : 1,
        status: 'OPEN',
        createdAt: at(-5),
        slaDueAt: at(index * 4 - 1),
      });
      add('article', {
        id: id('draft:' + index),
        slug: 'winter-draft-' + index,
        categoryCode: 'NEWS',
        title: localized(title),
        summary: localized(body),
        content: localized('<p>' + body + '</p>'),
        tags: ['冬训'],
        pinned: false,
        seo: {},
        status: 'DRAFT',
        createdBy: admin,
        ...(index < images.length ? { coverFileId: images[index] } : {}),
      });
    });

  const tasks = [
    '核对合排课前的器材清单',
    '补齐第二声部的集合点',
    '把排练图注中的场次改为上午场',
    '核对巡游路线的中文地名',
    '复核重复提交的报名说明',
    '统一指挥口令的中英文写法',
    '确认训练基地的入口标识',
    '复核场地照片的横竖构图',
    '给视谱讲义补上声部说明',
    '确认号口练习示意图中的角度',
    '整理摄影组的选片意见',
    '检查队形图的边线距离',
    '记录周末训练时间变化',
    '对照排练记录核实四个声部的起拍顺序与转向练习时间，并复查移动端显示',
    '修订合奏示范视频简介',
    '整理参观问题和回答',
    '确认谱架借用与归还地点',
    '校对器材车出发时间',
    '核对二次提交的课后练习',
    '整理击鼓动作的镜头顺序',
    '复核课后记录中的声部代号',
  ];
  tasks.forEach((title, i) =>
    add('opsTask', {
      id: id('ops:' + i),
      source: 'SYSTEM',
      refType: 'MANUAL',
      refId: id('ref:' + i),
      title: '合排演练 · ' + title,
      priority: (i % 4) + 1,
      assigneeAdminId: admin,
      status: i % 5 === 0 ? 'DISMISSED' : 'DONE',
      createdAt: at(-80 - i),
      slaDueAt: at(-56 - i),
      closedAt: at(-64 - i),
      version: 3,
    }),
  );
  add('opsReplyTemplate', {
    id: id('reply'),
    name: '合排资料补充',
    source: 'ALL',
    updatedBy: admin,
    enabled: false,
    body: '请补充排练场次、队员所属声部和计划到场人数，便于安排练习位置。',
  });
}

function rehearsal({ student, teacher, team, section, at, add }) {
  const requests = [
    ['APPROVED', -432, '随校队外出交流，需要请假一天。', '已登记，回团后补练起步。'],
    ['REJECTED', -384, '本周需要调整排练时间。', '请写明具体场次和补练时间。'],
    ['PENDING', 144, '同日有校内活动，已与声部长约好次日补练。'],
  ];
  for (const [status, offset, reason, reviewReason] of requests) {
    const refId = id('leave:' + status);
    const date = dayInChina(at(offset));
    const createdAt = at(Math.min(-6, offset - 48));
    add('leaveRequest', {
      id: refId,
      teamId: team,
      userId: student,
      status,
      fromDate: date,
      toDate: date,
      reason,
      createdAt,
      ...(reviewReason
        ? { approvedBy: teacher, reviewerType: 'user', reviewReason, version: 2 }
        : {}),
    });
    add('opsTask', {
      id: id('ops:leave:' + status),
      source: 'SYSTEM',
      refType: 'LEAVE_REQUEST',
      refId,
      title: '乐团请假待审核',
      priority: 1,
      ownerScopeType: 'TEAM',
      ownerScopeId: team,
      slaDueAt: new Date(+createdAt + 24 * hour),
      createdAt,
      ...(reviewReason
        ? { status: 'DONE', closedAt: new Date(+createdAt + 2 * hour), version: 2 }
        : { status: 'OPEN' }),
    });
  }
  const practices = [
    ['graded', '预备拍 · 无乐器慢走八步', -14],
    ['improved', '滑步换向 · 收脚与转体同步', -12],
    ['section', '铜管齐奏 · 第一个长音的起音', -9],
    ['returned', '队形合排 · 第五拍落点复查', -6],
  ];
  for (const [key, title, offset] of practices) {
    const homeworkId = id('hw:' + key);
    const returned = key !== 'graded';
    const retry = returned && key !== 'returned';
    const open = key === 'returned';
    const requirement =
      '请在下一次打卡时写明第几拍出现偏差、调整了什么动作，以及第二次练习的结果。';
    add('homework', {
      id: homeworkId,
      scopeType: 'TEAM',
      scopeId: team,
      kind: 'CHECKIN',
      createdBy: teacher,
      creatorType: 'user',
      title,
      status: open ? 'OPEN' : 'CLOSED',
      instructions:
        '请以每分钟 80 拍完成两轮练习。第一轮只走位，第二轮加入呼吸，打卡时记录最难保持稳定的拍点。',
      createdAt: at(offset * 24 - 6),
      dueAt: open ? at(8) : at(offset * 24 + 48),
      remindedAt: open ? at(-1) : at(offset * 24 + 36),
      version: open ? 1 : 2,
    });
    for (let attempt = 1; attempt <= (retry ? 2 : 1); attempt++) {
      const checkInId = id('check:' + key + attempt);
      const time = (offset + attempt - 1) * 24;
      add('checkIn', {
        id: checkInId,
        userId: student,
        teamId: team,
        sectionCode: section,
        date: dayInChina(at(time)),
        scopeKey: 'TEAM:' + team,
        method: 'MANUAL',
        completion: 100,
        proof: 'SELF_REPORTED',
        stampCodes: [],
        createdAt: at(time),
      });
      const firstReturn = returned && attempt === 1;
      const second = attempt === 2;
      const needsSection = key === 'section';
      add('homeworkSubmission', {
        id: id('submission:' + key + attempt),
        homeworkId,
        userId: student,
        checkInId,
        attempt,
        status: firstReturn ? 'RETURNED' : 'GRADED',
        mediaStatus: 'NONE',
        note: second
          ? '第二轮在第四拍先把重心移到支撑脚，再换向。第五拍能跟上，最后两拍仍有些急。'
          : '按节拍练习了两轮，第二轮更稳。',
        submittedAt: at(time + 0.25),
        updatedAt: at(time + 2),
        retainUntil: at(time + 90 * 24),
        version: 2,
        ...(firstReturn
          ? { returnReason: requirement }
          : {
              grade: needsSection ? 76 : 92,
              gradedBy: teacher,
              feedback: needsSection
                ? '起音略晚，请在下次声部分排和鼓点一起单练。'
                : '收脚和换向已经对齐，保持相同步幅。',
            }),
        ...(second
          ? {
              previousSubmissionId: id('submission:' + key + '1'),
              priorRequirement: requirement,
              outcome: needsSection ? 'NEEDS_PRACTICE' : 'IMPROVED',
              recheckedAt: at(time + 2),
              ...(needsSection ? { followUp: 'SECTION' } : {}),
            }
          : {}),
      });
    }
  }
}

function learning({ teacher, student, course, lesson, work, event, at, add }) {
  add('favorite', { userId: student, targetType: 'WORK', targetId: work });
  add('follow', {
    id: id('follow'),
    userId: student,
    targetType: 'EVENT',
    targetId: event.id,
    level: 'DIGEST',
  });
  add('learnPackage', {
    id: id('package'),
    code: 'LOCAL_REHEARSAL',
    resourceType: 'COURSE',
    resourceIds: [course],
    name: '铜管入门与合排步法 · 一个月（演练停用）',
    monthlyPrice: 3900,
    currency: 'CNY',
    enabled: false,
  });
  for (const [kind, score, metrics] of [
    [
      'RHYTHM',
      86.5,
      {
        durationSeconds: 20,
        beatCount: 32,
        bpm: 96,
        meanOffsetMs: -8.25,
        meanAbsoluteErrorMs: 12.5,
        maxErrorMs: 37,
      },
    ],
    ['PITCH', 92, { durationSeconds: 32, noteCount: 25, meanCents: 6.4, correctPercent: 92 }],
  ]) {
    add('assessment', {
      id: id('assessment:' + kind),
      kind,
      score,
      userId: teacher,
      lessonId: lesson,
      createdAt: at(kind === 'RHYTHM' ? -4 : -2),
      metrics: Object.entries(metrics).map(([key, value]) => ({ key, value: String(value) })),
      checkInIds: [],
    });
  }
}

function season({ team, event, teacher, card, archive, at, add }) {
  const checklistId = id('list');
  add('seasonChecklist', {
    id: checklistId,
    teamId: team,
    eventId: event.id,
    eventDate: dayFromEvent(event.startAt, 0),
    createdAt: at(-72),
  });
  for (const [key, title, leadDays, status, deps] of [
    ['SITE', '复核场地边线与乐器摆放位置', 7, 'DONE', []],
    ['MARKS', '核对四人队形的间距和第五拍落点', 5, 'DOING', ['SITE']],
    ['LIST', '整理集合时间表与器材交接单', 3, 'TODO', ['MARKS']],
    ['BUS', '确认接驳车安排', 4, 'SKIPPED', []],
  ]) {
    const item = {
      itemKey: 'LOCAL_' + key,
      title,
      dependsOn: deps.map((k) => 'LOCAL_' + k),
      cardIds: key === 'MARKS' ? [card] : [],
    };
    add('checklistTemplate', {
      id: id('template:' + key),
      ...item,
      leadDays,
      enabled: false,
      createdAt: at(-80),
      version: 2,
    });
    add('seasonChecklistItem', {
      id: id('item:' + key),
      ...item,
      checklistId,
      status,
      dueDate: dayFromEvent(event.startAt, leadDays),
      createdAt: at(-72),
      remindedAt: at(-12),
      version: status === 'TODO' ? 1 : 2,
      ...(status === 'DOING' ? { assigneeUserId: teacher } : {}),
    });
  }
  add('annualElection', {
    id: id('election'),
    slug: 'local-rehearsal-recognition',
    year: event.startAt.getUTCFullYear(),
    title: '校园合排 · 年度协作记录（本地草案）',
    rules:
      '仅供本地练习。先核对授权与署名，再邀请评议。评议前确认利益关系，未完成复核的材料不进入展示。',
    categories: ['声部协作', '场地组织'],
    committeePersonIds: [],
    minCommittee: 1,
    minPeers: 1,
    nominationClosesAt: at(336),
    reviewClosesAt: at(504),
    status: 'DRAFT',
  });
  if (archive) {
    add('contentPack', {
      eventId: archive.id,
      status: 'DRAFT',
      provider: 'MOCK',
      aiGenerated: false,
      newsDrafts: localized('赛后内容包校对稿。逐一核对节目名称、拍摄机位和使用范围。'),
      items: archive.photos.map((p, sort) => ({
        type: 'GALLERY',
        targetId: p.id,
        title: (p.caption?.['zh-CN'] || archive.name['zh-CN']).slice(0, 200),
        sort,
      })),
    });
    add('opsTask', {
      id: id('ops:pack'),
      source: 'CONTENT',
      refType: 'CONTENT_PACK',
      refId: archive.id,
      status: 'OPEN',
      title: '赛后 48 小时内容包',
      priority: 2,
      slaDueAt: new Date(+archive.endAt + 48 * hour),
    });
  }
}

function community({ admin, teacher, student, displayName, images, space, memberData, at, add }) {
  const orgId = id('org');
  const category = rehearsalCategory;
  add('orgCategory', {
    id: id('category'),
    code: category,
    name: localized('合排与场地体验'),
    defaultLeadDays: 7,
    ...(memberData?.matching ? { rfqTemplateId: id('rfq:hall') } : {}),
  });
  add('organization', {
    id: orgId,
    slug: 'local-ensemble-studio',
    name: localized(
      '青穗校园行进艺术与联合排练工作室（本地演练）',
      'Rehearsal studio · Local sample',
    ),
    type: 'STUDIO',
    categories: [category],
    regionCode: 'CN-TJ',
    city: '天津',
    intro: localized('供校园乐团分组排练、整理行进路线和体验声部协作的本地演练资料。'),
    status: 'PUBLISHED',
    createdAt: at(-120),
  });
  add('disclosure', {
    id: id('disclosure'),
    relationType: 'OTHER',
    public: true,
    startsAt: at(-36),
    statement: localized(
      '青穗工作室为本地演练虚构机构，仅用于预览场地资料和图片排版，不涉及实际赞助或收费。',
    ),
    targets: [{ targetType: 'ORG', targetId: orgId }],
  });
  add('orgProduct', {
    id: id('product'),
    orgId,
    name: localized('室内外合排场地与分组练习示意'),
    description: localized('依次查看排练厅、场地和行进路线。横屏对照各站位，竖屏查看集合地点。'),
    imageFileIds: images,
    enabled: true,
  });
  add('orgProduct', {
    id: id('product:empty'),
    orgId,
    name: localized('声部走位指导 · 待补配图'),
    imageFileIds: [],
    price: { amount: 12000, currency: 'CNY' },
    enabled: false,
  });
  add('orgProduct', {
    id: id('product:priced'),
    orgId,
    name: localized('小组合排 · 排练厅分时体验（本地演练）'),
    description: localized('每组一小时，含站位标记和谱架。仅用于演示场地资料。'),
    imageFileIds: [],
    price: { amount: 8600, currency: 'CNY' },
    enabled: true,
  });
  const claim = id('claim');
  const reason = '演练资料缺少场地使用说明，请补齐后重新申请。';
  add('claim', {
    id: claim,
    subjectType: 'ORG',
    subjectId: orgId,
    claimantId: teacher,
    status: 'REJECTED',
    evidenceFileIds: [],
    reason,
    reviewerId: admin,
    createdAt: at(-72),
    reviewedAt: at(-36),
    version: 2,
  });
  add('opsTask', {
    id: id('ops:claim'),
    source: 'CLAIM',
    refType: 'CLAIM',
    refId: claim,
    title: '机构档案认领',
    priority: 2,
    status: 'DONE',
    assigneeAdminId: admin,
    createdAt: at(-72),
    slaDueAt: at(0),
    closedAt: at(-36),
    version: 2,
  });
  const post = id('post');
  const title = '由排练厅转到室外，怎样维持四人一排的间距？';
  const body =
    '室内可以看地面标记，转到室外后没有同样的参照物。大家在转向时会看前排肩线，还是先对齐外侧队员？';
  add('communityPost', {
    id: post,
    spaceId: space,
    type: 'QUESTION',
    authorUserId: student,
    personaSnapshot: { persona: 'STUDENT', displayName },
    title,
    body,
    structured: { section: 'BRASS' },
    visibility: 'PUBLIC',
    fileIds: [],
    status: 'PENDING_REVIEW',
    createdAt: at(-3),
    version: 2,
  });
  const review = id('case');
  add('moderationCase', {
    id: review,
    targetType: 'POST',
    targetId: post,
    targetVersion: 2,
    authorUserId: student,
    scopeId: space,
    trigger: 'NEW_USER',
    original: title + '\n' + body,
    status: 'OPEN',
    requiresHuman: true,
    createdAt: at(-3),
    slaDueAt: at(21),
  });
  add('opsTask', {
    id: id('ops:case'),
    source: 'MODERATION',
    refType: 'MODERATION_CASE',
    refId: review,
    title: '社区内容审核',
    priority: 2,
    status: 'OPEN',
    ownerScopeType: 'SPACE',
    ownerScopeId: space,
    createdAt: at(-3),
    slaDueAt: at(21),
  });
}

function memberWorkflows({
  admin,
  student,
  teacher,
  team,
  space,
  images,
  event,
  memberData,
  at,
  add,
}) {
  const { rate, sku, product, channel, conversation, registration } = memberData;
  const locale = 'zh-CN',
    name = '冬训队员 01',
    phone = { countryCode: '+86', number: '10000000000' };
  const email = 'rehearsal01@example.invalid';
  const orderId = id('sample-order'),
    item = sku.priceBase;
  add('message', {
    id: id('sample-message'),
    userId: student,
    category: 'TRAINING',
    subject: '合排前需要准备哪些器材？',
    content: '训练通知里有两张场地照片。请确认周六合排时是否需要自带谱架。',
    status: 'PENDING',
    locale,
    createdAt: at(-5),
  });
  add('order', {
    id: orderId,
    orderNo: 'O20261229000951',
    userId: student,
    status: 'PENDING_CONFIRM',
    subtotalBase: item,
    discountBase: 0,
    shippingFeeBase: 0,
    totalBase: item,
    displayCurrency: 'CNY',
    displayTotal: item,
    rateSnapshotId: rate.id,
    contact: { name, phone, email },
    shipping: {
      receiverName: name,
      phone,
      country: 'CN',
      province: '天津市',
      city: '天津市',
      district: '宝坻区',
      addressLine: '本地演练场一号排练厅',
    },
    stockLocked: false,
    restocked: false,
    locale,
    createdAt: at(-4),
  });
  add('orderItem', {
    id: id('sample-item'),
    orderId,
    productId: product.id,
    skuId: sku.id,
    productName: product.name,
    specText: localized('标准款', 'Standard'),
    unitPriceBase: item,
    subtotalBase: item,
    quantity: 1,
  });
  const submitted = (entityType, entityId, toStatus, offset) =>
    add('statusLog', {
      id: id('submitted:' + entityType),
      entityType,
      entityId,
      action: 'SUBMIT',
      fromStatus: null,
      toStatus,
      actorType: 'USER',
      actorId: student,
      createdAt: at(offset),
    });
  submitted('ORDER', orderId, 'PENDING_CONFIRM', -4);
  if (registration) {
    const eventId = id('open-day'),
      divisionCode = 'WINDS_OPEN';
    add('event', {
      id: eventId,
      createdBy: admin,
      seasonId: event.seasonId,
      slug: 'rehearsal-open-day',
      name: localized('冬季合排开放日 · 场地走位体验', 'Open rehearsal day'),
      summary: localized('按团体报名，现场练习直线行进与弧形变换。'),
      description: localized(
        '从热身到分声部走场，每队准备一段八拍练习。请领队到一号门领取点位图。',
      ),
      coverFileId: images[0],
      startAt: at(168),
      endAt: at(173),
      timezone: 'Asia/Shanghai',
      country: 'CN',
      city: localized('天津', 'Tianjin'),
      venue: localized('本地演练场一号排练厅'),
      divisions: [{ code: divisionCode, name: localized('行进管乐公开组', 'Marching winds') }],
      priceBase: 0,
      priceOverrides: {},
      feeUnit: 'PER_TEAM',
      registrationMode: 'ONLINE',
      registrationOpensAt: at(-48),
      registrationClosesAt: at(96),
      quota: 12,
      allowInvitationLetter: false,
      notes: localized('报名后由领队在个人中心查看审核进度。'),
      featured: false,
      status: 'PUBLISHED',
      publishedAt: at(-72),
      seo: {},
    });
    add('registration', {
      id: id('sample-entry'),
      no: 'R20261229000951',
      targetType: 'EVENT',
      targetId: eventId,
      userId: student,
      ...registrationTerms(eventId, student, '北岸冬训小组', rate),
      country: 'CN',
      city: '天津',
      leaderName: name,
      leaderPhoneCountryCode: phone.countryCode,
      leaderPhone: phone.number,
      leaderEmail: email,
      memberCount: 13,
      divisionCode,
      programTitle: '起步与变换',
      needInvitationLetter: false,
      attachments: [],
      status: 'SUBMITTED',
      locale,
      submittedAt: at(-12),
      createdAt: at(-12),
    });
    submitted('REGISTRATION', id('sample-entry'), 'SUBMITTED', -12);
  }
  const [userA, userB] = [student, teacher].sort();
  const channelId = id('brass-channel'),
    conversationId = id('sample-conversation');
  if (channel)
    add('imChannel', {
      id: channelId,
      spaceId: space,
      vendorGroupId: 'xm_local_rehearsal',
      createdBy: teacher,
      status: 'ACTIVE',
    });
  if (conversation)
    add('imConversation', {
      id: conversationId,
      userA,
      userB,
      requestedBy: student,
      status: 'ACTIVE',
      lastMessageAt: at(-1),
    });
  for (const [index, text] of [
    '周六合排先练第二个八拍，请带节拍器。',
    '合排前先看四人队形，从 P2 视角观察第 5 拍。',
    '好的，我会先核对落脚位置。',
  ].entries()) {
    if (index ? !conversation : !channel) continue;
    add('imMessage', {
      id: id('text:' + index),
      ...(index ? { conversationId, receiverId: index === 2 ? teacher : student } : { channelId }),
      senderId: index === 2 ? student : teacher,
      provider: 'MOCK',
      kind: 'TEXT',
      text,
      status: 'SENT',
      safety: {},
      createdAt: at(-3 + index),
      expiresAt: at(168),
    });
  }
  if (memberData.matching)
    matchingRecords({ teacher, student, team, matching: memberData.matching, at, add });
}

function matchingRecords({ teacher, student, team, matching, at, add }) {
  const buyer = { buyerId: team, buyerType: 'TEAM' };
  const requestId = id('request:hall');
  const providerUser = matching.providerUser === student && teacher !== student ? student : null;
  const publishedAt = at(-6);
  const expiresAt = at(-6 + matching.ttlDays * 24);
  add('rfqTemplate', {
    id: id('rfq:hall'),
    categoryCode: rehearsalCategory,
    ...rehearsalTemplate,
    enabled: true,
    version: 1,
    createdAt: at(-8),
  });
  add('matchingRequest', {
    id: requestId,
    ...buyer,
    createdBy: teacher,
    categoryCode: rehearsalCategory,
    templateVersion: 1,
    templateSnapshot: rehearsalTemplate,
    fields: [
      { key: 'title', text: '冬训小组合排场地（本地演练）' },
      { key: 'requirements', text: '13 人分组练习，需一小时室内场地、谱架和可移动站位标记。' },
    ],
    quantity: 1,
    deliveryDate: dayFromEvent(at(1080), 0),
    currency: 'CNY',
    regionCode: 'CN-TJ',
    attachments: [],
    audience: 'ALL',
    selectedOrgIds: [],
    expiresAt,
    status: providerUser ? 'AWARDED' : 'OPEN',
    publishedAt,
    createdAt: at(-7),
    version: providerUser ? 3 : 2,
  });
  if (!providerUser) return;
  const provider = { providerId: id('org'), providerType: 'ORG' };
  const deal = { amount: 8600, currency: 'CNY' };
  const quoteId = id('quote:hall');
  add('matchingQuote', {
    id: quoteId,
    requestId,
    ...provider,
    createdBy: providerUser,
    ...deal,
    leadTimeDays: 7,
    sampleOffered: false,
    attachments: [],
    validUntil: expiresAt,
    status: 'AWARDED',
    notes: '一小时排练厅场地，含站位标记和谱架。',
    createdAt: at(-3),
    version: 2,
  });
  add('matchingDeal', {
    id: id('deal:hall'),
    requestId,
    quoteId,
    ...buyer,
    ...provider,
    ...deal,
    attachmentIds: [],
    mode: 'MATCH_ONLY',
    status: 'AWARDED',
    createdAt: at(-1),
  });
}

export function scenarioRecords(context) {
  const records = new Map();
  function add(model, row) {
    if (!records.has(model)) records.set(model, []);
    records.get(model).push(row);
  }
  const at = (offset) => new Date(+context.now + offset * hour);
  if (context.winter) winterCamp({ ...context, at, add });
  if (context.rehearsals) winterRehearsals({ ...context, at, add });
  if (context.topic) winterTopic({ ...context, at, add });
  if (context.recruit) winterRecruitment({ ...context, at, add });
  for (const build of [editorial, operations, rehearsal, learning, season, community])
    build({ ...context, at, add });
  if (context.memberData) memberWorkflows({ ...context, at, add });
  if (context.annualYear) {
    const year = context.annualYear;
    for (const [subjectType, subjectId] of [
      ['TEAM', context.team],
      ['USER', context.student],
    ]) {
      add('annualReview', {
        id: id('annual:' + subjectType),
        subjectId,
        subjectType,
        year,
        generatedAt: context.now,
      });
    }
    add('yearbook', {
      year,
      entries: [{ id: id('annual:TEAM'), caption: '冬训第一周', coverFileId: null }],
      publishedAt: context.now,
      updatedBy: context.admin,
    });
  }
  return records;
}

function winterRecruitment({ teacher, team, at, add }) {
  add('opportunity', {
    id: id('opportunity'),
    posterType: 'TEAM',
    posterId: team,
    type: 'BAND_RECRUIT',
    createdBy: teacher,
    title: '冬季联合排练招募铜管与打击乐队员（本地演练）',
    description: '周六上午分声部排练，首场完成四人一组的行进路线练习。仅供本地体验。',
    requirements: '能够参加连续两次合排。',
    compensation: '无费用',
    regionCode: 'CN-TJ',
    startsAt: at(240),
    endsAt: at(720),
    deadline: at(120),
    acceptsMinors: false,
    needsGuardianConsent: false,
    status: 'OPEN',
  });
}

function winterCamp({ teacher, student, at, add }) {
  const camp = id('camp');
  add('camp', {
    id: camp,
    title: '冬训营 · 铜管与行进步法',
    sectionCode: 'MARCHING',
    level: 'L1',
    term: '第一期',
    headTeacherId: teacher,
    capacity: 20,
    startAt: at(-48),
    endAt: at(360),
    status: 'OPEN',
    createdAt: at(-100),
  });
  add('campEnrollment', {
    id: id('camp:student'),
    campId: camp,
    userId: student,
    status: 'ENROLLED',
    joinedAt: at(-60),
    createdAt: at(-60),
  });
}

function winterTopic({ admin, course, work, at, add }) {
  add('knowledgeTopic', {
    id: id('topic'),
    slug: 'winter-practice',
    title: '冬季合排准备',
    intro: '从滑步到重音，合排前检查两个动作。',
    items: [
      { targetType: 'COURSE', targetId: course, sort: 0 },
      { targetType: 'WORK', targetId: work, sort: 1 },
    ],
    createdBy: admin,
    publishAt: at(-1),
    status: 'PUBLISHED',
  });
}

function winterRehearsals({ teacher, team, admin, student, member, at, add }) {
  const rehearsals = [
    ['today', '冬训合排 · 第一次走场', '一号排练厅', '冬训 01', -1],
    ['next', '铜管与打击乐合排', '室外训练场', '冬训 02', 27],
  ];
  for (const [key, title, venue, edition, starts] of rehearsals) {
    add('teamRehearsal', {
      id: id('plan:' + key),
      teamId: team,
      title,
      venue,
      edition,
      startsAt: at(starts),
      createdBy: teacher,
    });
  }
  for (const [key, title, kind, due, instructions] of [
    [
      'routine',
      '第 5 拍落脚与重心转移',
      'CHECKIN',
      30,
      '以每分钟 96 拍练习两个八拍，在第 5 拍停下检查脚跟落点。完成后交打卡记录。',
    ],
    [
      'media',
      '铜管声部 · 八拍起步录像',
      'VIDEO',
      54,
      '横向取景，保留脚跟与号口。按 96 BPM 完成两个八拍。',
    ],
    [
      'exercise',
      '分声部练习 · 对齐预备拍',
      'CHECKIN',
      72,
      '全团先听四拍预备拍，以稳定速度行进八步，完成后提交打卡记录。',
    ],
  ]) {
    add('homework', {
      id: id('winter:' + key),
      scopeType: 'TEAM',
      scopeId: team,
      createdBy: teacher,
      creatorType: 'user',
      title,
      kind,
      instructions,
      dueAt: at(due),
      createdAt: at(-6),
      status: 'OPEN',
    });
  }
  const sections = ['BRASS', 'PERCUSSION', 'COLOR_GUARD', 'WOODWIND'];
  for (let index = 0; index <= 12; index++) {
    const num = String(index + 1).padStart(2, '0');
    const userId = index ? id('player:' + num) : student;
    const memberId = index ? id('member:' + num) : member;
    const sectionCode = sections[index % sections.length];
    if (index) {
      add('user', {
        id: userId,
        nickname: '冬训队员 ' + num,
        locale: 'zh-CN',
        status: 'ACTIVE',
        isMinor: false,
        registerChannel: 'EMAIL',
        registeredIp: '127.0.0.1',
        createdAt: at(-550),
      });
      add('teamMember', {
        id: memberId,
        teamId: team,
        userId,
        sectionCode,
        role: 'MEMBER',
        status: 'CONFIRMED',
        joinMethod: 'ADMIN',
        fromYear: at(-500).getUTCFullYear(),
        confirmedBy: admin,
        createdAt: at(-500),
      });
    }
    for (const [key] of rehearsals) {
      const attendance =
        key === 'today' && index > 0 && index <= 4 ? (index === 4 ? 'ABSENT' : 'PRESENT') : null;
      const intent =
        index === 0 || index > 8 ? null : index === 4 ? 'NO' : index === 8 ? 'UNSURE' : 'YES';
      const confirmation = intent === 'YES' ? (index === 6 ? 'HELP' : 'READY') : null;
      add('rehearsalSeat', {
        rehearsalId: id('plan:' + key),
        memberId,
        userId,
        position: 'P' + num,
        attendance,
        intent,
        confirmation,
        version: 1 + Number(Boolean(attendance)) + Number(Boolean(intent)),
      });
    }
    if (index === 0 || index > 8) continue;
    const checkInId = id('winter:check:' + num);
    add('checkIn', {
      id: checkInId,
      date: dayInChina(at(-1)),
      userId,
      teamId: team,
      sectionCode,
      scopeKey: 'TEAM:' + team,
      method: 'MANUAL',
      completion: 100,
      proof: 'SELF_REPORTED',
      stampCodes: [],
      createdAt: at(-1),
    });
    add('homeworkSubmission', {
      id: id('winter:submission:' + num),
      homeworkId: id('winter:routine'),
      userId,
      checkInId,
      attempt: 1,
      status: 'SUBMITTED',
      note: index % 2 ? '完成两次八拍，第二次重心比较稳。' : '第 5 拍步幅偏小，想请老师看一下。',
      retainUntil: at(24 * 90),
      submittedAt: at(-0.6 + index * 0.05),
    });
  }
}
