# "आपले सरकार" Super-Admin Dashboard — Replica Roadmap

Target analysed: `https://egram.trueland.in/master-super-admin/...` (e-Gram Panchayat admin panel, Marathi UI).
Analysed pages: खाते प्रकार (master CRUD), ग्रामपंचायत, ग्रामपंचायत Users, User Privileges, बांधकाम दर, and the `/master-super-admin` home.

---

## 0. What the original actually is (findings)

| Area | Finding |
|---|---|
| Backend | **CodeIgniter 4.6.0** (PHP). Debug toolbar visible, `csrf_test_name` token, `/public/DataAssets/...` asset path, routes like `master-super-admin/glbl-masters/master/khatetype`. |
| Frontend | Server-rendered PHP views. **Bootstrap 5** + **jQuery** + **DataTables** (server-side mode, Buttons/HTML5 Excel export via JSZip) + **Select2** + **SweetAlert2** (CDN). No React/Vue. |
| CSS | Two custom sheets: `style.css` (~300 rules, the whole theme) and `dstyle.css` (print rules, error blink, offcanvas). Everything else is stock Bootstrap. |
| Icons | **No icon font.** All icons are small SVG/PNG files: `menu.svg`, `sms.svg`, `notification.svg`, `profile.svg`, `gray-down-arrow.svg`, `down-arrow.svg`, `edit.svg`, `view.svg`, `n-line.svg`, `calender.svg`, logo `dash-logo.svg` (142×59, white rounded rect rx 13). |
| Fonts | `body { font-family: Arial, sans-serif }` overridden by Bootstrap's system-ui stack. Devanagari renders with the OS fallback. Login page uses "M PLUS 1p" and "Inter". |
| Numbers | Marathi digits (०-९) are produced **server-side** in table cells, plus a JS helper `convertToMarathiDigits()`. |
| Home page | `/master-super-admin` is an **untouched Sneat/Vuexy (Pixinvent) demo page** ("Congratulations Girish!", Total Orders 155k, etc.). It is placeholder content, not real functionality. |
| Data | ~27,952 Gram Panchayats, 15 users, 9 roles, 96 privilege rows. Table rows come back from the server as pre-rendered `<td>` HTML strings. |

---

## 1. Design tokens (exact values)

```css
:root {
  /* Brand */
  --brand:            #595FDE;   /* rgb(89,95,222)  header + sidebar-header + "namuna" chips */
  --brand-light:      #E7EEFF;   /* sidebar dropdown open/hover/active bg */
  --brand-title:      #D6E2FF;   /* sidebar section title bg */
  --brand-dark-link:  #084298;   /* .priority links / add-btn */
  --accent-blue:      #3067F2;   /* .priority span */

  /* Bootstrap defaults used as-is */
  --primary:          #0D6EFD;   /* btn-primary, EPR login pill, breadcrumb links, active pager */
  --danger:           #DC3545;   /* cancel (outline) button */
  --excel-green:      #2AAA2A;   /* DataTables Excel button */
  --csv-grey:         #959595;   /* DataTables CSV button */
  --pdf-red:          #FF4242;   /* DataTables PDF button */
  --excel-link:       #7DF675;   /* a.excel-export bg (older style) */

  /* Status bars */
  --topbar-green:     #C5FFC1;   /* page title bar bg */
  --topbar-text:      #444444;
  --orders-pink:      #F8D7DA;   /* .orders bar */
  --orders-text:      #842029;
  --month-peach:      #FFE4C6;

  /* Neutrals */
  --text:             #212529;   /* Bootstrap body */
  --sidebar-text:     #53545C;   /* rgb(83,84,92) all sidebar text */
  --muted:            #6C757D;   /* breadcrumb separator / inactive crumb */
  --muted-2:          #909090;   /* .priority li text */
  --muted-3:          #747474;   /* .uddishte text */
  --surface:          #F9F9F9;   /* sidebar <ul> bg, .priority, .uddishte */
  --surface-2:        #F5F5F5;   /* .namuna-form .sec */
  --border:           #E0E0E0;   /* dropdown left border */
  --border-2:         #D6D6D6;   /* .divivder-main */
  --border-3:         #E7E7E7;
  --border-4:         #DEE2E6;   /* Bootstrap */
  --border-form:      #AAAAAA;   /* .namuna-form outer */
  --border-table-wrap:#C1C1C1;   /* #listingData_wrapper */
  --border-input:     gray;      /* inputs in .namuna-form */
  --error:            #FE3333;   /* .err_warning */
  --error-border:     #FF1313;

  /* Shadows */
  --shadow-header:    0 1px 4px 0 rgba(0,0,0,.25);
  --shadow-card:      0 4px 8.5px 0 rgba(0,0,0,.07);
  --shadow-form:      0 0 10px 3px rgba(0,0,0,.2);

  /* Layout */
  --sidebar-w:        270px;
  --sidebar-w-collapsed: 70px;
  --header-h:         70px;
  --content-pad:      20px;
}
```

