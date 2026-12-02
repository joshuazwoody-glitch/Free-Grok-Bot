/** Serialize asynchronous work by key within this Node process. */
const tails = new Map<string, Promise<void>>();

export async function withKeyedLock<T>(key: string, work: () => Promise<T> | T): Promise<T> {
  const previous = tails.get(key) ?? Promise.resolve();
  let release!: () => void;
  const current = new Promise<void>((resolve) => { release = resolve; });
  tails.set(key, current);

  await previous;
  try {
    return await work();
  } finally {
    release();
    if (tails.get(key) === current) tails.delete(key);
  }
}
