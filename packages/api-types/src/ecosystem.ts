// 由 contracts/ecosystem-catalog.json 生成。不要手改。
export const ecosystemCatalog = {
  version: 1,
  featureDefaults: {
    identity: false,
    policies: false,
    schools: false,
    graph: false,
    claims: false,
    learning: false,
    cloudBand: false,
    community: false,
    commercial: false,
    organizations: false,
    gear: false,
    matching: false,
    live: false,
    im: false,
    companion: false,
    season: false,
    market: false,
    knowledge: false,
    operations: false,
    analytics: false,
    yearbook: false,
  },
  policyChains: {
    people: [
      'PLATFORM',
      'REGION',
      'SCHOOL',
      'TEAM',
      'SECTION',
      'PROJECT',
      'CHANNEL',
      'PARENT',
      'USER',
    ],
    event: ['PLATFORM', 'EVENT'],
    matching: ['PLATFORM', 'CATEGORY', 'ORG'],
  },
  policies: [
    {
      key: 'learning.commerce',
      label: '学堂开通额度',
      feature: 'learning',
      scopes: ['PLATFORM'],
      merge: 'OBJECT_STRICT',
      minor: {
        kind: 'OBJECT',
        fields: [
          {
            key: 'maxMonths',
            value: '3',
          },
          {
            key: 'redeemMonths',
            value: '3',
          },
          {
            key: 'paymentMinutes',
            value: '30',
          },
          {
            key: 'maxBatchCodes',
            value: '1000',
          },
          {
            key: 'maxGroupSeats',
            value: '1000',
          },
        ],
      },
      adult: {
        kind: 'OBJECT',
        fields: [
          {
            key: 'maxMonths',
            value: '3',
          },
          {
            key: 'redeemMonths',
            value: '3',
          },
          {
            key: 'paymentMinutes',
            value: '30',
          },
          {
            key: 'maxBatchCodes',
            value: '1000',
          },
          {
            key: 'maxGroupSeats',
            value: '1000',
          },
        ],
      },
      options: [],
      description: '学堂开通额度',
    },
    {
      key: 'learning.attendance',
      label: '打卡与出勤规则',
      feature: 'learning',
      scopes: ['PLATFORM', 'TEAM'],
      merge: 'OVERRIDE',
      minor: {
        kind: 'OBJECT',
        fields: [
          {
            key: 'completionPercent',
            value: '80',
          },
          {
            key: 'makeupDays',
            value: '7',
          },
          {
            key: 'trainingDays',
            value: 'WEEKDAYS',
          },
        ],
      },
      adult: {
        kind: 'OBJECT',
        fields: [
          {
            key: 'completionPercent',
            value: '80',
          },
          {
            key: 'makeupDays',
            value: '7',
          },
          {
            key: 'trainingDays',
            value: 'WEEKDAYS',
          },
        ],
      },
      options: [],
      description: '打卡与出勤规则',
    },
    {
      key: 'school.inviteDefaults',
      label: '入团邀请码默认期限与名额',
      feature: 'schools',
      scopes: ['PLATFORM'],
      merge: 'OBJECT_STRICT',
      minor: {
        kind: 'OBJECT',
        fields: [
          {
            key: 'validityHours',
            value: '168',
          },
          {
            key: 'maxUses',
            value: '200',
          },
        ],
      },
      adult: {
        kind: 'OBJECT',
        fields: [
          {
            key: 'validityHours',
            value: '168',
          },
          {
            key: 'maxUses',
            value: '200',
          },
        ],
      },
      options: [],
      description: '入团邀请码默认期限与名额',
    },
    {
      key: 'guardian.requests',
      label: '监护邀请与同意请求期限',
      feature: 'schools',
      scopes: ['PLATFORM'],
      merge: 'OBJECT_STRICT',
      minor: {
        kind: 'OBJECT',
        fields: [
          {
            key: 'invitationMinutes',
            value: '15',
          },
          {
            key: 'requestHours',
            value: '168',
          },
          {
            key: 'maxGuardians',
            value: '2',
          },
        ],
      },
      adult: {
        kind: 'OBJECT',
        fields: [
          {
            key: 'invitationMinutes',
            value: '15',
          },
          {
            key: 'requestHours',
            value: '168',
          },
          {
            key: 'maxGuardians',
            value: '2',
          },
        ],
      },
      options: [],
      description: '监护邀请与同意请求期限',
    },
    {
      key: 'im.operations',
      label: '聊天保存与群组上限',
      feature: 'im',
      scopes: ['PLATFORM'],
      merge: 'OBJECT_STRICT',
      minor: {
        kind: 'OBJECT',
        fields: [
          {
            key: 'retentionDays',
            value: '30',
          },
          {
            key: 'confidentialDays',
            value: '30',
          },
          {
            key: 'maxGroupMembers',
            value: '100',
          },
        ],
      },
      adult: {
        kind: 'OBJECT',
        fields: [
          {
            key: 'retentionDays',
            value: '30',
          },
          {
            key: 'confidentialDays',
            value: '30',
          },
          {
            key: 'maxGroupMembers',
            value: '100',
          },
        ],
      },
      options: [],
      description: '聊天保存与群组上限',
    },
    {
      key: 'im.channelPosting',
      label: '频道发言范围',
      feature: 'im',
      scopes: ['PLATFORM', 'SCHOOL', 'TEAM', 'CHANNEL', 'PARENT'],
      merge: 'RANK',
      minor: {
        kind: 'ENUM',
        choice: 'TEAM_ONLY',
      },
      adult: {
        kind: 'ENUM',
        choice: 'MEMBERS',
      },
      options: ['OFF', 'TEAM_ONLY', 'MEMBERS'],
      description: '频道发言范围',
    },
    {
      key: 'chat.dm.student',
      label: '学生之间私聊',
      feature: 'im',
      scopes: ['PLATFORM', 'REGION', 'SCHOOL', 'TEAM', 'PARENT'],
      merge: 'RANK',
      minor: {
        kind: 'ENUM',
        choice: 'TEAM',
      },
      adult: {
        kind: 'ENUM',
        choice: 'ALL',
      },
      options: ['OFF', 'SECTION', 'TEAM', 'SCHOOL', 'ALL'],
      description: '学生之间私聊',
    },
    {
      key: 'chat.dm.teacherStudent',
      label: '师生私聊',
      feature: 'im',
      scopes: ['PLATFORM', 'SCHOOL', 'TEAM', 'PARENT'],
      merge: 'RANK',
      minor: {
        kind: 'ENUM',
        choice: 'TEAM_TEACHERS',
      },
      adult: {
        kind: 'ENUM',
        choice: 'VERIFIED_TEACHERS',
      },
      options: ['OFF', 'TEAM_TEACHERS', 'VERIFIED_TEACHERS'],
      description: '师生私聊',
    },
    {
      key: 'social.friendRequest',
      label: '陌生人加好友',
      feature: 'im',
      scopes: ['PLATFORM', 'PARENT', 'USER'],
      merge: 'RANK',
      minor: {
        kind: 'ENUM',
        choice: 'OFF',
      },
      adult: {
        kind: 'ENUM',
        choice: 'VERIFY',
      },
      options: ['OFF', 'VERIFY', 'ON'],
      description: '陌生人加好友',
    },
    {
      key: 'chat.group.create',
      label: '学员建群',
      feature: 'im',
      scopes: ['SCHOOL', 'TEAM'],
      merge: 'RANK',
      minor: {
        kind: 'ENUM',
        choice: 'TEACHER_APPROVAL',
      },
      adult: {
        kind: 'ENUM',
        choice: 'ON',
      },
      options: ['OFF', 'TEACHER_APPROVAL', 'ON'],
      description: '学员建群',
    },
    {
      key: 'chat.media',
      label: '消息媒体',
      feature: 'im',
      scopes: ['PLATFORM', 'TEAM', 'CHANNEL'],
      merge: 'OBJECT_STRICT',
      minor: {
        kind: 'OBJECT',
        fields: [
          {
            key: 'image',
            value: 'true',
          },
          {
            key: 'audio',
            value: 'true',
          },
          {
            key: 'video',
            value: 'false',
          },
          {
            key: 'file',
            value: 'false',
          },
          {
            key: 'link',
            value: 'false',
          },
        ],
      },
      adult: {
        kind: 'OBJECT',
        fields: [
          {
            key: 'image',
            value: 'true',
          },
          {
            key: 'audio',
            value: 'true',
          },
          {
            key: 'video',
            value: 'true',
          },
          {
            key: 'file',
            value: 'true',
          },
          {
            key: 'link',
            value: 'true',
          },
        ],
      },
      options: [],
      description: '消息媒体',
    },
    {
      key: 'notify.quietHours',
      label: '夜间免打扰',
      feature: 'identity',
      scopes: ['PLATFORM', 'SCHOOL', 'PARENT'],
      merge: 'QUIET_UNION',
      minor: {
        kind: 'TIME_RANGE',
        start: '22:00',
        end: '07:00',
        timezone: 'Asia/Shanghai',
      },
      adult: {
        kind: 'TIME_RANGE',
        start: '00:00',
        end: '00:00',
        timezone: 'Asia/Shanghai',
      },
      options: [],
      description: '夜间免打扰',
    },
    {
      key: 'channel.confidential',
      label: '保密频道',
      feature: 'im',
      scopes: ['CHANNEL'],
      merge: 'OBJECT_STRICT',
      minor: {
        kind: 'OBJECT',
        fields: [
          {
            key: 'download',
            value: 'false',
          },
          {
            key: 'forward',
            value: 'false',
          },
          {
            key: 'screenshotNotice',
            value: 'true',
          },
          {
            key: 'watermark',
            value: 'true',
          },
        ],
      },
      adult: {
        kind: 'OBJECT',
        fields: [
          {
            key: 'download',
            value: 'false',
          },
          {
            key: 'forward',
            value: 'false',
          },
          {
            key: 'screenshotNotice',
            value: 'true',
          },
          {
            key: 'watermark',
            value: 'true',
          },
        ],
      },
      options: [],
      description: '保密频道',
    },
    {
      key: 'ranking.individual',
      label: '个人排行榜',
      feature: 'learning',
      scopes: ['PLATFORM', 'TEAM'],
      merge: 'RANK',
      minor: {
        kind: 'ENUM',
        choice: 'TEAM',
      },
      adult: {
        kind: 'ENUM',
        choice: 'ALL',
      },
      options: ['OFF', 'TEAM', 'ALL'],
      description: '个人排行榜',
    },
    {
      key: 'ui.reactions',
      label: '反应数与评论',
      feature: 'community',
      scopes: ['PLATFORM', 'CHANNEL'],
      merge: 'OBJECT_STRICT',
      minor: {
        kind: 'OBJECT',
        fields: [
          {
            key: 'counts',
            value: 'true',
          },
          {
            key: 'comments',
            value: 'true',
          },
        ],
      },
      adult: {
        kind: 'OBJECT',
        fields: [
          {
            key: 'counts',
            value: 'true',
          },
          {
            key: 'comments',
            value: 'true',
          },
        ],
      },
      options: [],
      description: '反应数与评论',
    },
    {
      key: 'work.visibility',
      label: '作品公开范围',
      feature: 'graph',
      scopes: ['TEAM', 'PARENT', 'USER'],
      merge: 'RANK',
      minor: {
        kind: 'ENUM',
        choice: 'TEAM',
      },
      adult: {
        kind: 'ENUM',
        choice: 'PUBLIC',
      },
      options: ['PRIVATE', 'TEAM', 'PUBLIC'],
      description: '作品公开范围',
    },
    {
      key: 'camera.followAlong',
      label: '摄像头跟练',
      feature: 'learning',
      scopes: ['PLATFORM', 'SCHOOL', 'PARENT', 'USER'],
      merge: 'OBJECT_STRICT',
      minor: {
        kind: 'OBJECT',
        fields: [
          {
            key: 'enabled',
            value: 'true',
          },
          {
            key: 'firstUseConsent',
            value: 'true',
          },
          {
            key: 'guardianUnder14',
            value: 'true',
          },
        ],
      },
      adult: {
        kind: 'OBJECT',
        fields: [
          {
            key: 'enabled',
            value: 'true',
          },
          {
            key: 'firstUseConsent',
            value: 'true',
          },
          {
            key: 'guardianUnder14',
            value: 'false',
          },
        ],
      },
      options: [],
      description: '摄像头跟练',
    },
    {
      key: 'cloudBand.limits',
      label: '云乐团合成',
      feature: 'cloudBand',
      scopes: ['PLATFORM', 'SCHOOL', 'TEAM'],
      merge: 'OBJECT_STRICT',
      minor: {
        kind: 'OBJECT',
        fields: [
          {
            key: 'maxTracks',
            value: '8',
          },
          {
            key: 'maxDurationSeconds',
            value: '60',
          },
          {
            key: 'retentionDays',
            value: '30',
          },
          {
            key: 'maxRendersPerDay',
            value: '6',
          },
        ],
      },
      adult: {
        kind: 'OBJECT',
        fields: [
          {
            key: 'maxTracks',
            value: '8',
          },
          {
            key: 'maxDurationSeconds',
            value: '60',
          },
          {
            key: 'retentionDays',
            value: '30',
          },
          {
            key: 'maxRendersPerDay',
            value: '6',
          },
        ],
      },
      options: [],
      description: '云乐团合成',
    },
    {
      key: 'homework.video',
      label: '录像作业',
      feature: 'learning',
      scopes: ['PLATFORM', 'SCHOOL', 'TEAM'],
      merge: 'OBJECT_STRICT',
      minor: {
        kind: 'OBJECT',
        fields: [
          {
            key: 'enabled',
            value: 'true',
          },
          {
            key: 'retentionDays',
            value: '180',
          },
          {
            key: 'viewers',
            value: 'TEAM_TEACHERS',
          },
        ],
      },
      adult: {
        kind: 'OBJECT',
        fields: [
          {
            key: 'enabled',
            value: 'true',
          },
          {
            key: 'retentionDays',
            value: '180',
          },
          {
            key: 'viewers',
            value: 'TEAM_TEACHERS',
          },
        ],
      },
      options: [],
      description: '录像作业',
    },
    {
      key: 'assessment.storage',
      label: '测评原始录音保存',
      feature: 'learning',
      scopes: ['PLATFORM', 'SCHOOL'],
      merge: 'OBJECT_STRICT',
      minor: {
        kind: 'OBJECT',
        fields: [
          {
            key: 'rawRetentionDays',
            value: '30',
          },
        ],
      },
      adult: {
        kind: 'OBJECT',
        fields: [
          {
            key: 'rawRetentionDays',
            value: '30',
          },
        ],
      },
      options: [],
      description: '测评原始录音保存',
    },
    {
      key: 'assessment.audio',
      label: '录音评测',
      feature: 'learning',
      scopes: ['PLATFORM', 'SCHOOL', 'PARENT'],
      merge: 'OBJECT_STRICT',
      minor: {
        kind: 'OBJECT',
        fields: [
          {
            key: 'enabled',
            value: 'true',
          },
          {
            key: 'uploadRaw',
            value: 'false',
          },
        ],
      },
      adult: {
        kind: 'OBJECT',
        fields: [
          {
            key: 'enabled',
            value: 'true',
          },
          {
            key: 'uploadRaw',
            value: 'false',
          },
        ],
      },
      options: [],
      description: '录音评测',
    },
    {
      key: 'ai.usage',
      label: 'AI 用量与保存期限',
      feature: 'companion',
      scopes: ['PLATFORM', 'SCHOOL', 'PARENT'],
      merge: 'OBJECT_STRICT',
      minor: {
        kind: 'OBJECT',
        fields: [
          {
            key: 'dailyMessages',
            value: '20',
          },
          {
            key: 'retentionDays',
            value: '30',
          },
          {
            key: 'maxInputChars',
            value: '2000',
          },
        ],
      },
      adult: {
        kind: 'OBJECT',
        fields: [
          {
            key: 'dailyMessages',
            value: '20',
          },
          {
            key: 'retentionDays',
            value: '30',
          },
          {
            key: 'maxInputChars',
            value: '2000',
          },
        ],
      },
      options: [],
      description: 'AI 用量与保存期限',
    },
    {
      key: 'ai.companion',
      label: 'AI 伴学',
      feature: 'companion',
      scopes: ['PLATFORM', 'SCHOOL', 'PARENT'],
      merge: 'RANK',
      minor: {
        kind: 'ENUM',
        choice: 'COURSE_ONLY',
      },
      adult: {
        kind: 'ENUM',
        choice: 'OPEN',
      },
      options: ['OFF', 'COURSE_ONLY', 'OPEN'],
      description: 'AI 伴学',
    },
    {
      key: 'live.interaction',
      label: '直播互动',
      feature: 'live',
      scopes: ['PLATFORM', 'LIVE'],
      merge: 'OBJECT_STRICT',
      minor: {
        kind: 'OBJECT',
        fields: [
          {
            key: 'bulletComments',
            value: 'true',
          },
          {
            key: 'preReview',
            value: 'true',
          },
          {
            key: 'micInviteOnly',
            value: 'true',
          },
        ],
      },
      adult: {
        kind: 'OBJECT',
        fields: [
          {
            key: 'bulletComments',
            value: 'true',
          },
          {
            key: 'preReview',
            value: 'true',
          },
          {
            key: 'micInviteOnly',
            value: 'true',
          },
        ],
      },
      options: [],
      description: '直播互动',
    },
    {
      key: 'live.limits',
      label: '直播人数与签到门槛',
      feature: 'live',
      scopes: ['PLATFORM', 'LIVE'],
      merge: 'OBJECT_STRICT',
      minor: {
        kind: 'OBJECT',
        fields: [
          {
            key: 'capacity',
            value: '1000',
          },
          {
            key: 'attendanceSeconds',
            value: '60',
          },
        ],
      },
      adult: {
        kind: 'OBJECT',
        fields: [
          {
            key: 'capacity',
            value: '1000',
          },
          {
            key: 'attendanceSeconds',
            value: '60',
          },
        ],
      },
      options: [],
      description: '直播人数与签到门槛',
    },
    {
      key: 'live.replayDownload',
      label: '直播回放下载',
      feature: 'live',
      scopes: ['LIVE'],
      merge: 'AND',
      minor: {
        kind: 'BOOL',
        boolean: false,
      },
      adult: {
        kind: 'BOOL',
        boolean: false,
      },
      options: [],
      description: '直播回放下载',
    },
    {
      key: 'purchase.virtual',
      label: '购买虚拟课程',
      feature: 'learning',
      scopes: ['PLATFORM', 'PARENT'],
      merge: 'RANK',
      minor: {
        kind: 'ENUM',
        choice: 'GUARDIAN',
      },
      adult: {
        kind: 'ENUM',
        choice: 'ON',
      },
      options: ['OFF', 'GUARDIAN', 'ON'],
      description: '购买虚拟课程',
    },
    {
      key: 'pay.iosWechatHidePrice',
      label: 'iOS 微信隐藏价格及购买',
      feature: 'learning',
      scopes: ['PLATFORM'],
      merge: 'MAX',
      minor: {
        kind: 'BOOL',
        boolean: true,
      },
      adult: {
        kind: 'BOOL',
        boolean: true,
      },
      options: [],
      description: 'iOS 微信隐藏价格及购买',
    },
    {
      key: 'profile.identityDisplay',
      label: '身份信息展示',
      feature: 'identity',
      scopes: ['PLATFORM', 'USER'],
      merge: 'OBJECT_STRICT',
      minor: {
        kind: 'OBJECT',
        fields: [
          {
            key: 'school',
            value: 'true',
          },
          {
            key: 'realName',
            value: 'TEAM',
          },
        ],
      },
      adult: {
        kind: 'OBJECT',
        fields: [
          {
            key: 'school',
            value: 'true',
          },
          {
            key: 'realName',
            value: 'TEAM',
          },
        ],
      },
      options: [],
      description: '身份信息展示',
    },
    {
      key: 'share.poster',
      label: '分享海报',
      feature: 'graph',
      scopes: ['PLATFORM', 'PARENT'],
      merge: 'OBJECT_STRICT',
      minor: {
        kind: 'OBJECT',
        fields: [
          {
            key: 'enabled',
            value: 'true',
          },
          {
            key: 'schoolName',
            value: 'false',
          },
        ],
      },
      adult: {
        kind: 'OBJECT',
        fields: [
          {
            key: 'enabled',
            value: 'true',
          },
          {
            key: 'schoolName',
            value: 'false',
          },
        ],
      },
      options: [],
      description: '分享海报',
    },
    {
      key: 'market.commerce',
      label: '创作者市场结算',
      feature: 'market',
      scopes: ['PLATFORM'],
      merge: 'OBJECT_STRICT',
      minor: {
        kind: 'OBJECT',
        fields: [
          {
            key: 'paymentHours',
            value: '48',
          },
          {
            key: 'paymentFeeBps',
            value: '0',
          },
        ],
      },
      adult: {
        kind: 'OBJECT',
        fields: [
          {
            key: 'paymentHours',
            value: '48',
          },
          {
            key: 'paymentFeeBps',
            value: '0',
          },
        ],
      },
      options: [],
      description: '创作者市场结算',
    },
    {
      key: 'market.access',
      label: '创作者市场权限',
      feature: 'market',
      scopes: ['PLATFORM'],
      merge: 'OBJECT_STRICT',
      minor: {
        kind: 'OBJECT',
        fields: [
          {
            key: 'upload',
            value: 'false',
          },
          {
            key: 'purchase',
            value: 'GUARDIAN',
          },
        ],
      },
      adult: {
        kind: 'OBJECT',
        fields: [
          {
            key: 'upload',
            value: 'true',
          },
          {
            key: 'purchase',
            value: 'ON',
          },
        ],
      },
      options: [],
      description: '创作者市场权限',
    },
    {
      key: 'guardian.visibility',
      label: '家长可见范围',
      feature: 'schools',
      scopes: ['PLATFORM', 'PARENT'],
      merge: 'OBJECT_STRICT',
      minor: {
        kind: 'OBJECT',
        fields: [
          {
            key: 'learningReport',
            value: 'true',
          },
          {
            key: 'dmContactList',
            value: 'false',
          },
        ],
      },
      adult: {
        kind: 'OBJECT',
        fields: [
          {
            key: 'learningReport',
            value: 'false',
          },
          {
            key: 'dmContactList',
            value: 'false',
          },
        ],
      },
      options: [],
      description: '家长可见范围',
    },
    {
      key: 'community.contributions',
      label: '社区贡献、信任与排序',
      feature: 'community',
      scopes: ['PLATFORM'],
      merge: 'OBJECT_STRICT',
      minor: {
        kind: 'OBJECT',
        fields: [
          {
            key: 'level1',
            value: '5',
          },
          {
            key: 'level2',
            value: '20',
          },
          {
            key: 'level3',
            value: '100',
          },
          {
            key: 'level4',
            value: '500',
          },
          {
            key: 'postPoints',
            value: '1',
          },
          {
            key: 'answerPoints',
            value: '10',
          },
          {
            key: 'usefulPoints',
            value: '1',
          },
          {
            key: 'expertPoints',
            value: '5',
          },
          {
            key: 'creditPoints',
            value: '5',
          },
          {
            key: 'reportPoints',
            value: '1',
          },
          {
            key: 'violationPoints',
            value: '10',
          },
          {
            key: 'muteHours',
            value: '168',
          },
          {
            key: 'answerMinutes',
            value: '15',
          },
          {
            key: 'expertWeight',
            value: '300',
          },
          {
            key: 'teacherWeight',
            value: '200',
          },
          {
            key: 'memberWeight',
            value: '100',
          },
          {
            key: 'acceptedWeight',
            value: '200',
          },
          {
            key: 'endorseWeight',
            value: '150',
          },
        ],
      },
      adult: {
        kind: 'OBJECT',
        fields: [
          {
            key: 'level1',
            value: '5',
          },
          {
            key: 'level2',
            value: '20',
          },
          {
            key: 'level3',
            value: '100',
          },
          {
            key: 'level4',
            value: '500',
          },
          {
            key: 'postPoints',
            value: '1',
          },
          {
            key: 'answerPoints',
            value: '10',
          },
          {
            key: 'usefulPoints',
            value: '1',
          },
          {
            key: 'expertPoints',
            value: '5',
          },
          {
            key: 'creditPoints',
            value: '5',
          },
          {
            key: 'reportPoints',
            value: '1',
          },
          {
            key: 'violationPoints',
            value: '10',
          },
          {
            key: 'muteHours',
            value: '168',
          },
          {
            key: 'answerMinutes',
            value: '15',
          },
          {
            key: 'expertWeight',
            value: '300',
          },
          {
            key: 'teacherWeight',
            value: '200',
          },
          {
            key: 'memberWeight',
            value: '100',
          },
          {
            key: 'acceptedWeight',
            value: '200',
          },
          {
            key: 'endorseWeight',
            value: '150',
          },
        ],
      },
      options: [],
      description: '社区贡献、信任与排序',
    },
    {
      key: 'community.publicPost',
      label: '公开发帖与回答',
      feature: 'community',
      scopes: ['PLATFORM', 'SCHOOL', 'PARENT'],
      merge: 'RANK',
      minor: {
        kind: 'ENUM',
        choice: 'SECTION_REVIEW',
      },
      adult: {
        kind: 'ENUM',
        choice: 'ON',
      },
      options: ['OFF', 'SECTION_REVIEW', 'ON'],
      description: '公开发帖与回答',
    },
    {
      key: 'community.adultReplyToMinor',
      label: '成年人回复未成年人',
      feature: 'community',
      scopes: ['PLATFORM', 'SCHOOL', 'PARENT'],
      merge: 'RANK',
      minor: {
        kind: 'ENUM',
        choice: 'VERIFIED_TEACHERS',
      },
      adult: {
        kind: 'ENUM',
        choice: 'VERIFIED_TEACHERS',
      },
      options: ['OFF', 'VERIFIED_TEACHERS', 'ON'],
      description: '成年人回复未成年人',
    },
    {
      key: 'org.contactIndividuals',
      label: '机构联系个人',
      feature: 'organizations',
      scopes: ['PLATFORM'],
      merge: 'RANK',
      minor: {
        kind: 'ENUM',
        choice: 'OFF',
      },
      adult: {
        kind: 'ENUM',
        choice: 'PARTIES_ONLY',
      },
      options: ['OFF', 'PARTIES_ONLY'],
      description: '机构联系个人',
      locked: true,
    },
    {
      key: 'matching.requestCreate',
      label: '创建需求单',
      feature: 'matching',
      scopes: ['PLATFORM', 'SCHOOL'],
      merge: 'RANK',
      minor: {
        kind: 'ENUM',
        choice: 'OFF',
      },
      adult: {
        kind: 'ENUM',
        choice: 'VERIFIED_MANAGERS',
      },
      options: ['OFF', 'VERIFIED_MANAGERS'],
      description: '创建需求单',
    },
    {
      key: 'opportunity.apply',
      label: '机会投递',
      feature: 'matching',
      scopes: ['PLATFORM', 'PARENT'],
      merge: 'RANK',
      minor: {
        kind: 'ENUM',
        choice: 'AFFILIATED_GUARDIAN',
      },
      adult: {
        kind: 'ENUM',
        choice: 'ALL',
      },
      options: ['OFF', 'AFFILIATED_GUARDIAN', 'ALL'],
      description: '机会投递',
    },
    {
      key: 'resume.visibility',
      label: '履历可见范围',
      feature: 'graph',
      scopes: ['PLATFORM', 'PARENT', 'USER'],
      merge: 'RANK',
      minor: {
        kind: 'ENUM',
        choice: 'TEAM',
      },
      adult: {
        kind: 'ENUM',
        choice: 'PUBLIC',
      },
      options: ['PRIVATE', 'TEAM', 'PUBLIC'],
      description: '履历可见范围',
    },
    {
      key: 'roster.display',
      label: '名册展示',
      feature: 'graph',
      scopes: ['TEAM', 'PARENT', 'USER'],
      merge: 'RANK',
      minor: {
        kind: 'ENUM',
        choice: 'DOT',
      },
      adult: {
        kind: 'ENUM',
        choice: 'NICKNAME',
      },
      options: ['DOT', 'NICKNAME'],
      description: '名册展示',
    },
    {
      key: 'purchase.maxPrepaidMonths',
      label: '学堂预付周期上限',
      feature: 'learning',
      scopes: ['PLATFORM'],
      merge: 'MIN',
      minor: {
        kind: 'NUMBER',
        number: 3,
      },
      adult: {
        kind: 'NUMBER',
        number: 3,
      },
      options: [],
      description: '不得通过套餐或分次连购绕过未消费预付周期上限；不提供年卡。',
      min: 1,
      max: 3,
      integer: true,
    },
    {
      key: 'org.membershipCharging',
      label: '机构入驻收费',
      feature: 'organizations',
      scopes: ['PLATFORM'],
      merge: 'AND',
      minor: {
        kind: 'BOOL',
        boolean: true,
      },
      adult: {
        kind: 'BOOL',
        boolean: true,
      },
      options: [],
      description: '机构入驻收费',
    },
    {
      key: 'org.subscription',
      label: '机构订阅期限与提醒',
      feature: 'organizations',
      scopes: ['PLATFORM'],
      merge: 'OBJECT_STRICT',
      minor: {
        kind: 'OBJECT',
        fields: [
          {
            key: 'graceDays',
            value: '30',
          },
          {
            key: 'paymentHours',
            value: '168',
          },
          {
            key: 'firstReminderDays',
            value: '30',
          },
          {
            key: 'secondReminderDays',
            value: '7',
          },
          {
            key: 'lastReminderDays',
            value: '1',
          },
        ],
      },
      adult: {
        kind: 'OBJECT',
        fields: [
          {
            key: 'graceDays',
            value: '30',
          },
          {
            key: 'paymentHours',
            value: '168',
          },
          {
            key: 'firstReminderDays',
            value: '30',
          },
          {
            key: 'secondReminderDays',
            value: '7',
          },
          {
            key: 'lastReminderDays',
            value: '1',
          },
        ],
      },
      options: [],
      description: '机构订阅期限与提醒',
    },
    {
      key: 'matching.individualProviderFee',
      label: '个人服务者回应收费',
      feature: 'matching',
      scopes: ['PLATFORM'],
      merge: 'AND',
      minor: {
        kind: 'BOOL',
        boolean: false,
      },
      adult: {
        kind: 'BOOL',
        boolean: false,
      },
      options: [],
      description: '个人服务者回应收费',
    },
    {
      key: 'matching.payments',
      label: '对接付款期限',
      feature: 'matching',
      scopes: ['PLATFORM', 'CATEGORY'],
      merge: 'OBJECT_STRICT',
      minor: {
        kind: 'OBJECT',
        fields: [
          {
            key: 'paymentHours',
            value: '48',
          },
        ],
      },
      adult: {
        kind: 'OBJECT',
        fields: [
          {
            key: 'paymentHours',
            value: '48',
          },
        ],
      },
      options: [],
      description: '对接付款期限',
    },
    {
      key: 'matching.dealMode',
      label: '成交方式',
      feature: 'matching',
      scopes: ['PLATFORM', 'CATEGORY', 'ORG'],
      merge: 'RANK',
      minor: {
        kind: 'ENUM',
        choice: 'MATCH_ONLY',
      },
      adult: {
        kind: 'ENUM',
        choice: 'MATCH_ONLY',
      },
      options: ['MATCH_ONLY', 'PLATFORM_PAY'],
      description: '成交方式',
    },
    {
      key: 'matching.commissionRate',
      label: '平台佣金百分比',
      feature: 'matching',
      scopes: ['PLATFORM', 'CATEGORY', 'ORG'],
      merge: 'OVERRIDE',
      minor: {
        kind: 'NUMBER',
        number: 0,
      },
      adult: {
        kind: 'NUMBER',
        number: 0,
      },
      options: [],
      description: '平台佣金百分比',
      min: 0,
      max: 100,
    },
    {
      key: 'matching.autoConfirmDays',
      label: '自动确认交付天数',
      feature: 'matching',
      scopes: ['PLATFORM', 'CATEGORY'],
      merge: 'OVERRIDE',
      minor: {
        kind: 'NUMBER',
        number: 7,
      },
      adult: {
        kind: 'NUMBER',
        number: 7,
      },
      options: [],
      description: '自动确认交付天数',
      min: 1,
      max: 365,
      integer: true,
    },
    {
      key: 'matching.checklistReminderDays',
      label: '赛季清单提前提醒天数',
      feature: 'matching',
      scopes: ['PLATFORM', 'TEAM'],
      merge: 'OVERRIDE',
      minor: {
        kind: 'NUMBER',
        number: 3,
      },
      adult: {
        kind: 'NUMBER',
        number: 3,
      },
      options: [],
      description: '赛季清单提前提醒天数',
      min: 0,
      max: 30,
      integer: true,
    },
    {
      key: 'matching.requestTtlDays',
      label: '需求有效天数',
      feature: 'matching',
      scopes: ['PLATFORM', 'CATEGORY'],
      merge: 'OVERRIDE',
      minor: {
        kind: 'NUMBER',
        number: 14,
      },
      adult: {
        kind: 'NUMBER',
        number: 14,
      },
      options: [],
      description: '需求有效天数',
      min: 1,
      max: 365,
      integer: true,
    },
    {
      key: 'community.orgWeeklyPostLimit',
      label: '机构每周发帖上限',
      feature: 'community',
      scopes: ['PLATFORM'],
      merge: 'MIN',
      minor: {
        kind: 'NUMBER',
        number: 2,
      },
      adult: {
        kind: 'NUMBER',
        number: 2,
      },
      options: [],
      description: '机构每周发帖上限',
      min: 0,
      max: 100,
      integer: true,
    },
    {
      key: 'community.sponsorship',
      label: '赞助内容',
      feature: 'community',
      scopes: ['PLATFORM'],
      merge: 'AND',
      minor: {
        kind: 'BOOL',
        boolean: true,
      },
      adult: {
        kind: 'BOOL',
        boolean: true,
      },
      options: [],
      description: '允许赞助内容时始终强制显示赞助标记，后台不能关闭标记。',
    },
    {
      key: 'community.sections',
      label: '广场分区',
      feature: 'community',
      scopes: ['PLATFORM'],
      merge: 'OBJECT_STRICT',
      minor: {
        kind: 'OBJECT',
        fields: [
          {
            key: 'general',
            value: 'true',
          },
          {
            key: 'brass',
            value: 'true',
          },
          {
            key: 'woodwind',
            value: 'true',
          },
          {
            key: 'percussion',
            value: 'true',
          },
          {
            key: 'guard',
            value: 'false',
          },
          {
            key: 'drill',
            value: 'false',
          },
        ],
      },
      adult: {
        kind: 'OBJECT',
        fields: [
          {
            key: 'general',
            value: 'true',
          },
          {
            key: 'brass',
            value: 'true',
          },
          {
            key: 'woodwind',
            value: 'true',
          },
          {
            key: 'percussion',
            value: 'true',
          },
          {
            key: 'guard',
            value: 'false',
          },
          {
            key: 'drill',
            value: 'false',
          },
        ],
      },
      options: [],
      description: '广场分区',
    },
    {
      key: 'results.cooldownHours',
      label: '成绩冷静期小时',
      feature: 'season',
      scopes: ['PLATFORM', 'EVENT'],
      merge: 'MAX',
      minor: {
        kind: 'NUMBER',
        number: 72,
      },
      adult: {
        kind: 'NUMBER',
        number: 72,
      },
      options: [],
      description: '成绩冷静期小时',
      min: 0,
      max: 720,
      integer: true,
    },
    {
      key: 'results.cooldownPosters',
      label: '冷静期成绩发言',
      feature: 'season',
      scopes: ['PLATFORM', 'EVENT'],
      merge: 'RANK',
      minor: {
        kind: 'ENUM',
        choice: 'OFF',
      },
      adult: {
        kind: 'ENUM',
        choice: 'VERIFIED_TRUST_1',
      },
      options: ['OFF', 'VERIFIED_TRUST_1', 'ADULTS'],
      description: '冷静期成绩发言',
    },
    {
      key: 'results.minorPosting',
      label: '未成年人成绩讨论',
      feature: 'season',
      scopes: ['PLATFORM', 'PARENT'],
      merge: 'AND',
      minor: {
        kind: 'BOOL',
        boolean: false,
      },
      adult: {
        kind: 'BOOL',
        boolean: false,
      },
      options: [],
      description: '未成年人成绩讨论',
    },
    {
      key: 'results.inquiry',
      label: '成绩问询',
      feature: 'season',
      scopes: ['PLATFORM', 'EVENT'],
      merge: 'OBJECT_STRICT',
      minor: {
        kind: 'OBJECT',
        fields: [
          {
            key: 'enabled',
            value: 'true',
          },
          {
            key: 'submitDays',
            value: '7',
          },
          {
            key: 'answerDays',
            value: '15',
          },
        ],
      },
      adult: {
        kind: 'OBJECT',
        fields: [
          {
            key: 'enabled',
            value: 'true',
          },
          {
            key: 'submitDays',
            value: '7',
          },
          {
            key: 'answerDays',
            value: '15',
          },
        ],
      },
      options: [],
      description: '成绩问询',
    },
    {
      key: 'results.inquirySummaryPublic',
      label: '匿名问询汇总公开',
      feature: 'season',
      scopes: ['PLATFORM'],
      merge: 'AND',
      minor: {
        kind: 'BOOL',
        boolean: true,
      },
      adult: {
        kind: 'BOOL',
        boolean: true,
      },
      options: [],
      description: '匿名问询汇总公开',
    },
    {
      key: 'opportunity.commercialForMinors',
      label: '未成年人商演及驻场',
      feature: 'matching',
      scopes: ['PLATFORM'],
      merge: 'AND',
      minor: {
        kind: 'BOOL',
        boolean: false,
      },
      adult: {
        kind: 'BOOL',
        boolean: false,
      },
      options: [],
      description: '未成年人商演及驻场',
      locked: true,
    },
    {
      key: 'opportunity.preReview',
      label: '机会发布先审',
      feature: 'matching',
      scopes: ['PLATFORM'],
      merge: 'RANK',
      minor: {
        kind: 'ENUM',
        choice: 'ALL',
      },
      adult: {
        kind: 'ENUM',
        choice: 'COMMERCIAL',
      },
      options: ['ALL', 'COMMERCIAL', 'OFF'],
      description: '机会发布先审',
    },
    {
      key: 'moderation.preReviewBelowTrust',
      label: '信任等级先审阈值',
      feature: 'community',
      scopes: ['PLATFORM', 'SPACE'],
      merge: 'MAX',
      minor: {
        kind: 'NUMBER',
        number: 4,
      },
      adult: {
        kind: 'NUMBER',
        number: 1,
      },
      options: [],
      description: '未成年人另外适用强制先审规则，不因达到等级 4 免审。',
      min: 0,
      max: 4,
      integer: true,
    },
    {
      key: 'moderation.autoHideReports',
      label: '自动隐藏举报人数',
      feature: 'community',
      scopes: ['PLATFORM'],
      merge: 'MIN',
      minor: {
        kind: 'NUMBER',
        number: 3,
      },
      adult: {
        kind: 'NUMBER',
        number: 3,
      },
      options: [],
      description: '只计不同且信任等级 2 以上用户的有效举报。',
      min: 1,
      max: 100,
      integer: true,
    },
    {
      key: 'claim.autoApprove',
      label: '认领自动通过',
      feature: 'claims',
      scopes: ['PLATFORM'],
      merge: 'RANK',
      minor: {
        kind: 'ENUM',
        choice: 'OFF',
      },
      adult: {
        kind: 'ENUM',
        choice: 'REGISTRATION',
      },
      options: ['OFF', 'REGISTRATION'],
      description: '认领自动通过',
    },
    {
      key: 'team.inviteAutoConfirm',
      label: '邀请码成员自动确认',
      feature: 'schools',
      scopes: ['PLATFORM', 'SCHOOL', 'TEAM'],
      merge: 'AND',
      minor: {
        kind: 'BOOL',
        boolean: true,
      },
      adult: {
        kind: 'BOOL',
        boolean: true,
      },
      options: [],
      description: '邀请码成员自动确认',
    },
    {
      key: 'knowledge.review',
      label: '知识卡复核周期',
      feature: 'knowledge',
      scopes: ['PLATFORM'],
      merge: 'OBJECT_STRICT',
      minor: {
        kind: 'OBJECT',
        fields: [
          {
            key: 'days',
            value: '180',
          },
        ],
      },
      adult: {
        kind: 'OBJECT',
        fields: [
          {
            key: 'days',
            value: '180',
          },
        ],
      },
      options: [],
      description: '知识卡复核周期',
    },
    {
      key: 'ai.drafts',
      label: 'AI 草稿',
      feature: 'companion',
      scopes: ['PLATFORM'],
      merge: 'OBJECT_STRICT',
      minor: {
        kind: 'OBJECT',
        fields: [
          {
            key: 'news',
            value: 'true',
          },
          {
            key: 'cards',
            value: 'true',
          },
          {
            key: 'grading',
            value: 'true',
          },
          {
            key: 'weeklyReport',
            value: 'true',
          },
          {
            key: 'humanApproval',
            value: 'true',
          },
        ],
      },
      adult: {
        kind: 'OBJECT',
        fields: [
          {
            key: 'news',
            value: 'true',
          },
          {
            key: 'cards',
            value: 'true',
          },
          {
            key: 'grading',
            value: 'true',
          },
          {
            key: 'weeklyReport',
            value: 'true',
          },
          {
            key: 'humanApproval',
            value: 'true',
          },
        ],
      },
      options: [],
      description: 'AI 草稿',
    },
    {
      key: 'digest.schedule',
      label: '周报时间',
      feature: 'identity',
      scopes: ['PLATFORM', 'USER'],
      merge: 'OVERRIDE',
      minor: {
        kind: 'OBJECT',
        fields: [
          {
            key: 'weekday',
            value: '7',
          },
          {
            key: 'time',
            value: '19:00',
          },
          {
            key: 'timezone',
            value: 'Asia/Shanghai',
          },
        ],
      },
      adult: {
        kind: 'OBJECT',
        fields: [
          {
            key: 'weekday',
            value: '7',
          },
          {
            key: 'time',
            value: '19:00',
          },
          {
            key: 'timezone',
            value: 'Asia/Shanghai',
          },
        ],
      },
      options: [],
      description: '周报时间',
    },
    {
      key: 'cs.softPrompt',
      label: '浏览商品客服提示',
      feature: 'organizations',
      scopes: ['PLATFORM'],
      merge: 'AND',
      minor: {
        kind: 'BOOL',
        boolean: false,
      },
      adult: {
        kind: 'BOOL',
        boolean: true,
      },
      options: [],
      description: '浏览商品客服提示',
    },
  ],
  activityEvents: {
    account: ['signup', 'persona_set', 'school_affiliated', 'team_joined', 'guardian_bound'],
    learning: [
      'lesson_started',
      'lesson_completed',
      'checkin',
      'homework_submitted',
      'homework_graded',
      'live_attended',
      'assessment_done',
      'companion_asked',
    ],
    community: [
      'post_created',
      'answer_created',
      'answer_accepted',
      'useful_given',
      'comment_created',
      'clinic_submitted',
      'clinic_reviewed',
      'report_created',
    ],
    graph: ['claim_approved', 'member_confirmed', 'show_created', 'credit_confirmed', 'gear_added'],
    matching: [
      'request_published',
      'quote_submitted',
      'deal_awarded',
      'deal_completed',
      'review_created',
      'opportunity_published',
      'application_submitted',
      'application_accepted',
      'checklist_item_done',
    ],
    engagement: [
      'share_created',
      'verify_scanned',
      'digest_sent',
      'digest_opened',
      'notification_clicked',
    ],
  },
  clientActivityEvents: ['lesson_started', 'digest_opened', 'notification_clicked'],
  northStar: {
    teamUpdatedInSeason: ['show', 'member', 'gear', 'credit', 'update'],
    memberActivityLookbackDays: 30,
    memberActivityCategories: ['learning', 'community', 'matching'],
    requireBoth: true,
  },
  notifications: [
    {
      key: 'knowledge_review',
      category: 'APPLICATIONS',
      timing: 'IMMEDIATE',
      channels: ['INBOX'],
      audience: 'USER',
    },
    {
      key: 'market_purchase',
      category: 'APPLICATIONS',
      timing: 'IMMEDIATE',
      channels: ['INBOX'],
      audience: 'USER',
    },
    {
      key: 'creator_settlement',
      category: 'APPLICATIONS',
      timing: 'IMMEDIATE',
      channels: ['INBOX'],
      audience: 'USER',
    },
    {
      key: 'graduation_recorded',
      category: 'APPLICATIONS',
      timing: 'IMMEDIATE',
      channels: ['INBOX'],
      audience: 'USER',
    },
    {
      key: 'participation_card',
      category: 'APPLICATIONS',
      timing: 'IMMEDIATE',
      channels: ['INBOX'],
      audience: 'USER',
    },
    {
      key: 'inquiry_result',
      category: 'APPLICATIONS',
      timing: 'IMMEDIATE',
      channels: ['INBOX'],
      audience: 'USER',
    },
    {
      key: 'moderation_result',
      category: 'APPLICATIONS',
      timing: 'IMMEDIATE',
      channels: ['INBOX'],
      audience: 'USER',
    },
    {
      key: 'learning_entitlement',
      category: 'APPLICATIONS',
      timing: 'IMMEDIATE',
      channels: ['INBOX'],
      audience: 'USER',
    },
    {
      key: 'leave_result',
      category: 'APPLICATIONS',
      timing: 'IMMEDIATE',
      channels: ['INBOX'],
      audience: 'USER',
    },
    {
      key: 'claim_result',
      category: 'APPLICATIONS',
      timing: 'IMMEDIATE',
      channels: ['INBOX', 'WECHAT_SUBSCRIPTION'],
      audience: 'USER',
    },
    {
      key: 'certificate_issued',
      category: 'APPLICATIONS',
      timing: 'IMMEDIATE',
      channels: ['INBOX'],
      audience: 'USER',
    },
    {
      key: 'deal_payment',
      category: 'APPLICATIONS',
      timing: 'IMMEDIATE',
      channels: ['INBOX'],
      audience: 'USER',
    },
    {
      key: 'verification_result',
      category: 'APPLICATIONS',
      timing: 'IMMEDIATE',
      channels: ['INBOX', 'WECHAT_SUBSCRIPTION'],
      audience: 'USER',
    },
    {
      key: 'question_answered',
      category: 'ANSWERS',
      timing: 'IMMEDIATE',
      channels: ['INBOX', 'WECHAT_SUBSCRIPTION'],
      audience: 'USER',
    },
    {
      key: 'clinic_update',
      category: 'LEARNING',
      timing: 'IMMEDIATE',
      channels: ['INBOX'],
      audience: 'USER',
    },
    {
      key: 'request_quoted',
      category: 'QUOTES',
      timing: 'IMMEDIATE',
      channels: ['INBOX', 'WECHAT_SUBSCRIPTION'],
      audience: 'USER',
    },
    {
      key: 'application_result',
      category: 'APPLICATIONS',
      timing: 'IMMEDIATE',
      channels: ['INBOX', 'WECHAT_SUBSCRIPTION'],
      audience: 'USER',
    },
    {
      key: 'checklist_due',
      category: 'TEAM',
      timing: 'IMMEDIATE',
      channels: ['INBOX'],
      audience: 'USER',
    },
    {
      key: 'team_notice',
      category: 'TEAM',
      timing: 'IMMEDIATE',
      channels: ['INBOX', 'WECHAT_SUBSCRIPTION'],
      audience: 'USER',
    },
    {
      key: 'credit_confirmation',
      category: 'CREDITS',
      timing: 'IMMEDIATE',
      channels: ['INBOX', 'WECHAT_SUBSCRIPTION'],
      audience: 'USER',
    },
    {
      key: 'lesson_reminder',
      category: 'LEARNING',
      timing: 'IMMEDIATE',
      channels: ['WECHAT_SUBSCRIPTION', 'SMS_FALLBACK'],
      audience: 'USER',
    },
    {
      key: 'homework_feedback',
      category: 'LEARNING',
      timing: 'IMMEDIATE',
      channels: ['INBOX'],
      audience: 'USER',
    },
    {
      key: 'homework_deadline',
      category: 'LEARNING',
      timing: 'IMMEDIATE',
      channels: ['WECHAT_SUBSCRIPTION', 'SMS_FALLBACK'],
      audience: 'USER',
    },
    {
      key: 'guardian_consent',
      category: 'GUARDIAN',
      timing: 'IMMEDIATE',
      channels: ['WECHAT_SUBSCRIPTION'],
      audience: 'GUARDIAN',
    },
    {
      key: 'request_matched',
      category: 'ORG_BUSINESS',
      timing: 'IMMEDIATE',
      channels: ['INBOX', 'WECHAT_SUBSCRIPTION', 'EMAIL'],
      audience: 'ORG',
    },
    {
      key: 'quote_awarded',
      category: 'ORG_BUSINESS',
      timing: 'IMMEDIATE',
      channels: ['INBOX', 'WECHAT_SUBSCRIPTION', 'EMAIL'],
      audience: 'ORG',
    },
    {
      key: 'subscription_renewal',
      category: 'ORG_BUSINESS',
      timing: 'IMMEDIATE',
      channels: ['INBOX', 'WECHAT_SUBSCRIPTION', 'EMAIL'],
      audience: 'ORG',
    },
    {
      key: 'follow_digest',
      category: 'DIGEST',
      timing: 'WEEKLY',
      channels: ['INBOX', 'WECHAT_SUBSCRIPTION'],
      audience: 'USER',
    },
    {
      key: 'answer_followup_digest',
      category: 'DIGEST',
      timing: 'WEEKLY',
      channels: ['INBOX', 'WECHAT_SUBSCRIPTION'],
      audience: 'USER',
    },
    {
      key: 'opportunity_digest',
      category: 'DIGEST',
      timing: 'WEEKLY',
      channels: ['INBOX', 'WECHAT_SUBSCRIPTION'],
      audience: 'USER',
    },
    {
      key: 'ops_daily',
      category: 'OPERATIONS',
      timing: 'DAILY_0800',
      channels: ['WECOM', 'EMAIL'],
      audience: 'ADMIN',
    },
  ],
  notificationRules: {
    timezone: 'Asia/Shanghai',
    honorQuietHours: true,
    honorCategoryUnsubscribe: true,
    privateMessagesNeverInGuardianReports: true,
    weeklySchedulePolicy: 'digest.schedule',
    externalProviderDefault: 'MOCK',
  },
} as const;
export type EcosystemFeature = keyof typeof ecosystemCatalog.featureDefaults;
export type EcosystemPolicyKey = (typeof ecosystemCatalog.policies)[number]['key'];
export type EcosystemNotification = (typeof ecosystemCatalog.notifications)[number]['key'];
