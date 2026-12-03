# Release 5.2.3 — 2026-12-01

|                              |                                                                        |
| ---------------------------- | ---------------------------------------------------------------------- |
| **Build branch deployed**    | `release-5.2.3` (Jenkins deploy source)                                |
| **Tag**                      | `v5.2.3` (immutable marker + GitHub Release)                           |
| **Baseline (previous prod)** | `v5.2.2`                                                               |
| **Commits**                  | 2 (non-merge), from `fix/meghalaya-anm-fields`: the form change and these notes |
| **Author**                   | Likhith Thammegowda                                                    |

## Summary

The Meghalaya ANM registration form is shorter. As the state asked, it no longer asks for gender or qualification, because every ANM registering there is a woman with an ANM qualification. The optional "Deployed from" field is gone as well. Registered ANMs still get gender Female and qualification ANM on their profile; ui-proxies 6.0.9 fills those in.

## ✨ Features

- **Shorter Meghalaya ANM form** at `/meghalaya/register/anm` (`7dc2344`).
  - Removed: Gender, Qualification / Degree (with its "Other" text box), and Deployed from.
  - The request no longer sends `gender`, `qualification` or `deployedFrom`. Everything else (name, phone with OTP, date of birth, posting, employment, `designation: ANM_MEGHALAYA`) is unchanged.
  - The five translation keys only those fields used (`OPTIONAL`, `QUALIFICATION_DEGREE`, `ENTER_QUALIFICATION`, `DEPLOYED_FROM`, `DEPLOYED_FROM_HINT`) are removed from both `en.json` and `hi.json`.

## 🐛 Fixes

_None._

## 🏗️ Build / CI / Infra

_None._

## 📚 Docs / Chore

- Spec `meghalaya-register.component.spec.ts` updated: 31 tests, including one that checks the three fields are gone.
- Release notes for 5.2.3.

## ⚠️ Deploy notes & risk

- **Pairs with ui-proxies 6.0.9.** Deploy ui-proxies first. 6.0.9 accepts requests both with and without the removed fields, so a form page that was already open keeps working. The other order fails: 6.0.8 requires gender and qualification, so the new form would be refused until 6.0.9 is out.
- **Facility list:** the State-only `meghalaya_facility_list.json` (797 facilities, Central ones removed) is on S3 already and needs no deploy.
- **Risk:** low. Only the Meghalaya registration page changes, and it only loses fields.

## ✅ Pre-deploy checklist

- [x] Jest: meghalaya-register (31) passes.
- [ ] Pre-push production build passes on `fix/meghalaya-anm-fields`.
- [ ] ui-proxies `release-6.0.9` deployed first.
- [ ] Smoke test: open `/meghalaya/register/anm` → no Gender, Qualification or Deployed-from fields → complete one registration with a test number → the profile shows gender Female, qualification ANM and `designation: ANM_MEGHALAYA`.
- [ ] Rollback ref confirmed: `release-5.2.2`.

## Release & rollback

- **Deploy source:** `release-5.2.3`, cut from `master` after this PR merges, and tagged `v5.2.3`. Jenkins targets the branch, not the tag.
- **Rollback:** redeploy `release-5.2.2`. The form shows the three fields again; it keeps working with ui-proxies 6.0.9, which ignores them.
