import type { components } from '@xmarching/api-types';

export type Task = components['schemas']['OpsTaskDto'];
export type Command = components['schemas']['OpsTaskActionDto'];
export type TaskAction = Command['action'] | 'UNASSIGN';
export type CommandFields = Omit<Partial<Command>, 'action'> & { action?: TaskAction };
type TaskKind = Pick<Task, 'source' | 'refType'>;
type Choice = { value: NonNullable<Command['decision']>; label: string };

export const actionNames: Record<TaskAction, string> = {
  ASSIGN: '指派或转交',
  UNASSIGN: '取消指派',
  DONE: '完成处理',
  DISMISS: '关闭待办',
  REOPEN: '重新打开',
};
export const statusNames = { OPEN: '待处理', DONE: '已完成', DISMISSED: '已关闭' };
const destinations: Record<string, [string, string, string]> = {
  CLAIM: ['档案认领', 'claims', 'claims'],
  VERIFICATION: ['认证申请', 'claims', 'claims'],
  SCHOOL_REQUEST: ['新增学校', 'schools', 'schools'],
  SCHOOL_AFFILIATION: ['学校归属', 'schools', 'schools'],
  MODERATION_CASE: ['内容审核', 'moderation', 'moderation'],
  COMMUNITY_APPEAL: ['社区申诉', 'moderation', 'moderation'],
  MATCHING_DISPUTE: ['成交争议', 'settlements', 'matching'],
  MATCHING_SETTLEMENT: ['分账结果', 'settlements', 'matching'],
  CONTENT_PACK: ['赛后内容包', 'content-packs', 'season'],
  RESULTS_INQUIRY: ['成绩问询', 'inquiries', 'season'],
  ORG_SUBSCRIPTION: ['机构入驻', 'org-membership', 'organizations'],
  ORG_INVOICE_REFUND: ['退款后发票', 'org-membership', 'organizations'],
  ORG_INVOICE: ['机构发票', 'org-membership', 'organizations'],
  LEAVE_REQUEST: ['乐团请假', '/learning/attendance', 'learning'],
  EVENT: ['赛事值守', 'event-operations', 'season'],
  KNOWLEDGE: ['知识复核', 'knowledge', 'knowledge'],
};

function isManual(task: TaskKind) {
  return task.source === 'SYSTEM' && task.refType === 'MANUAL';
}

export function taskOrigin(task: Task) {
  if (task.source === 'SYSTEM' && task.refType === 'ARTICLE_SYNC')
    return { label: '文章同步', path: '/content/daily?tab=article', permission: 'article:publish' };
  const type = isManual(task)
    ? task.refId.startsWith('event:')
      ? 'EVENT'
      : task.refId.startsWith('knowledge:')
        ? 'KNOWLEDGE'
        : 'MANUAL'
    : task.refType;
  const target = Object.hasOwn(destinations, type) ? destinations[type] : undefined;
  if (!target) return { label: type === 'MANUAL' ? '手工待办' : type };
  const [label, route, permission] = target;
  return {
    label,
    path: route.startsWith('/') ? route : '/ecosystem/' + route,
    permission: 'ecosystem_' + permission + ':read',
    id: type === 'EVENT' || type === 'KNOWLEDGE' ? task.refId.split(':')[1] : task.refId,
  };
}

export function decisionOptions(task: TaskKind): Choice[] {
  switch (task.source + '/' + task.refType) {
    case 'MODERATION/MODERATION_CASE':
      return [
        { value: 'APPROVE', label: '审核通过' },
        { value: 'HIDE', label: '隐藏内容' },
      ];
    case 'MODERATION/COMMUNITY_APPEAL':
      return [
        { value: 'APPROVE', label: '申诉通过' },
        { value: 'REJECT', label: '驳回申诉' },
      ];
    case 'CONTENT/CONTENT_PACK':
      return [{ value: 'APPROVE', label: '发布内容包' }];
    case 'INQUIRY/RESULTS_INQUIRY':
      return [
        { value: 'APPROVE', label: '答复提问人' },
        { value: 'REJECT', label: '驳回问询' },
      ];
    case 'DEAL/MATCHING_DISPUTE':
      return [
        { value: 'APPROVE', label: '确认成交' },
        { value: 'REJECT', label: '退款' },
      ];
    case 'CLAIM/CLAIM':
    case 'VERIFICATION/VERIFICATION':
    case 'SYSTEM/LEAVE_REQUEST':
    case 'SCHOOL/SCHOOL_REQUEST':
    case 'SCHOOL/SCHOOL_AFFILIATION':
      return [
        { value: 'APPROVE', label: '通过申请' },
        { value: 'REJECT', label: '驳回申请' },
      ];
    default:
      return [];
  }
}

