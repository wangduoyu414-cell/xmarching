import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8').replaceAll('\r', '');

for (const [site, file] of [
  ['Beijing', './beijing-acceptance/nginx.conf'],
  ['Hong Kong', '../.agents/skills/xmarching-ops/assets/hk-preview/nginx.conf'],
]) {
  test(site + ' only allows large multipart requests on the private learner upload path', () => {
    const config = read(file);
    const start = config.indexOf('location ~ ^/xmarching-private/?$ {');
    assert.ok(start > 0 && start < config.indexOf('location = /learn '));
    const upload = config.slice(start, config.indexOf('\n    }', start));
    assert.ok(upload.includes('limit_except POST OPTIONS { deny all; }'));
    assert.ok(upload.includes('client_max_body_size 1025m;'));
    assert.ok(upload.includes('proxy_request_buffering off;'));
    assert.equal(config.match(/client_max_body_size 1025m;/g)?.length, 1);
  });
}

for (const name of ['admin', 'production']) {
  test(name + ' admin proxy permits only exact public lookup GETs beside admin routes', () => {
    const config = read('./nginx/' + name + '.conf');
    const admin = config.slice(config.lastIndexOf('location ^~ /api/admin/'));
    assert.match(admin, /location \^~ \/api\/ \{ return 404; \}/);
    assert.deepEqual(
      [...admin.matchAll(/location = \/api\/v1\/(\S+)/g)].map((m) => m[1]),
      ['site', 'countries'],
    );
    for (const key of ['site', 'countries']) {
      const block = admin.split('location = /api/v1/' + key + ' {')[1].split('proxy_pass')[0];
      assert.match(block, /if \(\$request_method != GET\) \{ return 405; \}/);
      assert.ok(admin.includes('proxy_pass http://server:3000/api/v1/' + key + ';'));
    }
  });
}

test('production public gateway keeps /learning on the website and cache invalidation internal', () => {
  const site = read('./nginx/production.conf')
    .split('server_name www.example.com;')[1]
    .split('\n}')[0];
  assert.match(site, /location = \/learn \{ proxy_pass http:\/\/learn:3081; \}/);
  assert.match(site, /location \^~ \/learn\/ \{ proxy_pass http:\/\/learn:3081; \}/);
  assert.doesNotMatch(site, /location (?:\^~ )?\/learn \{/);
  assert.match(site, /location = \/api\/revalidate \{ return 404; \}/);
  assert.match(site, /location \^~ \/api\/admin \{ return 404; \}/);
  assert.match(site, /location \/ \{ proxy_pass http:\/\/web:3001; \}/);
});

test('build-time Next rewrites and both runtime stacks use the internal learn service', () => {
  assert.match(read('./frontend.Dockerfile'), /ARG LEARN_ORIGIN=http:\/\/learn:3081/);
  for (const type of ['production', 'frontends']) {
    const stack = read('./docker-compose.' + type + '.yml');
    const learn = stack.split('\n  learn:\n')[1].split('\n  admin:')[0];
    assert.match(learn, /LEARN_IMAGE:\?/);
    assert.match(learn, /API_ORIGIN: http:\/\/server:3000/);
    assert.match(learn, /127\.0\.0\.1:3081\/learn/);
    assert.doesNotMatch(learn, /ports:|REVALIDATE_SECRET/);
    assert.match(stack, /LEARN_ORIGIN: http:\/\/learn:3081/);
    assert.match(stack, /REVALIDATE_URL: http:\/\/web:3001\/api\/revalidate/);
    if (type === 'production') {
      assert.equal(stack.match(/REVALIDATE_SECRET: \$\{REVALIDATE_SECRET:\?/g)?.length, 2);
      assert.match(stack, /learn: \{ condition: service_healthy \}/);
    }
  }
});

test('the learn runtime contains the public assets used by the brand and recording worklet', () => {
  const file = read('./frontend.Dockerfile');
  assert.ok(
    file.includes(
      'COPY --from=learn-build --chown=node:node /app/apps/learn/public ./apps/learn/public',
    ),
  );
  assert.ok(
    read('../apps/learn/public/worklets/capture-processor.js').includes('registerProcessor'),
  );
});
