import { Injectable } from '@nestjs/common';
import sanitizeHtml from 'sanitize-html';
import { Env } from '../../config/env';
import { LText } from '../../common/i18n';
import { BizException } from '../../common/errors/biz.exception';
function absoluteUrl(value: string, schemes: string[]) {
  try {
    const url = new URL(value);
    return schemes.includes(url.protocol) && !/[\u0000-\u0020]/.test(value) ? url : null;
  } catch {
    return null;
  }
}
function belowBase(value: string, base: string) {
  const url = absoluteUrl(value, ['http:', 'https:']),
    root = absoluteUrl(base, ['http:', 'https:']);
  return (
    !!url &&
    !!root &&
    url.origin === root.origin &&
    url.pathname.startsWith(root.pathname.replace(/\/$/, '') + '/')
  );
}
@Injectable()
export class RichText {
  constructor(private readonly env: Env) {}
  clean(html: string, textFilter?: (text: string) => string) {
    const vod = this.env.get('VOD_PLAY_DOMAIN');
    let vodHost = '';
    try {
      vodHost = vod ? new URL(vod.includes('://') ? vod : 'https://' + vod).hostname : '';
    } catch {}
    return sanitizeHtml(html, {
      ...(textFilter ? { textFilter } : {}),
      allowedTags:
        'p br h2 h3 h4 strong em u s blockquote ul ol li a img figure figcaption table thead tbody tr th td hr span iframe'.split(
          ' ',
        ),
      allowedAttributes: {
        a: ['href', 'target', 'rel'],
        img: ['src', 'alt', 'width', 'height'],
        td: ['colspan', 'rowspan'],
        th: ['colspan', 'rowspan'],
        span: ['style'],
        iframe: ['src', 'width', 'height', 'allowfullscreen'],
      },
      allowedSchemes: ['http', 'https', 'mailto'],
      allowProtocolRelative: false,
      allowedStyles: {
        span: {
          color: [/^#[0-9a-f]{3,8}$/i, /^[a-z]+$/i, /^rgba?\([\d\s.,%]+\)$/i],
          'background-color': [/^#[0-9a-f]{3,8}$/i, /^[a-z]+$/i, /^rgba?\([\d\s.,%]+\)$/i],
          'text-align': [/^(left|right|center|justify|start|end)$/],
        },
      },
      transformTags: {
        a: (tagName, attribs) => {
          if (attribs.href && !absoluteUrl(attribs.href, ['http:', 'https:', 'mailto:']))
            delete attribs.href;
          // Named targets and case-insensitive reserved names can also open a new context.
          if (attribs.target) attribs.rel = 'noopener noreferrer';
          return { tagName, attribs };
        },
      },
      exclusiveFilter: (frame) => {
        if (frame.tag === 'img')
          return !belowBase(frame.attribs.src ?? '', this.env.get('CDN_BASE_URL'));
        if (frame.tag === 'iframe')
          return (
            !vodHost ||
            absoluteUrl(frame.attribs.src ?? '', ['http:', 'https:'])?.hostname !== vodHost
          );
        return false;
      },
    });
  }
  localized(value: LText) {
    return Object.fromEntries(
      Object.entries(value).map(([locale, html]) => [locale, this.clean(html)]),
    );
  }
  /** Extract only sanitized public CDN image keys for CMS reference validation. */
  imageKeys(value: LText) {
    const keys = new Set<string>();
    const root = new URL(this.env.get('CDN_BASE_URL'));
    for (const html of Object.values(value))
      sanitizeHtml(this.clean(html), {
        allowedTags: ['img'],
        transformTags: {
          img: (tagName, attribs) => {
            const url = new URL(attribs.src);
            try {
              keys.add(
                decodeURIComponent(url.pathname.slice(root.pathname.replace(/\/$/, '').length + 1)),
              );
            } catch {
              throw new BizException('VALIDATION_FAILED');
            }
            return { tagName, attribs };
          },
        },
      });
    return [...keys].sort();
  }
}
