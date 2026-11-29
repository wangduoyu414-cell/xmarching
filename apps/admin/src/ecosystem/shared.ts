import { useRef } from 'react';
import type { components } from '@xmarching/api-types';

export type ScopeNode = components['schemas']['ScopeTreeNodeDto'];
export const PERSONA_LABELS: Record<string, string> = {
  STUDENT: '学员',
  PARENT: '家长',
  TEACHER: '老师',
  COACH: '教练',
  CHOREOGRAPHER: '编导',
  ARRANGER: '编曲',
  PERFORMER: '表演者',
  EXPERT: '专家',
  JUDGE: '裁判',
  ORG_MEMBER: '机构成员',
  ENTHUSIAST: '爱好者',
};
export const ROLE_LABELS: Record<string, string> = {
  REGION_ADMIN: '区域管理员',
  SCHOOL_ADMIN: '学校管理员',
  TEAM_ADMIN: '乐团管理员',
  TEAM_COACH: '乐团教练',
  SECTION_LEADER: '声部长',
  CHANNEL_ADMIN: '频道管理员',
  MODERATOR: '内容审核员',
  ORG_ADMIN: '机构管理员',
  ORG_STAFF: '机构成员',
  CAMP_HEAD: '学习营负责人',
};
export const SCOPE_ROLES: Record<string, string[]> = {
  PLATFORM: ['MODERATOR'],
  CHANNEL: ['CHANNEL_ADMIN'],
  REGION: ['REGION_ADMIN', 'MODERATOR'],
  SCHOOL: ['SCHOOL_ADMIN', 'MODERATOR'],
  TEAM: ['TEAM_ADMIN', 'TEAM_COACH', 'MODERATOR'],
};

/** A network retry retains its key; an edited payload starts a different operation. */
export function useRetryKey() {
  const previous = useRef<{ body: string; key: string } | null>(null);
  return (body: unknown) => {
    const serialized = JSON.stringify(body);
    if (previous.current?.body !== serialized)
      previous.current = { body: serialized, key: crypto.randomUUID() };
    return previous.current.key;
  };
}

export interface ScopeTreeItem {
  key: string;
  value: string;
  title: string;
  children: ScopeTreeItem[];
}
export function scopeTree(nodes: ScopeNode[]): ScopeTreeItem[] {
  const indexed = new Map(
    nodes.map((node) => [
      node.id,
      {
        key: node.id,
        value: node.id,
        title: node.label + (node.assignedCount ? ' · ' + node.assignedCount + ' 人' : ' · 待指派'),
        children: [] as ScopeTreeItem[],
      },
    ]),
  );
  const roots: ScopeTreeItem[] = [];
  for (const node of nodes) {
    const item = indexed.get(node.id)!;
    const parent = node.parentId ? indexed.get(node.parentId) : undefined;
    if (parent) parent.children.push(item);
    else roots.push(item);
  }
  return roots;
}
