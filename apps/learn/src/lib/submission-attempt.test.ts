import { describe, expect, it, vi } from 'vitest';
import { submissionAttempt } from './submission-attempt';

describe('作业收件核对与当页重试', () => {
  it('明确拒绝且核实未收件后允许更正素材，并为新内容换键', async () => {
    let sequence = 0;
    const rejected = new Error('invalid file');
    const send = vi.fn().mockRejectedValueOnce(rejected).mockResolvedValue({ id: 'accepted' });
    const attempt = submissionAttempt({
      key: () => `key-${++sequence}`,
      assertSession: async () => {},
      receipt: async () => null,
      send,
      rejected: (error) => error === rejected,
    });
    await expect(attempt.submit({ fileId: 'invalid' })).rejects.toThrow('invalid file');
    expect(attempt.attempted).toBe(false);
    await attempt.submit({ fileId: 'corrected' });
    expect(send.mock.calls[1]).toEqual([{ fileId: 'corrected' }, 'key-2']);
  });
  it('响应丢失后先查收件，重复点击不会再次提交', async () => {
    const send = vi.fn().mockRejectedValue(new Error('offline'));
    const receipt = vi.fn().mockResolvedValue({ id: 'accepted' });
    const attempt = submissionAttempt({
      key: () => 'key',
      assertSession: async () => {},
      send,
      receipt,
    });
    const first = attempt.submit({ fileId: 'one' });
    const second = attempt.submit({ fileId: 'two' });
    expect(first).toBe(second);
    expect(await first).toEqual({ id: 'accepted' });
    await attempt.submit({ fileId: 'three' });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('未收件才重发，沿用原素材、正文及幂等键', async () => {
    const send = vi
      .fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue({ id: 'ok' });
    const receipt = vi.fn().mockResolvedValue(null);
    const attempt = submissionAttempt({
      key: () => 'original-key',
      assertSession: async () => {},
      send,
      receipt,
    });
    const body = { fileId: 'one', note: 'first' };
    await expect(attempt.submit(body)).rejects.toThrow('offline');
    body.note = 'changed';
    await attempt.submit({ fileId: 'two', note: 'other' });
    expect(send.mock.calls[1]).toEqual([{ fileId: 'one', note: 'first' }, 'original-key']);
    expect(receipt).toHaveBeenCalledTimes(2);
  });

  it('核对收件失败时不盲目重交，换账号后不发送旧内容', async () => {
    let account = 'first';
    const send = vi.fn().mockRejectedValue(new Error('offline'));
    const receipt = vi.fn().mockRejectedValue(new Error('unreachable'));
    const attempt = submissionAttempt({
      key: () => 'key',
      assertSession: async () => {
        if (account !== 'first') throw new Error('account changed');
      },
      send,
      receipt,
    });
    await expect(attempt.submit({ fileId: 'one' })).rejects.toThrow('unreachable');
    await expect(attempt.submit({ fileId: 'two' })).rejects.toThrow('unreachable');
    expect(send).toHaveBeenCalledTimes(1);
    account = 'second';
    await expect(attempt.submit({ fileId: 'three' })).rejects.toThrow('account changed');
    expect(send).toHaveBeenCalledTimes(1);
  });
});
