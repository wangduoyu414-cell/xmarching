import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { routing } from '../i18n/routing';

type Tree = { [key: string]: string | Tree };
const dir = join(__dirname, '../../messages');
const load = (locale: string) =>
  JSON.parse(readFileSync(join(dir, `${locale}.json`), 'utf8')) as Tree;

function flatten(tree: Tree, prefix = ''): Record<string, string> {
  return Object.entries(tree).reduce<Record<string, string>>((all, [key, value]) => {
    const path = prefix ? `${prefix}.${key}` : key;
    return typeof value === 'string'
      ? { ...all, [path]: value }
      : { ...all, ...flatten(value, path) };
  }, {});
}
/** 参数名：{name}，以及复数、选择写法里的 {count, plural, …}、{channel, select, …} */
const placeholders = (text: string) =>
  [...new Set([...text.matchAll(/\{\s*([A-Za-z_]\w*)\s*(?=[,}])/g)].map((m) => m[1]))].sort();

describe('界面文案', () => {
  const base = flatten(load('zh-CN'));

  it('每种启用的语言都有文案文件，没有多余文件', () => {
    const files = readdirSync(dir).map((file) => file.replace(/\.json$/, ''));
    expect(files.sort()).toEqual([...routing.locales].sort());
  });

  it.each(routing.locales.filter((locale) => locale !== 'zh-CN'))(
    '%s 的键和占位符与简体中文一致',
    (locale) => {
      const messages = flatten(load(locale));
      expect(Object.keys(messages).sort()).toEqual(Object.keys(base).sort());
      for (const [key, text] of Object.entries(messages)) {
        expect(text.trim(), `${locale} ${key} 为空`).not.toBe('');
        expect(placeholders(text), `${locale} ${key}`).toEqual(placeholders(base[key]!));
      }
    },
  );
});
