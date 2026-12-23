# Release 5.2.9 — 2026-12-23

|                              |                                                                                       |
| ---------------------------- | ------------------------------------------------------------------------------------- |
| **Build branch deployed**    | `release-5.2.9` (Jenkins deploy source)                                               |
| **Tag**                      | `v5.2.9` (immutable marker + GitHub Release)                                          |
| **Baseline (previous prod)** | `v5.2.8`                                                                              |
| **Commits**                  | 2 (non-merge): one fix and these notes (`fix/meghalaya-registration-closed`)          |
| **Author**                   | Likhith Thammegowda                                                                   |

## Summary

Registration through the Meghalaya form is now closed, at the client's request.

Anyone who opens the Meghalaya registration page now sees a **"Registration is closed"** message and the helpline number **8730934442** instead of the form. On a phone, tapping the number starts a call. No new accounts can be created through this form.

Nothing else changes. Existing Meghalaya users log in and learn as before.

## ✨ Features

_None._

## 🐛 Fixes

- **Meghalaya registration closed** (`5ad53f9`).
  - `/meghalaya/register` and `/meghalaya/register/anm` show a centred notice with the helpline (`tel:` link) in place of the form. It is responsive and keeps the Aastrika and NHM Meghalaya logo bar.
  - When closed, the page loads no facility file and never calls `meghalayaSendOtp` or `meghalayaRegistration`.
  - One flag, `MEGHALAYA_REGISTRATION_CLOSED` in `meghalaya-register.component.ts`, reopens the form when set to `false`. The helpline is `MEGHALAYA_HELPLINE`.

## 🏗️ Build / CI / Infra

_None._

## 📚 Docs / Chore

- New keys `MEGHALAYA_REGISTRATION_CLOSED_TITLE`, `MEGHALAYA_REGISTRATION_CLOSED_MESSAGE`, `HELPLINE_NUMBER` in `en.json` and `hi.json`.
- Meghalaya specs: the existing form specs now run with the form reopened, and three new specs cover the closed state.
- Release notes for 5.2.9.

## ⚠️ Deploy notes & risk

- **Frontend only.** The ui-proxies Meghalaya registration API still accepts requests sent to it directly. Closing it there is a separate ui-proxies change, if needed.
- **Translations are cached in `sessionStorage`:** an open tab can show the raw key names until it is closed. New visitors see the text.
- **Risk:** low. Only the Meghalaya registration page changes.

## ✅ Pre-deploy checklist

- [x] `fix/meghalaya-registration-closed`: `yarn test` 316/316 suites, 7084 tests.
- [ ] Production build passes (pre-push hook).
- [ ] Smoke test after deploy: `/meghalaya/register/anm` shows the closed notice and helpline; the helpline button dials on a phone.
- [ ] Jenkins build of `release-5.2.9` passes.
- [ ] Rollback ref confirmed: `release-5.2.8`.

## Release & rollback

- **Deploy source:** `release-5.2.9`, cut from `master` after this PR merges, and tagged `v5.2.9`. Jenkins targets the branch, not the tag.
- **Rollback:** redeploy `release-5.2.8`. The Meghalaya form opens again.
