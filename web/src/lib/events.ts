import type { ServerEvent } from '@shared/types';
import { useStore } from '../store';

type EventSourceLike = Pick<EventSource, 'readyState' | 'onopen' | 'onmessage' | 'onerror' | 'close'>;
type StoreState = ReturnType<typeof useStore.getState>;

interface EventStreamOptions {
  createEventSource?: (url: string, init: EventSourceInit) => EventSourceLike;
  getStore?: () => StoreState;
  schedule?: typeof setTimeout;
  cancel?: typeof clearTimeout;
  closedState?: number;
}

/**
 * One EventSource for the whole app. EventSource retries transient failures itself;
 * manual backoff is only needed when the browser reports that the source is CLOSED.
 */
export function startEvents(options: EventStreamOptions = {}): () => void {
  const createEventSource = options.createEventSource ?? ((url, init) => new EventSource(url, init));
  const getStore = options.getStore ?? (() => useStore.getState());
  const schedule = options.schedule ?? setTimeout;
  const cancel = options.cancel ?? clearTimeout;
  const closedState = options.closedState ?? EventSource.CLOSED;

  let source: EventSourceLike | null = null;
  let stopped = false;
  let retry = 1000;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let everConnected = false;

  const resync = () => {
    const st = getStore();
    st.loadBots().catch(() => {});
    st.loadComputer().catch(() => {});
    if (st.selectedBotId) {
      st.loadRows(st.selectedBotId).catch(() => {});
      st.loadRoutines(st.selectedBotId).catch(() => {});
    }
  };

  const open = () => {
    if (stopped) return;
    const current = createEventSource('/api/events', { withCredentials: true });
    source = current;

    current.onopen = () => {
      if (stopped || source !== current) return;
      retry = 1000;
      getStore().set({ sseConnected: true });
      if (everConnected) resync();
      everConnected = true;
    };
    current.onmessage = (message) => {
      if (stopped || source !== current) return;
      try {
        getStore().handleEvent(JSON.parse(message.data) as ServerEvent);
      } catch (error) {
        console.warn('bad event', error);
      }
    };
    current.onerror = () => {
      if (stopped || source !== current) return;
      getStore().set({ sseConnected: false });
      if (current.readyState === closedState && timer === undefined) {
        source = null;
        timer = schedule(() => {
          timer = undefined;
          open();
        }, retry);
        retry = Math.min(retry * 2, 15_000);
      }
    };
  };

  open();
  return () => {
    if (stopped) return;
    stopped = true;
    if (timer !== undefined) cancel(timer);
    timer = undefined;
    const active = source;
    source = null;
    active?.close();
  };
}