Typography scale observed:
- Header title `h2`: 18px / 400 / white
- Sidebar section title: 16px / 400 / `#53545C`
- Sidebar links & dropdown buttons: 14px / 400 / line-height 16.94px, padding `8px 10px`
- Sub-menu links: 14px, padding `5px 15px` (nested) / `6px 25px` with `border-left: 1px solid #E0E0E0`
- Page title bar text: 18px / 400 / `#444`
- Form labels (`<p>`): 17px / 400 / `#444`, required star `<span>` colour `#E32127`
- Table `th`: 16px / 700; `td`: 16px / 400; both padding 8px, `th` has 30px right pad for sort arrows
- DataTables buttons: 15px / 600, radius 6px, padding 7.5px 15px
- Buttons: Bootstrap `.btn` 16px; `.btn-area button` padding `8px 20px`, radius 5px

---

## 2. Layout anatomy

```
<body>
└─ div.dashboard (display:flex; height:100vh)
   ├─ aside.sidebar#sidebar  (fixed; 270px; white; overflow hidden)
   │  ├─ div.sidebar-header   (70px; #595FDE; centered logo 142×59)
   │  └─ nav                  (height calc(100% - 70px); overflow-y scroll; 5px custom scrollbar; padding 6px 12px)
   │     ├─ div.title > span  "मास्टर्स ▾"            (bg #D6E2FF, radius 4px, padding 8px 20px)
   │     ├─ ul.navbar-nav     (bg #F9F9F9, padding 5px 15px, margin 5px 0 10px)
   │     │  ├─ li.menu-item > a.menu-link  "User Privileges"
   │     │  └─ li > div.dropdown
   │     │       ├─ button.dropdown-button "मास्टर्स ▾"
   │     │       └─ div.dropdown-menu > div.dropdown-item > a × N
   │     ├─ div.title > span  "अवलंबित्व मास्टर्स ▾"
   │     └─ ul.navbar-nav > li > div.dropdown
   │          ├─ button.dropdown-button "अवलंबित्व मास्टर्स ▾"
   │          └─ div.dropdown-menu > div.dropdown-item
   │               ├─ button.submenu-button "ड्रॉपडाउन मास्टर्स ▾"
   │               └─ div.submenu > a × 12
   └─ div.main-content (margin-left 270px; width calc(100% - 270px); flex column)
      ├─ header.header   (fixed; top 0; 70px; #595FDE; z-index 1000; padding 15px; flex space-between)
      │  ├─ left:  button.toggle-btn#toggle-sidebar (menu.svg 25px)  +  h2 "सुपर ॲडमिन"
      │  └─ right: sms.svg | n-line.svg | notification.svg  ·  a.login "EPR login"  ·  div.dropdown (profile.svg 32px + "XYZ" ▾ → Profile / Logout)
      └─ section.content (margin-top 70px; padding 20px)
         ├─ div.breadcrumb-area > nav > ol.breadcrumb.m-0      Home / Group / Page
         ├─ div.topbar > div.title > span                      (bg #C5FFC1, 8px 20px)  ← page title
         └─ div.namuna-form.patrak                              (no border in .patrak variant)
            ├─ button#showFormButton.btn.btn-primary.mb-3      "<Entity> माहिती जोडा"
            ├─ div.viewDataDiv.divListHide  (hidden)           ← read-only detail panel (topbar + "बाहेर" back link)
            ├─ div.addFormDiv.divListHide   (hidden)           ← add/edit form card (border #DCDCDC, shadow, radius 10px, padding 20px 30px)
            │  └─ form#formadd method=post
            │     ├─ input[hidden] csrf_test_name   (class .txt_csrfname)
            │     ├─ input[hidden] recordRowId      (0 = create, >0 = update)
            │     ├─ div.row.align-items-center > div.col-lg-3 > div.form-group.mb-3 > p "Label *" + input.form-control.required[data-bind=rule]
            │     └─ div.btn-area  button "साठवणे" (primary)  button.close "रद्द करणे" (outline danger)
            └─ div.row
               ├─ div.divivder-main.mt-0.mb-3                 (1px #D6D6D6 rule)
               └─ div#listingData_wrapper                     (border #C1C1C1, radius 10px, padding 20px 25px, overflow-x scroll)
                  └─ table#listingData.table.table-striped.dataTable
```

