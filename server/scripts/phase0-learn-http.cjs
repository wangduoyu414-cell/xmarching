const assert = require('node:assert/strict');
const { readFile, writeFile } = require('node:fs/promises');
const base = 'http://localhost:3080';
async function main() {
  const { id, email, password } = JSON.parse(
    await readFile('.local/phase0-learn/credentials.json', 'utf8'),
  );
  let cookies = [];
  async function request(path, options = {}) {
    const res = await fetch(base + path, {
      ...options,
      headers: {
        Origin: base,
        'X-Requested-With': 'xmarching-web',
        Cookie: cookies.join('; '),
        ...options.headers,
      },
    });
    const set = res.headers.getSetCookie();
    if (set.length) cookies = set.map((c) => c.split(';')[0]);
    return res;
  }
  const checks = [];
  for (const path of ['/learn', '/learn/course?from=phase0']) {
    const res = await request(path);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('x-phase0-upstream'), 'learn');
    assert.equal(res.headers.get('x-phase0-uri'), path);
    checks.push({
      case: path + ' preserves path/query and bypasses locale middleware',
      passed: true,
    });
  }
  const web = await request('/zh-cn');
  assert.equal(web.status, 200);
  assert.match(await web.text(), /xmarching/i);
  const oldLearning = await request('/learning');
  assert.equal(oldLearning.headers.get('x-phase0-upstream'), null);
  checks.push({ case: 'website and /learning are not captured by /learn routing', passed: true });
  assert.equal((await request('/api/admin/v1/auth/me')).status, 404);
  checks.push({ case: 'admin API is not exposed by public gateway', passed: true });
  const login = await request('/api/v1/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ method: 'PASSWORD', identifier: { type: 'EMAIL', email }, password }),
  });
  assert.equal(login.status, 200);
  const attributes = login.headers.getSetCookie().map((c) => c.slice(c.indexOf(';') + 1));
  assert.equal(attributes.length, 2);
  for (const value of attributes) {
    assert.match(value, /HttpOnly/i);
    assert.match(value, /SameSite=Lax/i);
    assert.doesNotMatch(value, /Domain=/i);
  }
  assert.match(attributes[0], /Path=\/(?:;|$)/);
  assert.match(attributes[1], /Path=\/api\/v1\/auth(?:;|$)/);
  checks.push({
    case: 'host-only HttpOnly Lax cookies; access / and refresh /api/v1/auth',
    passed: true,
  });
  const me = await request('/api/v1/me');
  assert.equal(me.status, 200);
  assert.equal((await me.json()).data.id, id);
  assert.equal(
    (
      await request('/api/v1/auth/refresh', {
        method: 'POST',
        headers: { Origin: 'http://untrusted.example.test' },
      })
    ).status,
    403,
  );
  assert.equal((await request('/api/v1/auth/refresh', { method: 'POST' })).status, 200);
  assert.equal((await (await request('/api/v1/me')).json()).data.id, id);
  checks.push({ case: 'refresh keeps identity; untrusted origin is rejected', passed: true });
  assert.equal((await request('/api/v1/auth/logout', { method: 'POST' })).status, 204);
  assert.equal((await request('/api/v1/me')).status, 401);
  checks.push({ case: 'logout invalidates the shared session', passed: true });
  const result = {
    checkedAt: new Date().toISOString(),
    source: 'local Nginx gateway, current NestJS app, isolated xmarching_test database',
    checks,
  };
  await writeFile('.local/phase0-learn/http-results.json', JSON.stringify(result, null, 2));
  console.log(JSON.stringify({ passed: checks.length, total: checks.length }));
}
main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
