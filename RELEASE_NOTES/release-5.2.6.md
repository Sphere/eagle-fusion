# Release 5.2.6 — 2026-12-03

|                              |                                                                        |
| ---------------------------- | ---------------------------------------------------------------------- |
| **Build branch deployed**    | `release-5.2.6` (Jenkins deploy source)                                |
| **Tag**                      | `v5.2.6` (immutable marker + GitHub Release)                           |
| **Baseline (previous prod)** | `v5.2.5`                                                               |
| **Commits**                  | 2 (non-merge): the change and these notes (`fix/meghalaya-link-preview`) |
| **Author**                   | Likhith Thammegowda                                                    |

## Summary

When the Meghalaya ANM registration link is shared on WhatsApp (or Teams, Facebook, LinkedIn), the preview now says what the link is: "Registration for ANM, Meghalaya", with a short line about self-registration for Meghalaya ANMs. Until now it showed the portal's general "Free CNE Courses | INC Certified" card, which didn't tell health workers the link was their registration form. The page itself doesn't change.

## ✨ Features

_None._

## 🐛 Fixes

- **Generic link preview for the Meghalaya registration form** — `page-previews.js` (new), `server.js`, `course-preview.js` (`7cc1986`).
  - Preview bots don't run JavaScript; they read the tags in the HTML the server sends, which for this page was the generic `index.html`.
  - `server.js` now sends `index.html` with the page's own `<title>`, description, `og:*` and `twitter:*` tags for `/meghalaya/register` and `/meghalaya/register/anm` (with or without a trailing slash or query string), using the same `injectPreviewTags` as course links. Everyone gets these tags, not only bots; the app starts as before.
  - Title: *Registration for ANM, Meghalaya | Aastrika Sphere*. Description: *Self-registration for ANMs of the Department of Health and Family Welfare, Meghalaya. Register with your mobile number to get free healthcare training courses on Aastrika Sphere.* Image: the existing Aastrika Sphere share card.
  - `og:url` / canonical follow the portal host (Sphere or Ekshamata); any other `Host` header falls back to Sphere.
  - `injectPreviewTags` takes an optional `type`; courses keep `og:type=article`, the form uses `website`.

## 🏗️ Build / CI / Infra

_None._

## 📚 Docs / Chore

- Release notes for 5.2.6.

## ⚠️ Deploy notes & risk

- **WhatsApp caches previews per URL.** Chats that already show the old card keep it; new shares fetch the new one (WhatsApp may take up to a day to refresh). To force a fresh preview right away, share the link with a query string, e.g. `…/meghalaya/register/anm?src=wa`.
- **Registration itself needs ui-proxies `release-6.0.12`** deployed (profile-update fix). Share the link only after that is live.
- **No unit tests:** `server.js` and its helpers sit outside Jest (`src/` only). Checked by running `server.js` locally with a WhatsApp user agent.
- **Risk:** low. Two exact paths get different `<head>` tags; every other route is served exactly as before.

## ✅ Pre-deploy checklist

- [x] Local `server.js` run with a WhatsApp user agent: `/meghalaya/register/anm`, `/meghalaya/register/anm/`, `/meghalaya/register/anm?utm=qr` and `/meghalaya/register` return the Meghalaya title and description; `/public/home` still returns the generic tags.
- [ ] Pre-push production build passes for `fix/meghalaya-link-preview`.
- [ ] Jenkins build of `release-5.2.6` passes.
- [ ] After deploy: `curl -s -A "WhatsApp/2.23.20.0 A" https://sphere.aastrika.org/meghalaya/register/anm | grep -o "<title>[^<]*"` shows the Meghalaya title.
- [ ] Share `https://sphere.aastrika.org/meghalaya/register/anm?src=wa` in WhatsApp and check the card.
- [ ] Rollback ref confirmed: `release-5.2.5`.

## Release & rollback

- **Deploy source:** `release-5.2.6`, cut from `master` after this PR merges, and tagged `v5.2.6`. Jenkins targets the branch, not the tag.
- **Rollback:** redeploy `release-5.2.5`. The link preview goes back to the generic card; nothing else depends on this release.