Collapse behaviour: `#toggle-sidebar` toggles `.collapsed` on `aside` → width 70px, `h2` opacity 0, `.main-content` margin-left 70px, header width `calc(100% - 70px)`; all with `transition .3s`.

Sidebar dropdowns: plain JS in `custom.js` — click `.dropdown-button` toggles next sibling `display:block/none` and adds `.open` (bg `#E7EEFF`); `.submenu-button` toggles `.submenu`; arrow is an `<img>` rotated with `.rotate`.

---

## 3. Page inventory & routes to replicate

### 3.1 Sidebar menu (exact labels + routes)

**मास्टर्स** (section)
- `User Privileges` → `/master-super-admin/masters/Privileges`
- dropdown **मास्टर्स**
  - `ग्रामपंचायत` → `/master-super-admin/glbl-masters/grampanchayat`
  - `ग्रामपंचायत Users` → `/master-super-admin/gpAllUser`

**अवलंबित्व मास्टर्स** (section) → dropdown **अवलंबित्व मास्टर्स** → sub-dropdown **ड्रॉपडाउन मास्टर्स**
| Label | Route slug |
|---|---|
| मिळकत प्रकार | `master/milkatType` |
| मालमत्ता वापर | `master/dpdn-malmattawapar` |
| करातून सुट जमिनी व इमारती | `master/dpdn-milkatKarExmptedBuilding` |
| रेडीरेकनर प्रमाणे भाग/उपविभाग | `master/dpdn-readyreckoner_part_type` |
| आरोग्य व दिवाबत्ती कर | `master/dpdn-lightWaterTax` |
| फंडाचे नाव | `master/dpdn-fund_name_type` |
| कर प्रकार | `master/taxtype` |
| खाते प्रकार | `master/khatetype` |
| घसारा दर | `master/depriciation_rate` |
| बांधकाम दर | `master/constructionRate` |
| मुख्य लेखाशीर्ष | `master/dpdn-mukhya-lekhashirsh` |
| उप लेखाशीर्ष | `master/dpdn-up-lekhashirsh` |

(all under `/master-super-admin/glbl-masters/`)

### 3.2 Page templates (4 distinct patterns)

**A. Simple master CRUD** (खाते प्रकार, कर प्रकार, मिळकत प्रकार, all `dpdn-*`)
- Breadcrumb: `Home / नमुना क्रमांक 10 / <title>`
- One text field (`data-bind="marathiAlphanumbericwithdash"`), on-blur duplicate check `…/validateName`
- Table: `अ.क्रं. | <name> | कृती` (edit.svg + view.svg, 25px, `editRecord(base64id)` / `viewRecord(base64id)`)
- Endpoints: list `POST /master-super-admin/getKhateTypeData`, detail `POST /master-super-admin/getKhateTypeDetails`, save `POST …/taxtype/add`

**B. Rate master** (बांधकाम दर, घसारा दर)
- Form: `आर्थिक वर्ष` select, `जिल्ह्याचे नाव` select, then one rate input **per मिळकत प्रकार** (`input_rate[<id>]`, class `floatOnly`)
- Table: `अ.क्रं. | आर्थिक वर्ष | जिल्ह्याचे नाव | मिळकत प्रकार | किमान दर | कमाल दर | बांधकाम दर`

