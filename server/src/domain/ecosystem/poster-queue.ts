import { BizException } from '../../common/errors/biz.exception';

/** Per-process bounded FIFO; keep the existing synchronous HTTP response contract. */
export class PosterQueue {
  private active = 0;
  private readonly waiting: (() => void)[] = [];
  constructor(
    private readonly concurrency = 2,
    private readonly capacity = 20,
  ) {}
  async run<T>(work: () => Promise<T>): Promise<T> {
    if (this.active >= this.concurrency) {
      if (this.waiting.length >= this.capacity) throw this.busy();
      await new Promise<void>((resolve, reject) => {
        const start = () => {
          clearTimeout(timer);
          resolve();
        };
        const timer = setTimeout(() => {
          const index = this.waiting.indexOf(start);
          if (index !== -1) this.waiting.splice(index, 1);
          reject(this.busy());
        }, 15000);
        this.waiting.push(start);
      });
    } else this.active++;
    try {
      return await work();
    } finally {
      const next = this.waiting.shift();
      if (next) next();
      else this.active--;
    }
  }
  private busy() {
    return new BizException('UPSTREAM_UNAVAILABLE', 503, { reason: 'POSTER_BUSY' }, 5);
  }
}

export const posterQueue = new PosterQueue();
