/** 账号字段规则，与后端一致（04 文档 §1.1、§1.5、§4） */

/** +86 为 11 位且以 1 开头；其他为 4–14 位数字，与区号合计不超过 15 位（E.164） */
export function isValidPhone(countryCode: string, number: string): boolean {
  if (!/^\+\d{1,4}$/.test(countryCode) || !/^\d+$/.test(number)) return false;
  if (countryCode === '+86') return /^1\d{10}$/.test(number);
  return number.length >= 4 && number.length <= 14 && countryCode.length - 1 + number.length <= 15;
}

export function isValidEmail(email: string): boolean {
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export function validUsername(value: string): boolean {
  return /^(?![0-9]+$)[A-Za-z0-9_.-]{2,50}$/.test(value.trim());
}

/** 仅直接入团链接附带自动加入的意图，其他回跳地址（尤其家长绑定码）保持不变。 */
export function teamInviteCode(from: string): string | undefined {
  return /^\/learn\/join\/([A-Za-z0-9_-]{1,128})\/?(?:[?#].*)?$/.exec(from)?.[1];
}

export function registrationMode(
  age: number | null,
  threshold: number,
  enabled: boolean,
  guardianChosen: boolean,
) {
  const student = enabled && age !== null && age >= 0 && age < 18;
  const guardianRequired = student && age < Math.max(14, threshold);
  return { student, guardianRequired, guardian: student && (guardianRequired || guardianChosen) };
}

/** 用户密码：长度 minLength–32，同时包含字母和数字，不能等于手机号或邮箱 */
export function passwordProblem(
  password: string,
  minLength: number,
  contacts: (string | undefined)[] = [],
): 'length' | 'mix' | 'sameAsContact' | null {
  if (password.length < minLength || password.length > 32) return 'length';
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) return 'mix';
  const normalized = password.toLowerCase();
  if (contacts.some((value) => value && value.toLowerCase() === normalized)) return 'sameAsContact';
  return null;
}

/** 业务时区（Asia/Shanghai）的“今天”，格式 YYYY-MM-DD */
export function businessToday(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(now);
}

/** 按出生日期算周岁；日期不合法返回 null */
export function ageOn(birthDate: string, today: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birthDate);
  if (!match) return null;
  const [, y, m, d] = match.map(Number) as [number, number, number, number];
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d)
    return null;
  const [ty, tm, td] = today.split('-').map(Number) as [number, number, number];
  return ty - y - (tm < m || (tm === m && td < d) ? 1 : 0);
}

/** 出生日期合法、不晚于今天、年龄不超过 120 岁 */
export function isValidBirthDate(birthDate: string, today: string): boolean {
  const age = ageOn(birthDate, today);
  return age !== null && birthDate <= today && age <= 120;
}

/** 只允许跳回站内地址，防止 ?from= 被用来跳到外部网站 */
export function safeRedirect(from: unknown, fallback = '/me'): string {
  return typeof from === 'string' &&
    from.startsWith('/') &&
    !from.startsWith('//') &&
    !from.includes('\\') &&
    !Array.from(from).some((c) => c.charCodeAt(0) < 32)
    ? from
    : fallback;
}

/** 学堂（/learn）是同一域名下的另一个应用，登录后要整页跳过去，不能用官网的站内路由 */
export function isLearnPath(path: string): boolean {
  return /^\/learn(?:[/?#]|$)/.test(path);
}

/** 登录、注册、第三方登录完成后回到来处：学堂整页跳转，官网页面走站内路由 */
export function returnTo(path: string, navigate: (path: string) => void): void {
  if (isLearnPath(path)) window.location.href = path;
  else navigate(path);
}

/** 手机号脱敏：138****0000 */
export function maskPhone(number: string): string {
  return number.length > 7
    ? `${number.slice(0, 3)}****${number.slice(-4)}`
    : number.replace(/.(?=.{2})/g, '*');
}

/** 邮箱脱敏：a***@example.com */
export function maskEmail(email: string): string {
  const [name = '', domain = ''] = email.split('@');
  return `${name.slice(0, 1)}***@${domain}`;
}
