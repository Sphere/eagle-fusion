# Release 5.3.1 — 2026-12-24

|                              |                                                                         |
| ---------------------------- | ----------------------------------------------------------------------- |
| **Build branch deployed**    | `release-5.3.1` (Jenkins deploy source)                                 |
| **Tag**                      | `v5.3.1` (immutable marker + GitHub Release)                            |
| **Baseline (previous prod)** | `v5.3.0`                                                                |
| **Commits**                  | 2 (non-merge): the feature and these notes (`feature/up-anm-ehrms-registration`) |
| **Author**                   | Likhith Thammegowda                                                     |

## Summary

UP Government ANMs can now register with their own mobile number when it differs from the one in e-HRMS.

After she enters her e-HRMS ID, the form shows her e-HRMS details as before, plus one editable field: her mobile number, pre-filled with the e-HRMS number (masked). If she uses a different number, she taps the field and types it; the OTP goes to that number and her account uses it. If she leaves it as it is, the OTP goes to her e-HRMS number, as today. ANMs with no mobile number in e-HRMS, who could not register before, now type theirs. All other details still come only from e-HRMS.

Needs ui-proxies **6.0.23** (already released).

## ✨ Features

- **Editable mobile number for Government ANMs** (`8b4223b`).
  - The phone is no longer in the read-only details card; it has its own field below it, labelled "Mobile Number (OTP will be sent here)".
  - Tapping the masked number clears it; leaving the field empty puts the e-HRMS number back. A typed number must be a valid 10-digit mobile number.
  - No number in e-HRMS: the field starts empty with a note asking her to enter her number. Such records are no longer shown as incomplete.
  - The OTP calls send the typed number with the e-HRMS ID; ui-proxies uses the typed number, or the e-HRMS number when the masked one is kept.

## 🐛 Fixes

_None._

## 🏗️ Build / CI / Infra

_None._

## 📚 Docs / Chore

- Five new strings (label, two hints, two errors) in `en.json` and `hi.json`.
- `ehrms-lookup.service.spec.ts`: two cases updated for the new rule (a missing phone is not "incomplete").
- Release notes for 5.3.1.

## ⚠️ Deploy notes & risk

- **Deploy ui-proxies 6.0.23 first** (`release-6.0.23`). On 6.0.22 or older the OTP always goes to the e-HRMS number, so an ANM who types a different number never receives it.
- **Translations are cached in `sessionStorage`:** an open tab can show raw key names until it is closed.
- **Risk:** low. One field added to the Government ANM path; other UP forms unchanged.

## ✅ Pre-deploy checklist

- [x] UP register and OTP specs pass (104 tests); production build (`yarn run build:local`) passes.
- [x] Full `yarn test`: 317/317 suites, 7123 tests.
- [ ] ui-proxies `release-6.0.23` deployed.
- [ ] Smoke test after deploy: enter an e-HRMS ID → masked number in the phone field → keep it → OTP on the e-HRMS number; repeat typing a different number → OTP on that number and the account uses it.
- [ ] Jenkins build of `release-5.3.1` passes.
- [ ] Rollback ref confirmed: `release-5.3.0`.

## Release & rollback

- **Deploy source:** `release-5.3.1`, cut from `master` after this PR merges, and tagged `v5.3.1`. Jenkins targets the branch, not the tag.
- **Rollback:** redeploy `release-5.3.0`. The phone field disappears; the OTP goes to the e-HRMS number again (works with ui-proxies 6.0.23).
