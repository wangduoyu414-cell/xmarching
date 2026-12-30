import sanitizeHtml from 'sanitize-html';

/**
 * 输出后台富文本前再清洗一次（协作文档 §8.3）。
 * 规则与后端保存时一致（server/src/domain/content/rich-text.ts），只是不再限制图片域名；
 * 内嵌视频只放行配置的点播域名，没配置时全部去掉。
 */
const VIDEO_HOSTS = (process.env.VOD_PLAY_HOSTS ?? '')
  .split(',')
  .map((host) => host.trim())
  .filter(Boolean);

const COLOR = [/^#[0-9a-f]{3,8}$/i, /^[a-z]+$/i, /^rgba?\([\d\s.,%]+\)$/i];

export function cleanRichText(html: string): string {
  return sanitizeHtml(html, {
    allowedTags:
      'p br h2 h3 h4 strong em u s blockquote ul ol li a img figure figcaption table thead tbody tr th td hr span iframe'.split(
        ' ',
      ),
    allowedAttributes: {
      a: ['href', 'target', 'rel'],
      img: ['src', 'alt', 'width', 'height', 'loading'],
      td: ['colspan', 'rowspan'],
      th: ['colspan', 'rowspan'],
      span: ['style'],
      iframe: ['src', 'width', 'height', 'allowfullscreen', 'loading'],
    },
    allowedSchemes: ['http', 'https', 'mailto'],
    allowProtocolRelative: false,
    allowedStyles: {
      span: {
        color: COLOR,
        'background-color': COLOR,
        'text-align': [/^(left|right|center|justify|start|end)$/],
      },
    },
    allowedIframeHostnames: VIDEO_HOSTS,
    transformTags: {
      // 新窗口打开的链接不让目标页拿到 window.opener
      a: (tagName, attribs) => ({
        tagName,
        attribs: attribs.target ? { ...attribs, rel: 'noopener noreferrer' } : attribs,
      }),
      img: (tagName, attribs) => ({ tagName, attribs: { ...attribs, loading: 'lazy' } }),
      iframe: (tagName, attribs) => ({ tagName, attribs: { ...attribs, loading: 'lazy' } }),
    },
    exclusiveFilter: (frame) => frame.tag === 'iframe' && !VIDEO_HOSTS.length,
  });
}
