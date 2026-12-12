import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

export const isMain = (url) =>
  Boolean(process.argv[1]) && pathToFileURL(resolve(process.argv[1])).href === url;

/** Both MySQL JSON and MariaDB LONGTEXT can appear in raw result sets. */
export function jsonField(value) {
  if (value instanceof Uint8Array) value = Buffer.from(value).toString('utf8');
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}

export function textField(value) {
  const data = jsonField(value);
  if (typeof data === 'string') return data.trim();
  if (!data || typeof data !== 'object') return '';
  return (
    [data['zh-CN'], data.en, ...Object.values(data)]
      .find((v) => typeof v === 'string' && v.trim())
      ?.trim() ?? ''
  );
}

export function oneLine(value) {
  return String(value)
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .slice(0, 200);
}

/** Only fixed, parameter-free SELECT templates from the two check scripts are allowed. */
export function reader(db) {
  return (strings, ...values) => {
    const sql = strings[0];
    if (values.length || strings.length !== 1 || !/^\s*SELECT\s/i.test(sql) || sql.includes(';'))
      throw new Error('Expected a single static SELECT');
    return db.$queryRaw(strings);
  };
}

export async function runCheck(check) {
  let db;
  let phase = '解析参数';
  try {
    const { values } = parseArgs({
      options: {
        'server-dir': { type: 'string' },
        'env-file': { type: 'string' },
        help: { type: 'boolean' },
      },
    });
    if (values.help) {
      console.log(
        'node ' +
          process.argv[1] +
          ' [--server-dir <server>] [--env-file <.env>]\n使用 DATABASE_URL，只读取数据。退出码 0 通过，1 未达到要求，2 执行失败。',
      );
      return 0;
    }
    const root = values['server-dir']
      ? resolve(values['server-dir'])
      : existsSync('/app/server/package.json')
        ? '/app/server'
        : resolve(dirname(fileURLToPath(import.meta.url)), '../../server');
    const file = values['env-file'] ? resolve(values['env-file']) : join(root, '.env');
    phase = '读取环境变量';
    if (values['env-file'] || existsSync(file)) {
      const requireServer = createRequire(join(root, 'package.json'));
      const env = requireServer('dotenv').config({ path: file, quiet: true, override: false });
      if (env.error) throw env.error;
    }
    const url = process.env.DATABASE_URL;
    if (!url) {
      console.error('缺少 DATABASE_URL，请设置环境变量或提供 --env-file。');
      return 2;
    }
    phase = '加载服务端模块，请确认 server 已构建';
    const { createPrisma } = await import(
      pathToFileURL(join(root, 'dist/src/infra/prisma.js')).href
    );
    phase = '连接数据库或读取公开内容，请检查连接配置和迁移状态';
    db = createPrisma(url);
    return await check(reader(db));
  } catch {
    // Some driver errors embed connection URLs. Never print the raw error.
    console.error('检查未完成。' + phase + '。');
    return 2;
  } finally {
    if (db) await db.$disconnect().catch(() => console.error('数据库连接关闭失败。'));
  }
}
