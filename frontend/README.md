# Gov Dashboard — Frontend (React)

React 18 + Vite + Tailwind CSS v4 admin dashboard for the e-Gram Panchayat system. Talks only to the REST API in `../backend` (contract: `../docs/API.md`).

## Run

```bash
npm install
npm run dev        # http://localhost:5173  (proxies /api -> http://localhost:5000)
npm run build      # production build in dist/
```

Copy `.env.example` to `.env` to point at another API (`VITE_API_URL`). Dev login (seeded by the backend): `superadmin` / `Admin@123`.

## Stack

Tailwind CSS 4 (`@tailwindcss/vite`, tokens in `src/index.css` `@theme`), lucide-react icons, sonner toasts, react-select (Tailwind-themed), SheetJS (lazy-loaded) for Excel export. Light/dark theme with a toggle (saved in localStorage).

## Layout

```
src/
  api/                 one module per REST resource + axios client (Bearer token, auto refresh) — UI-free, mirrorable in a mobile app
  context/             AuthContext (user, permissions, can(module, action)), ThemeContext (dark mode)
  config/              sidebar menu (sections/groups/icons) + master titles
  components/ui/       Button, IconButton, Input, Textarea, NativeSelect, Select, FormField, Card, Badge, Drawer, Modal,
                       ConfirmProvider/useConfirm, Skeleton, EmptyState, Tabs, Switch, Checkbox, StatCard, Pagination
  components/layout/   AppShell, Sidebar (icon rail + mobile drawer), Topbar (breadcrumbs, search, theme, user menu), PageHeader, Logo
  components/          DataTable (server-side; CSV/Excel/PDF), RowActions, DetailList, MetaSelect
  components/users/    GpRow, UserDetail, ImportUsersModal, FormSection
  pages/               Login, Dashboard, Profile, Privileges, Grampanchayat, GpUsers, Users, LightWaterTax, ConstructionRate, DepreciationRate, MasterPage (9 metadata-driven masters)
  utils/               marathi digits, validation rules, userFields (derived PAN/CSC/IFSC), notify, exports, useForm / useCrud / useGeo hooks
```

Routes: `/login`, `/dashboard`, `/profile`, `/privileges`, `/masters/grampanchayat`, `/masters/grampanchayat/:id/users`, `/masters/users`, `/masters/light-water-tax`, `/masters/construction-rate`, `/masters/depreciation-rate`, `/masters/:key` (generic masters rendered from `GET /masters` field metadata).

Feature inventory: `../docs/PARITY.md`. Optional `VITE_EPR_LOGIN_URL` shows the header "EPR login" button.
