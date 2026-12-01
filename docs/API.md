# Gov Dashboard REST API — v1 contract

Base URL: `http://localhost:5000/api/v1`
All bodies are JSON (`Content-Type: application/json`) except file uploads (multipart).
JSON keys are **camelCase**; DB columns are snake_case. Dates `YYYY-MM-DD`, timestamps ISO-8601.
The API never returns HTML — clients (web + future mobile) render everything, including Marathi digits.
Feature inventory this contract implements: [`PARITY.md`](PARITY.md).

## Conventions

### Auth
- Stateless **Bearer JWT**: `Authorization: Bearer <accessToken>` (15 min).
- Long-lived **refresh token** (30 days, opaque, stored hashed, one per device), rotated on every refresh; reuse of an old token revokes all the user's sessions.
- Identical for web and mobile — no cookies.

### Envelopes
Success `{ "success": true, "data": …, "meta": {…}, "message": "…" }`
List `meta = { page, limit, total, filtered, active, inactive }`
Error `{ "success": false, "error": { "code", "message", "details": [ { "field", "message" } ] } }`
Codes: `VALIDATION_ERROR`(422) `BAD_REQUEST`(400) `UNAUTHORIZED`(401) `INVALID_CREDENTIALS`(401) `TOKEN_EXPIRED`(401 → refresh and retry) `FORBIDDEN`(403) `NOT_FOUND`(404) `CONFLICT`(409) `RATE_LIMITED`(429) `INTERNAL_ERROR`(500).
`details[].field` is always the camelCase request field name.

### List query params (every list endpoint)
`page` · `limit` (≤1000) · `search` · `sort` (camelCase) · `order` (`asc|desc`) · `status` (`active|inactive|all`) + endpoint filters.

### Permissions
Each route checks a **module key** × **action** (`list|create|edit|view|delete|toggle`). Role `master-super-admin` bypasses.

---

## Health
`GET /health` (public)

## Auth
| Method | Path | Body | Returns |
|---|---|---|---|
| POST | `/auth/login` | `{ login, password, deviceName? }` — login = **email**, username or mobile | `{ user, permissions, tokens: { accessToken, refreshToken, expiresIn, tokenType } }` |
| POST | `/auth/refresh` | `{ refreshToken }` | `{ tokens }` |
| POST | `/auth/logout` | `{ refreshToken }` | `{}` |
| GET | `/auth/me` | — | `{ user, permissions }` |
| POST | `/auth/change-password` | `{ currentPassword, newPassword }` | `{}` |

`user.mustChangePassword` is true for CSV-imported users still on the default password.
`permissions = { [moduleKey]: { list, create, edit, view, delete, toggle } }`; super admin gets `{ "*": all true }`.

## Modules (privilege catalogue)
`GET /modules` → `[ { id, key, title, titleMr, url, groupKey, privilegeFor, srNo, isLegacy, sortOrder } ]`
- Panel modules (`isLegacy:false`): `dashboard, privileges, grampanchayat, users, financial-year, milkat-type, malmatta-wapar, kar-exempted-building, readyreckoner-part-type, light-water-tax, fund-name, tax-type, khate-type, mukhya-lekhashirsh, up-lekhashirsh, depreciation-rate, construction-rate`
- Legacy e-Gram modules (`isLegacy:true`, 89 rows): `groupKey` ∈ `masters, namuna_1, namuna_7, namuna_8, namuna_9, namuna_10, namuna_12`; `key` = `legacy-<legacyId>`; `url`/`privilegeFor` may be empty (section rows).

## Dashboard
`GET /dashboard/summary` → `{ grampanchayats, users, activeUsers, inactiveUsers, verificationPending, roles, divisions, districts, blocks, usersByRole: [ { roleId, roleName, roleNameMr, count } ], monthly: { users: [ { month: 'YYYY-MM', count } ], grampanchayats: [ … ] }, weekly: { users: { thisWeek, lastWeek }, grampanchayats: { thisWeek, lastWeek } } }`
`monthly` = new records per month for the last 6 months (oldest first); `weekly` = new records in the last 7 days vs the 7 before. User counts exclude the super admin account.
Also: `weekly.logins` / `weekly.masterEntries` (`{ thisWeek, lastWeek }`), `loginsByDay: [ { day: 'YYYY-MM-DD', logins, users } ]` (last 7 days; a login = a new session, token refreshes are not counted), `topDistricts: [ { districtId, nameEn, nameMr, grampanchayats, activeGrampanchayats, users, gpsWithUsers } ]` (top 6 by GP count), `recentActivity: [ { type: 'user'|'grampanchayat'|'login', id, title, subtitle, at, lgdCode?, device?, userId? } ]` (latest 8). Day boundaries use `DB_TIMEZONE` (default +05:30).

