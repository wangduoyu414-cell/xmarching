import { BizException } from '../../common/errors/biz.exception';

export class LiveParticipants {
  private active = 0;
  private readonly waiting = new Set<() => void>();

  constructor(
    private readonly concurrency: number,
    private readonly maxPending: number,
    private readonly maxWaitMs: number,
  ) {}

  private busy() {
    return new BizException('RATE_LIMITED', 429, { reason: 'LIVE_BUSY' }, 3);
  }

  private wait() {
    if (this.waiting.size >= this.maxPending) throw this.busy();
    return new Promise<void>((resolve, reject) => {
      const wake = () => {
        clearTimeout(timer);
        resolve();
      };
      const timer = setTimeout(() => {
        this.waiting.delete(wake);
        reject(this.busy());
      }, this.maxWaitMs);
      this.waiting.add(wake);
    });
  }

  async run<T>(action: () => Promise<T>): Promise<T> {
    const deadline = performance.now() + this.maxWaitMs;
    if (this.active < this.concurrency) this.active++;
    else await this.wait();
    try {
      if (performance.now() >= deadline) throw this.busy();
      return await action();
    } finally {
      const next = this.waiting.values().next().value;
      if (next) {
        this.waiting.delete(next);
        next();
      } else this.active--;
    }
  }
}
