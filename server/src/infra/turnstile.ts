import { isIP } from 'node:net';
import type { CaptchaProvider } from './providers';
import type { Env } from '../config/env';

export const isTurnstileTestKey = (key: string) => /^[123]x0{20,}(?:AA|AB|BB|FF)$/.test(key);
export class Turnstile implements CaptchaProvider {
  constructor(private readonly env: Env) {}
  async verify({ ticket, ip, scene }: Parameters<CaptchaProvider['verify']>[0]) {
    if (!ticket || ticket.length > 2048) return false;
    const secret = this.env.get('CAPTCHA_SECRET');
    // Test keys are rejected at startup in production; never relax real-key validation.
    const test = !this.env.isProduction && isTurnstileTestKey(secret);
    const hostname = new URL(this.env.get(scene === 'ADMIN_LOGIN' ? 'ADMIN_ORIGIN' : 'WEB_ORIGIN'))
      .hostname;
    const body = new URLSearchParams({ secret, response: ticket });
    if (isIP(ip)) body.set('remoteip', ip);
    try {
      const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
        method: 'POST',
        body,
        signal: AbortSignal.timeout(5000),
        redirect: 'error',
      });
      if (!response.ok) return false;
      const result = (await response.json()) as {
        success?: unknown;
        hostname?: unknown;
        action?: unknown;
        metadata?: { result_with_testing_key?: unknown };
      } | null;
      if (test) {
        return (
          ticket === 'XXXX.DUMMY.TOKEN.XXXX' &&
          result?.success === true &&
          (result.metadata?.result_with_testing_key === true ||
            (result.hostname === 'localhost' && result.action === 'test'))
        );
      }
      return result?.success === true && result.hostname === hostname && result.action === scene;
    } catch {
      // Provider outages and malformed responses fail closed. Never log tickets or keys.
      return false;
    }
  }
}
