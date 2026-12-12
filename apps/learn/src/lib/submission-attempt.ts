/** An unmounted form must never continue a pending upload with a new login. */
export function submissionLifetime() {
  let active = true;
  return {
    start: () => {
      active = true;
    },
    stop: () => {
      active = false;
    },
    active: () => active,
  };
}

/** One in-memory attempt owns one immutable payload and key until its receipt is known. */
export function submissionAttempt<Body, Receipt>(deps: {
  key: () => string;
  assertSession: () => Promise<void>;
  receipt: () => Promise<Receipt | null>;
  send: (body: Body, key: string) => Promise<Receipt>;
  /** An explicit rejection plus a successful empty receipt check permits correcting the form. */
  rejected?: (error: unknown) => boolean;
}) {
  let attempted: { body: Body; key: string } | undefined;
  let pending: Promise<Receipt> | undefined;
  let received: Receipt | undefined;
  return {
    get attempted() {
      return Boolean(attempted);
    },
    submit(body: Body): Promise<Receipt> {
      if (pending) return pending;
      pending = (async () => {
        await deps.assertSession();
        if (received !== undefined) return received;
        if (attempted) {
          const receipt = await deps.receipt();
          await deps.assertSession();
          if (receipt !== null) return (received = receipt);
        } else attempted = { body: structuredClone(body), key: deps.key() };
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
          if (deps.rejected?.(error)) attempted = undefined;
          throw error;
        }
      })().finally(() => {
        pending = undefined;
      });
      return pending;
    },
  };
}
