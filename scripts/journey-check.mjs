// 用含冬季赛事和行进课的本地演示数据走真实链接。默认访客，可选本机测试会员。
// 不提交报名、不发短信，不打印登录信息、Cookie 或任何接口正文。
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { loopback } from './local-origin.mjs';

const site = loopback(process.env.EXPERIENCE_SITE ?? 'http://localhost:3001');
const admin = loopback(process.env.EXPERIENCE_ADMIN ?? 'http://localhost:3002');
const sample = process.env.EXPERIENCE_SAMPLE_COURSE;
if (sample) assert.match(sample, /^[\w-]{1,128}$/, 'Use the slug of a local public preview course');
const drill = process.env.EXPERIENCE_DRILL_LESSON;
if (drill) assert.match(drill, /^[\w-]{1,26}$/, 'Use a local public four-seat drill lesson ID');
const media = process.env.EXPERIENCE_MEDIA && loopback(process.env.EXPERIENCE_MEDIA);
const user = process.env.EXPERIENCE_LOGIN;
const password = process.env.EXPERIENCE_PASSWORD;
assert.equal(!!user, !!password, 'Supply both local test credentials or neither');
const teacher = process.env.EXPERIENCE_TEACHING === '1';
if (teacher) assert.ok(user, 'The teaching journey requires the local showcase teacher account');
const localViews = process.env.EXPERIENCE_LOCAL_VIEWS === '1';
if (localViews) assert.ok(user, 'Local view checks require a showcase member account');
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || 'playwright');
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || undefined,
  headless: true,
});
const results = [];
const relative = (url) => url.pathname + url.search + url.hash;
const accepted = (url) => [site, admin].includes(url.origin);

let nextSession = 0;
async function journey(name, width, run, { signIn = false, playback = false } = {}) {
  // 各访客共享本机 IP 的每分钟 300 次额度，单次旅程内保持连续点击。
  if (nextSession > Date.now()) await delay(nextSession - Date.now());
  nextSession = Date.now() + 4000;
  const context = await browser.newContext({
    viewport: { width, height: width < 600 ? 844 : 900 },
    locale: 'zh-CN',
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
  });
  const page = await context.newPage();
  const errors = [];
  const record = { name, width, ok: false, errors };
  results.push(record);
  const check = async (element) => {
    if (element) await element.first().waitFor({ state: 'visible' });
    await page.evaluate(() => document.fonts.ready);
    assert.ok(accepted(new URL(page.url())), 'unexpected origin');
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
      'horizontal overflow',
    );
  };
  const visit = async (path, origin = site) => {
    const response = await page.goto(origin + path, { waitUntil: 'networkidle' });
    assert.ok(response?.ok(), 'initial route unavailable');
    await check();
  };
  page.setDefaultTimeout(16000);
  page.setDefaultNavigationTimeout(35000);
  await context.route('**/*', (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (
      playback &&
      media &&
      url.origin === media &&
      req.resourceType() === 'media' &&
      ['HEAD', 'GET'].includes(req.method())
    )
      return route.continue();
    if (!accepted(url)) return route.abort();
    const session =
      signIn &&
      url.origin === site &&
      req.method() === 'POST' &&
      /^\/api\/v1\/auth\/(login|refresh|logout)$/.test(url.pathname);
    const preview =
      playback &&
      req.method() === 'POST' &&
      url.origin === site &&
      /^\/api\/v1\/lessons\/[\w-]+\/play$/.test(url.pathname);
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method()) && !session && !preview)
      return route.abort();
    return route.continue();
  });
  page.on('pageerror', (error) =>
    errors.push('pageerror ' + error.name + ' ' + error.message.slice(0, 72)),
  );
  page.on('response', (res) => {
    if (
      (res.status() === 429 || res.status() >= 500) &&
      ['document', 'script', 'stylesheet', 'fetch', 'xhr'].includes(res.request().resourceType())
    ) {
      const { pathname } = new URL(res.url());
      const asset = /^\/(?:learn\/)?_next\/static\//.test(pathname) ? ' ' + pathname : '';
      errors.push('HTTP ' + res.status() + ' ' + res.request().resourceType() + asset);
    }
  });
  try {
    await run({ page, visit, check, width });
    await check();
    record.ok = errors.length === 0;
  } catch (error) {
    errors.push(error.message.split('\n')[0].slice(0, 135), new URL(page.url()).pathname);
  } finally {
    await context.close();
    console.log(record.ok ? 'PASS' : 'FAIL', width, name, ...errors);
  }
}

