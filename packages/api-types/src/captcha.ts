export type CaptchaAction = 'ADMIN_LOGIN' | 'sendCode' | 'passwordLogin' | 'vote' | 'newsletter';
export class CaptchaUnavailableError extends Error {}
interface Turnstile {
  render(
    host: HTMLElement,
    config: {
      sitekey: string;
      action: CaptchaAction;
      language: string;
      theme: string;
      callback: (token: string) => void;
      'error-callback': () => void;
      'expired-callback': () => void;
      'timeout-callback': () => void;
    },
  ): string;
  remove(id: string): void;
}
const scriptUrl = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
let script: Promise<Turnstile> | undefined;
function load() {
  const global = window as Window & { turnstile?: Turnstile };
  if (global.turnstile) return Promise.resolve(global.turnstile);
  if (!script) {
    script = new Promise<Turnstile>((resolve, reject) => {
      const el = document.createElement('script');
      const fail = () => {
        clearTimeout(timer);
        el.remove();
        reject(new CaptchaUnavailableError('Verification script could not load'));
      };
      const timer = window.setTimeout(fail, 20000);
      el.async = true;
      el.src = scriptUrl;
      el.onload = () => {
        clearTimeout(timer);
        if (global.turnstile) resolve(global.turnstile);
        else fail();
      };
      el.onerror = fail;
      document.head.append(el);
    }).catch((error) => {
      script = undefined;
      throw error;
    });
  }
  return script;
}
export async function solveCaptcha(
  action: CaptchaAction,
  config: { provider: string; siteKey: string | null },
): Promise<string> {
  if (config.provider === 'MOCK') return 'dev-pass';
  if (config.provider !== 'TURNSTILE' || !config.siteKey)
    throw new CaptchaUnavailableError('Verification is unavailable');
  const service = await load(),
    sitekey = config.siteKey;
  return new Promise<string>((resolve, reject) => {
    const dialog = document.createElement('dialog'),
      host = document.createElement('div'),
      close = document.createElement('button');
    dialog.setAttribute('aria-label', 'Cloudflare Turnstile');
    dialog.style.cssText =
      'margin:auto;padding:18px;border:1px solid #a37a39;border-radius:8px;background:white;color:#152b44;max-width:95vw';
    close.type = 'button';
    close.textContent = '×';
    close.setAttribute(
      'aria-label',
      document.documentElement.lang.startsWith('zh') ? '关闭验证' : 'Close verification',
    );
    close.style.cssText = 'display:block;margin-left:auto;width:32px;height:32px;font-size:22px';
    dialog.append(close, host);
    document.body.append(dialog);
    let widget: string | undefined,
      done = false;
    function finish(token?: string) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      window.removeEventListener('pagehide', cancel);
      if (widget) service.remove(widget);
      if (dialog.open) dialog.close();
      dialog.remove();
      if (token) resolve(token);
      else reject(new CaptchaUnavailableError('Verification did not complete'));
    }
    const cancel = () => finish();
    const timer = window.setTimeout(cancel, 120000);
    close.onclick = cancel;
    dialog.oncancel = cancel;
    window.addEventListener('pagehide', cancel, { once: true });
    try {
      dialog.showModal();
      widget = service.render(host, {
        sitekey,
        action,
        language: document.documentElement.lang || 'auto',
        theme: 'light',
        callback: finish,
        'error-callback': cancel,
        'expired-callback': cancel,
        'timeout-callback': cancel,
      });
    } catch {
      cancel();
    }
  });
}
