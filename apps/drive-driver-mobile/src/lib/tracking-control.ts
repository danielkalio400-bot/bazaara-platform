export {shouldTrackDriverLocation} from '../../../../packages/drive-native-ui/src/driver-tracking-policy';

type TrackingMode = 'BACKGROUND' | 'FOREGROUND_ONLY';
type TrackingAdapter = {
  permissions: () => Promise<boolean>;
  enable: () => Promise<void>;
  disable: () => Promise<void>;
};

// Permissions can resolve after stop/sign-out. Only the newest request may enable
// tracking; native service transitions remain ordered even when one fails.
export function createTrackingControl(adapter: TrackingAdapter) {
  let epoch = 0;
  let tail: Promise<unknown> = Promise.resolve();
  function enqueue<T>(work: () => Promise<T>) {
    const next = tail.catch(() => undefined).then(work);
    tail = next;
    return next;
  }
  return {
    async start(): Promise<TrackingMode> {
      const current = ++epoch;
      const fail = () => enqueue(async (): Promise<TrackingMode> => {
        if (current === epoch) {
          try { await adapter.disable(); } catch { /* Preserve foreground fallback. */ }
        }
        return 'FOREGROUND_ONLY';
      });
      try {
        const allowed = await adapter.permissions();
        if (current !== epoch) return 'FOREGROUND_ONLY';
        if (!allowed) return await fail();
        return await enqueue(async (): Promise<TrackingMode> => {
          if (current !== epoch) return 'FOREGROUND_ONLY';
          try {
            await adapter.enable();
            return current === epoch ? 'BACKGROUND' : 'FOREGROUND_ONLY';
          } catch {
            await adapter.disable();
            return 'FOREGROUND_ONLY';
          }
        });
      } catch { return await fail(); }
    },
    stop(): Promise<void> {
      epoch++;
      return enqueue(() => adapter.disable());
    },
  };
}
