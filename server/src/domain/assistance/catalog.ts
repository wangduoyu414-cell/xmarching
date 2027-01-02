import { BizException } from '../../common/errors/biz.exception';
import type { PERMISSIONS } from '../auth/permissions';

type Permission = (typeof PERMISSIONS)[number];
type Rule = [Permission, ...Permission[]];
export const rules = {
  article: ['article:read', 'article:write', 'article:content'],
  event: ['event:read', 'event:write', 'event:content'],
  schedule: ['event:read', 'event:write'],
  registration: ['registration:read', 'registration:process'],
  result: ['event:read', 'result:write'],
  course: ['course:read', 'course:write'],
  camp: ['ecosystem_learning:read', 'ecosystem_learning:write'],
  enrollment: ['ecosystem_learning:read', 'ecosystem_learning:write'],
  homework: ['ecosystem_learning:read', 'ecosystem_learning:write'],
  review: ['ecosystem_learning:read', 'ecosystem_learning:write'],
  live: ['ecosystem_live:read', 'ecosystem_live:write'],
  attendance: ['ecosystem_live:read', 'ecosystem_live:write'],
  membership: ['membership:read', 'membership:review'],
  product: ['product:read', 'product:write', 'product:content'],
  message: ['message:read', 'message:reply'],
  order: ['order:read', 'order:process'],
  drive: ['order:read', 'order:process'],
  finance: ['revenue:read'],
  report: ['dashboard:view'],
} satisfies Record<string, Rule>;
export type Scene = keyof typeof rules;
export const scenes = Object.keys(rules) as Scene[];
export function allowed(permissions: string[], scene: Scene) {
  const [read, ...write] = rules[scene];
  return (
    permissions.includes(read) && (!write.length || write.some((key) => permissions.includes(key)))
  );
}
export function checkScene(permissions: string[], key: string): Scene {
  const scene = scenes.find((v) => v === key);
  if (!scene || !allowed(permissions, scene)) throw new BizException('FORBIDDEN');
  return scene;
}
