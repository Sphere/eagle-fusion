# Release 5.3.3 — 2026-12-24

|                              |                                                                         |
| ---------------------------- | ----------------------------------------------------------------------- |
| **Build branch deployed**    | `release-5.3.3` (Jenkins deploy source)                                 |
| **Tag**                      | `v5.3.3` (immutable marker + GitHub Release)                            |
| **Baseline (previous prod)** | `v5.3.2`                                                                |
| **Commits**                  | 3 (non-merge): the fix, the logo and these notes (`feature/up-anm-ehrms-registration`) |
| **Author**                   | Likhith Thammegowda                                                     |

## Summary

On e-Kshamata, pages sometimes appeared twice, one copy below the other; the UP ANM registration form was one of them. This is fixed for every e-Kshamata page.

The UP ANM registration form now shows the Government of Uttar Pradesh logo beside the Aastrika logo, as the Meghalaya form shows its state logo. The helpdesk line under the form reads more cleanly on phones.

No ui-proxies change needed.

## ✨ Features

- **Government of Uttar Pradesh logo on the UP form** (`8a5f736`).
  - Logo bar: Aastrika on the left, UP government logo on the right; sized to the Aastrika logo's height, smaller on phones so both stay on one row.
  - Uses the existing `S3_END_POINTS.UP_GOV_LOGO`, the same file as the UP demo videos page; alt text in English and Hindi.
  - The helpdesk line is left-aligned beside its phone icon, so it reads well when it wraps on phones.

## 🐛 Fixes

- **e-Kshamata pages no longer render twice** (`9b22e8c`).
  - The e-Kshamata layout in `root.component.html` had two router outlets. When the layout appeared after the page had loaded, both rendered the page.
  - The extra outlet (added in `ab407db`, January 2025) is removed; pages render in the remaining one, inside the main content area, where they already rendered in the normal case.
  - Sphere uses a different layout with a single outlet and is unaffected.

## 🏗️ Build / CI / Infra

_None._

## 📚 Docs / Chore

- New string `UP_GOV_LOGO_ALT` in `en.json` and `hi.json`.
- Release notes for 5.3.3.

## ⚠️ Deploy notes & risk

- **The outlet fix touches every e-Kshamata page.** Pages render where they already did in the normal case, so no layout change is expected; check a few pages after deploy.
- **Translations are cached in `sessionStorage`:** an open tab can show the raw key name until it is closed.
- **Risk:** low.

## ✅ Pre-deploy checklist

- [x] Full `yarn test`: 317/317 suites, 7123 tests.
- [x] Production build (`yarn run build:local`) passes.
- [ ] Smoke test after deploy: `/uttarpradesh/register?service=inservice` shows once, with both logos; reload a few times. Logged-in e-Kshamata home and a course page show their content once, in the usual place.
- [ ] Jenkins build of `release-5.3.3` passes.
- [ ] Rollback ref confirmed: `release-5.3.2`.

## Release & rollback

- **Deploy source:** `release-5.3.3`, cut from `master` after this PR merges, and tagged `v5.3.3`. Jenkins targets the branch, not the tag.
- **Rollback:** redeploy `release-5.3.2`.
