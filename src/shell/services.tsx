import {
  QueryClient,
  QueryClientProvider,
  useQueries,
  useQueryClient,
  type UseQueryResult,
} from '@tanstack/react-query';
import {
  type ReactNode,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { apply } from '../core/reducer';
import type { EventBody, Instant } from '../core/types';
import { type Clock, createClock } from './clock';
import type { Board, Credential, DataPort, PortError, PortFailure, Result, Sent } from './dataPort';
import { DEMO_BANKER, DEMO_MEMBER, DEMO_START, demoServer } from './demo';
import {
  type Device,
  type SavedPartner,
  type WaitingThrow,
  createDevice,
  credentialOf,
} from './device';
import { type ServerData, createMemoryAdapter } from './memoryAdapter';
import { type Push, createPush } from './push';
import { createSupabaseAdapter } from './supabaseAdapter';

export interface Demo {
  /** Saves the sample partners on this phone, from one side of the app. */
  openAs(role: 'member' | 'banker'): void;
  reset(): void;
}

export interface Services {
  readonly port: DataPort;
  readonly device: Device;
  readonly clock: Clock;
  readonly newId: () => string;
  /** Set when this copy of the app can send reminders. */
  readonly push?: Push;
  /** Set only while the app runs on sample data. */
  readonly demo?: Demo;
}

const newId = () => crypto.randomUUID();
const nextByte = () => crypto.getRandomValues(new Uint8Array(1))[0] ?? 0;

function browserStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

const isServerData = (value: unknown): value is ServerData =>
  typeof value === 'object' && value !== null && 'partners' in value && 'guesses' in value;

/** Shared data on a server, and the real date. */
export function createLiveServices(url: string, key: string, pushKey?: string): Services {
  const device = createDevice(browserStorage(), newId);
  return {
    device,
    clock: createClock(),
    newId,
    port: createSupabaseAdapter({ url, key, deviceId: device.id }),
    ...(pushKey && { push: createPush(pushKey) }),
  };
}

/** Made-up data that never leaves the phone, starting on 23 December 2026. */
export function createDemoServices(): Services {
  const device = createDevice(browserStorage(), newId);
  const clock = createClock(DEMO_START);
  const stored = device.read('demo');
  const data = isServerData(stored) ? stored : demoServer();
  const save = (next: ServerData) => {
    device.write('demo', next);
  };
  return {
    device,
    clock,
    newId,
    port: createMemoryAdapter(data, { deviceId: device.id, now: clock.now, nextByte, save }),
    demo: {
      openAs: (role) => {
        for (const partner of role === 'member' ? DEMO_MEMBER : DEMO_BANKER)
          device.savePartner(partner);
      },
      reset: () => {
        for (const { partnerCode } of device.saved()) device.removePartner(partnerCode);
        device.write('demo', null);
        device.write('draft', null);
        window.location.hash = '#/';
        window.location.reload();
      },
    },
  };
}

const ServicesContext = createContext<Services | null>(null);

/** Carries a refusal through the query library, which works with thrown errors. */
class Refusal extends Error {
  constructor(readonly reason: PortError) {
    super(reason.code);
  }
}

export function ServicesProvider({
  services,
  children,
}: {
  readonly services: Services;
  readonly children: ReactNode;
}) {
  // "always": otherwise a request made with no connection waits silently instead of failing.
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { networkMode: 'always' } } }),
  );
  return (
    <ServicesContext.Provider value={services}>
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    </ServicesContext.Provider>
  );
}

export function useServices(): Services {
  const services = useContext(ServicesContext);
  if (!services) throw new Error('Wrap the app in <ServicesProvider>');
  return services;
}

export function useSavedPartners(): readonly SavedPartner[] {
  const { device } = useServices();
  return useSyncExternalStore(device.subscribe, device.saved);
}

/** With the code or key in it, a board fetched with an old one is never shown for a new one. */
const boardKey = (saved: SavedPartner) => ['board', credentialOf(saved)] as const;

const STALE_MS = 5_000;

export type BoardState =
  | { readonly state: 'loading' }
  | { readonly state: 'refused'; readonly error: PortError; readonly retry: () => void }
  | {
      readonly state: 'ready';
      readonly board: Board;
      /** Set while there is no connection: when this board was last up to date. */
      readonly since?: Instant;
    };

