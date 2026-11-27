import { solveCaptcha } from '@xmarching/api-types/captcha';
import { call, client } from './api';
export { CaptchaUnavailableError } from '@xmarching/api-types/captcha';
export async function getCaptchaTicket() {
  const site = await call(() => client.GET('/api/v1/site'));
  return solveCaptcha('ADMIN_LOGIN', site.captcha);
}
