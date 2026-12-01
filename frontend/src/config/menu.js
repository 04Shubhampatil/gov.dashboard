import {
  BookOpen,
  BookOpenCheck,
  Building2,
  Droplets,
  FileText,
  Hammer,
  Home,
  Landmark,
  LayoutDashboard,
  LayoutGrid,
  Layers,
  Map,
  Percent,
  Receipt,
  ShieldCheck,
  Tag,
  Users,
  Wallet,
} from 'lucide-react';
import { MASTER_TITLES } from './masters';

/**
 * Sidebar config. A section is a collapsible pill header (`icon`) holding a flat list of links
 * `{ label, en, to, icon, module }`; `bare: true` renders the links without a header.
 * `module` is the permission key — links the role cannot `list` are hidden. `null` = any signed-in user.
 * Order and labels follow the legacy panel.
 */
const m = (key, icon) => ({ label: MASTER_TITLES[key], to: `/masters/${key}`, icon, module: key });

export const MENU = [
  {
    section: 'डॅशबोर्ड',
    bare: true,
    items: [{ label: 'डॅशबोर्ड', en: 'Dashboard', to: '/dashboard', icon: LayoutDashboard, module: null }],
  },
  {
    section: 'मास्टर्स',
    icon: LayoutGrid,
    items: [
      { label: 'User Privileges', en: 'Roles & permissions', to: '/privileges', icon: ShieldCheck, module: 'privileges' },
      { label: 'ग्रामपंचायत', en: 'Grampanchayats', to: '/masters/grampanchayat', icon: Landmark, module: 'grampanchayat' },
      { label: 'ग्रामपंचायत Users', en: 'Users', to: '/masters/users', icon: Users, module: 'users' },
    ],
  },
  {
    section: 'अवलंबित्व मास्टर्स',
    icon: Layers,
    items: [
      m('milkat-type', Home),
      m('malmatta-wapar', Building2),
      m('kar-exempted-building', FileText),
      m('readyreckoner-part-type', Map),
      m('light-water-tax', Droplets),
      m('fund-name', Wallet),
      m('tax-type', Receipt),
      m('khate-type', Tag),
      { label: 'घसारा दर', en: 'Depreciation rate', to: '/masters/depreciation-rate', icon: Percent, module: 'depreciation-rate' },
      { label: 'बांधकाम दर', en: 'Construction rate', to: '/masters/construction-rate', icon: Hammer, module: 'construction-rate' },
      m('mukhya-lekhashirsh', BookOpen),
      m('up-lekhashirsh', BookOpenCheck),
    ],
  },
];

/** Flat list of every link (used by the global search and the page title lookup). */
export const ALL_LINKS = MENU.flatMap((s) => s.items.map((it) => ({ ...it, section: s.bare ? undefined : s.section })));
