# Release 5.3.5 — 2026-12-31

|                              |                                                                     |
| ---------------------------- | ------------------------------------------------------------------- |
| **Build branch deployed**    | `release-5.3.5` (Jenkins deploy source)                             |
| **Tag**                      | `v5.3.5` (immutable marker + GitHub Release)                        |
| **Baseline (previous prod)** | `v5.3.4`                                                            |
| **Commits**                  | 2 (non-merge) from PR #789 (`feature/my-passbook-web-prod`)         |
| **Author**                   | amantarento                                                         |

## Summary

The self-assessment now picks the competency list that matches the learner's **designation** (for
example ANM_MEGHALAYA) instead of their system roles. Before this fix the lookup could pick the wrong
list, or none, so the assessment opened without the right level information.

No ui-proxies change needed.

## 🐛 Fixes

- **Self-assessment picks the competency playlist by designation** (`094ff89b4`).
  - The playlist's `role` field lists designations, not system roles, so the lookup now compares it with the profile designation (`professionalDetails[0].designation`, case-insensitive).
  - A user with no designation gets no level lookup; the modal keeps its earlier default ("course mapped"), as it did when a competency was not found.
  - Only `SelfAssessmentGuard.getCompetencyLevels` changed; the rest of the guard is unchanged.
- Spec updated for the designation match (`094ff89b4`, `2f28179ca`).

## 📚 Docs / Chore

- Release notes for 5.3.5.

## ⚠️ Deploy notes & risk

- **Config:** none. Uses the V2 competency playlist already configured for 5.3.4.
- **Data dependency:** the playlist `role` values must match the designation stored on the learner's profile (case does not matter). A learner whose designation is missing or not listed gets no level lookup.
- **Breaking changes:** none.
- **Risk:** low. One function in one guard.

## ✅ Pre-deploy checklist

- [x] `self-assessment.guard.spec.ts`: 39 tests passed.
- [ ] Jenkins build of `release-5.3.5` passes.
- [ ] Smoke test on e-Kshamata (ANM_MEGHALAYA): a competency card's Start opens the self-assessment at the right level.
- [ ] A BNRC user's competency flow is unchanged.
- [ ] Rollback ref confirmed: `v5.3.4` (there is no `release-5.3.4` branch on origin).

## Release & rollback

- **Deploy source:** `release-5.3.5`, cut from `master` at `a3dffaa76` (merge of PR #789), and tagged `v5.3.5`. Jenkins targets the branch, not the tag.
- **Rollback:** redeploy the 5.3.4 build (tag `v5.3.4`).
