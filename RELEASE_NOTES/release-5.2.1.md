> ⚠️ **Do not deploy.** 5.2.1 ships invalid `en.json` / `hi.json` (missing comma) and renders blank pages; it was rolled back on 2026-12-01. Use 5.2.2 (`RELEASE_NOTES/release-5.2.2.md`).

# Release 5.2.1 — 2026-12-01

|                              |                                                                     |
| ---------------------------- | ------------------------------------------------------------------- |
| **Build branch deployed**    | `release-5.2.1` (Jenkins deploy source)                             |
| **Tag**                      | `v5.2.1` (immutable marker + GitHub Release)                        |
| **Baseline (previous prod)** | `v5.2.0`                                                            |
| **Commits**                  | 4 (non-merge), from `feature/meghalaya-anm-registration` (PR #750)  |
| **Author**                   | Likhith Thammegowda                                                 |

## Summary

ANMs in Meghalaya can now register themselves on the learner portal at `/meghalaya/register/anm`. They verify their phone with an OTP, enter their personal details and their place of posting (district, block, facility type and facility), and are added to the Department of Health and Family Welfare, Meghalaya with the designation `ANM_MEGHALAYA`. Two fixes found while testing ship with it: the portal now opens in the light theme unless the user chose dark, and new translations and configs show up after a deploy without the user having to close the tab.

## ✨ Features

- **Meghalaya ANM self-registration** at `/meghalaya/register/anm` (`52a4df2`).
  - Personal: first and last name (both required), gender, phone with OTP (+91), date of birth (age 18–70), qualification (list plus Other).
  - Posting: district → block → facility type → facility. A facility that is not listed can be typed in. "Deployed from" is optional.
  - Employment: Regular or Contractual. Contractual staff also pick who appointed them (NHM, MHIS, MHSSP or Other).
  - Every registration is sent with `designation: ANM_MEGHALAYA`, `role: In Service` and `roleForInService: Public Health Facility`; there is no designation field on the form (`ae1b9f3`).
  - District, block and facility lists come from the Meghalaya facility JSON on S3 (already uploaded).
  - All new strings are in both `en.json` and `hi.json`.

## 🐛 Fixes

- **Light theme by default:** the portal opened in dark mode whenever the device was set to dark. It now opens in light unless the user picked dark in the portal, and it no longer switches when the OS setting changes (`fb3cece`).
- **Stale translations after a deploy:** config and translation files (`en.json`, `hi.json`, `site.config.json`, `home.json`, `toc.json`, …) were saved in `sessionStorage` once per tab and never checked again, so an open tab showed raw keys (e.g. `SELECT_BLOCK_FIRST`) on new screens until it was closed — a hard reload did not help. Each saved copy now keeps the file's ETag / Last-Modified and is checked with the server once per page load: unchanged files come back as a cheap 304, changed files replace the copy. If the check fails, the saved copy is used. Entries in the old format are removed on startup (`ea1b938`).

## 🏗️ Build / CI / Infra

_None._

## 📚 Docs / Chore

- Specs: `meghalaya-register.component.spec.ts` (31 tests), `asset-cache-interceptor.service.spec.ts` (17 tests, rewritten), theme service.
- Release notes for 5.2.1.

## ⚠️ Deploy notes & risk

- **Pairs with ui-proxies 6.0.8**, which adds the Meghalaya OTP and `/createUser` API. Deploy ui-proxies first or together: without it the form opens but every submit fails.
- **Org:** ui-proxies defaults to the prod org `0147136950185410561469` (Department of Health and Family Welfare, Meghalaya); no env change is needed on prod.
- **Competency playlist:** its role list must include `ANM_MEGHALAYA` for registered ANMs to get their competencies.
- **Translations cache:** the first page load after the deploy re-downloads each config/translation file once (old-format cache entries are removed). After that, unchanged files are a 304.
- **Risk:** low–medium. The registration route is new. The cache change touches how every page loads its config and translation files; on any failure it falls back to the saved copy or a normal request.

## ✅ Pre-deploy checklist

- [x] Jest: meghalaya-register (31) and asset-cache-interceptor (17) pass.
- [x] Pre-push production build passed on `release-5.2.1` (`9834fbb`).
- [ ] ui-proxies `release-6.0.8` deployed first (or together).
- [ ] Smoke test: open `/meghalaya/register/anm` → district, block and facility lists load → complete one registration with a test number → the profile shows `designation: ANM_MEGHALAYA` in the Meghalaya org.
- [ ] Open the portal on a device set to dark mode → it opens in light.
- [ ] In DevTools → Network, reload: `en.json` comes back as 304 on the second load.
- [ ] Rollback ref confirmed: `release-5.2.0`.

## Release & rollback

- **Deploy source:** `release-5.2.1`, cut from `master` at `9834fbb` (merge of PR #750) and tagged `v5.2.1`. Jenkins targets the branch, not the tag.
- **Rollback:** redeploy `release-5.2.0`. The Meghalaya form disappears; ui-proxies 6.0.8 can stay.
