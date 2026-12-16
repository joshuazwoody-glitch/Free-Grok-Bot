import type { ServerEvent } from '../types.js';

type Listener = (ev: ServerEvent) => void;

/** Per-user fan-out of server events to connected SSE clients. */
export class Hub {
  private listeners = new Map<string, Set<Listener>>();

  subscribe(userId: string, fn: Listener): () => void {
    let listeners = this.listeners.get(userId);
    if (!listeners) this.listeners.set(userId, (listeners = new Set()));
    listeners.add(fn);

    let subscribed = true;
    return () => {
      if (!subscribed) return;
      subscribed = false;
      listeners!.delete(fn);
      // An old unsubscribe closure must not delete a newer listener set for this user.
      if (listeners!.size === 0 && this.listeners.get(userId) === listeners) {
        this.listeners.delete(userId);
      }
    };
  }

  emit(userId: string, ev: ServerEvent): void {
    const listeners = this.listeners.get(userId);
    if (!listeners) return;

    // Changes made by callbacks apply to the next event, not this dispatch.
    for (const fn of [...listeners]) {
      try {
        fn(ev);
      } catch {
        // A broken client must not prevent delivery to other clients.
      }
    }
  }

  isOnline(userId: string): boolean {
    return (this.listeners.get(userId)?.size ?? 0) > 0;
  }
}

export const hub = new Hub();
