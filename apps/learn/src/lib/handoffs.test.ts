import { QueryClient } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import { awaitingMyReply, handoffDetailKey, handoffListKey } from './handoffs';

describe('伴学转交账号隔离', () => {
  it('切换账号不会读取原账号列表或同一任务详情，旧请求晚到也不污染新账号', () => {
    const cache = new QueryClient();
    cache.setQueryData(handoffListKey('first'), { items: [{ reason: 'private question' }] });
    cache.setQueryData(handoffDetailKey('first', 'task'), { turns: ['private dialogue'] });
    expect(cache.getQueryData(handoffListKey('second'))).toBeUndefined();
    expect(cache.getQueryData(handoffDetailKey('second', 'task'))).toBeUndefined();
    cache.setQueryData(handoffDetailKey('second', 'task'), { turns: ['authorized dialogue'] });
    cache.setQueryData(handoffDetailKey('first', 'task'), { turns: ['late first reply'] });
    expect(cache.getQueryData(handoffDetailKey('second', 'task'))).toEqual({
      turns: ['authorized dialogue'],
    });
    cache.clear();
  });

  it('仅当前指派给我的待回复任务进入教师回复队列', () => {
    const rows = [
      { teacherUserId: 'me', status: 'ASSIGNED' },
      { teacherUserId: 'other', status: 'ASSIGNED' },
      { teacherUserId: 'me', status: 'RESOLVED' },
      { teacherUserId: 'me', status: 'ASSIGNED', reply: 'done' },
    ] as const;
    expect(awaitingMyReply(rows, 'me')).toEqual([rows[0]]);
  });
});
