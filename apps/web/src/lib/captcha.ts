import { solveCaptcha, type CaptchaAction } from '@xmarching/api-types/captcha';
import { api, call } from './client';
export { CaptchaUnavailableError } from '@xmarching/api-types/captcha';
export async function getCaptchaTicket(action: CaptchaAction) {
  const site = await call(() => api.GET('/api/v1/site'));
  return solveCaptcha(action, site.captcha);
}