async function headerLogin(page) {
  const menu = page.locator('header .header-menu');
  if (await menu.isVisible()) {
    await menu.click();
    return page.locator('[role="dialog"] a[href*="/login"]').first();
  }
  return page.locator('header a[href*="/login"]:visible').first();
}

async function requireFrom(link, expected) {
  await link.waitFor({ state: 'visible' });
  const href = new URL(await link.getAttribute('href'), site);
  assert.equal(href.origin, site);
  assert.equal(href.pathname, '/zh-cn/login');
  assert.equal(href.searchParams.get('from'), expected);
}

async function hero({ page, visit, check }) {
  await visit('/zh-cn');
  const figure = page.locator('main figure').first();
  if (page.viewportSize().width === 1440) {
    const initial = page.viewportSize();
    for (const [width, height] of [
      [1366, 768],
      [1920, 1080],
    ]) {
      await page.setViewportSize({ width, height });
      const nav = page.locator('header .header-nav');
      await check(nav);
      assert.equal(await nav.locator('a:visible').count(), 7);
      assert.equal(await page.locator('header .header-menu').isVisible(), false);
    }
    await page.setViewportSize(initial);
  } else if (page.viewportSize().width === 390) {
    const initial = page.viewportSize();
    for (const [width, height] of [
      [320, 844],
      [360, 740],
      [375, 667],
      [390, 740],
      [412, 915],
    ]) {
      await page.setViewportSize({ width, height });
      await check(figure);
      // 没有横向溢出也可能被悬浮按钮挡住，命中点要落在操作本身。
      const blocked = await figure.locator('button').evaluateAll((buttons) =>
        buttons.flatMap((button) => {
          const { x, y, width, height } = button.getBoundingClientRect();
          const cy = y + height / 2;
          if (cy < 74 || cy >= innerHeight) return [];
          return button.contains(document.elementFromPoint(x + width / 2, cy))
            ? []
            : [button.innerText];
        }),
      );
      assert.deepEqual(blocked, [], 'obscured controls at ' + width + 'x' + height);
    }
    await page.setViewportSize(initial);
  }
  const button = (name) => figure.getByRole('button', { name, exact: true });
  const active = (name) =>
    figure.getByRole('button', { name, exact: true, pressed: true }).waitFor({ state: 'visible' });
  await button('铜管').focus();
  await page.keyboard.press('Enter');
  await active('铜管');
  const view = () =>
    figure
      .locator('img')
      .first()
      .evaluate((img) => img.parentElement.style.transform);
  const original = await view();
  await button('一笔圆').click();
  await active('铜管');
  await active('一笔圆');
  assert.notEqual(await view(), original);
  assert.ok(!(await figure.innerText()).includes('X 队形 · 日场实景'), 'stale caption');
  await button('全队').click();
  await active('全队');
  await active('一笔圆');
  await button('三排横队').click();
  await button('标出队员').click();
  await active('铜管');
  assert.equal(await view(), original);
  await check();
  await page.locator('main a[href="/zh-cn/season"]').first().click();
  await page.waitForURL((url) => url.pathname === '/zh-cn/season');
  const event = page.locator('main a[href^="/zh-cn/events/"]').first();
  await check(event);
  const target = await event.getAttribute('href');
  await event.click();
  await page.waitForURL((url) => url.pathname === target);
  await check(page.locator('#event-entry'));
  const calendar = page.getByRole('button', { name: '加入日历' });
  if (await calendar.isVisible()) {
    await calendar.click();
    const menu = page.getByRole('menu');
    await check(menu);
    const bounds = await menu.boundingBox();
    assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= page.viewportSize().width);
    await page.keyboard.press('Escape');
    await menu.waitFor({ state: 'hidden' });
    await page.waitForFunction(() => document.activeElement?.textContent?.includes('加入日历'));
  }
  await requireFrom(await headerLogin(page), target.slice('/zh-cn'.length));
}

