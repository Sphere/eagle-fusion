# Release 5.2.7 — 2026-12-03

|                              |                                                                        |
| ---------------------------- | ---------------------------------------------------------------------- |
| **Build branch deployed**    | `release-5.2.7` (Jenkins deploy source)                                |
| **Tag**                      | `v5.2.7` (immutable marker + GitHub Release)                           |
| **Baseline (previous prod)** | `v5.2.6`                                                               |
| **Commits**                  | 2 (non-merge): the change and these notes (`feature/meghalaya-others-option`) |
| **Author**                   | Likhith Thammegowda                                                    |

## Summary

On the Meghalaya ANM registration form, the block and facility type lists now end with "Others". The block and facility list the state shared has been reconciled, but officials on the ground may not know the new names yet. Anyone whose block or facility type isn't listed can pick "Others" and type it. The typed value is saved and marked as typed, so these registrations can be found and checked against the state list later. Registrations picked from the list look and work as before.

## ✨ Features

- **"Others" for block and facility type** on `/meghalaya/register/anm` — `meghalaya-register.component.{ts,html}` (`8225d8e`).
  - **Block:** "Others" is the last option once a district is chosen; picking it shows "Type your block". A typed block has no facility list, so every facility type is offered and the facility name is typed.
  - **Facility type:** "Others" is the last option once a block is chosen; picking it shows "Type your facility type", and the facility name is typed.
  - The typed text is sent in `block` / `facilityType`, with `blockOthers` / `facilityTypeOthers` = `"Others"`. `facilityNameOthers` = `"Others"` whenever the facility is typed, including the existing "My facility is not in the list". `facilityCode` is `""` for a typed facility. This is the same convention as the MP and BNRC forms.
  - Typed values follow the existing place-name rules (required, letters/digits, up to 120 characters). Switching back to a listed value clears the typed one.
  - New key `ENTER_FACILITY_TYPE` in `en.json` and `hi.json`; the option label reuses the existing `Others` key.

## 🐛 Fixes

_None._

## 🏗️ Build / CI / Infra

_None._

## 📚 Docs / Chore

- `meghalaya-register.component.spec.ts`: the existing request test now covers the three flags. There are 3 new tests: typed block, type and facility; typed type with a listed block; required and reset behaviour of the typed fields. 36 tests pass.
- Release notes for 5.2.7.

## ⚠️ Deploy notes & risk

- **Deploy ui-proxies `release-6.0.13` first.** The 6.0.12 proxy rejects fields it doesn't know (`blockOthers` …), so this form against the older proxy fails every registration with a validation error.
- **Data lake:** the flags reach `meghalaya_registration_data` once DevOps adds `block_others`, `facility_type_others` and `facility_name_others` (DDL in ui-proxies 6.0.13 notes). Before that they're saved on the profile only.
- **Translations are cached in `sessionStorage`:** an open tab keeps the old strings until it's closed.
- **Risk:** low. Only the Meghalaya registration page changes; picking from the list sends the same values as before, plus three empty flags.

## ✅ Pre-deploy checklist

- [x] `npx jest src/app/routes/meghalaya-register`: 36 passing.
- [x] Checked in a browser on the dev build (1280px and 396px) against the production facility list: block **Others**, facility type **Others**, both, and all-from-list send the expected values; the "required" message shows for an empty typed field; no sideways scroll on phone.
- [ ] Pre-push production build passes for `feature/meghalaya-others-option`.
- [ ] ui-proxies `release-6.0.13` deployed.
- [ ] Jenkins build of `release-5.2.7` passes.
- [ ] Smoke test: register a test number with block **Others**; the profile shows the typed block.
- [ ] Rollback ref confirmed: `release-5.2.6`.

## Release & rollback

- **Deploy source:** `release-5.2.7`, cut from `master` after this PR merges, and tagged `v5.2.7`. Jenkins targets the branch, not the tag.
- **Rollback:** redeploy `release-5.2.6`. The form loses the "Others" options; registrations made with them stay valid.
