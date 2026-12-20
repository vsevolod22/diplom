export const MAX_PUBLIC_ARCHIVES = 10;

type Waiter = {
  slots: number;
  start: () => void;
};

// Compressed size is a scheduling hint only. The per-layer, expanded-byte,
// archive and physical tmpfs limits are still enforced independently.
export class ArchiveCapacity {
  private available = MAX_PUBLIC_ARCHIVES;
  private readonly waiting = new Set<Waiter>();

  acquire(compressedBytes: number, signal: AbortSignal): Promise<() => void> {
    signal.throwIfAborted();
    // Keep the five-way limit for medium images and exclusive use for large ones.
    const slots = compressedBytes <= 8 * 1024 ** 2 ? 1 : compressedBytes <= 32 * 1024 ** 2 ? 2 : MAX_PUBLIC_ARCHIVES;

    return new Promise((resolve, reject) => {
      const cancel = () => {
        this.waiting.delete(waiter);
        reject(signal.reason);
        this.drain();
      };
      const waiter: Waiter = {
        slots,
        start: () => {
          signal.removeEventListener('abort', cancel);
          let released = false;
          resolve(() => {
            if (!released) {
              released = true;
              this.available += slots;
              this.drain();
            }
          });
        },
      };
      signal.addEventListener('abort', cancel, { once: true });
      this.waiting.add(waiter);
      this.drain();
    });
  }

  private drain() {
    for (const waiter of this.waiting) {
      if (waiter.slots > this.available) {
        break;
      }

      this.waiting.delete(waiter);
      this.available -= waiter.slots;
      waiter.start();
    }
  }
}