async function activities({ page, visit, check }, authenticate = false) {
  await visit('/zh-cn/learning');
  const panel = page.locator('#activities');
  await page.locator('main a[href="#activities"]').click();
  const training = panel.locator('nav a[href*="category=TRAINING"]');
  await training.click();
  await page.waitForURL(
    (url) => url.searchParams.get('category') === 'TRAINING' && url.hash === '#activities',
  );
  await check(panel.locator('nav a[aria-current="page"][href*="TRAINING"]'));
  assert.ok((await training.boundingBox()).height >= 44, 'small activity filter');
  const from = '/learning?category=TRAINING#activities';
  const login = await headerLogin(page);
  await requireFrom(login, from);
  await login.click();
  await check(page.locator('input[autocomplete="username"]'));
  for (const path of ['register', 'forgot-password']) {
    const link = page.locator('main a[href*="/' + path + '"]').first();
    assert.equal(new URL(await link.getAttribute('href'), site).searchParams.get('from'), from);
  }
  if (authenticate) {
    assert.equal(new URL(page.url()).origin, site);
    await page.locator('input[autocomplete="username"]').fill(user);
    await page.locator('main input[type="password"]').fill(password);
    await page.locator('main button[type="submit"]').click();
    await page.waitForURL((url) => relative(url) === '/zh-cn' + from);
    await check(panel.locator('nav a[aria-current="page"][href*="TRAINING"]'));
    // 路由先提交选中项，再恢复滚动。等待实际命中位置，不能主动滚动来掩盖错位。
    await page.waitForFunction(() => {
      const header = document.querySelector('header.site-header')?.getBoundingClientRect();
      const heading = document.querySelector('#activities h2')?.getBoundingClientRect();
      return header && heading && heading.top >= header.bottom && heading.bottom < innerHeight;
    });
    for (const [path, title] of [
      ['/en/me', 'My progress'],
      ['/zh-cn/me', '我的进度'],
      ['/learn/me', '我的进度'],
    ]) {
      await visit(path);
      const tasks = page.locator('#tasks');
      await check(tasks.getByRole('heading', { name: title, exact: true }));
      await tasks.locator('[aria-busy="true"]').first().waitFor({ state: 'hidden' });
      assert.equal(new URL(page.url()).pathname, path);
      assert.ok((await tasks.locator('li > h3').count()) > 0, 'no progress sections');
      for (const link of await tasks.locator('a').all()) {
        const target = new URL(await link.getAttribute('href'), page.url());
        assert.equal(target.origin, site);
        assert.equal(target.searchParams.get('from'), path === '/learn/me' ? 'learn-me' : 'web-me');
      }
    }
    await check(page.getByRole('button', { name: '退出登录', exact: true }));
    assert.equal(
      await page.locator('main a[href*="/login?from="]:visible').count(),
      0,
      'session missing in Academy',
    );
    return;
  }
  await page.goBack({ waitUntil: 'networkidle' });
  await check(panel.locator('nav a[aria-current="page"][href*="TRAINING"]'));
  await panel.locator('nav a').first().click();
  await page.waitForURL((url) => !url.searchParams.has('category') && url.hash === '#activities');
  await check(panel.locator('nav a[aria-current="page"]').first());
}

async function academy({ page, visit, check }) {
  await visit('/zh-cn');
  const enter = page.locator('header a[href="/learn"]:visible').first();
  await check(enter);
  await enter.click();
  await page.waitForURL((url) => url.pathname === '/learn');
  const courseIndex = page.locator('main a[href="/learn/courses"]:visible').first();
  await check(courseIndex);
  await courseIndex.click();
  await page.waitForURL((url) => url.pathname === '/learn/courses');
  const track = page.getByRole('button', { name: '行进', exact: true });
  await track.click();
  await page.waitForURL((url) => url.searchParams.get('track') === 'MARCHING');
  const tile = page.locator('main a[href^="/learn/courses/"]').first();
  await check(tile);
  const course = await tile.getAttribute('href');
  await tile.click();
  await page.waitForURL((url) => url.pathname === course);
  const lesson = page.locator('main a[href^="/learn/lessons/"]').first();
  await check(lesson);
  const target = new URL(await lesson.getAttribute('href'), site);
  assert.equal(
    target.searchParams.get('course'),
    course.split('/').pop(),
    'lesson must belong to selected course',
  );
  await page.getByRole('button', { name: '返回', exact: true }).first().click();
  await page.waitForURL(
    (url) => url.pathname === '/learn/courses' && url.searchParams.get('track') === 'MARCHING',
  );
  await page.reload({ waitUntil: 'networkidle' });
  assert.equal(await tile.getAttribute('href'), course);
}

