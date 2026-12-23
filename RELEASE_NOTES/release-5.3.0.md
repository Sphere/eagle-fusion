# Release 5.3.0 — 2026-12-23

|                              |                                                                                       |
| ---------------------------- | ------------------------------------------------------------------------------------- |
| **Build branch deployed**    | `release-5.3.0` (Jenkins deploy source)                                               |
| **Tag**                      | `v5.3.0` (immutable marker + GitHub Release)                                          |
| **Baseline (previous prod)** | `v5.2.9`                                                                              |
| **Commits**                  | 3 (non-merge): the feature and two notes commits (`feature/up-anm-ehrms-registration`) |
| **Author**                   | Likhith Thammegowda                                                                   |

## Summary

UP ANMs now register with their **e-HRMS ID**, as UP asked before the training that starts on 28 December.

The ANM enters her e-HRMS ID and the form shows her details from UP's e-HRMS data: name, mobile number (masked), service type, district, block and facility. She checks them, confirms, and enters the OTP sent to her e-HRMS mobile number. She no longer types her details, so they always match UP's records. An ANM who already has an account keeps it: her profile is updated, or moved to the right UP org.

The Private ANM option has been removed at UP's request. The OTP screen, shared by the BNRC, MP and UP forms, has a cleaner centred layout.

Needs ui-proxies **6.0.20** (already released).

## ✨ Features

- **e-HRMS registration for UP Government ANMs** (`7d727a3`).
  - New `EhrmsLookupService` calls `POST /apis/public/v8/upsmfUserCreation/ehrms/lookup`; the form shows the details as a read-only card, or the reason it cannot continue: code not found, record incomplete (with the missing fields), service unavailable.
  - The first Submit looks the code up; "Confirm & Submit" sends the OTP.
  - Name: a leading title (KM, SMT…) is dropped; the first word is the first name, the rest the last name (empty for one-word names).
  - The mobile number and date of birth arrive masked; the OTP calls carry the e-HRMS ID, and ui-proxies sends the OTP to the e-HRMS number and creates or updates the account from e-HRMS data.
  - On localhost the form previews with sample data and never sends an OTP; `?ehrmsMock=0` uses the real lookup, `?ehrmsMock=1` the sample data.
- **Private ANM option removed** (`7d727a3`). The form opens on the Government path. `UP_PRIVATE_ANM_ENABLED` in `upsmf-register.component.ts` brings it back.
- **OTP screen restyled** (`7d727a3`): centred card with an SMS icon, large centred OTP box (number keypad and SMS autofill on phones), full-width Submit. Texts, behaviour and ids unchanged. Meghalaya keeps its own layout.

## 🐛 Fixes

_None._

## 🏗️ Build / CI / Infra

_None._

## 📚 Docs / Chore

- New and changed e-HRMS strings in `en.json` and `hi.json`.
- New spec `ehrms-lookup.service.spec.ts`; e-HRMS cases in the UP form and OTP screen specs.
- Release notes for 5.3.0.

## ⚠️ Deploy notes & risk

- **Deploy ui-proxies 6.0.20 first** (`release-6.0.20`). With 6.0.18 or older, the lookup route does not exist and every Government ANM sees "service unavailable".
- **e-HRMS data is a one-time load (23 Dec 2026, 30,656 ANMs).** ANMs added to e-HRMS later show "code not found" until the data is loaded again.
- **Incomplete records cannot register:** 36 ANMs with service type AD HOC / OUTSOURCED / REPLACEMENT (org not yet decided by UP) and 37 with an invalid mobile number.
- **Translations are cached in `sessionStorage`:** an open tab can show raw key names until it is closed.
- **Risk:** medium for the UP form (new flow); low elsewhere (the OTP screen restyle is CSS and layout only).

## ✅ Pre-deploy checklist

- [x] `feature/up-anm-ehrms-registration`: `yarn test` 317/317 suites, 7123 tests.
- [x] Production build (`yarn run build:local`) passes.
- [ ] ui-proxies `release-6.0.20` deployed.
- [ ] Smoke test after deploy: `/uttarpradesh/register` → enter a known e-HRMS ID → details card with masked mobile; an unknown ID → "not found"; the OTP screen shows the new card.
- [ ] Jenkins build of `release-5.3.0` passes.
- [ ] Rollback ref confirmed: `release-5.2.9`.

## Release & rollback

- **Deploy source:** `release-5.3.0`, cut from `master` after this PR merges, and tagged `v5.3.0`. Jenkins targets the branch, not the tag.
- **Rollback:** redeploy `release-5.2.9`. The old UP form returns (typed details, Private option). With ui-proxies 6.0.20 still deployed, a Government ANM's account is then created on her e-HRMS mobile number, not the one she typed.
