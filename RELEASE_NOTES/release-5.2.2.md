# Release 5.2.2 — 2026-12-01

|                              |                                                                                   |
| ---------------------------- | --------------------------------------------------------------------------------- |
| **Build branch deployed**    | `release-5.2.2` (Jenkins deploy source)                                           |
| **Tag**                      | `v5.2.2` (immutable marker + GitHub Release)                                      |
| **Baseline (previous prod)** | `v5.2.0` (5.2.1 was rolled back — do not deploy it)                               |
| **Commits**                  | 2 (non-merge) on top of 5.2.1: the i18n fix (PR #752) and the 5.2.1 notes (#751)  |
| **Author**                   | Likhith Thammegowda                                                               |

## Summary

5.2.1 went out with broken translation files: `en.json` and `hi.json` were missing a comma, so the browser could not read them and every page of the portal stayed blank. Prod was rolled back to 5.2.0 the same day. This release is 5.2.1 with that comma restored, so it brings everything 5.2.1 was meant to deliver: Meghalaya ANM self-registration at `/meghalaya/register/anm`, the light theme by default, and translations that update after a deploy without closing the tab.

## ✨ Features

Unchanged from 5.2.1 — see `RELEASE_NOTES/release-5.2.1.md`:

- Meghalaya ANM self-registration at `/meghalaya/register/anm`, stored as `designation: ANM_MEGHALAYA` (`52a4df2`, `ae1b9f3`).

## 🐛 Fixes

- **Blank pages in 5.2.1:** `en.json` and `hi.json` were not valid JSON (`SyntaxError: Expected ',' or '}' after property value … line 1102`). Without translations the app never finished starting. One comma restored in each file (`7f2bef8`).
  - Cause: the merge of master into `feature/meghalaya-anm-registration` (`916f78d`) placed master's two new keys after `MEGHALAYA_REGISTRATION_SUCCESS` without a conflict, so the comma after that line was never added. The production build copies `assets/*.json` without parsing it, so the pre-push build passed.
- From 5.2.1: light theme unless the user chose dark (`fb3cece`); config/translation files revalidated on each page load (`ea1b938`).

## 🏗️ Build / CI / Infra

_None._

## 📚 Docs / Chore

- Release notes for 5.2.1 (`cc6b663`) and 5.2.2.

## ⚠️ Deploy notes & risk

- **Do not deploy `release-5.2.1`** — it renders blank pages.
- **Pairs with ui-proxies 6.0.8** (Meghalaya API). Deploy ui-proxies first or together; if it was rolled back with 5.2.1, redeploy `release-6.0.8` first.
- **Org:** ui-proxies defaults to the prod org `0147136950185410561469`; no env change on prod.
- **Competency playlist:** its role list must include `ANM_MEGHALAYA`.
- **Users who opened 5.2.1:** the broken file failed to parse, so nothing was cached; their next page load fetches the fixed files.
- **Risk:** low–medium. Same code as 5.2.1 plus a two-character fix; the 5.2.1 risks (new route, asset cache change) still apply.

## ✅ Pre-deploy checklist

- [x] `en.json` (1064 keys) and `hi.json` (1065 keys) parse at `release-5.2.2`; every JSON under `src/assets` parses.
- [x] Pre-push production build passed on the fix (`7f2bef8`).
- [ ] ui-proxies `release-6.0.8` live.
- [ ] After deploy, DevTools console on `/public/home`: no `Http failure during parsing`; the page renders.
- [ ] `/meghalaya/register/anm`: district, block and facility lists load; one test registration → profile shows `designation: ANM_MEGHALAYA` in the Meghalaya org.
- [ ] A device in dark mode opens the portal in light.
- [ ] Rollback ref confirmed: `release-5.2.0`.

## Release & rollback

- **Deploy source:** `release-5.2.2`, cut from `master` at `bbb41ee` (merge of PR #752) and tagged `v5.2.2`. Jenkins targets the branch, not the tag.
- **Rollback:** redeploy `release-5.2.0` (not 5.2.1). ui-proxies 6.0.8 can stay.
