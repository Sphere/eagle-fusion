# Release 5.3.4 — 2026-12-29

|                              |                                                                                         |
| ---------------------------- | --------------------------------------------------------------------------------------- |
| **Build branch deployed**    | `release-5.3.4` (Jenkins deploy source)                                                 |
| **Tag**                      | `v5.3.4` (immutable marker + GitHub Release)                                            |
| **Baseline (previous prod)** | `v5.3.3`                                                                                |
| **Commits**                  | 16 (non-merge) + these notes, from PRs #761, #768, #769, #770, #774, #775, #787 (`feature/my-passbook-web-prod`) |
| **Author**                   | amantarento                                                                             |

## Summary

e-Kshamata (ANM Meghalaya) learners now get their competency cards on the home page even when the
competency has no mapped course, and can start the self-assessment in the language they are using.
A level already passed in another language is not repeated.

Course content now follows the order the author set (by `index`) in the course player, the
table of contents and the viewer, so the first lesson and the lock order are correct.

The Profile page has a new **My Passbook** menu item that shows the competency passbook inside the
profile page.

No ui-proxies change needed.

## ✨ Features

- **My Passbook on the Profile page** (`c4a6f2c7c`, `d26422916`, `43d8617f9`).
  - New `myPassbook` menu entry opens the passbook-only competency dashboard as a lazy child route, `app/profile-view/passbook`, shown in the profile page's own `<router-outlet>`.
  - The library's Back arrow is hidden, since it points at a mobile route; the profile menu is the way out. Switching to another tab drops the `/passbook` route.
  - The passbook fills the main block (the library's 30–90% width cap is overridden), and the menu icon is lightened in dark mode.
  - The menu item comes from the form config (`LAYOUT_BODY` → `accountTab.menuItems`); it is not hard-coded (see deploy notes).
  - New string `My Passbook` in `en.json` and `hi.json`.
- **Competency cards for competencies without levels** (`c17b70e7a`, `27820c867`, `3cb126551`, `5f58b61e8`).
  - Competencies with `levels: []` (anm_meghalaya, self-assessment only) now get a card each instead of an empty list ("No competency courses available").
  - Progress for a card is read across both language courses; the first matching course per competency is used.
  - The levels lookup in the self-assessment guard uses the V2 playlist only (`courseId` is forwarded as `course`).
- **Self-assessment starts in the learner's language, at the right level** (`0c09030f2`, `732dcff6f`).
  - A level passed in another language's course is not repeated; the English or Hindi course opens at the first level not yet passed.
  - A completed card shows the certificate icon only when the org form flag `showCompetencyCertificate` is `true` or `'true'`.
- **Course content follows the authored `index` order** (`732dcff6f`).
  - New `src/app/utils/content-index-order.util.ts` sorts children by `index` without mutating the cached hierarchy.
  - Applied in the first-lesson lookup (`getFirstChildInHierarchy`), the TOC resolver and the viewer TOC, so the lock chain follows the authored order.

## 🐛 Fixes

- **Passbook DO ids passed through to the competency dashboard** (`285baf595`): `ConfigService` gains `setPassbookDoIds` / `getPassbookDoIds`; `competency` in localStorage keeps the `passbookDoIds`.
- **Assessment modal labels** (`cdb0b1e7a`, `896d89d30`, `dfcf0c192`, `007c93f27`): retry and level-note messages now describe the level the learner is actually on; `NOTE_RETRY_ASSESSMENT` uses `{{nextLevel}}`.
- **Quiz overview** (`27820c867`): the overview timer is debounced and an open dialog is closed before navigating.

## 🏗️ Build / CI / Infra

- Jest stubs `@digitalbazaar/http-client` so suites that import `client-services` load (`fa26b5654`).

## 📚 Docs / Chore

- Removed `mobile-dashboard.model.spec.ts`; it only checked a type-only export that no longer exists (`551a55a47`).
- Release notes for 5.3.4.

## ⚠️ Deploy notes & risk

- **Config (form service, not in this repo):** add the `myPassbook` entry to the org's `LAYOUT_BODY` → `accountTab.menuItems` and to its order list (`webOrderList` and `mobOrderList`). Without it the menu item does not appear; nothing else breaks.
  ```json
  { "name": "myPassbook", "text": "My Passbook", "icon": "<same as sibling items>", "data": null }
  ```
- **Backend / API contract dependencies:** none new. Needs the V2 competency playlist (`COMPETENCY_PLAYLIST_V2`) already configured for the org.
- **Breaking changes:** none. BNRC and other orgs with levelled competencies keep their previous behaviour.
- **Not in this release:** the stage-only work (esbuild build migration, UI/UX pass, quiz fixes, logging cleanup) is not part of this PR.
- **Translations are cached in `sessionStorage`:** an open tab can show the raw key `My Passbook` until it is closed.
- **Passbook flag:** `localStorage.isOnlyPassbook` stays `'true'` after the passbook is opened. The footer, `web-nav-link-page` and the profile page's competency link reset it to `'false'`; a direct visit to `app/user/competency` straight after My Passbook shows the passbook-only view.
- **Assumption to verify:** a course child's `index` equals its competency level (1–5), and the player allows opening that level directly.
- **Risk:** medium. The ordering change affects the first lesson of every course, and the competency changes touch the home page for competency orgs.

## ✅ Pre-deploy checklist

- [x] `tsc --noEmit`: no non-spec errors.
- [x] Jest over `src`, `library` and `project`: 317 suites passed, 1 failed (the removed spec); the competency suites pass after removal.
- [ ] Production build (`yarn run build`) — run before pushing.
- [ ] Smoke test on preprod: Profile → My Passbook shows only the passbook; switching tab leaves it; refresh on `app/profile-view/passbook` still shows it; footer → Competency shows the full dashboard.
- [ ] Smoke test on e-Kshamata (ANM_MEGHALAYA): cards appear, Start opens the course in the current language at the right level; a BNRC user is unchanged.
- [ ] Check a course whose children are out of order in the API (first lesson and locks follow `index`).
- [ ] Dark mode: My Passbook menu icon and the passbook page.
- [ ] Jenkins build of `release-5.3.4` passes.
- [ ] Rollback ref confirmed: `release-5.3.3`.

## Release & rollback

- **Deploy source:** `release-5.3.4`, cut from `master` after this PR merges, and tagged `v5.3.4`. Jenkins targets the branch, not the tag.
- **Rollback:** redeploy `release-5.3.3`.
