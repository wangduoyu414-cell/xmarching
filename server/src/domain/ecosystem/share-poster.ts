import sharp from 'sharp';
import QRCode from 'qrcode';
import { posterQueue } from './poster-queue';

export function posterText(text: string) {
  return text.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]!,
  );
}

/** Only server-resolved public text and an internal URL enter the renderer. */
export async function renderSharePoster(title: string, subtitle: string, url: string) {
  return posterQueue.run(() => render(title, subtitle, url));
}

async function render(title: string, subtitle: string, url: string) {
  const lines = Array.from(title)
    .slice(0, 54)
    .join('')
    .match(/.{1,18}/gu) ?? ['XMARCHING'];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1440">
    <rect width="1080" height="1440" fill="#f5f2e9"/>
    <path d="M70 80H210" stroke="#d54637" stroke-width="12"/>
    <g font-family="Noto Sans CJK SC, Hiragino Sans GB, sans-serif" fill="#17384c">
      <text x="70" y="165" font-size="34">XMARCHING</text>
      ${lines.map((line, i) => `<text x="70" y="${340 + i * 85}" font-size="50">${posterText(line)}</text>`).join('')}
      <text x="70" y="650" font-size="30">${posterText(Array.from(subtitle).slice(0, 28).join(''))}</text>
      <path d="M70 740H1010" stroke="#17384c" stroke-width="2"/>
      <text x="70" y="1270" font-size="30">扫码查看来源与当前状态</text>
      <text x="70" y="1340" font-size="23">档案内容以平台核验页为准</text>
    </g>
  </svg>`;
  const qr = await QRCode.toBuffer(url, { width: 400, margin: 4, errorCorrectionLevel: 'M' });
  return sharp(Buffer.from(svg))
    .composite([{ input: qr, left: 340, top: 800 }])
    .png()
    .toBuffer();
}
