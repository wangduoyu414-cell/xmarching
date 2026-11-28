// Local WP0.2 probe. Reuses the locked Sharp already installed by apps/web.
const started = performance.now();
const { createRequire } = require('node:module');
const { resolve, join } = require('node:path');
const { mkdir, readFile, writeFile } = require('node:fs/promises');
const { spawnSync } = require('node:child_process');
const { cpus, platform, arch } = require('node:os');
const root = resolve(__dirname, '../..');
const fromWeb = createRequire(join(root, 'apps/web/package.json'));
const fromNext = createRequire(fromWeb.resolve('next/package.json'));
const sharp = fromNext('sharp');
const output = join(root, 'server/.local/phase0-poster');

async function render(index) {
  const start = performance.now();
  const art = await sharp(
    await readFile(join(root, 'server/prisma/seed/assets/daytime-x-field.webp')),
  )
    .resize(960, 640, { fit: 'cover' })
    .png()
    .toBuffer();
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1440">
    <rect width="1080" height="1440" fill="#f5f2e9"/>
    <rect x="60" y="60" width="120" height="12" fill="#d54637"/>
    <g font-family="Hiragino Sans GB, Noto Sans CJK SC, sans-serif" fill="#17384c">
      <text x="60" y="145" font-size="30">XMARCHING · LOCAL RENDER PROBE</text>
      <text x="60" y="245" font-size="68">行进，让我们相遇</text>
      <text x="60" y="310" font-size="32">2026 赛季 · 演示乐团 ${index}</text>
      <text x="60" y="1110" font-size="40">每一步，走向共同的节拍。</text>
      <text x="60" y="1180" font-size="26">仅供本机性能测试，不代表真实参赛记录</text>
      <path d="M60 1240H1020" stroke="#17384c" stroke-width="2"/>
      <text x="60" y="1320" font-size="28">1080 × 1440 · 中文文字 · 日场插画 · PNG</text>
    </g>
  </svg>`;
  const file = join(output, 'sample.png');
  await sharp(Buffer.from(svg))
    .composite([{ input: art, left: 60, top: 370 }])
    .png({ compressionLevel: 6 })
    .toFile(file);
  const metadata = await sharp(file).metadata();
  if (metadata.width !== 1080 || metadata.height !== 1440)
    throw new Error('Unexpected output dimensions');
  const scene = await sharp(file).extract({ left: 60, top: 370, width: 960, height: 640 }).stats();
  if (scene.channels.slice(0, 3).every((c) => c.stdev < 10))
    throw new Error('Poster illustration missing');
  return {
    milliseconds: Number((performance.now() - start).toFixed(2)),
    bytes: (await readFile(file)).length,
  };
}
async function main() {
  await mkdir(output, { recursive: true });
  if (process.argv.includes('--render-one')) {
    const sample = await render(0);
    process.stdout.write(JSON.stringify({ ...sample, processMs: performance.now() - started }));
    return;
  }
  const cold = [];
  for (let i = 0; i < 3; i++) {
    const start = performance.now();
    const child = spawnSync(process.execPath, [__filename, '--render-one'], { encoding: 'utf8' });
    if (child.status !== 0) throw new Error(child.stderr || 'Cold render failed');
    cold.push({
      ...JSON.parse(child.stdout),
      wallMs: Number((performance.now() - start).toFixed(2)),
    });
  }
  const warm = [];
  for (let i = 0; i < 20; i++) warm.push(await render(i + 1));
  const ordered = warm.map((r) => r.milliseconds).sort((a, b) => a - b);
  const result = {
    measuredAt: new Date().toISOString(),
    environment: {
      node: process.version,
      sharp: sharp.versions.sharp,
      vips: sharp.versions.vips,
      os: platform(),
      arch: arch(),
      cpu: cpus()[0].model,
    },
    dimensions: [1080, 1440],
    cold,
    warm,
    summary: {
      coldMaxMs: Math.max(...cold.map((r) => r.wallMs)),
      warmP50Ms: ordered[9],
      warmP95Ms: ordered[18],
      warmMaxMs: ordered[19],
    },
    passed: cold.every((r) => r.wallMs < 1000) && warm.every((r) => r.milliseconds < 1000),
    scope:
      'Local CPU rendering including image reads, SVG layout, PNG encoding and file write; cold wall time also includes Node/module startup. No remote downloads, queue, upload, QR generation or production load.',
  };
  await writeFile(join(output, 'results.json'), JSON.stringify(result, null, 2) + '\n');
  process.stdout.write(JSON.stringify(result, null, 2) + '\n');
  if (!result.passed) process.exitCode = 1;
}
main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