function toState({ data, error, refetch, dataUpdatedAt }: UseQueryResult<Board>): BoardState {
  // Keep showing the last board through a lost connection, but not after the code stops working.
  if (error instanceof Refusal && error.reason.code !== 'OFFLINE')
    return { state: 'refused', error: error.reason, retry: () => void refetch() };
  if (data)
    return {
      state: 'ready',
      board: data,
      ...(error && { since: new Date(dataUpdatedAt).toISOString() }),
    };
  if (error)
    return {
      state: 'refused',
      error: { code: 'OFFLINE', field: 'partnerCode' },
      retry: () => void refetch(),
    };
  return { state: 'loading' };
}

/** The latest board for each saved partner, checked again every 30 seconds and on return. */
export function useBoards(partners: readonly SavedPartner[]): readonly BoardState[] {
  const { port, device } = useServices();
  const results = useQueries({
    queries: partners.map((saved) => ({
      queryKey: boardKey(saved),
      // The last board shows at once, and stays if there is no connection (NFR-51).
      initialData: () => device.keptBoard(saved)?.board,
      // Already stale, so the server is asked for news at once.
      initialDataUpdatedAt: () => {
        const kept = device.keptBoard(saved);
        return kept ? Math.min(kept.at, Date.now() - STALE_MS) : undefined;
      },
      queryFn: async () => {
        const credential = credentialOf(saved);
        if (!credential) throw new Refusal({ code: 'CODE_NOT_RECOGNISED', field: 'memberCode' });
        const board = await port.getBoard(credential);
        if ('error' in board) {
          if (board.error.code !== 'TOO_MANY_TRIES') device.keepBoard(saved, null, 0);
          throw new Refusal(board.error);
        }
        device.keepBoard(saved, board, Date.now());
        return board;
      },
      // A refused code stays refused. Asking again would only use up tries.
      retry: false,
      retryOnMount: false,
      refetchInterval: (query: { state: { error: unknown } }) =>
        query.state.error instanceof Refusal ? (false as const) : 30_000,
      refetchOnWindowFocus: (query: { state: { error: unknown } }) =>
        !(query.state.error instanceof Refusal),
      staleTime: STALE_MS,
    })),
  });
  return results.map(toState);
}

/** Runs one request at a time, and keeps what went wrong so the form can show it. */
export function useRequest() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<PortError | null>(null);
  const running = useRef(false);

  return useMemo(() => {
    async function run<T extends object>(request: () => Result<T>): Promise<T | null> {
      if (running.current) return null;
      running.current = true;
      setBusy(true);
      setError(null);
      try {
        const result: T | PortFailure = await request();
        if ('error' in result) {
          setError(result.error);
          return null;
        }
        return result;
      } catch {
        setError({ code: 'OFFLINE', field: 'connection' });
        return null;
      } finally {
        running.current = false;
        setBusy(false);
      }
    }
    return { run, busy, error, setError };
  }, [busy, error]);
}

/** Throws recorded with no connection, for one partner. */
export function useWaitingThrows(partnerCode: string): readonly WaitingThrow[] {
  const { device } = useServices();
  const all = useSyncExternalStore(device.subscribe, device.waiting);
  return useMemo(() => all.filter((t) => t.partnerCode === partnerCode), [all, partnerCode]);
}

/** Sends waiting throws when the connection returns. One that is refused stays, with the reason. */
export function useSendWaiting(): void {
  const { port, device } = useServices();
  const showBoard = useShowBoard();
  const all = useSyncExternalStore(device.subscribe, device.waiting);
  const isEmpty = !all.some((t) => !t.error);

  useEffect(() => {
    if (isEmpty) return;
    let isSending = false;
    async function sendAll() {
      if (isSending) return;
      isSending = true;
      try {
        for (const item of device.waiting().filter((t) => !t.error)) {
          const { id, partnerCode, role, event } = item;
          // It may have been cancelled, here or in another tab, since this started.
          if (!device.changeWaiting((list) => list).some((t) => t.id === id)) continue;
          const partner = device.saved().find((p) => p.partnerCode === partnerCode);
          const saved = partner && { ...partner, role };
          const credential = saved && credentialOf(saved);
          if (!saved || !credential) continue;
          // Tried again later. One that fails doesn't hold up the rest.
          const sent = await port.send(credential, id, event).catch(() => null);
          if (!sent) continue;
          const isRefused = 'error' in sent;
          // Waiting for the pause to end is better than giving up on it.
          if (isRefused && sent.error.code === 'TOO_MANY_TRIES') return;
          device.changeWaiting((list) =>
            list.flatMap((t) =>
              t.id !== id ? [t] : isRefused ? [{ ...t, error: sent.error }] : [],
            ),
          );
          if (!isRefused) showBoard(saved, sent.board);
        }
      } finally {
        isSending = false;
      }
    }
    void sendAll();
    const timer = setInterval(() => void sendAll(), 30_000);
    const now = () => void sendAll();
    window.addEventListener('online', now);
    return () => {
      clearInterval(timer);
      window.removeEventListener('online', now);
    };
  }, [device, isEmpty, port, showBoard]);
}

