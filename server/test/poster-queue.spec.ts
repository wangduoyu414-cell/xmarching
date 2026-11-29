import { PosterQueue } from '../src/domain/ecosystem/poster-queue';

describe('bounded poster rendering', () => {
  test('queues FIFO, rejects excess work and releases the slot after a failed render', async () => {
    const queue = new PosterQueue(1, 1),
      order: number[] = [];
    let finish!: () => void;
    const first = queue.run(async () => {
      order.push(1);
      await new Promise<void>((r) => {
        finish = r;
      });
      throw new Error('render failed');
    });
    const firstError = expect(first).rejects.toThrow('render failed');
    const second = queue.run(async () => {
      order.push(2);
      return 'image';
    });
    await expect(queue.run(async () => 'excess')).rejects.toMatchObject({
      status: 503,
      retryAfter: 5,
      details: { reason: 'POSTER_BUSY' },
    });
    expect(order).toEqual([1]);
    finish();
    await firstError;
    expect(await second).toBe('image');
    expect(await queue.run(async () => 'next')).toBe('next');
    expect(order).toEqual([1, 2]);
  });
  test('expired queued work never renders later', async () => {
    jest.useFakeTimers();
    try {
      const queue = new PosterQueue(1, 1),
        render = jest.fn(async () => 'late');
      let finish!: () => void;
      const first = queue.run(
        () =>
          new Promise<void>((r) => {
            finish = r;
          }),
      );
      const pending = expect(queue.run(render)).rejects.toMatchObject({ status: 503 });
      await jest.advanceTimersByTimeAsync(15000);
      await pending;
      finish();
      await first;
      expect(render).not.toHaveBeenCalled();
      expect(await queue.run(async () => 'recovered')).toBe('recovered');
    } finally {
      jest.useRealTimers();
    }
  });
});