async function archiveAndRegistration({ page, visit, check }) {
  const person = '/people/indoor-brass-instructor';
  await visit('/zh-cn/community/cards/brass-eight-count-spacing');
  await page
    .locator('main a[href="/zh-cn' + person + '"]')
    .first()
    .click();
  const poster = page.getByRole('button', { name: '生成分享海报' });
  await check(poster);
  await poster.click();
  await page.waitForURL(
    (url) =>
      url.origin === site &&
      url.pathname === '/zh-cn/login' &&
      url.searchParams.get('from') === person,
  );
  await check(page.locator('input[autocomplete="username"]'));
  for (const path of ['register', 'forgot-password']) {
    const link = page.locator('main a[href*="/' + path + '"]').first();
    assert.equal(new URL(await link.getAttribute('href'), site).searchParams.get('from'), person);
  }
  await page.locator('input[autocomplete="username"]').fill(user);
  await page.locator('main input[type="password"]').fill(password);
  await page.locator('main button[type="submit"]').click();
  await page.waitForURL((url) => url.origin === site && relative(url) === '/zh-cn' + person);
  await check(poster);

  await visit('/zh-cn/events/jinbao-winter-indoor-championship-2026/register');
  const next = page.getByRole('button', { name: '下一步', exact: true });
  const form = page.locator('main form');
  const count = form.getByRole('spinbutton');
  await check(count);
  await next.click();
  await check(form.getByText('请填写 1–500 之间的整数'));
  await check(form.getByRole('alert').nth(1));
  await form.getByRole('radio').first().check();
  await count.fill('501');
  await check(form.getByText('请填写 1–500 之间的整数'));
  await count.fill('18');
  await form.getByRole('alert').first().waitFor({ state: 'hidden' });
  await next.click();
  await check(form.getByText('上传队伍照片'));
  const team = form.locator('input[name="teamName"]');
  await team.fill('铜管队本机演练');
  await check(form.getByText('修改尚未提交，离开此页可能丢失。'));
  await check(form.locator('[aria-current=step]').getByText('队伍与领队'));
  await page.setViewportSize({ width: 844, height: 390 });
  const completed = form.getByRole('button', { name: '组别与人数', exact: true });
  await check(completed);
  await completed.press('Enter');
  await check(count);
  assert.equal(await count.inputValue(), '18');
  assert.ok(await form.getByRole('radio').first().isChecked());
  await next.click();
  await check(team);
  assert.equal(await team.inputValue(), '铜管队本机演练');
}

async function teaching({ page, visit, check }, signIn = false) {
  const live = '0161E0CKC6TNR6SWNTTF5BDDXY';
  const from = '/learn/teach?team=01MM6RXCADN34PY298RZV25VYV&tab=live&live=' + live;
  await visit(from + '&token=do-not-forward');
  const link = page.locator('main a[href*="/login?from="]').first();
  await requireFrom(link, from);
  for (const entry of await page.locator('a[href*="/login?from="]:visible').all())
    await requireFrom(entry, from);
  await link.click();
  await check(page.locator('input[autocomplete="username"]'));
  const signup = page.locator('main a[href*="/register"]').first();
  assert.equal(new URL(await signup.getAttribute('href'), site).searchParams.get('from'), from);
  if (signIn) {
    assert.equal(new URL(page.url()).origin, site);
    await page.locator('input[autocomplete="username"]').fill(user);
    await page.locator('main input[type="password"]').fill(password);
    await page.locator('main button[type="submit"]').click();
    await page.waitForURL((url) => url.origin === site && relative(url) === from);
    const selected = page.locator('#live-row-' + live + '[aria-current="true"]');
    for (const refresh of [false, true]) {
      if (refresh) await page.reload({ waitUntil: 'domcontentloaded' });
      await check(page.locator('#teach-tab-live[aria-selected="true"]'));
      await check(selected);
      assert.match(await selected.innerText(), /八拍换位与呼吸/);
    }
    await page.locator('#teach-tab-daily').click();
    await page.locator('#teach-tab-live').click();
    await check(page.locator('#live-row-' + live));
    assert.equal(new URL(page.url()).searchParams.has('live'), false);
    assert.equal(await selected.count(), 0);
    return;
  }
  await signup.click();
  await page.waitForURL(
    (url) => url.pathname === '/zh-cn/register' && url.searchParams.get('from') === from,
  );
  await check(page.locator('main h1'));
}

