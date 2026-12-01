import { useCallback, useState } from 'react';
import { useConfirm } from '../components/ui';
import { notifySuccess, showApiError } from './notify';

/**
 * Shared list-page actions: reload counter, confirm+delete, confirm+toggle status.
 * `api` must expose `remove(id)` and/or `setStatus(id, isActive)`.
 * `nameOf(row)` gives the label used in confirm dialogs.
 */
export default function useCrud(api, nameOf = (r) => r.name) {
  const confirm = useConfirm();
  const [reloadKey, setReloadKey] = useState(0);
  const reload = useCallback(() => setReloadKey((k) => k + 1), []);

  const remove = useCallback(
    async (row) => {
      const ok = await confirm({
        title: 'नोंद हटवायची?',
        description: `"${nameOf(row) ?? ''}" ही नोंद हटवली जाईल. (This record will be deleted.)`,
        confirmLabel: 'हटवा (Delete)',
        tone: 'danger',
      });
      if (!ok) return;
      try {
        await api.remove(row.id);
        notifySuccess('नोंद हटवली');
        reload();
      } catch (err) {
        showApiError(err);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [api, confirm, reload]
  );

  const toggle = useCallback(
    async (row) => {
      const next = !row.isActive;
      const ok = await confirm({
        title: next ? 'सक्रिय करायचे?' : 'निष्क्रिय करायचे?',
        description: `"${nameOf(row) ?? ''}" — ${next ? 'Activate' : 'Deactivate'} this record?`,
        confirmLabel: next ? 'सक्रिय करा' : 'निष्क्रिय करा',
        tone: next ? 'primary' : 'danger',
      });
      if (!ok) return;
      try {
        await api.setStatus(row.id, next);
        notifySuccess(next ? 'सक्रिय केले' : 'निष्क्रिय केले');
        reload();
      } catch (err) {
        showApiError(err);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [api, confirm, reload]
  );

  return { reloadKey, reload, remove, toggle };
}
