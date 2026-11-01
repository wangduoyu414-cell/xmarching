import { Injectable } from '@nestjs/common';
import sanitizeHtml from 'sanitize-html';
import { Env } from '../../config/env';
import { LText } from '../../common/i18n';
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
  clean(html: string) {
    const vod = this.env.get('VOD_PLAY_DOMAIN');
    let vodHost = '';
    try {
      vodHost = vod ? new URL(vod.includes('://') ? vod : 'https://' + vod).hostname : '';
    } catch {}
    return sanitizeHtml(html, {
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
}