/** Puts a partner's latest board on screen, and keeps it for when there is no connection. */
function useShowBoard() {
  const { device } = useServices();
  const client = useQueryClient();
  return useCallback(
    (saved: SavedPartner, board: Board) => {
      if (!device.isCurrent(saved)) return;
      client.setQueryData(boardKey(saved), board);
      device.keepBoard(saved, board, Date.now());
    },
    [client, device],
  );
}

export interface Sender {
  /** Records a throw, or keeps it on this phone to send later if there is no connection. */
  readonly recordThrow: (
    event: WaitingThrow['event'],
  ) => Promise<Sent | { readonly kept: true } | null>;
  readonly send: (event: EventBody) => Promise<Sent | null>;
  readonly resetCode: (memberId: string) => Promise<Required<Sent> | null>;
  readonly makeSpareKey: () => Promise<{ readonly spareKey: string } | null>;
  readonly answerKeyRequest: (number: string) => Promise<Sent | null>;
  readonly busy: boolean;
  readonly error: PortError | null;
  readonly clearError: () => void;
}

/** Sends events for one partner and puts the answer straight on screen. */
export function useSender(partnerCode: string): Sender {
  const { port, device, clock, newId: makeId } = useServices();
  const saved = useSavedPartners().find((p) => p.partnerCode === partnerCode);
  const showBoard = useShowBoard();
  const { run, busy, error, setError } = useRequest();
  /** Kept until the event gets through, so pressing the button again can't record it twice. */
  const attempt = useRef<{ readonly body: string; readonly id: string } | null>(null);

  async function deliver<T extends Sent>(
    body: string,
    request: (credential: Credential, id: string) => Result<T>,
  ): Promise<T | null> {
    const credential = saved && credentialOf(saved);
    if (!saved || !credential) return null;
    if (attempt.current?.body !== body) attempt.current = { body, id: makeId() };
    const { id } = attempt.current;
    const sent = await run(() => request(credential, id));
    if (sent) {
      attempt.current = null;
      showBoard(saved, sent.board);
    }
    return sent;
  }

  async function recordThrow(event: WaitingThrow['event']) {
    const credential = saved && credentialOf(saved);
    if (!saved || !credential) return null;
    const id = makeId();
    const sent = await run<Sent | { readonly kept: true }>(async () => {
      try {
        return await port.send(credential, id, event);
      } catch {
        // Checked against the last board, so a mistake is caught now and not days later.
        const board = device.keptBoard(saved)?.board;
        const checked =
          board && apply(board.partner, { ...event, id, by: board.viewer }, clock.now());
        if (checked && 'error' in checked) return checked;
        const { role } = saved;
        device.changeWaiting((list) => [...list, { id, partnerCode, role, event }]);
        return { kept: true };
      }
    });
    if (sent && 'board' in sent) showBoard(saved, sent.board);
    return sent;
  }

  return {
    busy,
    error,
    recordThrow,
    clearError: () => {
      setError(null);
    },
    send: (event) =>
      deliver(JSON.stringify(event), (credential, id) => port.send(credential, id, event)),
    resetCode: (memberId) =>
      deliver(`reset ${memberId}`, (credential, id) =>
        port.resetMemberCode(credential, id, memberId),
      ),
    makeSpareKey: () => deliver('spare key', (credential, id) => port.makeSpareKey(credential, id)),
    answerKeyRequest: (number) =>
      deliver(`key request ${number}`, (credential) => port.answerKeyRequest(credential, number)),
  };
}
