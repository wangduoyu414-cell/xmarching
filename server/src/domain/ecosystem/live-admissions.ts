import { BizException } from '../../common/errors/biz.exception';
import { Principal } from '../auth/sessions';
import { LiveParticipants } from './live-participants';
import { LiveJoinDto, LiveJoinQueryDto } from './live.dto';

export type Admission = { principal: Principal; mode: LiveJoinQueryDto['mode'] };
export type AdmissionResult = LiveJoinDto | BizException;
type Waiting<Input, Value> = {
  input: Input;
  resolve: (result: Value) => void;
  reject: (error: unknown) => void;
  timer: NodeJS.Timeout;
  deadline: number;
};

export class LiveBatches<Input, Value> {
  private readonly rooms = new Map<string, Set<Waiting<Input, Value>>>();
  private pending = 0;

  constructor(
    private readonly participants: LiveParticipants,
    private readonly processBatch: (
      room: string,
      group: Input[],
    ) => Promise<Array<Value | BizException>>,
    private readonly groupSize: number,
    private readonly maxPending: number,
    private readonly maxWaitMs: number,
  ) {}

  private busy() {
    return new BizException('RATE_LIMITED', 429, { reason: 'LIVE_BUSY' }, 3);
  }

  submit(room: string, input: Input): Promise<Value> {
    return this.enqueue(room, room, input);
  }

  submitProgress(room: string, userId: string, input: Input): Promise<Value> {
    // Keep each learner in order while leaving half of the shared slots for other operations.
    const lane = userId.charCodeAt(userId.length - 1) % 3;
    return this.enqueue(room, room + ':' + lane, input);
  }

  private enqueue(room: string, key: string, input: Input): Promise<Value> {
    if (this.pending >= this.maxPending) return Promise.reject(this.busy());
    let queue = this.rooms.get(key);
    if (!queue) {
      queue = new Set();
      this.rooms.set(key, queue);
      const fresh = queue;
      setImmediate(() => void this.drain(room, key, fresh));
    }
    this.pending++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        if (queue.delete(entry)) {
          this.pending--;
          reject(this.busy());
        }
      }, this.maxWaitMs);
      const entry = { input, resolve, reject, timer, deadline: performance.now() + this.maxWaitMs };
      queue.add(entry);
    });
  }

  private async drain(room: string, key: string, queue: Set<Waiting<Input, Value>>) {
    while (queue.size) {
      const batch: Waiting<Input, Value>[] = [];
      const waiting = Array.from(queue).slice(0, this.groupSize);
      try {
        await this.participants.run(async () => {
          for (const entry of queue) {
            queue.delete(entry);
            clearTimeout(entry.timer);
            this.pending--;
            if (performance.now() >= entry.deadline) entry.reject(this.busy());
            else batch.push(entry);
            if (batch.length === this.groupSize) break;
          }
          if (!batch.length) return;
          const results = await this.processBatch(
            room,
            batch.map((x) => x.input),
          );
          if (results.length !== batch.length) throw new BizException('INTERNAL_ERROR');
          results.forEach((result, index) => {
            if (result instanceof BizException) batch[index].reject(result);
            else batch[index].resolve(result);
          });
        });
      } catch (error) {
        for (const entry of batch) entry.reject(error);
        if (!batch.length) {
          for (const entry of waiting) {
            if (!queue.delete(entry)) continue;
            clearTimeout(entry.timer);
            this.pending--;
            entry.reject(error);
          }
        }
      }
    }
    this.rooms.delete(key);
  }
}
