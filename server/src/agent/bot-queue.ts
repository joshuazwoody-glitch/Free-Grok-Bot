/** Per-Bot serial work queue with cancellation and a drain barrier for destructive operations. */
export class BotQueue {
  private tails = new Map<string, Promise<void>>();
  private epochs = new Map<string, number>();
  private stopping = new Set<string>();

  private epoch(botId: string) {
    return this.epochs.get(botId) ?? 0;
  }

  private track(botId: string, tail: Promise<void>) {
    this.tails.set(botId, tail);
    void tail.finally(() => {
      if (this.tails.get(botId) === tail) this.tails.delete(botId);
    });
  }

  enqueue(botId: string, work: () => Promise<void>, onError: (error: unknown) => void): boolean {
    if (this.stopping.has(botId)) return false;
    const epoch = this.epoch(botId);
    const previous = this.tails.get(botId) ?? Promise.resolve();
    const next = previous.then(async () => {
      if (this.stopping.has(botId) || this.epoch(botId) !== epoch) return;
      await work();
    }).catch(onError);
    this.track(botId, next);
    return true;
  }

  run<T>(botId: string, work: () => Promise<T>): Promise<T> {
    if (this.stopping.has(botId)) return Promise.reject(new Error('Bot is stopping'));
    const epoch = this.epoch(botId);
    const previous = this.tails.get(botId) ?? Promise.resolve();
    const result = previous.then(() => {
      if (this.stopping.has(botId) || this.epoch(botId) !== epoch) {
        throw new Error('Bot work cancelled before it started');
      }
      return work();
    });
    this.track(botId, result.then(() => undefined, () => undefined));
    return result;
  }

  /** Invalidate queued work without preventing later new work. */
  cancelQueued(botId: string) {
    this.epochs.set(botId, this.epoch(botId) + 1);
  }

  /** Block new work, invalidate queued work, and wait for active work to finish. */
  async stopAndDrain(botId: string, stopActive: () => void | Promise<void>): Promise<void> {
    this.stopping.add(botId);
    this.cancelQueued(botId);
    let cleanupError: unknown;
    try { await stopActive(); } catch (error) { cleanupError = error; }
    await (this.tails.get(botId) ?? Promise.resolve());
    if (cleanupError) throw cleanupError;
  }

  resume(botId: string) {
    this.stopping.delete(botId);
  }

  isStopping(botId: string) {
    return this.stopping.has(botId);
  }

  isBusy(botId: string) {
    return this.tails.has(botId);
  }
}
