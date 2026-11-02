import Client, { GetBatchTranslateRequest } from '@alicloud/alimt20181012';
import { $OpenApiUtil } from '@alicloud/openapi-core';
import { RetryOptions, RuntimeOptions } from '@darabonba/typescript';
import sanitizeHtml from 'sanitize-html';
import type { Env } from '../config/env';
import type { TranslateProvider } from './providers';
import { htmlStructure } from '../domain/content/translation-html';
import { TranslationProviderError } from './translation-error';

const language = (locale: string) => ({ 'zh-CN': 'zh', 'zh-TW': 'zh-tw' })[locale] ?? locale;
const escape = (value: string) =>
  value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const transparent: sanitizeHtml.IOptions = {
  allowedTags: false,
  allowedAttributes: false,
  allowVulnerableTags: true,
  parseStyleAttributes: false,
};
function decode(value: string) {
  let text = '';
  sanitizeHtml('<div>' + value + '</div>', {
    ...transparent,
    exclusiveFilter: (frame) => {
      if (frame.tag === 'div') text = frame.text;
      return false;
    },
  });
  return text;
}

function providerError(code: unknown, status?: number) {
  const value = String(code ?? '');
  if (/^(105|10005|System.LanguageNotSupported)$/.test(value))
    return new TranslationProviderError('ALIYUN_LANGUAGE_PAIR');
  if (/^(110|113|10010|10013|System.AccountNotActivated(?:OrInArrears)?)$/.test(value))
    return new TranslationProviderError('ALIYUN_ACCOUNT');
  if (
    status === 401 ||
    status === 403 ||
    /InvalidAccessKeyId|SignatureDoesNotMatch|Forbidden|^109$|^10009$|System.[Ss]ubNotPermission/.test(
      value,
    )
  )
    return new TranslationProviderError('ALIYUN_AUTH');
  if (status === 429 || /^Throttling/.test(value))
    return new TranslationProviderError('ALIYUN_RATE_LIMIT', true);
  return new TranslationProviderError(
    'PROVIDER_UNAVAILABLE',
    (status !== undefined && status >= 500) ||
      /^(101|102|10001|10002|System.RequestTimeOut|System.Error|ETIMEDOUT|ECONNRESET)$/.test(value),
  );
}

export class AliyunTranslator implements TranslateProvider {
  private readonly client: Client;
  constructor(env: Env) {
    this.client = new Client(
      new $OpenApiUtil.Config({
        accessKeyId: env.get('TRANSLATE_ACCESS_KEY_ID'),
        accessKeySecret: env.get('TRANSLATE_ACCESS_KEY_SECRET'),
        endpoint: 'mt.ap-southeast-1.aliyuncs.com',
        regionId: 'ap-southeast-1',
        protocol: 'HTTPS',
        retryOptions: new RetryOptions({ retryable: false }),
      }),
    );
  }

