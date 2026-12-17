/* Server requests that the desk reads (not the Realtime tables): TanStack Query keeps the result, the loading and error
 * state, and repeats a request that failed on the network or the server. */
import { QueryClient } from '@tanstack/react-query';
import { FnError } from '@/live/api';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Repeat once after a network or server error. A refused request (PIN, sign-in, bad input) is not repeated:
      // a repeat would ask for the PIN again.
      retry: (n, e) => n < 1 && !(e instanceof FnError && e.status !== undefined && e.status < 500),
      refetchOnWindowFocus: false,
      staleTime: 30_000,
    },
  },
});

export const errorText = (e: unknown) => (e ? (e as Error).message : '');
