# Release 5.3.2 — 2026-12-24

|                              |                                                                         |
| ---------------------------- | ----------------------------------------------------------------------- |
| **Build branch deployed**    | `release-5.3.2` (Jenkins deploy source)                                 |
| **Tag**                      | `v5.3.2` (immutable marker + GitHub Release)                            |
| **Baseline (previous prod)** | `v5.3.1`                                                                |
| **Commits**                  | 2 (non-merge): the feature and these notes (`feature/up-anm-ehrms-registration`) |
| **Author**                   | Likhith Thammegowda                                                     |

## Summary

The UP ANM registration form now shows UP's helpdesk number, **9151895186**, so an ANM who is stuck knows whom to call. It appears below the form and below the OTP box; on a phone, tapping it opens the dialler.

No ui-proxies change needed.

## ✨ Features

- **UP helpdesk number on the ANM form** (`0deec2c`).
  - "Need help with registration? Call the UP helpdesk: 9151895186" (English and Hindi), below the Submit button and under the OTP step of the ANM (in-service) form.
  - Tappable `tel:+919151895186` link; light and dark theme styles.
  - Student/Faculty and Medical Officer forms are unchanged.
  - The number is one constant, `UP_ANM_HELPDESK_NUMBER` in `upsmf-register.component.ts`.

## 🐛 Fixes

_None._

## 🏗️ Build / CI / Infra

_None._

## 📚 Docs / Chore

- New string `UP_ANM_HELPDESK_LABEL` in `en.json` and `hi.json`.
- Release notes for 5.3.2.

## ⚠️ Deploy notes & risk

- **Translations are cached in `sessionStorage`:** an open tab can show the raw key name until it is closed.
- **Risk:** low. Display only.

## ✅ Pre-deploy checklist

- [x] Full `yarn test`: 317/317 suites, 7123 tests.
- [x] Production build (`yarn run build:local`) passes.
- [ ] Smoke test after deploy: `/uttarpradesh/register?service=inservice` shows the helpdesk line below Submit and on the OTP step; tapping it on a phone opens the dialler.
- [ ] Jenkins build of `release-5.3.2` passes.
- [ ] Rollback ref confirmed: `release-5.3.1`.

## Release & rollback

- **Deploy source:** `release-5.3.2`, cut from `master` after this PR merges, and tagged `v5.3.2`. Jenkins targets the branch, not the tag.
- **Rollback:** redeploy `release-5.3.1`.
