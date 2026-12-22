# Release 5.2.8 — 2026-12-21

|                              |                                                                                          |
| ---------------------------- | ---------------------------------------------------------------------------------------- |
| **Build branch deployed**    | `release-5.2.8` (Jenkins deploy source)                                                  |
| **Tag**                      | `v5.2.8` (immutable marker + GitHub Release)                                             |
| **Baseline (previous prod)** | `v5.2.7`                                                                                 |
| **Commits**                  | 4 (non-merge): three fixes and these notes (`fix/quiz-stale-questions-next-level`)       |
| **Author**                   | Likhith Thammegowda                                                                      |

## Summary

This release fixes several assessment problems that changed learners' scores and progress.

- **Wrong questions recorded on slow connections.** On a slow connection, a learner who moved from Level 2 to Level 3 could answer Level 2's questions but have them recorded as Level 3. They passed or failed Level 3 on the wrong questions, and the stored attempt had blank question text. Each attempt now stays tied to the level it was opened for. The app also checks the questions against that level's quiz file before submitting.
- **Duplicate attempts.** Repeated taps on Submit, and the app's automatic retry after a timeout, could store the same attempt two or three times. One tap now sends exactly one submit.
- **Levels marked complete before they were done.** Since April 2024 (Release-2.9.2):
  - unlocking the next level marked it **completed** before the learner opened it;
  - opening an assessment marked it completed before any answer;
  - a **failed** attempt was also sent as completed.

  All three are now sent as "in progress". A level only counts as complete when the learner passes it.

Passing an assessment, the course flow and unlocking the next level work as before.

## ✨ Features

_None._

## 🐛 Fixes

- **Level 2 questions submitted under the Level 3 id** (`d16b2c1`, `17cc52b`).
  - `routes/quiz/quiz.component.ts`: each resource starts from an empty quiz; a slow load for an earlier resource can't overwrite the current one; a failed load never keeps the previous resource's questions.
  - `plugins/quiz/quiz.component.ts`:
    - the resource (`identifier`, `artifactUrl`) is pinned when the overview opens; Start fetches and submits against that pin;
    - the open timer and the overview are cleared when the learner leaves;
    - the `@Input` quiz object is no longer mutated;
    - if the questions can't be loaded, the learner sees a message and the overview again, at most 3 times in a row.
  - `assesment-modal.component.ts`: View Answers works on a copy, so the answer key can't leak into a later submit.
  - **Check before submit:** question ids and option counts are compared with the quiz file. The first mismatch for a resource sends the learner back to the overview to reload. A second mismatch in a row is let through and logged, so nobody is stuck.
- **Progress status** (`d16b2c1`).
  - `buildProgressUpdateReq` reads only `statusOverride`, not `status`. `getStatus()` returns 2 for every `application/json` update, and has since `ec5a13d18`.
  - Next-level unlock and assessment open now send `statusOverride: 1`.
  - A failed attempt sends `statusOverride: 1`, capped at 95%. Above 95% the builder would round up to 100% and status 2.
- **Duplicate submits** (`d16b2c1`).
  - `submitInProgress` guard on the assessment modal, the quiz modal and the inline plugin submit; the Submit button is disabled while a submit is in flight.
  - Submit calls skip the retry interceptor via a new `SKIP_RETRY` `HttpContextToken`. It stays in the browser and isn't sent to the server. ui-proxies writes the attempt before scoring, so a retry stored a second attempt. Every other request retries as before.
  - The inline plugin submit no longer calls `ngOnDestroy()` to stop its timer.

## 🏗️ Build / CI / Infra

_None._

## 📚 Docs / Chore

- `.gitignore`: `src/assets/i18n/` is explicitly not ignored. Translations are source files (`cd84855`).
- New keys `QUIZ_LOAD_ERR`, `QUIZ_QUESTIONS_MISMATCH_ERR` in `en.json` and `hi.json`.
- Existing quiz specs updated for the new behaviour (async submit, View Answers on a copy, failed-attempt status); the plugin spec builds the component in an injection context.
- Release notes for 5.2.8.

## ⚠️ Deploy notes & risk

- **Already on `stage`** (PR #771, 17 Dec), verified there with the full Jest suite (313 suites, 7148 tests) and the production build.
- **Existing data is not corrected.** Rows written before this release (next level or failed attempt stored as completed, levels scored on the wrong questions, duplicate attempts) need a separate data correction.
- **Completion counts will drop.** Learners who fail an assessment no longer get that level completed, and opening the next level no longer completes it. That is intended, but reports will show it.
- **Translations are cached in `sessionStorage`:** an open tab keeps the old strings until it's closed.
- **Risk:** medium. The changes touch the assessment flow every learner uses, but passing, the course flow and next-level unlock behave as before.

## ✅ Pre-deploy checklist

- [x] `stage` branch: `yarn test` 313/313 suites, 7148 tests; `yarn run build:local` passes.
- [x] `fix/quiz-stale-questions-next-level`: `yarn test` 316/316 suites, 7081 tests; production build (`yarn run build:local`) passes.
- [ ] Smoke test on staging, on a throttled network (DevTools → Slow 3G):
  - [ ] Level 1 → 2 → 3: each `submit` carries that level's question ids.
  - [ ] Repeated taps on Submit send one request.
  - [ ] The next level's progress update sends `status: 1`.
  - [ ] A failed attempt shows as in progress, not complete.
- [ ] Jenkins build of `release-5.2.8` passes.
- [ ] Rollback ref confirmed: `release-5.2.7`.

## Release & rollback

- **Deploy source:** `release-5.2.8`, cut from `master` after this PR merges, and tagged `v5.2.8`. Jenkins targets the branch, not the tag.
- **Rollback:** redeploy `release-5.2.7`. The old assessment behaviour returns; attempts stored by 5.2.8 stay valid.
