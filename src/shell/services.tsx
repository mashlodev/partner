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
  useContext,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import type { EventBody } from '../core/types';
import { type Clock, createClock } from './clock';
import type { Board, Credential, DataPort, PortError, PortFailure, Result, Sent } from './dataPort';
import { DEMO_BANKER, DEMO_MEMBER, DEMO_START, demoServer } from './demo';
import { type Device, type SavedPartner, createDevice, credentialOf } from './device';
import { type ServerData, createMemoryAdapter } from './memoryAdapter';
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
export function createLiveServices(url: string, key: string): Services {
  const device = createDevice(browserStorage(), newId);
  return {
    device,
    clock: createClock(),
    newId,
    port: createSupabaseAdapter({ url, key, deviceId: device.id }),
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
  const [client] = useState(() => new QueryClient());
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

const boardKey = ({ partnerCode, role }: SavedPartner) => ['board', partnerCode, role] as const;

export type BoardState =
  | { readonly state: 'loading' }
  | { readonly state: 'refused'; readonly error: PortError; readonly retry: () => void }
  | { readonly state: 'ready'; readonly board: Board };

function toState({ data, error, refetch }: UseQueryResult<Board>): BoardState {
  // Keep showing the last board through a lost connection, but not after the code stops working.
  if (error instanceof Refusal && error.reason.code !== 'OFFLINE')
    return { state: 'refused', error: error.reason, retry: () => void refetch() };
  if (data) return { state: 'ready', board: data };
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
  const { port } = useServices();
  const results = useQueries({
    queries: partners.map((saved) => ({
      queryKey: boardKey(saved),
      queryFn: async () => {
        const credential = credentialOf(saved);
        if (!credential) throw new Refusal({ code: 'CODE_NOT_RECOGNISED', field: 'memberCode' });
        const board = await port.getBoard(credential);
        if ('error' in board) throw new Refusal(board.error);
        return board;
      },
      // A refused code stays refused. Asking again would only use up tries.
      retry: false,
      retryOnMount: false,
      refetchInterval: (query: { state: { error: unknown } }) =>
        query.state.error instanceof Refusal ? (false as const) : 30_000,
      refetchOnWindowFocus: (query: { state: { error: unknown } }) =>
        !(query.state.error instanceof Refusal),
      staleTime: 5_000,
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

export interface Sender {
  readonly send: (event: EventBody) => Promise<Sent | null>;
  readonly resetCode: (memberId: string) => Promise<Required<Sent> | null>;
  readonly busy: boolean;
  readonly error: PortError | null;
  readonly clearError: () => void;
}

/** Sends events for one partner and puts the answer straight on screen. */
export function useSender(partnerCode: string): Sender {
  const { port, newId: makeId } = useServices();
  const saved = useSavedPartners().find((p) => p.partnerCode === partnerCode);
  const client = useQueryClient();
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
      client.setQueryData(boardKey(saved), sent.board);
    }
    return sent;
  }

  return {
    busy,
    error,
    clearError: () => {
      setError(null);
    },
    send: (event) =>
      deliver(JSON.stringify(event), (credential, id) => port.send(credential, id, event)),
    resetCode: (memberId) =>
      deliver(`reset ${memberId}`, (credential, id) =>
        port.resetMemberCode(credential, id, memberId),
      ),
  };
}
