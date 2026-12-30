/** An unmounted form must never continue a pending upload with a new login. */
export function submissionLifetime() {
  let controller = new AbortController();
  return {
    start: () => {
      if (controller.signal.aborted) controller = new AbortController();
    },
    stop: () => {
      controller.abort();
    },
    active: () => !controller.signal.aborted,
    signal: () => {
      controller.signal.throwIfAborted();
      return controller.signal;
    },
  };
}

export type PendingSubmission<Body> = { request?: { body: Body; key: string } };

/** One in-memory attempt owns one immutable payload and key until its receipt is known. */
export function submissionAttempt<Body, Receipt>(deps: {
  key: () => string;
  assertSession: () => Promise<void>;
  receipt: () => Promise<Receipt | null>;
  send: (body: Body, key: string) => Promise<Receipt>;
  /** An explicit rejection plus a successful empty receipt check permits correcting the form. */
  rejected?: (error: unknown) => boolean;
  memory?: PendingSubmission<Body>;
}) {
  const memory: PendingSubmission<Body> = deps.memory ?? {};
  let pending: Promise<Receipt> | undefined;
  let received: Receipt | undefined;
  return {
    get attempted() {
      return Boolean(memory.request);
    },
    submit(body: Body): Promise<Receipt> {
      if (pending) return pending;
      pending = (async () => {
        await deps.assertSession();
        if (received !== undefined) return received;
        if (memory.request) {
          const receipt = await deps.receipt();
          await deps.assertSession();
          if (receipt !== null) return (received = receipt);
        } else memory.request = { body: structuredClone(body), key: deps.key() };
        const attempted = memory.request;
        try {
          received = await deps.send(attempted.body, attempted.key);
          await deps.assertSession();
          return received;
        } catch (error) {
          // A lost response is not proof the server rejected the submission.
          await deps.assertSession();
          const receipt = await deps.receipt();
          await deps.assertSession();
          if (receipt !== null) return (received = receipt);
          if (deps.rejected?.(error) && memory.request === attempted) memory.request = undefined;
          throw error;
        }
      })().finally(() => {
        pending = undefined;
      });
      return pending;
    },
  };
}