async function community({ page, visit, check }) {
  await visit('/zh-cn/community');
  await page.locator('main a[href*="tab=latest"]').first().click();
  await page.waitForURL((url) => url.searchParams.get('tab') === 'latest');
  await check(page.locator('main a[href*="tab=latest"][aria-current="page"]'));
  const menu = page.locator('main .forum-tabs details summary');
  if (await menu.isVisible()) await menu.click();
  await page.locator('main a[href*="tab=latest"][href*="type=QUESTION"]:visible').click();
  await page.waitForURL((url) => url.searchParams.get('type') === 'QUESTION');
  if (await menu.isVisible()) await menu.click();
  await check(page.locator('main a[href*="type=QUESTION"][aria-current="page"]:visible'));
  await requireFrom(await headerLogin(page), '/community?tab=latest&type=QUESTION');
  await page.keyboard.press('Escape');
  const ask = page.locator('main a[href="/learn/community/ask"]');
  await ask.first().click();
  await page.waitForURL((url) => url.pathname === '/learn/community/ask');
  const link = page.locator('main a[href*="/login?from="]').first();
  await check(link);
  await requireFrom(link, '/learn/community/ask');
}

async function filterHistory({ page, visit, check }, locale) {
  await visit('/' + locale + '/learning');
  const nav = page.locator('#activities nav');
  const selected = (value) => nav.locator('a[href*="category=' + value + '"][aria-current="page"]');
  for (const value of ['TRAINING', 'STUDY_TOUR']) {
    await nav.locator('a[href*="category=' + value + '"]').click();
    await check(selected(value));
    assert.equal(new URL(page.url()).searchParams.get('category'), value);
  }
  await page.goBack({ waitUntil: 'networkidle' });
  await check(selected('TRAINING'));
  assert.equal(new URL(page.url()).searchParams.get('category'), 'TRAINING');
  const link = await headerLogin(page);
  const href = new URL(await link.getAttribute('href'), site);
  assert.equal(href.pathname, '/' + locale + '/login');
  assert.equal(href.searchParams.get('from'), '/learning?category=TRAINING#activities');
}

async function previewLesson({ page, visit, check }) {
  await visit('/learn/courses/' + sample);
  await page.locator('main a[href^="/learn/lessons/"]').first().click();
  await page.waitForURL((url) => url.pathname.startsWith('/learn/lessons/'));
  const video = page.locator('video').first();
  const startPractice = page.getByRole('button', { name: '开始本节练习' });
  await check(startPractice);
  assert.equal(await video.getAttribute('src'), null);
  const mirror = page.getByRole('button', { name: '镜像', exact: true });
  await mirror.click();
  await check(startPractice);
  assert.equal(await video.getAttribute('src'), null);
  await mirror.click();
  await video.evaluate((el) => {
    el.muted = true;
  });
  await startPractice.click();
  await startPractice.waitFor({ state: 'hidden' });
  await check(video);
  await page.waitForFunction(() => {
    const el = document.querySelector('video');
    return el?.videoWidth > 0 && el.readyState >= 2 && !el.paused && el.currentTime > 0.5;
  });
  const start = await video.evaluate((el) => el.currentTime);
  await page.waitForFunction((t) => document.querySelector('video')?.currentTime > t + 0.5, start);
  await page.getByRole('button', { name: '暂停', exact: true }).click();
  assert.ok(await video.evaluate((el) => el.paused));
  const slider = page.getByRole('slider', { name: '视频时间' });
  const before = await slider.boundingBox();
  await mirror.click();
  assert.equal(await mirror.getAttribute('aria-pressed'), 'true');
  // 减少动态效果时 CSS 仍有极短的过渡，按实际渲染帧检查画面和控件。
  await page.waitForFunction(() => {
    const el = document.querySelector('video');
    if (!el || el.controls) return false;
    const { scale, transform } = getComputedStyle(el);
    return (
      parseFloat(scale) < 0 || (transform !== 'none' && new DOMMatrixReadOnly(transform).a < 0)
    );
  });
  assert.ok(
    await slider.evaluate((el) => {
      for (let parent = el; parent; parent = parent.parentElement) {
        const { scale, transform } = getComputedStyle(parent);
        if (
          parseFloat(scale) < 0 ||
          (transform !== 'none' && new DOMMatrixReadOnly(transform).a < 0)
        )
          return false;
      }
      return true;
    }),
    'video controls should not be mirrored',
  );
  assert.deepEqual(await slider.boundingBox(), before);
  await mirror.click();
  assert.equal(await mirror.getAttribute('aria-pressed'), 'false');
}

