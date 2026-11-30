import { BizException } from '../../common/errors/biz.exception';
import { CS_SCENES } from './customer-services.dto';
export function parseServiceScene(template: string, input: string) {
  const fields: string[] = [];
  const regex = template
    .split(/(\{(?:scene|targetId|lang)\})/)
    .map((part) => {
      const field = /^\{(scene|targetId|lang)\}$/.exec(part)?.[1];
      if (!field) return part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      fields.push(field);
      return field === 'scene'
        ? '([A-Z]+)'
        : field === 'targetId'
          ? '([0-9A-HJKMNP-TV-Z]{26}|)'
          : '([a-zA-Z-]{2,35})';
    })
    .join('');
  const decoded = input.includes('%') ? decodeURIComponent(input) : input;
  if (Buffer.byteLength(encodeURIComponent(decoded)) > 128) throw invalid();
  const match = new RegExp('^' + regex + '$').exec(decoded);
  if (!match) throw invalid();
  const values = Object.fromEntries(fields.map((field, i) => [field, match[i + 1]]));
  const scene = values.scene || 'GENERAL',
    lang = values.lang || 'zh-CN';
  if (!(CS_SCENES as readonly string[]).includes(scene)) throw invalid();
  return { scene, lang, targetId: values.targetId || undefined };
}
const invalid = () =>
  new BizException('VALIDATION_FAILED', 400, [
    {
      field: 'serviceUrl',
      message:
        'Use an HTTPS WeChat customer-service link; scene templates require enc_scene and may only contain {scene}, {targetId}, {lang} within 128 encoded bytes.',
    },
  ]);
function sceneParam(template: string, scene: string, targetId: string, lang: string) {
  if (/[{}]/.test(template.replace(/\{(?:scene|targetId|lang)\}/g, ''))) throw invalid();
  const values: Record<string, string> = { scene, targetId, lang };
  const value = template.replace(
    /\{(scene|targetId|lang)\}/g,
    (_match, key: string) => values[key],
  );
  const encoded = encodeURIComponent(value);
  if (Buffer.byteLength(encoded, 'utf8') > 128) throw invalid();
  return encoded;
}
export function validateServiceLink(link?: string | null, template?: string | null) {
  if (!link) {
    if (template) throw invalid();
    return;
  }
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    throw invalid();
  }
  if (
    link !== link.trim() ||
    url.protocol !== 'https:' ||
    url.hostname !== 'work.weixin.qq.com' ||
    url.port ||
    url.username ||
    url.password ||
    url.hash ||
    !/^\/(?:kf|kfid)\/[a-zA-Z0-9_-]+$/.test(url.pathname) ||
    url.searchParams.has('scene_param')
  )
    throw invalid();
  if (template) {
    if (!url.searchParams.get('enc_scene') || url.searchParams.has('encScene')) throw invalid();
    sceneParam(template, 'MEMBERSHIP', '0'.repeat(26), 'x'.repeat(10));
  }
}
export function serviceLink(
  link: string | null,
  template: string | null,
  scene: string,
  targetId?: string,
  lang = 'zh-CN',
) {
  if (!link) return null;
  validateServiceLink(link, template);
  if (!template || (template.includes('{targetId}') && !targetId)) return link;
  // Preserve provider-issued query bytes. Re-serializing enc_scene can invalidate the callback.
  return (
    link +
    (link.includes('?') ? '&' : '?') +
    'scene_param=' +
    sceneParam(template, scene, targetId ?? '', lang)
  );
}
