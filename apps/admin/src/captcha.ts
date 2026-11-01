/**
 * 人机验证票据。开发环境用后端 MOCK 认可的固定票据 dev-pass（协作文档 §7.1）；
 * 生产环境的验证码服务商确定后，在这里接入真实组件。
 */
export class CaptchaUnavailableError extends Error {}

const provider = import.meta.env.VITE_CAPTCHA_PROVIDER ?? (import.meta.env.DEV ? 'mock' : '');

export async function getCaptchaTicket(): Promise<string> {
  if (provider === 'mock') return 'dev-pass';
  throw new CaptchaUnavailableError(`Captcha provider "${provider}" is not configured`);
}
