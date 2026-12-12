import type { ApiClient, Payload, ResponseData } from './index';

type Account = ResponseData<'/api/v1/me', 'get'>;
type Assignment = Pick<
  ResponseData<'/api/v1/me/homework', 'get'>['items'][number],
  | 'id'
  | 'title'
  | 'status'
  | 'dueAt'
  | 'submissionStatus'
  | 'submissionExpired'
  | 'recordingConsent'
> & { submissionId?: string };

/** Imported accounts sometimes use a phone number, email or legal name as the nickname. */
export function memberDisplayName(me: Pick<Account, 'nickname' | 'realName' | 'phone'>) {
  const name = me.nickname.trim();
  const digits = name.replace(/\D/g, '');
  if (
    !name ||
    name === me.realName.trim() ||
    name.includes('@') ||
    /\d[\s().+-]*(?:\d[\s().+-]*){6}/.test(name) ||
    (me.phone?.number && digits.includes(me.phone.number))
  )
    return null;
  return name;
}

/** Only the latest submission of the signed-in student is represented in /me/homework. */
export function memberPractice(items: readonly Assignment[], now = Date.now()) {
  const due = (item: Assignment) => Date.parse(item.dueAt);
  const pending = items
    .filter(
      (item) =>
        item.status === 'OPEN' &&
        due(item) > now &&
        item.recordingConsent !== 'OFFLINE_DONE' &&
        ((!item.submissionStatus && !item.submissionId && !item.submissionExpired) ||
          item.submissionStatus === 'RETURNED'),
    )
    .sort((a, b) => due(a) - due(b));
  // A returned assignment can have both a reason to read and a new attempt to submit.
  const feedback = items
    .filter(
      (item) =>
        item.submissionId &&
        !item.submissionExpired &&
        (item.submissionStatus === 'GRADED' || item.submissionStatus === 'RETURNED'),
    )
    .sort((a, b) => due(b) - due(a));
  return { pending, feedback };
}

type Call = <D>(
  send: () => Promise<{ data?: D; error?: unknown; response: Response }>,
) => Promise<Payload<D>>;
type Read = { signal: AbortSignal };
const latest = { params: { query: { page: 1, pageSize: 1 } } };

/** Project before caching. No contacts, addresses, message bodies, media or payment details. */
export function memberTaskSources(api: ApiClient, call: Call) {
  return {
    async registration({ signal }: Read) {
      const [row] = (await call(() => api.GET('/api/v1/me/registrations', { ...latest, signal })))
        .items;
      return row ? { no: row.no, title: row.event.name, status: row.status } : null;
    },
    async order({ signal }: Read) {
      const [row] = (await call(() => api.GET('/api/v1/me/orders', { ...latest, signal }))).items;
      return row ? { no: row.orderNo, title: row.items[0]?.productName, status: row.status } : null;
    },
    async learnOrder({ signal, userId }: Read & { userId: string }) {
      const [row] = (await call(() => api.GET('/api/v1/me/learn-orders', { ...latest, signal })))
        .items;
      if (row && row.userId !== userId) throw new Error('Account changed');
      return row ? { id: row.id, title: row.packageName, status: row.status } : null;
    },
    async message({ signal }: Read) {
      const [row] = (await call(() => api.GET('/api/v1/me/messages', { ...latest, signal }))).items;
      return row ? { id: row.id, status: row.status } : null;
    },
    async unread({ signal }: Read) {
      return (await call(() => api.GET('/api/v1/me/notifications/unread-count', { signal }))).count;
    },
    async homework({ signal }: Read) {
      // Due-date order starts with old, closed tasks. One page cannot tell us what is pending.
      const rows = new Map<string, Assignment>();
      for (let page = 1; ; page++) {
        signal.throwIfAborted();
        const result = await call(() =>
          api.GET('/api/v1/me/homework', { params: { query: { pageSize: 100, page } }, signal }),
        );
        const before = rows.size;
        for (const {
          id,
          title,
          status,
          dueAt,
          submissionId,
          submissionStatus,
          submissionExpired,
          recordingConsent,
        } of result.items) {
          rows.set(id, {
            id,
            title,
            status,
            dueAt,
            submissionId,
            submissionStatus,
            submissionExpired,
            recordingConsent,
          });
        }
        if (rows.size >= result.total) return [...rows.values()];
        if (rows.size === before) throw new Error('Incomplete homework list');
      }
    },
  };
}
