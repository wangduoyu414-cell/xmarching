// Run against a local build with seeded, non-sensitive data. No credentials or form submissions.
import { createRequire } from 'node:module';
import { writeFile } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';

import { loopback } from './local-origin.mjs';

const site = loopback(process.env.EXPERIENCE_SITE ?? 'http://localhost:3001');
const admin = loopback(process.env.EXPERIENCE_ADMIN ?? 'http://localhost:3002');
const registration =
  process.env.EXPERIENCE_REGISTRATION ??
  (process.env.EXPERIENCE_READ_ONLY === '1' ? 'closed' : undefined);
if (registration && !['open', 'closed', 'unpublished'].includes(registration))
  throw new Error('Expected open, closed or unpublished registration');
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || 'playwright');
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || undefined,
  headless: true,
  args: ['--disable-webgl'],
});
const results = [];
async function check(origin, path, width, network = 'local') {
  const ctx = await browser.newContext({
    viewport: { width, height: width >= 900 ? 900 : 824 },
    reducedMotion: 'reduce',
    locale: 'zh-CN',
    serviceWorkers: 'block',
  });
  const page = await ctx.newPage();
  const row = {
    path: origin === admin ? 'admin' + path : path,
    width,
    network,
    errors: [],
    requests: 0,
  };
  results.push(row);
  // Local resources only. Avoid contacting live vendors or analytics from the test.
  await ctx.route('**/*', (route) => {
    const target = new URL(route.request().url());
    if (!['127.0.0.1', 'localhost', '[::1]'].includes(target.hostname)) return route.abort();
    row.requests++;
    return route.continue();
  });
  page.on('pageerror', (error) =>
    row.errors.push('pageerror ' + error.name + ': ' + error.message.slice(0, 150)),
  );
  page.on('response', (response) => {
    if (
      response.status() >= 500 &&
      ['script', 'stylesheet', 'document'].includes(response.request().resourceType())
    )
      row.errors.push('HTTP ' + response.status() + ' ' + new URL(response.url()).pathname);
  });
  try {
    if (network === 'slow') {
      const cdp = await ctx.newCDPSession(page);
      await cdp.send('Network.enable');
      await cdp.send('Network.emulateNetworkConditions', {
        offline: false,
        latency: 180,
        downloadThroughput: 400000,
        uploadThroughput: 125000,
      });
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    }
    const start = performance.now();
    const response = await page.goto(origin + path, {
      waitUntil: 'domcontentloaded',
      timeout: 65000,
    });
    row.status = response?.status() ?? 0;
    if (!response?.ok()) row.errors.push('Navigation failed');
    await page.waitForFunction(() => document.body?.innerText.trim().length > 10, undefined, {
      timeout: 16000,
    });
    if (path.endsWith('/register') && ['closed', 'unpublished'].includes(registration)) {
      const locale = path.split('/')[1];
      const filename = locale === 'zh-cn' ? 'zh-CN' : locale === 'zh-tw' ? 'zh-TW' : locale;
      const labels = createRequire(import.meta.url)('../apps/web/messages/' + filename + '.json');
      const notice =
        registration === 'closed' ? labels.intake.registration : labels.account.termsUnavailable;
      await page
        .getByText(notice, { exact: false })
        .first()
        .waitFor({ state: 'visible', timeout: 10000 });
      const back = page.locator('main a[href*="/login?from="]').first();
      await back.waitFor({ state: 'visible' });
      const url = new URL(await back.getAttribute('href'), site);
      if (
        url.origin !== site ||
        url.pathname !== '/' + locale + '/login' ||
        url.searchParams.get('from') !== '/me'
      )
        row.errors.push('Incorrect login return path');
      if (await page.locator('input[type=password]:visible').count())
        row.errors.push('Read-only registration form visible');
    }
    if (path.endsWith('/register') && registration === 'open') {
      const form = page.locator('main form').filter({ has: page.locator('input[name=nickname]') });
      await form.locator('input[name=password]').waitFor({ state: 'visible', timeout: 10000 });
      if (!(await form.locator('button[type=submit]').isVisible()))
        row.errors.push('Registration submit button missing');
    }
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(network === 'slow' ? 900 : 350);
    row.readyMs = Math.round(performance.now() - start);
    row.resolvedPath = new URL(page.url()).pathname;
    if (
      path === '/learn' &&
      !row.resolvedPath.startsWith('/learn') &&
      !row.resolvedPath.endsWith('/login')
    )
      row.errors.push('Learning route incorrect');
    Object.assign(
      row,
      await page.evaluate(() => {
        const root = document.documentElement;
        const overflow = root.scrollWidth - root.clientWidth;
        const nav = performance.getEntriesByType('navigation')[0];
        const resources = performance.getEntriesByType('resource');
        return {
          overflow,
          domMs: Math.round(nav.domContentLoadedEventEnd),
          responseMs: Math.round(nav.responseStart),
          fcpMs: Math.round(
            performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? 0,
          ),
          transferredKiB: Math.round(
            (nav.transferSize + resources.reduce((sum, x) => sum + x.transferSize, 0)) / 1024,
          ),
          scripts: resources.filter((x) => x.initiatorType === 'script').length,
          reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
          webgl: !!document.createElement('canvas').getContext('webgl'),
        };
      }),
    );
    if (row.overflow > 1) row.errors.push('Horizontal overflow ' + row.overflow + 'px');
    if (row.webgl || !row.reducedMotion) row.errors.push('Emulation not active');
    const focus = [];
    for (let i = 0; i < 4; i++) {
      await page.keyboard.press('Tab');
      const tag = await page.evaluate(() => {
        const el = document.activeElement;
        if (!el || el === document.body || el.getClientRects().length === 0) return '';
        const box = el.getBoundingClientRect();
        return box.width > 0 &&
          box.height > 0 &&
          box.right > 0 &&
          box.left < innerWidth &&
          box.top < innerHeight &&
          box.bottom > 0
          ? el.tagName
          : '';
      });
      if (tag) focus.push(tag);
    }
    row.keyboard = focus;
    if (!focus.length) row.errors.push('No visible focus target in four Tab presses');
    if (network === 'recover') {
      await ctx.setOffline(true);
      await page.waitForFunction(() => !navigator.onLine, undefined, { timeout: 5000 });
      await ctx.setOffline(false);
      const next = await page.reload({ waitUntil: 'domcontentloaded', timeout: 35000 });
      await page.waitForFunction(
        () => navigator.onLine && document.body?.innerText.trim().length > 10,
        undefined,
        { timeout: 16000 },
      );
      if (!next?.ok()) row.errors.push('Reload after reconnect failed');
    }
  } catch (error) {
    row.errors.push(error.message.split('\n')[0].slice(0, 180));
  } finally {
    await ctx.close();
  }
  console.log(
    [
      row.path,
      width,
      network,
      row.status,
      row.readyMs,
      row.transferredKiB,
      row.errors.join(' / ') || 'OK',
    ].join(' '),
  );
}
try {
  for (const width of [320, 375, 390, 430, 1440]) await check(site, '/zh-cn', width);
  for (const locale of ['zh-tw', 'en', 'ja', 'ko', 'es', 'fr', 'de'])
    await check(site, '/' + locale, 375);
  for (const [origin, path] of [
    [site, '/zh-cn/community'],
    [site, '/zh-cn/season'],
    [site, '/zh-cn/learning'],
    [site, '/zh-cn/login'],
    [site, '/learn'],
    [admin, '/'],
  ]) {
    for (const width of [320, 1440]) await check(origin, path, width);
  }
  if (registration) {
    for (const locale of ['zh-cn', 'zh-tw', 'en', 'ja', 'ko', 'es', 'fr', 'de'])
      await check(site, '/' + locale + '/register', 375);
  }
  await check(site, '/learn', 390, 'recover');
  await check(site, '/zh-cn', 390, 'slow');
} finally {
  await browser.close();
  if (process.env.EXPERIENCE_REPORT)
    await writeFile(process.env.EXPERIENCE_REPORT, JSON.stringify(results, null, 2) + '\n');
}
const failed = results.filter((row) => row.errors.length);
console.log(results.length + ' cases, ' + failed.length + ' failed');
if (failed.length) process.exitCode = 1;
