import { lstatSync, readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';

function main() {
  const { values, positionals } = parseArgs({
    options: { prefix: { type: 'string' }, start: { type: 'string', default: '1' } },
    allowPositionals: true,
  });
  const [input, output] = positionals;
  const prefix = values.prefix?.normalize('NFC').trim();
  if (
    positionals.length !== 2 ||
    !output.endsWith('.json') ||
    !prefix ||
    !/^[\p{L}\p{N}][\p{L}\p{N} _-]{0,69}$/u.test(prefix) ||
    !/^[1-9]\d{0,5}$/.test(values.start)
  )
    throw new Error('请指定输入清单、全新输出文件、命名前缀和可选的起始序号。');
  const file = lstatSync(input);
  if (!file.isFile() || file.size > 65536) throw new Error('本批清单无效。');
  const { format, batch, expiresAt, items, purpose } = JSON.parse(readFileSync(input, 'utf8'));
  const now = Date.now();
  if (
    format !== 'xmarching.assets.v1' ||
    typeof batch !== 'string' ||
    !/^[a-f\d-]{36}$/.test(batch) ||
    !['DOCUMENT', 'QR_CODE', 'BANNER_IMAGE', 'CONTENT_IMAGE'].includes(purpose) ||
    !(Date.parse(expiresAt) > now && Date.parse(expiresAt) <= now + 1800000) ||
    !Array.isArray(items) ||
    items.length < 2 ||
    items.length > 100
  )
    throw new Error('批次、用途或有效期不符。');
  const names = items.map(({ row, extension }, i) => {
    if (
      row !== i + 1 ||
      typeof extension !== 'string' ||
      !/^\.(png|jpe?g|webp|gif|pdf)$/.test(extension) ||
      (purpose === 'DOCUMENT') !== (extension === '.pdf') ||
      (extension === '.gif' && purpose !== 'CONTENT_IMAGE')
    )
      throw new Error('素材格式或顺序不符。');
    return prefix + '-' + String(Number(values.start) + i).padStart(3, '0');
  });
  writeFileSync(
    output,
    JSON.stringify({ format: 'xmarching.assets.names.v1', batch, names }) + '\n',
    { mode: 0o600, flag: 'wx' },
  );
  console.log('已生成 ' + names.length + ' 项名称建议，请回到后台核对。');
}
try {
  main();
} catch (error) {
  console.error(
    error.code || error instanceof SyntaxError
      ? '请检查输入清单和新建输出路径，不覆盖已有文件。'
      : error.message,
  );
  process.exitCode = 1;
}
