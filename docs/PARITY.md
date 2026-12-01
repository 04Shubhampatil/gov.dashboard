# Feature parity: legacy super-admin panel → new app

Captured by crawling every page of `egram.trueland.in/master-super-admin` (Nov 2026).
Rule: **every legacy feature, field, workflow and permission is kept**; only the UI is redesigned.
One deliberate change requested by the owner: **Surname (Last Name) is replaced by Email** (see §9).

Legend: ✅ already built · 🔧 built but must change · ➕ missing, must add

---

## 1. Shell (all pages)
| Legacy | New |
|---|---|
| Sidebar: मास्टर्स → User Privileges; मास्टर्स ▸ ग्रामपंचायत, ग्रामपंचायत Users; अवलंबित्व मास्टर्स ▸ ड्रॉपडाउन मास्टर्स ▸ 12 masters | ✅ same entries (grouped, modern) |
| Header: menu toggle, role title "सुपर ॲडमिन", messages icon, notifications icon, **EPR login** button, profile menu (Profile / Logout) | ✅ + ➕ EPR login button (URL from `VITE_EPR_LOGIN_URL`) |
| Breadcrumb + green title bar on every page | ✅ (PageHeader with breadcrumbs) |
| Every list: server-side paging, search, sort, lengths 10/25/50/100/200/500/600/750, **Excel export**, Marathi serial numbers | ✅ |
| Edit (pencil) + View (eye) on every row; view opens a read-only detail panel with "बाहेर" | ✅ edit drawer + view panel |
| Home `/master-super-admin` = template demo (fake sales data) | ✅ replaced by real Dashboard (not a functional loss) |
| Profile link → 404 in legacy | ✅ working Profile + change password |

## 2. User Privileges (`masters/Privileges`)
- Stat cards: Total / Active / Inactive privileges ✅
- Role list: No | Role Title | Action(edit); buttons **CSV, Excel, PDF, Column Visibility** 🔧 add CSV + PDF + column visibility
- Add/Edit role form: **Role name** only + privilege matrix 🔧 (slug auto-generated from name)
- Matrix: rows = **89 legacy modules in 7 groups** (masters, namuna_1, namuna_7, namuna_8, namuna_9, namuna_10, namuna_12) with columns Sr.No | Master Tab | URL | Privilege For | Select All | List | Create | Edit | View | Delete | Activate/Deactivate ➕ (catalogue in `backend/src/db/data/legacyModules.js`), plus this panel's own modules ✅
- Select-all per row and per column ✅

## 3. ग्रामपंचायत (`glbl-masters/grampanchayat`)
- Filters: Division → District → Block (cascading) ✅
- Table: अ.क्रं. | GP LGD Code | GP name (EN) | GP name (MR) | Taluka EN | Taluka MR | District EN | District MR | Division EN | Division MR | कृती ✅
- Row actions: edit, view, **Users** (→ GP users page) ✅ / ➕ page
- Form: GP name, GP LGD code, **Block name + Block LGD code, District name + District LGD code, Division** (all required, free text) 🔧 accept new block/district by name+LGD (upsert), not only picking an existing block
- View: GP LGD, GP name, Block LGD, Block name, District LGD, District name, Division ✅

## 4. GP Users page (`gpUser/{gp}`) ➕ whole page
- Title "Users List – {Division} | {District} | {GP}"
- Stat cards: **Total Users, Active Users, Inactive Users, Verification Pending**
- Table: Sr. No. | User | Role | Contact No (+ edit), Excel
- "Add New User" (slide-over) form: **First Name\*, Middle Name, ~~Last Name\*~~ → Email\***, Pincode\* (lookup fills **State, District, Taluka** read-only + **Office Name** dropdown of post offices), Address\*, **Profile pic** (upload), Birth Date\*, Gender\* (Male/Female), Password\* (create only), Contact\* (6-9 + 9 digits), User Role\* (Sarpanch, Deputy Sarpanch, Gram Sevak, Member, Operator)
- Email and mobile must both be unique ("Email Already register" / "Mobile Already register")
- New user is mapped to that GP

## 5. ग्रामपंचायत Users (`gpAllUser`) 🔧 form far larger than built
- Buttons: नवीन वापरकर्ता माहिती जोडा, युजर्स आयात करा (Import CSV)
- Table: Sr No | User | Role | Assigned GPs (bulleted, "Not Assigned" red) | Contact | Action ✅
- Form fields (exact):
  - Role\* — only Sarpanch, Deputy Sarpanch, Gram Sevak, Member, Operator
  - **GP status (Cluster / Single)**\*
  - GP rows: Division → District → Block → GP (multi) ; **Cluster** allows "Add more GP" rows (each removable); **Single** = one GP
  - Full name (नाव/वडिलांचे नाव/आडनाव)\*, Mother's name, Gender\* (पुरुष/स्त्री), Marital status (विवाहित/अविवाहित), DOB, Blood group, Permanent address, Current address
  - Contact\* (`^[6-9]\d{9}$`), WhatsApp (auto-copies contact until edited manually)
  - PAN (upper-cased) → **auto** PAN length, PAN mid (chars 6-9), PAN last (char 10)
  - Aadhaar (digits) → **auto** Aadhaar length
  - Operator-only block (hidden for elected roles): **LGD ID, Percentage, Unique No, CSC ID\* (12 digits) → auto CSC length + CSC mid (chars 5-8), CSC ID creation date, CSC active status (सक्रिय/निष्क्रिय), CSC 2.0 ID, LEN 1, LEN 2, Bank name, Branch, Account no, IFSC (`^[A-Z]{4}0[A-Z0-9]{6}$`) → auto IFSC length, IFSC left (4), IFSC mid**
  - Email\* (unique, availability check), Password\* (create; optional on edit)
