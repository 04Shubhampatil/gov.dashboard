const { MASTERS } = require('./masters');
const LEGACY = require('../db/data/legacyModules');

/**
 * Permission catalogue.
 * - Panel modules: every protected route of this API is checked against one of these keys.
 * - Legacy modules: the 89 e-Gram modules from the legacy privilege matrix (groups masters,
 *   namuna_1 … namuna_12). Privileges on them are stored and returned so other e-Gram apps
 *   (gram-sevak panel, mobile app) can enforce them.
 */
const PANEL = [
  { key: 'dashboard', title: 'Dashboard', titleMr: 'डॅशबोर्ड', url: '/dashboard', groupKey: 'general' },
  { key: 'privileges', title: 'User Privileges', titleMr: 'वापरकर्ता अधिकार', url: '/privileges', groupKey: 'panel-masters' },
  { key: 'grampanchayat', title: 'Grampanchayat', titleMr: 'ग्रामपंचायत', url: '/masters/grampanchayat', groupKey: 'panel-masters' },
  { key: 'users', title: 'Grampanchayat Users', titleMr: 'ग्रामपंचायत Users', url: '/masters/users', groupKey: 'panel-masters' },
  { key: 'financial-year', title: 'Financial Year', titleMr: 'आर्थिक वर्ष', url: '/masters/financial-year', groupKey: 'dependency-masters' },
  ...MASTERS.map((m) => ({ key: m.key, title: m.title, titleMr: m.titleMr, url: `/masters/${m.key}`, groupKey: 'dependency-masters' })),
  { key: 'light-water-tax', title: 'Health & Street-light Tax', titleMr: 'आरोग्य व दिवाबत्ती कर', url: '/masters/light-water-tax', groupKey: 'dependency-masters' },
  { key: 'depreciation-rate', title: 'Depreciation Rate', titleMr: 'घसारा दर', url: '/masters/depreciation-rate', groupKey: 'dependency-masters' },
  { key: 'construction-rate', title: 'Construction Rate', titleMr: 'बांधकाम दर', url: '/masters/construction-rate', groupKey: 'dependency-masters' },
].map((m, i) => ({ ...m, privilegeFor: 'super-admin', srNo: null, isLegacy: false, legacyId: null, sortOrder: (i + 1) * 10 }));

const LEGACY_MODULES = LEGACY.map(([srNo, group, url, privilegeFor, legacyId]) => ({
  key: `legacy-${legacyId}`,
  title: privilegeFor || group,
  titleMr: null,
  url: url || null,
  groupKey: group,
  privilegeFor: privilegeFor || null,
  srNo,
  isLegacy: true,
  legacyId,
  sortOrder: 10000 + srNo,
}));

const MODULES = [...PANEL, ...LEGACY_MODULES];

const ACTIONS = ['list', 'create', 'edit', 'view', 'delete', 'toggle'];
const SUPER_ADMIN_SLUG = 'master-super-admin';
const ELECTED_ROLES = ['sarpanch', 'deputy-sarpanch', 'member'];
// Roles a user can be given: every active role in User Privileges except the super admin,
// so a role added there (e.g. admin, or a new custom role) shows up in the user forms by itself.
const isAssignableRole = (role) => Boolean(role && role.is_active && role.slug !== SUPER_ADMIN_SLUG);
// the built-in village roles (kept for reference / tests)
const ASSIGNABLE_ROLES = ['sarpanch', 'deputy-sarpanch', 'gram-sevak', 'member', 'operator'];
/** Roles of the gram panchayat (e-Gram) portal; every other role belongs to the admin panel. */
// operator is a village data-entry role (same rights as the old site's operators), so it signs in to the GP portal
const GP_ROLES = ['gram-sevak', 'sarpanch', 'deputy-sarpanch', 'member', 'operator'];
const portalOfRole = (slug) => (GP_ROLES.includes(slug) ? 'gp' : 'admin');

module.exports = { MODULES, PANEL, ACTIONS, SUPER_ADMIN_SLUG, ELECTED_ROLES, ASSIGNABLE_ROLES, GP_ROLES, portalOfRole, isAssignableRole };