/** 本机四人课。即使设备不支持三维舞台，选席、走位和逐拍操作也要可用。 */
async function drillLesson({ page, visit, check }) {
  await visit('/learn/lessons/' + drill);
  const button = (name) => page.getByRole('button', { name, exact: true });
  const time = page.getByRole('slider', { name: '时间轴（拍）' });
  const motion = page.getByRole('region', { name: '席位走位' });
  const sheet = page.locator('summary').filter({ hasText: '按课时席位查看走位表' });
  await check(time);
  assert.equal(await motion.count(), 0);
  await button('P2 · 打击乐').click();
  await time.press('PageUp');
  await time.press('PageUp');
  await check(motion.getByText('本拍 17', { exact: true }));
  await check(motion.getByText('下一拍 18', { exact: true }));
  const before = await time.inputValue();
  if (await button('俯视').isVisible()) {
    for (const name of ['俯视', '我的位置', '看台']) {
      await button(name).click();
      assert.equal(await button(name).getAttribute('aria-pressed'), 'true');
      assert.equal(await time.inputValue(), before);
    }
  }
  await button('下一拍').click();
  await check(motion.getByText('本拍 18', { exact: true }));
  await button('上一拍').click();
  assert.equal(await time.inputValue(), before);
  assert.match(await sheet.innerText(), /P2/);
  await sheet.click();
  const picker = page.getByRole('combobox', { name: '课时席位编号' });
  await picker.selectOption({ label: 'P3 · 铜管' });
  assert.equal(await button('P3 · 铜管').getAttribute('aria-pressed'), 'true');
  await time.press('End');
  await check(motion.getByText('已到最后一拍', { exact: true }));
  await button('清除选择').click();
  await motion.waitFor({ state: 'detached' });
  assert.equal(await picker.inputValue(), '');
}

async function adminLinks({ page, visit, check }) {
  await visit('/login', admin);
  for (const target of ['/zh-cn', '/learn']) {
    const link = page.locator('a[href$="' + target + '"]').first();
    const href = new URL(await link.getAttribute('href'), admin);
    assert.equal(href.href, site + target);
    await link.click();
    await page.waitForURL(href.href);
    await check(page.locator('main'));
    await page.goBack({ waitUntil: 'networkidle' });
    await check(page.locator('input[type="password"]'));
  }
}

try {
  // 先走登录回跳，覆盖活动列表尚未缓存、页面骨架先到的情况。
  if (user)
    await journey(
      '测试会员登录 → 原活动分类 → 中英文个人进度 → 同源学堂进度',
      390,
      (args) => activities(args, true),
      {
        signIn: true,
      },
    );
  for (const width of [390, 1440]) {
    await journey('看台镜头与队形 → 赛季 → 赛事详情', width, hero);
    await journey('培训筛选 → 登录入口 → 返回原分类', width, activities);
    await journey('官网 → 课程目录 → 课程 → 返回与刷新', width, academy);
    await journey('指定乐团直播 → 登录 → 注册', width, teaching);
    if (localViews)
      await journey('知识卡 → 档案登录返回 → 报名纠错', width, archiveAndRegistration, {
        signIn: true,
      });
    if (teacher)
      await journey('教师登录 → 指定场次 → 刷新与切换', width, (args) => teaching(args, true), {
        signIn: true,
      });
    await journey('社区筛选 → 提问 → 学堂登录', width, community);
    if (drill)
      await journey('四人练习 → 选席与逐拍 → 走位表', width, drillLesson, { playback: true });
    if (process.env.EXPERIENCE_SKIP_ADMIN !== '1')
      await journey('后台 → 官网和学堂 → 返回后台', width, adminLinks);
  }
  for (const locale of ['zh-cn', 'zh-tw', 'en', 'ja', 'ko', 'de', 'es', 'fr']) {
    await journey(locale + ' 培训与研学连续切换 → 返回 → 登录目标', 390, (args) =>
      filterHistory(args, locale),
    );
  }
  if (sample)
    await journey('公开样片 → 课时 → 实际解码播放', 390, previewLesson, { playback: true });
} finally {
  await browser.close();
}

if (process.env.JOURNEY_REPORT) {
  await writeFile(process.env.JOURNEY_REPORT, JSON.stringify(results, null, 2) + '\n');
}
if (results.some((row) => !row.ok)) process.exitCode = 1;
