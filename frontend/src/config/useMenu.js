import { useMemo } from 'react';
import { useAuth } from '../context/AuthContext';
import { MENU } from './menu';
import { EGRAM_SECTIONS, GP_DASHBOARD } from './egramMenu';

const isLink = (it) => Boolean(it.to);

/** Drops links the role cannot `list`, sub-headings left without links, and empty sections. */
function filterSections(sections, can) {
  return sections
    .map((s) => {
      const visible = s.items.filter((it) => !isLink(it) || can(it.module, 'list'));
      // keep a heading only if at least one link follows it before the next heading
      const items = visible.filter((it, i) => {
        if (isLink(it)) return true;
        for (let j = i + 1; j < visible.length && !visible[j].heading; j += 1) if (isLink(visible[j])) return true;
        return false;
      });
      return { ...s, items };
    })
    .filter((s) => s.items.some(isLink));
}

/**
 * Sidebar sections of the current panel. The two panels are separate:
 * - gram panchayat panel (/gp/...): the e-Gram menu only
 * - admin panel: the admin menu only
 */
export default function useMenu() {
  const { can, portal } = useAuth();

  return useMemo(() => {
    // Screens outside the privilege matrix (monthly reports, works) need the नमुना ८ right.
    const gated = EGRAM_SECTIONS.map((s) => ({ ...s, items: s.items.map((it) => (isLink(it) && !it.module ? { ...it, module: 'legacy-44' } : it)) }));
    const sections = portal === 'gp' ? [{ section: 'डॅशबोर्ड', bare: true, items: [GP_DASHBOARD] }, ...gated] : MENU;
    const filtered = filterSections(sections, can);
    const links = filtered.flatMap((s) => s.items.filter(isLink).map((it) => ({ ...it, section: s.bare ? undefined : s.section })));
    return { sections: filtered, links };
  }, [portal, can]);
}
