import { useEffect, useRef, useState } from 'react';
import { Smartphone } from 'lucide-react';
import { Button } from '../ui';

const REFRESH_MS = 30000;

/**
 * Entries made in the mobile app that wait for approval in one नमुना ८ list (backend egram/appEntries.js).
 * Counts them on load, every 30 s and when the window comes back into view; `onNew` reloads the list when the number changes.
 * `only` / `setOnly` switch the list between all rows and just the waiting ones.
 */
export default function PendingAppBar({ api, reloadKey, only, setOnly, onNew }) {
  const [count, setCount] = useState(0);
  const last = useRef(null);
  const cb = useRef(onNew);
  cb.current = onNew;

  useEffect(() => {
    let live = true;
    const load = (first) =>
      api.list({ status: 'pending', page: 1, limit: 1 })
        .then((r) => {
          if (!live) return;
          const n = r.meta.pending ?? 0;
          if (!first && last.current !== null && n !== last.current) cb.current?.();
          last.current = n;
          setCount(n);
          if (!n) setOnly(false);
        })
        .catch(() => {}); // the list itself reports errors
    load(true);
    const again = () => { if (!document.hidden) load(false); };
    const timer = setInterval(again, REFRESH_MS);
    window.addEventListener('focus', again);
    return () => {
      live = false;
      clearInterval(timer);
      window.removeEventListener('focus', again);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, reloadKey]);

  if (!count) return null;
  return (
    <div role="status" className="mb-4 flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 sm:flex-row sm:items-center sm:justify-between">
      <p className="flex items-start gap-2">
        <Smartphone className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <span>
          <b>मोबाईल ॲपमधून आलेल्या {count} नोंदी मंजुरीसाठी बाकी आहेत.</b> सक्रिय केल्यावरच त्या वापरता येतील.
        </span>
      </p>
      <Button size="sm" variant="secondary" className="shrink-0" onClick={() => setOnly(!only)}>
        {only ? 'सर्व नोंदी पहा' : 'फक्त या नोंदी पहा'}
      </Button>
    </div>
  );
}
