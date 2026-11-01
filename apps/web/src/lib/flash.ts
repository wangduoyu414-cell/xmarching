/**
 * 跨页面的一次性提示：如“密码已重置，请重新登录”。
 * 存在 sessionStorage，读一次就删。
 */
export type FlashKey = 'passwordReset' | 'contactChanged' | 'deletionScheduled' | 'sessionExpired';

const KEY = 'xm_flash';

export function setFlash(key: FlashKey) {
  try {
    sessionStorage.setItem(KEY, key);
  } catch {
    // 存不了就不提示
  }
}

export function takeFlash(): FlashKey | null {
  try {
    const value = sessionStorage.getItem(KEY) as FlashKey | null;
    sessionStorage.removeItem(KEY);
    return value;
  } catch {
    return null;
  }
}

/**
 * 验证码登录时手机号/邮箱还没注册，后端返回 registerTicket（30 分钟有效），
 * 带到注册页继续填资料（04 文档 §1.4、§1.5）。
 */
export interface RegisterTicket {
  ticket: string;
  channel: 'SMS' | 'EMAIL';
  targetMasked: string;
  expiresAt: number;
  phone?: { countryCode: string; number: string };
  email?: string;
}

const TICKET_KEY = 'xm_register_ticket';
const ticketListeners = new Set<() => void>();

export function saveRegisterTicket({
  expiresIn,
  ...rest
}: Omit<RegisterTicket, 'expiresAt'> & { expiresIn: number }) {
  const ticket: RegisterTicket = { ...rest, expiresAt: Date.now() + expiresIn * 1000 };
  try {
    sessionStorage.setItem(TICKET_KEY, JSON.stringify(ticket));
  } catch {
    // 存不了就让用户在注册页重新验证
  }
  ticketListeners.forEach((listener) => listener());
}

export function clearRegisterTicket() {
  try {
    sessionStorage.removeItem(TICKET_KEY);
  } catch {
    // 忽略
  }
  ticketListeners.forEach((listener) => listener());
}

export function readRegisterTicketRaw(): string | null {
  try {
    return sessionStorage.getItem(TICKET_KEY);
  } catch {
    return null;
  }
}

export function subscribeRegisterTicket(listener: () => void) {
  ticketListeners.add(listener);
  return () => {
    ticketListeners.delete(listener);
  };
}

/** 解析并检查有效期（留 1 分钟余量，避免提交时恰好过期） */
export function parseRegisterTicket(raw: string | null, now: number): RegisterTicket | null {
  if (!raw) return null;
  try {
    const ticket = JSON.parse(raw) as RegisterTicket;
    return typeof ticket.ticket === 'string' && ticket.expiresAt - 60_000 > now ? ticket : null;
  } catch {
    return null;
  }
}