- Rules: role **Sarpanch / Deputy Sarpanch / Member = elected** → GP status forced **Single**, only one GP, operator block hidden & not required. Gram Sevak / Operator → operator block shown, CSC ID required, Cluster allowed.
- View panel: all fields above incl. derived ones.
- **CSV import** modal: choose Role\* (applied to all rows) + .csv; **42 columns** (Sr.No., LGDId, Percentage, UniqueNo., Division, CSCID, LEN, MID, CSCIDCreationDate, CSCIDActiveStatus, CSC2.0ID, GramPanchayatName, Taluka, District, GPStatus, VLEName\*, Mother's Name, Gender (M/F), Maritial Status, Date Of Birth, Blood Group, Permanent Address, Current Address, Contact No., LEN 1, LEN 2, WhatsApp No., EmailID\*, PANNo., LEN PAN, MID PAN, LAST PAN, AadharCardNo., LEN Aadhar, BankName, Branch, BankAccountNo, IFSCCode, LEN IFSC, MID IFSC, LEFT IFSC, CSCID); **upsert by email**; repeated email rows = cluster (extra GPs mapped); GP matched by **LGDId**; new users get default password **123456** (flagged to change); modal shows these rules.

## 6. Dropdown masters
| Master | Legacy fields | Status |
|---|---|---|
| मिळकत प्रकार | name\*, **किमान दर\*, कमाल दर\*, बांधकाम दर\*** ; table name/min/max/rate | 🔧 add 3 rate fields |
| मालमत्ता वापर | name\* | ✅ |
| करातून सुट/करपात्र जमिनी व इमारती | name\* | ✅ (title updated) |
| रेडीरेकनर प्रमाणे भाग/उपविभाग | name\* | ✅ |
| आरोग्य व दिवाबत्ती कर | **District\*, Financial year\*, Resolution date\*, Resolution no\*, then min/max rate for आरोग्य and दिवाबत्ती × area slabs 1–300, 301–700, 701–9999 sq.ft**; table District / Type / Year / From sq.ft / To sq.ft / Min / Max | 🔧 becomes a rate master |
| फंडाचे नाव | name\* | ✅ |
| कर प्रकार | name\* | ✅ |
| खाते प्रकार | name\* | ✅ |
| घसारा दर | **Age from\*, Age to\*, Building type (मिळकत प्रकार)\*, Percentage\*, Calculation value\*** (=%/100) | 🔧 add building type + calculation value |
| बांधकाम दर | Year\*, District\*, then per मिळकत प्रकार: rate\*, min\*, max\* | 🔧 min/max required |
| मुख्य लेखाशीर्ष | **Transaction type (जमा/खर्च)\*, Fund (फंडाचे नाव)\*, name\*** | 🔧 add 2 fields |
| उप लेखाशीर्ष | **Transaction type\*, Fund\*, Main head\* (filtered by type+fund), name\*, Account head no\* + "इतर" (other) checkbox** | 🔧 add fields |

All masters: add / edit / view, duplicate-name check on blur (`*माहिती अगोदर अस्तित्वात आहे`), Excel. ✅

## 7. Validation rules carried over
`marathiAlphanumbericwithdash`, `marathiAlphaNumberic`, `marathiTextWithBrackets`, `numberCharacter`, `email`, `mobileNumber ^[6-9]\d{9}$`, `pan`, `aadhar 12 digits`, `cscid 12 digits`, `ifsc`, `pincode 6 digits`, floats for rates. Errors shown under the field.

## 8. Permissions
Action flags per role × module: **L**ist, **C**reate, **E**dit, **V**iew, **D**elete, **A**ctivate/Deactivate — enforced on the API for every route.

## 9. Surname → Email (owner request)
- The legacy **Last Name / आडनाव** input (GP Users form) is removed; **Email** takes its place and is required.
- No `last_name` column exists in the new schema. Email is stored lower-cased and trimmed, validated, **unique among live users**, checked live for availability, used as a **login identifier**, as the **CSV import upsert key**, and shown in user lists/details.
- The legacy "full name (नाव/वडिलांचे नाव/आडनाव)" single field on the ग्रामपंचायत Users form is a full-name field, not a surname field, and is kept.