  async translate(p: Parameters<TranslateProvider['translate']>[0]): Promise<string[]> {
    if (!p.texts.length) return [];
    const from = language(p.from),
      to = language(p.to);
    if (from === to) return p.texts;
    // Do not silently pivot via a second paid translation with different meaning/cost.
    if ((from === 'zh-tw' && to !== 'zh') || (to === 'zh-tw' && from !== 'zh'))
      throw new TranslationProviderError('ALIYUN_LANGUAGE_PAIR');

    const terms = new Map(p.glossary.filter((g) => g.source).map((g) => [g.source, g.target]));
    const pattern = terms.size
      ? new RegExp(
          [...terms.keys()]
            .sort((a, b) => b.length - a.length)
            .map((term) => term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
            .join('|'),
          'g',
        )
      : null;
    const sources: string[] = [],
      indexes = new Map<string, number>();
    type Piece = string | number;
    // Only text goes upstream. Reassemble original HTML locally and escape every
    // translated value; glossary targets never go through machine translation.
    const prepare = (value: string): Piece[] => {
      const pieces: Piece[] = [];
      const add = (text: string) => {
        while (text.length) {
          let end = Math.min(text.length, 1000);
          if (end < text.length) {
            const boundaries = [...text.slice(0, end).matchAll(/[。！？.!?\n\s]/g)];
            const boundary = boundaries.at(-1)?.index;
            if (boundary !== undefined && boundary >= 500) end = boundary + 1;
            else if (/[\uD800-\uDBFF]/.test(text[end - 1])) end--;
          }
          const part = text.slice(0, end);
          text = text.slice(end);
          const core = part.trim();
          if (!core) {
            pieces.push(part);
            continue;
          }
          const start = part.indexOf(core);
          pieces.push(part.slice(0, start));
          if (!indexes.has(core)) {
            indexes.set(core, sources.length);
            sources.push(core);
          }
          pieces.push(indexes.get(core)!, part.slice(start + core.length));
        }
      };
      let cursor = 0;
      for (const match of pattern ? value.matchAll(pattern) : []) {
        add(value.slice(cursor, match.index));
        pieces.push(terms.get(match[0])!);
        cursor = match.index! + match[0].length;
      }
      add(value.slice(cursor));
      return pieces;
    };
    const plans = p.texts.map((text) => {
      if (p.format === 'text') return [prepare(text)];
      const nodes: Piece[][] = [];
      sanitizeHtml(text, {
        ...transparent,
        textFilter: (value) => {
          nodes.push(prepare(decode(value)));
          return value;
        },
      });
      return nodes;
    });
    const output: string[] = [];
    const deadline = Date.now() + 15000;
    for (let start = 0; start < sources.length;) {
      const remaining = deadline - Date.now();
      if (remaining < 100) throw new TranslationProviderError('PROVIDER_TIMEOUT');
      let end = start,
        chars = 0;
      while (end < sources.length && end - start < 50 && chars + sources[end].length <= 8000)
        chars += sources[end++].length;
      const texts = Object.fromEntries(
        sources.slice(start, end).map((text, i) => [String(start + i), text]),
      );
      let body;
      try {
        body = (
          await this.client.getBatchTranslateWithOptions(
            new GetBatchTranslateRequest({
              apiType: 'translate_standard',
              formatType: 'text',
              scene: 'general',
              sourceLanguage: from,
              targetLanguage: to,
              sourceText: JSON.stringify(texts),
            }),
            // The workflow owns retries. Bound connection and read time, and never
            // start another billable batch after the group deadline.
            new RuntimeOptions({
              connectTimeout: Math.floor(remaining / 2),
              readTimeout: Math.floor(remaining / 2),
            }),
          )
        ).body;
      } catch (error) {
        const detail = error as { code?: unknown; statusCode?: number };
        const safe = providerError(detail?.code, detail?.statusCode);
        throw new TranslationProviderError(safe.message, start === 0 && safe.retryable);
      }
      if (body?.code !== 200) {
        const safe = providerError(body?.code);
        throw new TranslationProviderError(safe.message, start === 0 && safe.retryable);
      }
      const rows = body.translatedList;
      if (!Array.isArray(rows) || rows.length !== end - start)
        throw new TranslationProviderError('ALIYUN_RESPONSE');
      const seen = new Set<string>();
      for (const row of rows) {
        if (
          !row ||
          typeof row.index !== 'string' ||
          !Object.hasOwn(texts, row.index) ||
          seen.has(row.index)
        )
          throw new TranslationProviderError('ALIYUN_RESPONSE');
        if (String(row.code) !== '200') {
          const safe = providerError(row.code);
          // A partially successful response is not automatically billed again.
          throw new TranslationProviderError(safe.message);
        }
        if (typeof row.translated !== 'string' || !row.translated.trim())
          throw new TranslationProviderError('ALIYUN_RESPONSE');
        output[Number(row.index)] = row.translated;
        seen.add(row.index);
      }
      start = end;
    }
    const render = (pieces: Piece[]) =>
      pieces.map((part) => (typeof part === 'number' ? output[part] : part)).join('');
    return plans.map((nodes, i) => {
      if (p.format === 'text') return render(nodes[0]);
      let cursor = 0;
      const html = sanitizeHtml(p.texts[i], {
        ...transparent,
        textFilter: () => escape(render(nodes[cursor++])),
      });
      if (htmlStructure(html) !== htmlStructure(p.texts[i]))
        throw new TranslationProviderError('HTML_CHANGED');
      return html;
    });
  }
}
