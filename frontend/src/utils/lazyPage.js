import { lazy } from 'react';

const KEY = 'gd_page_reload';
const store = {
  get: () => { try { return sessionStorage.getItem(KEY); } catch { return '1'; } },
  set: () => { try { sessionStorage.setItem(KEY, '1'); } catch { /* storage unavailable */ } },
  clear: () => { try { sessionStorage.removeItem(KEY); } catch { /* storage unavailable */ } },
};

/**
 * A page that is downloaded only when it is opened.
 * After a new version is put live, a tab opened earlier asks for page files that no longer exist; then the site is
 * loaded again, once.
 */
export default function lazyPage(load) {
  return lazy(async () => {
    try {
      const page = await load();
      store.clear();
      return page;
    } catch (err) {
      if (!navigator.onLine || store.get()) throw err;
      store.set();
      window.location.reload();
      return new Promise(() => {});
    }
  });
}
