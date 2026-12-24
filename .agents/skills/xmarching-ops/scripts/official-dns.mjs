import { execFileSync } from 'node:child_process';
import { BlockList, isIPv4 } from 'node:net';

const [mode, ip, profile, approval, ...extra] = process.argv.slice(2);
const domain = 'xmarching.com';
const names = ['www', 'admin', '@'];
const ttl = 600;
const flag = '--approved-icp-tls-and-dns';
const reserved = new BlockList();
for (const cidr of [
  '0.0.0.0/8',
  '10.0.0.0/8',
  '100.64.0.0/10',
  '127.0.0.0/8',
  '169.254.0.0/16',
  '172.16.0.0/12',
  '192.0.0.0/24',
  '192.0.2.0/24',
  '192.88.99.0/24',
  '192.168.0.0/16',
  '198.18.0.0/15',
  '198.51.100.0/24',
  '203.0.113.0/24',
  '224.0.0.0/3',
]) {
  const [network, prefix] = cidr.split('/');
  reserved.addSubnet(network, Number(prefix));
}

function requireState(condition, message) {
  if (!condition) throw new Error(message);
}

function call(operation, args) {
  const command = [
    'alidns',
    operation,
    '--profile',
    profile,
    '--region',
    'cn-hangzhou',
    '--DomainName',
    domain,
    ...args,
  ];
  try {
    return JSON.parse(
      execFileSync('aliyun', command, {
        timeout: 25000,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
      }),
    );
  } catch {
    throw new Error(operation + ' 未返回可验证的结果。请核对 CLI 授权和实际记录后再继续。');
  }
}

function readZone() {
  const result = call('DescribeDomainRecords', ['--PageSize', '100', '--PageNumber', '1']);
  const rows = result.DomainRecords?.Record;
  requireState(
    Array.isArray(rows) && rows.length === Number(result.TotalCount),
    '记录列表不完整，请人工核对。',
  );
  requireState(
    rows.every((r) => r.DomainName === domain),
    '查询的域名与目标不符。',
  );
  return rows;
}

function plan(rows) {
  requireState(
    !rows.some((r) => r.RR === '*' && ['A', 'CNAME', 'AAAA', 'ALIAS'].includes(r.Type)),
    '检测到通配符，需单独复核。',
  );
  const pending = [];
  for (const name of names) {
    const same = rows.filter(
      (r) => r.RR.toLowerCase() === name && !['MX', 'TXT', 'CAA', 'NS'].includes(r.Type),
    );
    if (!same.length) {
      pending.push(name);
      continue;
    }
    const r = same[0];
    requireState(
      same.length === 1 &&
        r.Type === 'A' &&
        r.Value === ip &&
        r.Line === 'default' &&
        r.Status === 'ENABLE' &&
        Number(r.TTL) === ttl,
      name + ' 存在不同记录，停止自动操作。',
    );
  }
  return pending;
}

function protectedRecords(rows) {
  return JSON.stringify(
    rows
      .filter((r) => !(names.includes(r.RR) && r.Type === 'A'))
      .map((r) =>
        JSON.stringify([r.RecordId, r.RR, r.Type, r.Value, r.Line, r.TTL, r.Priority, r.Status]),
      )
      .sort(),
  );
}

function run() {
  requireState(
    ['preview', 'plan', 'apply'].includes(mode) &&
      isIPv4(ip) &&
      !extra.length &&
      (mode === 'preview' ? !profile : /^[a-zA-Z0-9_][a-zA-Z0-9._-]*$/.test(profile || '')) &&
      (mode === 'apply' ? approval === flag : !approval),
    '用法：official-dns.mjs preview <IPv4> 或 plan <IPv4> <配置名>。执行前请查阅域名切换手册。',
  );
  requireState(!reserved.check(ip), '请使用已核实的公网入口 IPv4，禁止使用内网或保留地址。');
  if (mode === 'preview') {
    for (const name of names)
      console.log(domain, name, 'A', ip, 'default', ttl, '候选，未查询或修改云端');
    return;
  }
  const before = readZone();
  const protectedBefore = protectedRecords(before);
  const pending = plan(before);
  console.log(domain, '目标', ip, '待新增', pending.join(', ') || '无');
  if (mode === 'plan') return;
  for (const name of pending) {
    const now = readZone();
    requireState(protectedRecords(now) === protectedBefore, '检测到其他记录发生变化，暂停处理。');
    if (!plan(now).includes(name)) continue;
    const response = call('AddDomainRecord', [
      '--RR',
      name,
      '--Type',
      'A',
      '--Value',
      ip,
      '--Line',
      'default',
      '--TTL',
      String(ttl),
    ]);
    requireState(response.RecordId, '新增结果缺少记录编号，请核对控制台。');
    console.log('已新增', name, '记录编号', response.RecordId);
    const after = readZone();
    requireState(
      protectedRecords(after) === protectedBefore &&
        !plan(after).includes(name) &&
        after.some((r) => r.RecordId === response.RecordId && r.RR === name && r.Value === ip),
      '新增后核验未通过，请核对变更记录。',
    );
  }
  const final = readZone();
  requireState(
    !plan(final).length && protectedRecords(final) === protectedBefore,
    '最终记录与计划不一致。',
  );
  console.log('控制台记录复核通过，继续验证公网 DNS 和网站入口。');
}

try {
  run();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
