import 'reflect-metadata';
import 'dotenv/config';
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { ulid } from 'ulid';
import argon2 from 'argon2';
import { createApp } from '../src/bootstrap';
import { Db } from '../src/infra/prisma';

async function main() {
  const url = new URL(process.env.TEST_DATABASE_URL ?? 'http://invalid');
  if (
    !['localhost', '127.0.0.1'].includes(url.hostname) ||
    !/^\/xmarching_test(?:_[a-z0-9]+)?$/.test(url.pathname)
  )
    throw new Error('Dedicated local test DB required');
  const redis = new URL(process.env.TEST_REDIS_URL ?? 'http://invalid');
  if (!['localhost', '127.0.0.1'].includes(redis.hostname) || redis.pathname !== '/15')
    throw new Error('Dedicated test Redis required');
  Object.assign(process.env, {
    NODE_ENV: 'test',
    DATABASE_URL: url.href,
    REDIS_URL: redis.href,
    WEB_ORIGIN: 'http://localhost:3080',
    APP_BASE_URL: 'http://localhost:3080',
    SMS_PROVIDER: 'MOCK',
    CAPTCHA_PROVIDER: 'MOCK',
    FX_PROVIDER: 'MOCK',
    TRANSLATE_PROVIDER: 'MOCK',
    VOD_PROVIDER: 'MOCK',
    OAUTH_MODE: 'MOCK',
    PAYMENT_MODE: 'MOCK',
    ALIPAY_ENV: 'OFF',
    SEED_DEMO: 'false',
    LOG_LEVEL: 'silent',
  });
  // This probe owns cleanup before Nest disconnects the DB. Preserve pre-existing
  // listeners, replacing only the shutdown handlers installed by createApp.
  const signals = ['SIGINT', 'SIGTERM'] as const;
  const previous = new Map(signals.map((signal) => [signal, new Set(process.listeners(signal))]));
  const app = await createApp(),
    db = app.get(Db),
    id = ulid();
  for (const signal of signals)
    for (const listener of process.listeners(signal))
      if (!previous.get(signal)!.has(listener)) process.removeListener(signal, listener);
  const email = 'phase0-' + id.toLowerCase() + '@example.test';
  const password = randomBytes(24).toString('base64url') + 'aA1!';
  await db.client.user.create({
    data: {
      id,
      nickname: 'Phase0Probe',
      email,
      verifiedEmailKey: email,
      emailVerifiedAt: new Date(),
      passwordHash: await argon2.hash(password),
      locale: 'zh-CN',
      currency: 'CNY',
      status: 'ACTIVE',
      isMinor: false,
      registerChannel: 'EMAIL',
      registeredIp: '127.0.0.1',
    },
  });
  await mkdir('.local/phase0-learn', { recursive: true });
  await writeFile('.local/phase0-learn/credentials.json', JSON.stringify({ email, password, id }), {
    mode: 0o600,
  });
  const placeholder = createServer((req, res) => {
    const path = new URL(req.url ?? '/', 'http://localhost').pathname;
    if (path !== '/learn' && !path.startsWith('/learn/')) {
      res.writeHead(404);
      res.end();
      return;
    }
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Phase0-Upstream': 'learn',
      'X-Phase0-Uri': req.url ?? '/',
    });
    res.end(`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>学堂登录探针</title>
      <body><h1>学堂占位页 · 本机实测</h1><p>路径：${path.replace(/[<>&"']/g, '')}</p><p id="identity">读取账号…</p>
      <label>跨页面保留的测试文字 <input id="note"></label>
      <p><a href="/zh-cn">返回官网</a> · <a href="/zh-cn/login?next=%2Flearn">官网登录</a></p>
      <button id="login">登录测试账号</button><button id="refresh">刷新会话</button><button id="logout">退出登录</button><p id="result"></p>
      <script>
      const note=document.getElementById('note');note.value=localStorage.getItem('phase0-note')||'';note.oninput=()=>localStorage.setItem('phase0-note',note.value);
      async function me(){const r=await fetch('/api/v1/me',{credentials:'same-origin'});const j=await r.json();if(r.ok)localStorage.setItem('xm_signed_in','1');else if(r.status===401)localStorage.removeItem('xm_signed_in');document.getElementById('identity').textContent=r.ok?'已登录：'+j.data.nickname+' · '+j.data.id:'未登录（'+r.status+'）';}
      document.getElementById('login').onclick=async()=>{const r=await fetch('/api/v1/auth/login',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json','X-Requested-With':'xmarching-web'},body:JSON.stringify({method:'PASSWORD',identifier:{type:'EMAIL',email:${JSON.stringify(email)}},password:${JSON.stringify(password)}})});document.getElementById('result').textContent='login：'+r.status;await me();};
      for(const action of ['refresh','logout']) document.getElementById(action).onclick=async()=>{const r=await fetch('/api/v1/auth/'+action,{method:'POST',credentials:'same-origin',headers:{'X-Requested-With':'xmarching-web'}});document.getElementById('result').textContent=action+'：'+r.status;await me();};me();
      </script></body></html>`);
  });
  async function cleanup() {
    placeholder.close();
    await db.client.userSession.deleteMany({ where: { userId: id } });
    await db.client.user.deleteMany({ where: { id } });
    await app.close();
    await writeFile(
      '.local/phase0-learn/cleanup.json',
      JSON.stringify({ removedSyntheticUser: id, sessionsRemoved: true }),
    );
    const { unlink } = await import('node:fs/promises');
    await unlink('.local/phase0-learn/credentials.json');
  }
  process.once('SIGINT', () => void cleanup().then(() => process.exit(0)));
  process.once('SIGTERM', () => void cleanup().then(() => process.exit(0)));
  await app.listen(3100, '127.0.0.1');
  placeholder.listen(3081, '127.0.0.1');
  process.stdout.write(
    'Phase0 API :3100 and learn placeholder :3081 ready; credentials are in the local 0600 fixture file.\n',
  );
}
main().catch(() => {
  process.stderr.write('Phase0 learn probe failed. Check local test setup.\n');
  process.exitCode = 1;
});
