import { describe, expect, it } from 'vitest';
import {
  createApiClient,
  memberDisplayName,
  memberPractice,
  memberTaskSources,
  unwrap,
} from './index';

const first = { id: 'a', status: 'OPEN', title: 'Scale', dueAt: '2027-05-01' } as const;
const now = Date.parse('2027-04-10');
const returned = { ...first, id: 'b', submissionStatus: 'RETURNED', submissionId: 'r' } as const;
const graded = { ...first, id: 'c', submissionStatus: 'GRADED', submissionId: 'g' } as const;
const read = { signal: new AbortController().signal };

function sources(respond: (url: URL) => unknown) {
  const api = createApiClient({
    app: 'web',
    baseUrl: 'https://example.invalid',
    fetch: async (input, init) => {
      const req = new Request(input, init);
      expect(req.method).toBe('GET');
      return Response.json({ data: respond(new URL(req.url)) });
    },
  });
  return memberTaskSources(api, (send) => unwrap(send()));
}

describe('personal task projections', () => {
  it('shows only actionable practice and accessible feedback, including feedback on closed work', () => {
    const rows = memberPractice(
      [
        { ...first, status: 'CLOSED' },
        { ...first, recordingConsent: 'OFFLINE_DONE' },
        { ...first, submissionStatus: 'SUBMITTED' },
        { ...first, dueAt: '2027-04-10' },
        { ...first, dueAt: 'invalid' },
        { ...graded, status: 'CLOSED', dueAt: '2027-02-02' },
        { ...graded, submissionExpired: true },
        { ...graded, submissionId: undefined },
        first,
        { ...returned, dueAt: '2027-04-11' },
      ],
      now,
    );
    expect(rows.pending.map((x) => x.id)).toEqual(['b', 'a']);
    expect(rows.feedback.map((x) => x.id)).toEqual(['b', 'c']);
  });
  it('retains guardian and offline steps without exposing expired feedback', () => {
    const rows = memberPractice(
      [
        { ...first, recordingConsent: 'PENDING' },
        { ...returned, submissionExpired: true },
        { ...first, recordingConsent: 'OFFLINE' },
      ],
      now,
    );
    expect(rows.pending).toHaveLength(3);
    expect(rows.feedback).toEqual([]);
  });
  it('follows pagination, discards private fields and never turns incomplete pages into a zero', async () => {
    const src = sources((url) => ({
      total: 2,
      items: [
        { ...(url.searchParams.get('page') === '1' ? first : graded), instructions: 'private' },
      ],
    }));
    const tasks = await src.homework(read);
    expect(tasks).toHaveLength(2);
    expect(JSON.stringify(tasks)).not.toContain('private');
    await expect(sources(() => ({ total: 2, items: [first] })).homework(read)).rejects.toThrow();
    await expect(src.homework({ signal: AbortSignal.abort() })).rejects.toThrow();
  });
  it('only stores identifiers, titles and state for recent records', async () => {
    const src = sources((url) => {
      expect(url.searchParams.get('pageSize')).toBe('1');
      return {
        items: [
          {
            id: 'm',
            userId: 'owner',
            no: 'r',
            orderNo: 's',
            status: 'PENDING',
            event: { name: 'F' },
            leaderPhone: 'private',
            content: 'private',
            items: [{ productName: 'B' }],
            shipping: 'private',
            packageName: 'A',
            priceHidden: true,
            amount: 123,
          },
        ],
      };
    });
    expect(await src.message(read)).toEqual({ id: 'm', status: 'PENDING' });
    expect(await src.order(read)).toEqual({ no: 's', title: 'B', status: 'PENDING' });
    expect(await src.registration(read)).toEqual({ no: 'r', title: 'F', status: 'PENDING' });
    expect(await src.learnOrder({ ...read, userId: 'owner' })).toEqual({
      id: 'm',
      title: 'A',
      status: 'PENDING',
    });
    await expect(src.learnOrder({ ...read, userId: 'other' })).rejects.toThrow();
    expect(await sources(() => ({ items: [] })).order(read)).toBeNull();
  });
  it('suppresses legal names and phone or email nicknames on the overview', () => {
    const name = (nickname: string) =>
      memberDisplayName({ nickname, realName: 'Full Name', phone: null });
    expect(name('Full Name')).toBeNull();
    expect(name('+00 123-4567')).toBeNull();
    expect(name('test@example.invalid')).toBeNull();
    expect(name('Tuba')).toBe('Tuba');
  });
});