export function sameTaskKind(tasks: Task[]) {
  return tasks.every((t) => t.source === tasks[0].source && t.refType === tasks[0].refType);
}

export function decisionAudience(task: TaskKind, decision: Command['decision']) {
  if (!decision) return;
  switch (task.source + '/' + task.refType) {
    case 'INQUIRY/RESULTS_INQUIRY':
      return {
        label: decision === 'REJECT' ? '驳回说明' : '答复正文',
        audience: '提问队伍有权限的领队',
      };
    case 'SYSTEM/LEAVE_REQUEST':
      return { label: '给学生的审核说明', audience: '提交请假申请的学生' };
    case 'CLAIM/CLAIM':
      if (decision === 'REJECT') return { label: '驳回原因', audience: '档案认领申请人' };
      return;
    case 'VERIFICATION/VERIFICATION':
      if (decision === 'REJECT') return { label: '驳回原因', audience: '认证申请人' };
      return;
    case 'MODERATION/MODERATION_CASE':
      return { label: '内容审核说明', audience: '相关内容的作者' };
    case 'MODERATION/COMMUNITY_APPEAL':
      if (decision === 'APPROVE') return { label: '复核说明', audience: '申诉人' };
      return;
    case 'DEAL/MATCHING_DISPUTE':
      return { label: '争议处理说明', audience: '交易双方' };
    default:
      return;
  }
}

export function taskActions(tasks: Task[]): TaskAction[] {
  if (!tasks.length) return [];
  const first = tasks[0];
  const allowed = (action: Command['action']) =>
    tasks.every((t) => t.availableActions.includes(action));
  const result: TaskAction[] = [];
  if (allowed('ASSIGN')) {
    result.push('ASSIGN');
    if (tasks.every((t) => t.assigneeAdminId)) result.push('UNASSIGN');
  }
  if (!sameTaskKind(tasks) || !tasks.every((t) => t.canProcess)) return result;
  const supported =
    isManual(first) ||
    decisionOptions(first).length > 0 ||
    (first.source === 'DEAL' && first.refType === 'MATCHING_SETTLEMENT');
  if (supported && allowed('DONE')) result.push('DONE');
  if (isManual(first) && allowed('DISMISS')) result.push('DISMISS');
  if (isManual(first) && allowed('REOPEN')) result.push('REOPEN');
  return result;
}

export function currentSelection(rows: Task[], selected: Task[]): Task[] {
  if (!selected.length || new Set(selected.map((t) => t.id)).size !== selected.length) return [];
  const result: Task[] = [];
  for (const old of selected) {
    const task = rows.find((t) => t.id === old.id);
    if (
      !task ||
      task.version !== old.version ||
      task.source !== old.source ||
      task.refType !== old.refType ||
      task.refId !== old.refId ||
      task.status !== old.status ||
      task.assigneeAdminId !== old.assigneeAdminId ||
      task.canProcess !== old.canProcess ||
      task.availableActions.join() !== old.availableActions.join() ||
      !taskActions([task]).length
    )
      return [];
    result.push(task);
  }
  return result;
}

export function taskCommand(tasks: Task[], fields: CommandFields): Command | null {
  const { action, assigneeAdminId, decision } = fields;
  const reason = fields.reason?.trim();
  if (!action || !reason || !taskActions(tasks).includes(action)) return null;
  const base = { version: tasks[0].version, reason };
  if (action === 'UNASSIGN') return { ...base, action: 'ASSIGN', assigneeAdminId: null };
  if (action === 'ASSIGN') {
    if (!assigneeAdminId?.trim() || tasks.every((t) => t.assigneeAdminId === assigneeAdminId))
      return null;
    return { ...base, action, assigneeAdminId };
  }
  const choices = decisionOptions(tasks[0]);
  if (action === 'DONE' && choices.length)
    return choices.some((d) => d.value === decision) ? { ...base, action, decision } : null;
  return { ...base, action };
}

export function receiptMatches(tasks: Task[], command: Command, rows: Task[]) {
  if (!rows.length || tasks.length !== rows.length) return false;
  const status = { ASSIGN: 'OPEN', DONE: 'DONE', DISMISS: 'DISMISSED', REOPEN: 'OPEN' }[
    command.action
  ];
  return tasks.every((task) => {
    const row = rows.find((r) => r.id === task.id);
    const assignee = command.action === 'ASSIGN' ? command.assigneeAdminId : task.assigneeAdminId;
    return (
      row &&
      row.status === status &&
      row.version === task.version + 1 &&
      row.refType === task.refType &&
      row.refId === task.refId &&
      row.source === task.source &&
      row.assigneeAdminId === (assignee ?? undefined)
    );
  });
}
