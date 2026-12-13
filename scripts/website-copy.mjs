// Build the independent server image's editorial dictionary from the shipped web translations.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
const locales = ['zh-CN', 'en', 'zh-TW', 'ja', 'ko', 'es', 'fr', 'de'];
const target = new URL('../server/src/domain/site/website-copy.json', import.meta.url);
const entries = {};
function collect(node, path, lang) {
  if (typeof node === 'string') {
    if (!/^[a-zA-Z][a-zA-Z0-9_.-]{0,159}$/.test(path)) throw Error(path);
    (entries[path] ??= {})[lang] = node;
    return;
  }
  for (const [key, value] of Object.entries(node))
    collect(value, path ? path + '.' + key : key, lang);
}
for (const lang of locales) {
  const source = new URL('../apps/web/messages/' + lang + '.json', import.meta.url);
  collect(JSON.parse(readFileSync(source, 'utf8')), '', lang);
}
for (const locale of locales) {
  for (const position of ['home.brandLine', 'footer.brandLine'])
    collect('XMarching Arts International', position, locale);
  collect('XMarching', 'home.brandName', locale);
  for (const key of ['academy', 'community', 'experts', 'education'])
    collect(entries['nav.' + key][locale], 'footer.quick.' + key, locale);
  for (const [id, text] of Object.entries({
    'home.recent': 'Season in Review',
    'home.upcoming': 'Upcoming Events',
    'registration.edit': 'Edit registration',
    'registration.register': 'Online registration',
    'yearbook.title': 'Yearbook {year}',
    'season.title': 'Season {year}',
    'inquirySummary.title': 'Season {year}',
  }))
    collect(text, 'captions.' + id, locale);
}
// Preserve the explicit position ID when revising the decorative English caption.
const web = new URL('../apps/web/src/', import.meta.url);
for (const file of readdirSync(web, { recursive: true })) {
  if (!file.endsWith('.tsx')) continue;
  const source = readFileSync(new URL(file.replaceAll('\\', '/'), web), 'utf8');
  for (const [, positions, value] of source.matchAll(
    /captionSlot=("[^"]+"|\{[^}]+\})\s+en="([^"]+)"/g,
  )) {
    for (const [, id] of positions.matchAll(/["']([\w.]+)["']/g)) {
      const key = 'captions.' + id;
      if (entries[key] && entries[key].en !== value) throw Error('Conflicting caption ' + key);
      for (const locale of locales) collect(value, key, locale);
    }
  }
}
const output =
  '{\n' +
  Object.keys(entries)
    .sort()
    .map((key) => '  ' + JSON.stringify(key) + ': ' + JSON.stringify(entries[key]))
    .join(',\n') +
  '\n}\n';
if (process.argv.includes('--write')) writeFileSync(target, output);
else if (readFileSync(target, 'utf8').replaceAll('\r\n', '\n') !== output)
  throw Error(
    'Run node scripts/website-copy.mjs --write after updating the default website messages.',
  );
console.log('Website messages', Object.keys(entries).length, 'locales', locales.length);
