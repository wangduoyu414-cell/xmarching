import { randomUUID } from 'node:crypto';
import sanitizeHtml from 'sanitize-html';
import type { Env } from '../config/env';
import type { TranslateProvider } from './providers';
import { htmlStructure } from '../domain/content/translation-html';

export class TranslationProviderError extends Error {
  constructor(
    message: string,
    readonly retryable = false,
  ) {
    super(message);
  }
}
const language = (locale: string) => ({ 'zh-CN': 'zh-Hans', 'zh-TW': 'zh-Hant' })[locale] ?? locale;
const escape = (value: string) =>
  value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const transparent: sanitizeHtml.IOptions = {
  allowedTags: false,
  allowedAttributes: false,
  allowVulnerableTags: true,
  parseStyleAttributes: false,
};

// Protect terms only in text nodes; never replace URLs/attributes. Validate the
// provider's complete structure before removing our temporary wrappers.
function prepare(
  text: string,
  format: 'text' | 'html',
  glossary: { source: string; target: string }[],
) {
  const terms = [
    ...new Map(
      glossary.filter((g) => g.source).map((g) => [escape(g.source), escape(g.target)]),
    ).entries(),
  ].sort((a, b) => b[0].length - a[0].length);
  const pattern = terms.length
    ? new RegExp(
        terms.map(([source]) => source.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'),
        'g',
      )
    : null;
  const nonce = randomUUID();
  const markers = new Map<string, string>();
  const original = '<div>' + (format === 'html' ? text : escape(text)) + '</div>';
  const html = sanitizeHtml(original, {
    ...transparent,
    textFilter: (value) =>
      pattern
        ? value.replace(pattern, (source) => {
            const id = `${nonce}-${markers.size}`;
            const target = terms.find(([term]) => term === source)![1];
            markers.set(id, target);
            return `<span class="notranslate" data-xm-term="${id}">${target}</span>`;
          })
        : value,
  });
  return {
    html,
    restore(output: string) {
      if (htmlStructure(output) !== htmlStructure(html))
        throw new TranslationProviderError('HTML_CHANGED');
      const seen = new Set<string>();
      const restored = sanitizeHtml(output, {
        ...transparent,
        exclusiveFilter: (frame) => {
          const id = frame.attribs['data-xm-term'];
          if (!markers.has(id)) return false;
          if (seen.has(id) || escape(frame.text) !== markers.get(id))
            throw new TranslationProviderError('GLOSSARY_CHANGED');
          seen.add(id);
          return 'excludeTag';
        },
      });
      if (seen.size !== markers.size || htmlStructure(restored) !== htmlStructure(original))
        throw new TranslationProviderError('HTML_CHANGED');
      if (format === 'html') return restored.slice('<div>'.length, -'</div>'.length);
      let decoded = '';
      sanitizeHtml(restored, {
        ...transparent,
        exclusiveFilter: (frame) => {
          if (frame.tag === 'div') decoded = frame.text;
          return false;
        },
      });
      return decoded;
    },
  };
}

export class AzureTranslator implements TranslateProvider {
  constructor(private readonly env: Env) {}
  async translate(p: Parameters<TranslateProvider['translate']>[0]) {
    if (!p.texts.length) return [];
    const prepared = p.texts.map((text) => prepare(text, p.format, p.glossary));
    // Preflight the entire group before incurring any provider usage. A field
    // exceeding Azure's per-element limit needs editorial splitting, not truncation.
    if (prepared.some((item) => item.html.length > 50000))
      throw new TranslationProviderError('AZURE_FIELD_TOO_LONG');
    const url = new URL('/translate', this.env.get('TRANSLATE_ENDPOINT'));
    const target = language(p.to);
    url.search = new URLSearchParams({
      'api-version': '3.0',
      from: language(p.from),
      to: target,
      textType: 'html',
    }).toString();
    const headers: Record<string, string> = {
      'Content-Type': 'application/json; charset=UTF-8',
      'Ocp-Apim-Subscription-Key': this.env.get('TRANSLATE_API_KEY'),
    };
    if (this.env.get('TRANSLATE_REGION'))
      headers['Ocp-Apim-Subscription-Region'] = this.env.get('TRANSLATE_REGION');
    const result: string[] = [];
    // Covers all batches so the workflow's outer timeout cannot leave an
    // abandoned adapter sending more billable requests in the background.
    const signal = AbortSignal.timeout(15000);
    for (let start = 0; start < prepared.length;) {
      let end = start,
        count = 0;
      while (
        end < prepared.length &&
        end - start < 1000 &&
        count + prepared[end].html.length <= 50000
      )
        count += prepared[end++].html.length;
      const batch = prepared.slice(start, end);
      signal.throwIfAborted();
      const response = await fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify(batch.map((item) => ({ Text: item.html }))),
        signal,
        redirect: 'error',
      });
      if (!response.ok)
        throw new TranslationProviderError(
          `AZURE_HTTP_${response.status}`,
          response.status === 429 || response.status >= 500,
        );
      const rows: unknown = await response.json();
      if (!Array.isArray(rows) || rows.length !== batch.length)
        throw new TranslationProviderError('AZURE_RESPONSE');
      for (let i = 0; i < rows.length; i++) {
        const translations = rows[i]?.translations;
        if (
          !Array.isArray(translations) ||
          translations.length !== 1 ||
          translations[0]?.to !== target ||
          typeof translations[0].text !== 'string'
        )
          throw new TranslationProviderError('AZURE_RESPONSE');
        result.push(batch[i].restore(translations[0].text));
      }
      start = end;
    }
    return result;
  }
}