**C. Grampanchayat** (`glbl-masters/grampanchayat`)
- Breadcrumb `Home / ग्लोबल मास्टर्स / ग्रामपंचायत माहिती`
- Filter row above table: 3 Select2 dropdowns `Select Division`, `Select District`, `Select Block Name` (cascading)
- Form fields: gpName, gpLgdCode, blockName, blockLgdCode, districtName, districtLgdCode, divisionName (all required)
- Table (11 cols): अ.क्रं. | ग्रामपंचायत LGD Code | name EN | name MR | taluka EN | taluka MR | district EN | district MR | division EN | division MR | कृती (edit, view, **users** link → `/master-super-admin/gpUser/<b64id>`)
- List endpoint `POST …/glbl-masters/get-grampanchayat-DataList`

**D. Users** (`gpAllUser`)
- Two buttons: `नवीन वापरकर्ता माहिती जोडा` (primary) + `युजर्स आयात करा (Import CSV)` (success/green)
- Long form (role, GP status, division/district/block/GP multi-select with "आणखी ग्रामपंचायत जोडा", full name, mother's name, gender, marital status, DOB, blood group, addresses, contact, WhatsApp, PAN + 3 auto-calc fields, Aadhaar + auto-calc…)
- Table: `अ.क्रं. (Sr. No.) | वापरकर्ता (User) | भूमिका (Role) | ग्रामपंचायती (Assigned GPs) | संपर्क क्रमांक (Contact) | कृती (Action)` — "Not Assigned" rendered red
- Roles seen: operator, gram-sevak, deputy-sarpanch, sarpanch, admin, master-super-admin (display names ऑपरेटर, ग्रामसेवक, सरपंच, सदस्य…)

**E. Privileges** (`masters/Privileges`)
- 3 stat cards: `Total Privileges 9`, `Active Privileges 9`, `Inactive Privileges 0`
- Card "Privileges List" → "Role List" table `No | Role Title | Action` with CSV / Excel / PDF / Column Visibility buttons
- Edit opens a 96-row matrix: `Sr. No. | Master Tab | URL | Privilege For | Select All | List | Create | Edit | View | Delete | Activate/Deactivate` (630 checkboxes)

**F. Home** — Pixinvent demo placeholder. Decide: replicate the demo, or replace with real KPIs (recommended).

---

## 4. DataTables contract (server-side)

Init options used on every list page:

```js
$('#listingData').DataTable({
  processing: true, serverSide: true, iDisplayLength: 10, info: true,
  bStateSave: true, order: [0, 'desc'], responsive: true, fixedHeader: true,
  lengthMenu: [[10,25,50,100,200,500,600,750],[10,25,50,100,200,500,600,750]],
  dom: "<'row'<'col-12 mb-3'B><'col-6'l><'col-6'f>><'row'<'col-sm-12'tr>><'row'<'col-sm-6'i><'col-sm-6'p>>",
  buttons: { name: 'primary', buttons: ['excel'] },
  columnDefs: [{ targets: -1, visible: false, searchable: false }, { targets: [1], orderable: false }],
  ajax: { url: '<list endpoint>', type: 'POST', async: false,
          data: d => { d.id = ''; d[csrfName] = csrfHash; } },
  drawCallback: s => { /* reads s.json.totalInActiveRecods */ }
});
```

Request: standard DataTables params (`draw,start,length,order[],search[value]`) + `csrf_test_name`.
Response:
```json
{ "draw":"1","recordsTotal":27952,"recordsFiltered":27952,
  "totalActiveRecods":27952,"totalInActiveRecods":0,
  "data":[ ["<td>१</td>","<td>…</td>","<td><a onclick=\"editRecord('Mjc5NjQ=')\">…</a></td>"], … ] }
```
Note: rows are arrays of **pre-rendered `<td>` strings**; ids are base64 of the integer PK.

Detail/edit/view endpoints return `{ status, reocrdDetails:{…}, acftkn:{acftkname, acftknhs} }` — every AJAX response **rotates the CSRF token**, and the client writes it back into `.txt_csrfname`.

---

## 5. Build roadmap

### Phase 0 — Decide the stack (½ day)
- **Exact replica path (recommended for 1:1):** CodeIgniter 4 + MySQL + Bootstrap 5.3 + jQuery 3 + DataTables 2 (+Buttons, JSZip) + Select2 + SweetAlert2. Same libraries ⇒ identical markup, keyboard behaviour, Excel export, pagination look.
- Alternative: keep the **frontend libraries identical** but swap backend (Laravel / Node-Express / Django). The DataTables contract in §4 is the only thing the backend must honour.
- Avoid a React/Tailwind rewrite if "exact" matters — DataTables/Select2 look-and-feel is hard to clone.

### Phase 1 — Project scaffold (1 day)
1. `composer create-project codeigniter4/appstarter gov.dashboard` (or your chosen framework).
2. Folder layout to mirror: `public/DataAssets/assets/{css,js,images}`.
3. Vendor files: `bootstrap.min.css/js`, `jquery.min.js`, `dataTables.js`, `dataTables.bootstrap5.{css,js}`, `dataTables.buttons.js`, `buttons.dataTables.{css,js}`, `buttons.html5.min.js`, `buttons.print.min.js`, `jszip.min.js`, `vfs_fonts.js`, `select2.min.{css,js}`, SweetAlert2 via CDN.
4. Create `style.css` with the tokens in §1 and the component rules in §2; create `dstyle.css` (print + error blink).
5. Recreate the SVG icon set (11 files, sizes noted in §0). Draw the logo as 142×59 white rounded rect (rx 13) with the "आपले सरकार" artwork inside.
6. Enable CSRF with token name `csrf_test_name`, regenerate-per-request on.

### Phase 2 — Database (1 day)
Minimum tables (names are suggestions; mirror columns from the forms in §3):
- `roles` (9 seed rows), `privileges` (role × master_tab × {list,create,edit,view,delete,activate})
- `master_tabs` (96 rows: title, URL, privilege_for)
- `divisions`, `districts`, `blocks`, `grampanchayats` (name_en, name_mr, lgd_code, block_id) — import LGD data
- `users` (all fields in §3.2-D) + `user_grampanchayat` pivot
- `financial_years`
- Simple masters: `khate_type`, `tax_type`, `milkat_type`, `malmatta_wapar`, `kar_exempted_building`, `readyreckoner_part_type`, `light_water_tax`, `fund_name_type`, `mukhya_lekhashirsh`, `up_lekhashirsh` — each `(id, name, is_active, created_at, updated_at)`
- Rate masters: `construction_rate`, `depreciation_rate` `(year_id, district_id, milkat_type_id, min_rate, max_rate, rate)`
- Write a helper `toMarathiDigits()` (PHP + JS) — table cells, pagination counts and contact numbers all use ०-९.

### Phase 3 — Layout shell (1–2 days)
1. `layouts/main.php`: `div.dashboard > aside.sidebar + div.main-content > header.header + section.content`.
2. Build the sidebar from a **menu config array** (section → dropdown → submenu → links) so all 15 routes come from one place; mark active via current URL.
3. `custom.js`: sidebar collapse toggle, dropdown/submenu toggles, numeric-only inputs, auto-open `#exampleModal` on load.
4. Header: toggle button, role title (`सुपर ॲडमिन`), sms / notification icons separated by `n-line.svg`, `EPR login` pill, profile dropdown (Profile / Logout).
5. Verify pixel values: header 70px, sidebar 270px → 70px collapsed, content padding 20px, title bar `#C5FFC1`.

### Phase 4 — Reusable "Master CRUD" module (2 days) → covers 10 pages
1. One generic view `masters/simple_master.php` taking `{title, breadcrumb, entity_label, field_name, endpoints}`.
2. Behaviour to clone exactly:
   - `addForm()` toggles `.addFormDiv`, resets form, sets `recordRowId=0`.
   - `editRecord(b64id)` → POST details → fill inputs → smooth-scroll to form (`offset().top - 150`).
   - `viewRecord(b64id)` → shows `.viewDataDiv` with `<p>Label:</p><b>value</b>` rows and a `बाहेर` back link (down-arrow.svg rotated 90°).
   - On-blur `validate_name()` duplicate check → inserts `<div class="err_warning blink">*माहिती अगोदर अस्तित्वात आहे</div>`.
   - `validate_form()` regex map (`marathiAlpha`, `marathiAlphaNumberic`, `marathiAlphanumbericwithdash`, `number`, `decimal`, `mobileNumber`, `pincode`, `email`, `password`, `date`…) adds `.errborder` (red 1px + 3px red glow) to invalid inputs.
   - Save via AJAX → SweetAlert2 success → `table.ajax.reload()`.
3. Generic server-side DataTables controller/library producing the §4 response shape (search across name, order by id desc, Marathi digit serial numbers, base64 ids, action `<td>` partial `actionDiv.php`).
4. Register all 10 simple masters + their 3 endpoints each (`get<X>Data`, `get<X>Details`, `<x>/add`, `<x>/validateName`).

### Phase 5 — Rate masters (1 day)
- बांधकाम दर & घसारा दर: year + district selects, then one `input_rate[<milkat_type_id>]` per मिळकत प्रकार row; 7-column table.

### Phase 6 — Grampanchayat module (1–2 days)
- Cascading Select2 filters (division → district → block) that call `table.ajax.reload()` on change.
- 7-field add/edit form, 11-column bilingual table, third action icon linking to GP users page.
- Import LGD dataset (≈28k rows) with a CLI seeder.

### Phase 7 — Users module (2–3 days)
- Long form in §3.2-D, GP multi-select with "आणखी ग्रामपंचायत जोडा", PAN/Aadhaar auto-calc fields, WhatsApp "same as contact" behaviour (`data-manual-edit`).
- CSV import (Import CSV button) with a sample template download.
- Table with "Not Assigned" in red; role badge text in Marathi.

### Phase 8 — Roles & Privileges (2 days)
- Stat cards (Total / Active / Inactive) — 3 equal cards, white, light border.
- Role list table with CSV/Excel/PDF/Column-Visibility buttons (grey/green/red button colours from §1).
- Edit role → 96-row privilege matrix with "Select All" per row; persist as role_id × tab_id × flags.
- Middleware/filter that reads privileges to gate List/Create/Edit/View/Delete on every route.

### Phase 9 — Auth & home (1 day)
- Login page (`.login-sec`: left image panel with large heading, right form 70% wide, 20px labels, blue full-width button).
- Session/role filter so `/master-super-admin/*` requires `master-super-admin`.
- Home page: either copy the Pixinvent demo cards or (better) show real counts: GPs, users, roles, recent additions.

### Phase 10 — Polish & QA (1–2 days)
- Side-by-side screenshot diff at 1366×768 and 1920×1080 against the original for each page.
- Check: Devanagari rendering, Marathi digits everywhere, Excel export opens with Marathi text (UTF-8 BOM), sidebar scrollbar 5px grey, hover states (`#E7EEFF`), active pagination blue, striped rows `rgba(0,0,0,.05)`.
- Print stylesheet (`@media print` 1px black table borders).
- Remove debug toolbar in production.

---

## 6. Suggested repo layout

```
gov.dashboard/
├─ app/
│  ├─ Config/Routes.php              # all /master-super-admin routes
│  ├─ Controllers/MasterSuperAdmin/  # Dashboard, Masters, Grampanchayat, GpUser, Privileges
│  ├─ Libraries/DataTablesServer.php # §4 contract
│  ├─ Helpers/marathi_helper.php     # toMarathiDigits()
│  ├─ Models/
│  └─ Views/
│     ├─ layouts/main.php
│     ├─ partials/{sidebar,header,breadcrumb,topbar,actionDiv}.php
│     └─ master-super-admin/{dashboard,masters/*,grampanchayat/*,users/*,privileges/*}.php
└─ public/DataAssets/assets/{css/style.css, css/dstyle.css, js/custom.js, images/*.svg}
```

Estimated total: **~13–17 working days** for one developer to reach a faithful replica.
