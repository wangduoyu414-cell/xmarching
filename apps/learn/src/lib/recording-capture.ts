type Stream = { getTracks(): { stop(): void }[] };

/** Owns permission prompts and streams across asynchronous authorization and component disposal. */
export function recordingCapture<S extends Stream>() {
  let mounted = false;
  let generation = 0;
  let busy = false;
  let stream: S | undefined;
  let cancelRecorder: (() => void) | undefined;
  const cancel = () => {
    generation++;
    busy = false;
    cancelRecorder?.();
    cancelRecorder = undefined;
    stream?.getTracks().forEach((track) => track.stop());
    stream = undefined;
  };
  return {
    mount() {
      mounted = true;
    },
    dispose() {
      mounted = false;
      cancel();
    },
    cancel,
    async open(
      authorize: () => Promise<void>,
      acquire: () => Promise<S>,
      ready: (stream: S, current: () => boolean) => () => void,
    ) {
      if (!mounted || busy) return false;
      busy = true;
      const token = ++generation;
      const current = () => mounted && token === generation;
      try {
        await authorize();
        if (!current()) return false;
        const acquired = await acquire();
        if (!current()) {
          acquired.getTracks().forEach((track) => track.stop());
          return false;
        }
        stream = acquired;
        // A permission dialog may have stayed open while the family revoked authorization.
        await authorize();
        if (!current()) return false;
        cancelRecorder = ready(acquired, current);
        return true;
      } catch (error) {
        if (!current()) return false;
        cancel();
        throw error;
      }
    },
  };
}
