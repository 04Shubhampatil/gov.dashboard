import axios from 'axios';
import { API_BASE } from '../api/client';
import { tokenStore } from '../api/tokenStore';

let sent = 0;

/** Tells the server about an error of a page, so it shows in the super admin's Error नोंदी. At most five per page load. */
export function reportError(err) {
  const token = tokenStore.getAccess();
  // failed API calls are recorded by the server itself
  if (!token || sent >= 5 || err?.isAxiosError) return;
  sent += 1;
  const message = String(err?.message || err || '').slice(0, 500);
  if (!message || message.startsWith('ResizeObserver loop')) return;
  axios
    .post(
      `${API_BASE}/client-errors`,
      { message, stack: String(err?.stack || '').slice(0, 6000), path: window.location.pathname },
      { headers: { Authorization: `Bearer ${token}` } },
    )
    .catch(() => {});
}

/** Errors outside React: event handlers, timers, forgotten promises. */
export function watchErrors() {
  window.addEventListener('error', (e) => e.error && reportError(e.error));
  window.addEventListener('unhandledrejection', (e) => reportError(e.reason));
}
