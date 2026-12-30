import { QueryClient } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import { accountTask, ME_KEY } from './session';
import { uploadFile } from './upload';

describe('私有报名材料的账号与页面生命周期', () => {
  it('同账号刷新资料仍可继续，换号后旧任务和后续文件立即停止', async () => {
    const client = new QueryClient();
    client.setQueryData(ME_KEY, { id: 'owner' });
    const task = accountTask(client, 'owner');
    client.setQueryData(ME_KEY, { id: 'owner', nickname: '资料已更新' });
    expect(() => task.assertCurrent()).not.toThrow();
    client.setQueryData(ME_KEY, { id: 'another' });
    expect(task.signal.aborted).toBe(true);
    client.setQueryData(ME_KEY, { id: 'owner' });
    expect(() => task.assertCurrent()).toThrow();
    const file = new File(['roster'], 'roster.pdf', { type: 'application/pdf' });
    await expect(uploadFile(file, 'REGISTRATION_ATTACHMENT', task)).rejects.toMatchObject({
      name: 'AbortError',
    });
    client.clear();
  });

  it('退出、移除会话以及离开页面均可停止任务，互不影响其他页面', () => {
    const client = new QueryClient();
    client.setQueryData(ME_KEY, { id: 'owner' });
    const first = accountTask(client, 'owner');
    const second = accountTask(client, 'owner');
    first.dispose();
    expect(first.signal.aborted).toBe(true);
    expect(second.signal.aborted).toBe(false);
    client.setQueryData(ME_KEY, null);
    expect(second.signal.aborted).toBe(true);
    client.setQueryData(ME_KEY, { id: 'owner' });
    const third = accountTask(client, 'owner');
    client.removeQueries({ queryKey: ME_KEY });
    expect(third.signal.aborted).toBe(true);
    client.clear();
  });
});
