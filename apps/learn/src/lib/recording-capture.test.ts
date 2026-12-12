import { describe, expect, it, vi } from 'vitest';
import { recordingCapture } from './recording-capture';

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => (resolve = done));
  return { promise, resolve };
}
function fixture() {
  const stop = vi.fn();
  const stream = { getTracks: () => [{ stop }] };
  const capture = recordingCapture<typeof stream>();
  capture.mount();
  return { capture, stream, stop };
}

describe('recording permission lifecycle', () => {
  it('never opens the microphone when authorization fails', async () => {
    const { capture } = fixture();
    const acquire = vi.fn();
    await expect(
      capture.open(
        async () => {
          throw new Error('revoked');
        },
        acquire,
        vi.fn(),
      ),
    ).rejects.toThrow('revoked');
    expect(acquire).not.toHaveBeenCalled();
  });
  it('releases a stream granted after navigating away, even after remount', async () => {
    const { capture, stream, stop } = fixture();
    const prompt = deferred<typeof stream>();
    const ready = vi.fn();
    const pending = capture.open(
      async () => {},
      () => prompt.promise,
      ready,
    );
    await Promise.resolve();
    capture.dispose();
    capture.mount();
    prompt.resolve(stream);
    expect(await pending).toBe(false);
    expect(stop).toHaveBeenCalledOnce();
    expect(ready).not.toHaveBeenCalled();
  });
  it('coalesces repeated start clicks while the permission prompt is pending', async () => {
    const { capture, stream } = fixture();
    const prompt = deferred<typeof stream>();
    const acquire = vi.fn(() => prompt.promise);
    const ready = vi.fn(() => vi.fn());
    const first = capture.open(async () => {}, acquire, ready);
    expect(await capture.open(async () => {}, acquire, ready)).toBe(false);
    prompt.resolve(stream);
    expect(await first).toBe(true);
    expect(acquire).toHaveBeenCalledOnce();
    capture.dispose();
  });
  it('checks again after the prompt and discards the stream when consent was revoked', async () => {
    const { capture, stream, stop } = fixture();
    const authorize = vi
      .fn()
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error('revoked'));
    const ready = vi.fn();
    await expect(capture.open(authorize, async () => stream, ready)).rejects.toThrow('revoked');
    expect(stop).toHaveBeenCalledOnce();
    expect(ready).not.toHaveBeenCalled();
  });
  it('cancellation invalidates callbacks and releases an active recording', async () => {
    const { capture, stream, stop } = fixture();
    const cancelRecorder = vi.fn();
    let current!: () => boolean;
    await capture.open(
      async () => {},
      async () => stream,
      (_stream, valid) => {
        current = valid;
        return cancelRecorder;
      },
    );
    expect(current()).toBe(true);
    capture.cancel();
    expect(current()).toBe(false);
    expect(cancelRecorder).toHaveBeenCalledOnce();
    expect(stop).toHaveBeenCalledOnce();
  });
});