## Pincode lookup
`GET /pincode/:pincode` (6 digits) → `{ pincode, state, district, taluka, offices: [ "Office name", … ] }` — 404 if unknown. Any authenticated user.

## Geography
`GET /divisions` · `GET /districts?divisionId=` · `GET /blocks?districtId=` (omit filter for all)
`Division = { id, nameEn, nameMr, lgdCode }` · `District = { …, divisionId }` · `Block = { …, districtId }`

## Grampanchayats (module `grampanchayat`)
| Method | Path | Notes |
|---|---|---|
| GET | `/grampanchayats` | paginated; filters `divisionId`, `districtId`, `blockId` |
| GET | `/grampanchayats/options?blockId=&search=` | `[ { id, nameEn, nameMr, lgdCode } ]` ≤50 |
| GET | `/grampanchayats/:id` | `Grampanchayat` |
| POST | `/grampanchayats` | `GpInput` |
| PUT | `/grampanchayats/:id` | `GpInput` |
| PATCH | `/grampanchayats/:id/status` | `{ isActive }` |
| DELETE | `/grampanchayats/:id` | soft delete |

`GpInput = { nameEn, nameMr, lgdCode, divisionId, districtNameEn, districtNameMr?, districtLgdCode, blockNameEn, blockNameMr?, blockLgdCode }`
District and block are matched by LGD code (else by name within the parent) and **created if missing** — same as the legacy free-text form. (`blockId` alone is also accepted instead of the 6 location fields.)
`Grampanchayat = { id, lgdCode, nameEn, nameMr, isActive, blockId, block, district, division, userCount, createdAt }`

## Users (module `users`)
| Method | Path | Notes |
|---|---|---|
| GET | `/users` | paginated; filters `roleId`, `grampanchayatId`, `verification` (`pending|verified`) |
| GET | `/users/stats?grampanchayatId=` | `{ total, active, inactive, verificationPending }` |
| GET | `/users/check-availability?email=&mobile=&excludeId=` | `{ emailTaken, mobileTaken }` |
| GET | `/users/:id` | `User` |
| POST | `/users` | `UserInput` + `password` |
| PUT | `/users/:id` | `UserInput` (+ optional `password`) |
| PATCH | `/users/:id/status` | `{ isActive }` |
| PATCH | `/users/:id/verification` | `{ isVerified }` |
| POST | `/users/:id/profile-pic` | multipart `file` (jpg/png/webp ≤2 MB) → `{ profilePicUrl }` |
| DELETE | `/users/:id` | soft delete |
| GET | `/users/import/template` | 42-column CSV template |
| POST | `/users/import` | multipart `file` (CSV) + field `roleId` → `{ created, updated, skipped, errors: [ { row, message } ] }` |

`GET /roles/options?assignable=true` → only the roles a user may be given (sarpanch, deputy-sarpanch, gram-sevak, member, operator).

```
UserInput = {
  roleId,                                  // assignable role
  gpStatus: 'single' | 'cluster',          // elected roles are forced to 'single'
  grampanchayatIds: number[],              // single → exactly 1, cluster → ≥1
  email,                                   // required, unique, login id  (replaces Surname)
  mobile,                                  // required, ^[6-9]\d{9}$, unique
  fullName,                                // required (नाव/वडिलांचे नाव/आडनाव); GP-users form sends firstName/middleName and may omit it
  firstName?, middleName?,                 // GP-users form (Last Name removed → Email)
  mothersName?, gender: 'male'|'female', maritalStatus?: 'married'|'unmarried', dob?, bloodGroup?,
  permanentAddress?, currentAddress?, whatsapp?,
  pan?, aadhaar?,
  // operator block — ignored/cleared for elected roles (the main users form requires cscId client-side):
  lgdId?, percentage?, uniqueNo?, cscId?, cscCreatedOn?, cscActive?: boolean, csc2Id?, len1?, len2?,
  bankName?, bankBranch?, bankAccountNo?, ifsc?,
  // GP-users form:
  pincode?, state?, districtName?, taluka?, officeName?, address?
}
User = UserInput (minus password) + {
  id, role: { id, slug, name, nameMr }, isElected, grampanchayats: [ { id, nameEn, nameMr, lgdCode, blockNameMr, districtNameMr, divisionNameMr } ],
  derived: { panLength, panMid, panLast, aadhaarLength, cscLength, cscMid, ifscLength, ifscLeft, ifscMid },
  profilePicUrl, isActive, isVerified, mustChangePassword, lastLoginAt, createdAt
}
```
Elected roles = `sarpanch`, `deputy-sarpanch`, `member`. List rows omit PAN/Aadhaar/bank fields.

