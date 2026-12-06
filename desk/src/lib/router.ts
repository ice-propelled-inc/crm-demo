/* Hash router: works from any static folder (GitHub Pages) and keeps the original links (#/data, #/live...). */
import { useSyncExternalStore } from 'react';

export type View =
  | 'overview' | 'live' | 'conversations' | 'tasks' | 'appointments' | 'schedule' | 'assistant' | 'data' | 'users' | 'phone';

const VIEWS: View[] = ['overview', 'live', 'conversations', 'tasks', 'appointments', 'schedule', 'assistant', 'data', 'users', 'phone'];

const current = () => location.hash.replace(/^#\/?/, '');
const subscribe = (cb: () => void) => { window.addEventListener('hashchange', cb); return () => window.removeEventListener('hashchange', cb); };

export function parseRoute(path: string): { view: View; sub: string } {
  const [head, sub = ''] = path.split('/');
  const view = (VIEWS as string[]).includes(head) ? (head as View) : 'overview';
  return { view, sub };
}

export function useRoute() {
  const path = useSyncExternalStore(subscribe, current);
  return parseRoute(path);
}

export function navigate(path: string) {
  if (current() !== path) location.hash = `#/${path}`;
}

export const currentView = () => parseRoute(current()).view;
