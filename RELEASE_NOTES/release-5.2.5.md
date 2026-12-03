# Release 5.2.5 — 2026-12-03

|                              |                                                                        |
| ---------------------------- | ---------------------------------------------------------------------- |
| **Build branch deployed**    | `release-5.2.5` (Jenkins deploy source)                                |
| **Tag**                      | `v5.2.5` (immutable marker + GitHub Release)                           |
| **Baseline (previous prod)** | `v5.2.4`                                                               |
| **Commits**                  | 1 (non-merge): the change plus these notes (`fix/meghalaya-logo-otp-layout`) |
| **Author**                   | Likhith Thammegowda                                                    |

## Summary

On the Meghalaya ANM registration page the state logos (SHSRC Meghalaya, Government of Meghalaya, National Health Mission) are now shown larger, level with the Aastrika Foundation logo. The OTP step now looks like the rest of the form: same column, same white card, and the input and Submit button are the same size as the form's fields. The logo artwork itself has been redrawn and is updated on S3, with a light and a dark version.

## ✨ Features

_None._

## 🐛 Fixes

- **Meghalaya logos too small** on `/meghalaya/register` and `/meghalaya/register/anm`. The logo strip was 48px tall (36px on phones), so each of the three logos was about 40px across. It is now 64px on desktop, matching the 65px Aastrika logo, and 44px on phones. Both logos still fit on one row down to 320px wide.
- **Meghalaya OTP step alignment.** The shared OTP card sized itself as 30% of the page with a 295px input, so on desktop it sat in a narrow column that did not line up with the form, with the "OTP sent to" line wider than the input and Submit. It now uses the form's 560px column and card, and the "OTP sent to" line, input, Submit and "Edit details" share one width. Heading, input and button sizes match the form. These styles apply to the Meghalaya page only; the Bihar, UP and MP OTP step is unchanged.

## 🏗️ Build / CI / Infra

_None._

## 📚 Docs / Chore

- Release notes for 5.2.4 (`RELEASE_NOTES/release-5.2.4.md`; 5.2.4 shipped with these as its GitHub Release text, PR #759 was closed in favour of adding the file here).
- Release notes for 5.2.5.

## ⚠️ Deploy notes & risk

- **Logo artwork is an S3 upload, separate from this deploy.** New files replace the existing objects at the same keys, so no code change is tied to them:
  - `aastar-assets/images/Meghalaya logos light.svg` (used by the form)
  - `aastar-assets/images/Meghalaya logos dark.svg` (ready, not loaded by any page yet)
  - The keys contain spaces (the `+` in the URL is an encoded space). The objects have no `Cache-Control`, so a browser that already has the old logo may show it for a few hours.
- **Risk:** low. SCSS only, scoped to the Meghalaya registration page; no API, data or translation change.

## ✅ Pre-deploy checklist

- [x] Checked in a browser on the dev build at 1440px, 396px and 360px: no sideways scroll; OTP card, input, Submit and "Edit details" aligned with the form's cards.
- [ ] Pre-push production build passes for `fix/meghalaya-logo-otp-layout`.
- [ ] Jenkins build of `release-5.2.5` passes.
- [ ] Smoke test on a phone and on desktop: `/meghalaya/register/anm` shows the larger logos; the OTP step sits in a card aligned with the form.
- [ ] Smoke test: `/bnrc/register` OTP step looks as before.
- [ ] Rollback ref confirmed: `release-5.2.4`.

## Release & rollback

- **Deploy source:** `release-5.2.5`, cut from `master` after this PR merges, and tagged `v5.2.5`. Jenkins targets the branch, not the tag.
- **Rollback:** redeploy `release-5.2.4`. The logos go back to 48px and the OTP step to its narrow column; nothing else depends on this release.