## Roles & privileges (module `privileges`)
| Method | Path | Notes |
|---|---|---|
| GET | `/roles` | paginated (meta has active/inactive) |
| GET | `/roles/options[?assignable=true]` | `[ { id, slug, name, nameMr } ]` |
| GET | `/roles/:id` | `Role` |
| POST | `/roles` | `{ name, nameMr?, slug? }` (slug auto-generated from name if omitted) |
| PUT | `/roles/:id` | same |
| PATCH | `/roles/:id/status` | `{ isActive }` |
| GET | `/roles/:id/permissions` | one row per module (panel + legacy) `{ moduleId, moduleKey, title, titleMr, url, groupKey, privilegeFor, srNo, isLegacy, list, create, edit, view, delete, toggle }` |
| PUT | `/roles/:id/permissions` | `{ permissions: [ { moduleId, list, create, edit, view, delete, toggle } ] }` |

## Generic masters
Keys: `milkat-type`, `malmatta-wapar`, `kar-exempted-building`, `readyreckoner-part-type`, `fund-name`, `tax-type`, `khate-type`, `mukhya-lekhashirsh`, `up-lekhashirsh` (module key = master key).

`GET /masters` → catalogue **with field metadata** so clients can render forms/tables generically:
```
[ { key, title, titleMr, nameLabel,
    fields: [ { name, label, type: 'text'|'decimal'|'select'|'boolean', required, options?: [ {value,label} ],
                optionsFrom?: '<master key>', dependsOn?: ['transactionType','fundId'] } ],
    columns: [ { field, label } ] } ]
```
| Method | Path | Notes |
|---|---|---|
| GET | `/masters/:key` | paginated `MasterValue`; filters = any select field (e.g. `transactionType`, `fundId`, `mukhyaId`) |
| GET | `/masters/:key/options[?transactionType=&fundId=]` | `[ { id, name, … } ]` active |
| GET | `/masters/:key/check-name?name=&excludeId=` | `{ exists }` |
| GET/PUT/DELETE | `/masters/:key/:id` | |
| POST | `/masters/:key` | `{ name, …extra fields }` |
| PATCH | `/masters/:key/:id/status` | `{ isActive }` |

`MasterValue = { id, name, nameEn, sortOrder, isActive, createdAt, updatedAt, …extra }`
Extra fields:
- `milkat-type`: `minRate`\*, `maxRate`\*, `constructionRate`\* (decimals)
- `mukhya-lekhashirsh`: `transactionType`\* (`jama|kharch`), `fundId`\* (→ fund-name) + `fund: {id,name}`
- `up-lekhashirsh`: `transactionType`\*, `fundId`\*, `mukhyaId`\* (must match type+fund), `accountHeadNo`\* (`^[a-zA-Z0-9_.-]+$`), `isOther` (bool) + `fund`, `mukhya`

## Light & health tax — आरोग्य व दिवाबत्ती कर (module `light-water-tax`)
| Method | Path | Notes |
|---|---|---|
| GET | `/light-water-taxes/slabs` | `[ { fromSqft: 1, toSqft: 300 }, { 301, 700 }, { 701, 9999 } ]` |
| GET | `/light-water-taxes` | paginated; filters `districtId`, `financialYearId`, `taxType` |
| GET | `/light-water-taxes/:id` | `LightWaterTax` |
| POST | `/light-water-taxes/bulk` | `{ districtId, financialYearId, resolutionDate, resolutionNo, rates: [ { taxType, fromSqft, toSqft, minRate, maxRate } ] }` upsert → `{ saved }` |
| PUT | `/light-water-taxes/:id` | `{ resolutionDate, resolutionNo, minRate, maxRate }` |
| DELETE | `/light-water-taxes/:id` | |

`LightWaterTax = { id, districtId, district:{id,nameEn,nameMr}, financialYearId, financialYear:{id,label}, resolutionDate, resolutionNo, taxType: 'arogya'|'light', fromSqft, toSqft, minRate, maxRate }`

## Financial years (module `financial-year`)
`GET /financial-years` · `GET /financial-years/options` · `POST` · `PUT /:id` · `DELETE /:id`
`FinancialYear = { id, label, startDate, endDate, isCurrent, isActive }`

## Construction rates — बांधकाम दर (module `construction-rate`)
`GET /construction-rates` (filters `financialYearId`, `districtId`, `milkatTypeId`) · `GET /:id` · `POST /construction-rates/bulk { financialYearId, districtId, rates: [ { milkatTypeId, rate*, minRate*, maxRate* } ] }` · `PUT /:id { rate, minRate, maxRate }` · `DELETE /:id`

## Depreciation rates — घसारा दर (module `depreciation-rate`)
CRUD on `/depreciation-rates` (+ `PATCH /:id/status`), filter `milkatTypeId`.
`DepreciationRate = { id, fromAge, toAge, milkatTypeId, milkatType: {id,name}, percentage, calculationValue, isActive }`
`calculationValue` defaults to `percentage / 100` when omitted. Age bands may not overlap **within the same building type**.

Bulk GP data: `npm run import:gp -- file.csv`.
