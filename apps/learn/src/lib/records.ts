/**
 * 档案里“跟着人走”的部分（09 §3.8、§4.8、§5.1–5.2；10 号计划 WP1.4、WP1.5）：
 * 认领、署名确认、履历与导出、认证申请、学时。记录都来自真实数据，这里只决定谁能看、本人确认与否。
 */
import type { ResponseData } from '@xmarching/api-types';

export type Claim = ResponseData<'/api/v1/me/claims', 'get'>['items'][number];
export type Credit = ResponseData<'/api/v1/me/credits', 'get'>['items'][number];
export type Resume = ResponseData<'/api/v1/me/resume', 'get'>;
export type ResumeItem = Resume['items'][number];
export type ResumeExport = ResponseData<'/api/v1/me/resume/exports', 'get'>['items'][number];
export type Verification = ResponseData<'/api/v1/me/verifications', 'get'>['items'][number];
export type LearningCredit = ResponseData<'/api/v1/me/learning-credits', 'get'>['items'][number];
export type Visibility = ResumeItem['visibility'];

export const CLAIM_SUBJECT: Record<Claim['subjectType'], string> = {
  TEAM: '乐团',
  PERSON: '人物',
  ORG: '机构',
  CREDIT: '署名',
};

export const CLAIM_STATUS: Record<Claim['status'], string> = {
  PENDING: '审核中',
  APPROVED: '已通过',
  REJECTED: '没有通过',
  DISPUTED: '有人提出异议，运营复核中',
  WITHDRAWN: '已撤回',
};

/** 认领要准备的证明（09 §5.1） */
export const CLAIM_EVIDENCE: Record<'TEAM' | 'PERSON' | 'ORG', string> = {
  TEAM: '报名记录、学校证明或乐团官方账号截图。报名过这支乐团的账号认领，会直接通过。',
  PERSON: '实名信息，加上演职员表或成员记录。记录里的联系方式和你的账号一致时会直接通过。',
  ORG: '营业执照，加上在职证明。',
};

export const CREDIT_ROLE: Record<Credit['role'], string> = {
  CHOREOGRAPHER: '编导',
  DRILL_DESIGNER: '队形设计',
  ARRANGER: '编曲',
  VISUAL_DESIGNER: '视觉设计',
  COSTUME: '服装',
  FLAG_DESIGN: '旗面设计',
  FLAG_PRODUCTION: '旗面制作',
  PROPS: '道具',
  EQUIPMENT: '器材',
  SECTION_COACH: '声部教练',
  PRODUCER: '制作',
  MEDIA: '影像',
  OTHER: '其他',
};

export const CREDIT_STATUS: Record<Credit['status'], string> = {
  INVITED: '待你确认',
  CONFIRMED: '已确认',
  DISPUTED: '你说有误，乐团在核对',
  REJECTED: '你说不是你',
};

export const VISIBILITY: Record<Visibility, string> = {
  PRIVATE: '只有自己',
  TEAM: '本团可见',
  PUBLIC: '公开',
};
const RANK: Record<Visibility, number> = { PRIVATE: 0, TEAM: 1, PUBLIC: 2 };
export const VISIBILITIES = (Object.keys(VISIBILITY) as Visibility[]).sort(
  (a, b) => RANK[a] - RANK[b],
);

export function allowed(v: Visibility, max: Visibility): boolean {
  return RANK[v] <= RANK[max];
}

/** 履历分区（09 §3.8：学员经历、表演、执教、署名作品、认证与证书、师承），每条带来源 */
export const RESUME_SECTIONS: { title: string; kinds: string[] }[] = [
  { title: '学员经历', kinds: ['TEAM_MEMBER', 'COURSE', 'ALUMNI'] },
  { title: '表演', kinds: ['PARTICIPATION_CARD', 'RESULT'] },
  { title: '执教', kinds: ['TEACHING'] },
  { title: '署名作品', kinds: ['CREDIT'] },
  { title: '认证与证书', kinds: ['VERIFICATION', 'CERTIFICATE'] },
  { title: '师承', kinds: ['MENTORSHIP'] },
  { title: '机会与投递', kinds: ['OPPORTUNITY'] },
];

export function sectionOfKind(kind: string): string {
  return RESUME_SECTIONS.find((s) => s.kinds.includes(kind))?.title ?? '其他';
}

export const VERIFICATION_TYPE = {
  REAL_NAME: '实名',
  TEACHER: '老师',
  EXPERT: '专家',
  JUDGE: '评委',
  ORG_LICENSE: '机构执照',
  TEAM_OFFICIAL: '乐团官方',
  SCHOOL_STAFF: '学校教职工',
} as const satisfies Record<Verification['type'], string>;

/** 个人能申请的认证和要交的材料 */
export const PERSONAL_VERIFICATIONS: {
  type: 'REAL_NAME' | 'TEACHER' | 'EXPERT' | 'JUDGE';
  evidence: string;
}[] = [
  { type: 'TEACHER', evidence: '教师资格证、在职证明或学校出具的带队证明。' },
  { type: 'EXPERT', evidence: '执教、编导或比赛经历的证明，例如获奖证书、作品署名。' },
  { type: 'JUDGE', evidence: '评委聘书或赛事主办方的证明。' },
  { type: 'REAL_NAME', evidence: '身份证件照片，只用于核对，不公开。' },
];

export const VERIFICATION_STATUS: Record<Verification['status'], string> = {
  PENDING: '审核中',
  APPROVED: '已认证',
  REJECTED: '没有通过',
  EXPIRED: '已过期',
  REVOKED: '已撤销',
};

export const CREDIT_SOURCE: Record<LearningCredit['source'], string> = {
  COURSE: '课程',
  LIVE: '直播',
  CLINIC_GUEST: '看片会嘉宾',
  MODERATION: '社区审核',
  ANSWER: '社区答疑',
};

export const DAY = new Intl.DateTimeFormat('zh-CN', {
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  timeZone: 'Asia/Shanghai',
});
