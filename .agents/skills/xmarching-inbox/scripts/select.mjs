import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';

const sources = new Set([
  'VERIFICATION',
  'CLAIM',
  'SCHOOL',
  'MODERATION',
  'ORG',
  'DEAL',
  'INQUIRY',
  'CONTENT',
  'SYSTEM',
]);
const statuses = new Set(['OPEN', 'DONE', 'DISMISSED']);
const options = {
  overdue: { type: 'boolean' },
  source: { type: 'string' },
  status: { type: 'string' },
  'min-priority': { type: 'string' },
  limit: { type: 'string' },
};
function integer(value, minimum) {
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value)) || Number(value) < minimum)
    throw new Error('数量或优先级无效。');
  return Number(value);
}
function run() {
  const { values, positionals } = parseArgs({ options, allowPositionals: true });
  const [input, output] = positionals;
  if (positionals.length !== 2 || !output.endsWith('.json'))
    throw new Error('请指定输入文件和新的 .json 输出文件。');
  if (values.source && !sources.has(values.source)) throw new Error('来源不在支持的范围内。');
  if (values.status && !statuses.has(values.status)) throw new Error('状态不在支持的范围内。');
  const min = integer(values['min-priority'] ?? '0', 0),
    limit = integer(values.limit ?? '100', 1);
  const file = statSync(input);
  if (!file.isFile() || file.size > 65536) throw new Error('请选择原页面导出的清单。');
  const { format, batch, expiresAt, tasks } = JSON.parse(readFileSync(input, 'utf8'));
  const now = Date.now();
  if (
    format !== 'xmarching.inbox.v1' ||
    typeof batch !== 'string' ||
    !/^[\da-f-]{36}$/.test(batch) ||
    !Array.isArray(tasks) ||
    !tasks.length ||
    tasks.length > 100
  )
    throw new Error('清单格式不符。');
  if (!(Date.parse(expiresAt) > now)) throw new Error('清单已过期，请重新导出。');
  const matches = tasks
    .map(({ row, priority, slaDueAt, source, status }, i) => {
      const due = Date.parse(slaDueAt);
      if (
        row !== i + 1 ||
        !sources.has(source) ||
        !statuses.has(status) ||
        !Number.isSafeInteger(priority) ||
        priority < 0 ||
        !Number.isFinite(due)
      )
        throw new Error('第 ' + (i + 1) + ' 行无效。');
      return { row, priority, source, status, due, overdue: status === 'OPEN' && due <= now };
    })
    .filter(
      (t) =>
        (!values.overdue || t.overdue) &&
        (!values.source || t.source === values.source) &&
        (!values.status || t.status === values.status) &&
        t.priority >= min,
    );
  const rows = matches
    .sort(
      (a, b) =>
        Number(b.overdue) - Number(a.overdue) ||
        b.priority - a.priority ||
        a.due - b.due ||
        a.row - b.row,
    )
    .slice(0, limit)
    .map((t) => t.row);
  writeFileSync(
    output,
    JSON.stringify({ format: 'xmarching.inbox.selection.v1', batch, rows }) + '\n',
    { flag: 'wx', mode: 0o600 },
  );
  console.log('本批共 ' + tasks.length + ' 项，建议勾选 ' + rows.length + ' 项。');
}
try {
  run();
} catch (error) {
  console.error(
    error.code === 'EEXIST'
      ? '输出文件已存在，请使用新文件名。'
      : error instanceof SyntaxError
        ? '输入文件不是有效的 JSON。'
        : error.message,
  );
  process.exitCode = 1;
}
