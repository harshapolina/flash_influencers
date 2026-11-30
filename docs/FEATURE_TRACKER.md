# Orbitly Feature Completion Tracker

Last updated: 2026-11-30  
Rule: **preserve existing UI**; mark Completed only when FE + BE + data are real (not mock).

Statuses: `Not started` · `In progress` · `Partial` · `Awaiting config` · `Awaiting testing` · `Completed` · `Blocked`

## Continuation point

**Brand Home dashboard (this session):** wired to live `GET /brands/dashboard` + `GET /brands/recommended-creators`; Instagram Meta credentials configured; social sync service denormalizes metrics onto Creator profiles; YouTube Data API ready when `YOUTUBE_API_KEY` is set (public fallback otherwise).

**Next:** Creator Instagram connect E2E with Meta app review permissions → sync seed/demo creators off in production (`ALLOW_SEED_DATA=false`) → add `YOUTUBE_API_KEY` → Capacitor FCM device tokens → Razorpay live keys.

## Brand Home dashboard field map

| Dashboard Field | Previous Data Source | Current Data Source | Integration Status | Testing Status | Remaining Work |
|--------|---------|--------|---------|--------|---------|
| Brand name | User / company | Auth profile + dashboard `brand.displayName` | Live | Smoke OK | — |
| Greeting | Time + user name | Time + auth name | Live | Smoke OK | — |
| Active campaigns | Hardcoded featured | Owned campaigns / empty state | Live | Smoke OK | Campaign hero image asset |
| Total creators | Seed count | Distinct booking creator IDs | Live | Smoke OK | — |
| Total spending | Fake ₹ | Sum of **paid** Payment records | Live | Smoke OK (0 until paid) | Razorpay live |
| Pending approvals | Fake “3 / 8” | Deliverables submitted + unpaid accepted | Live | Smoke OK | — |
| Active / upcoming bookings | Partial stats | Booking DB | Live | Smoke OK | — |
| Saved creators | Prefs | Prefs | Live | Smoke OK | — |
| Recent activity | Fake Aarohi/Rhea rows | Bookings + unread messages | Live | Smoke OK | — |
| Unread / notifications | Partial bell | Message unread count | Live | Smoke OK | — |
| Recommended creators | Seed cards | `/brands/recommended-creators` + compatibility score | Partial | Smoke OK | Needs connected IG metrics |
| Performance reach | Fake 8.42M | Brand IG metrics if connected, else N/A | Partial | Smoke OK | Brand IG connect UI |
| Creator engagement / views | Seed strings | Social sync only; else **N/A** | Partial | Code | Creator OAuth E2E |
| Match % | Hardcoded 95– | Compatibility score or N/A | Partial | Smoke OK | Documented formula |

## Social integrations

| Provider | Status | Notes |
|----------|--------|-------|
| Instagram (Meta) | Configured | App ID + Config ID set; OAuth via `/api/social/instagram/*`; sync writes metrics + Creator denorm |
| YouTube Data API | Awaiting `YOUTUBE_API_KEY` | Code path ready; public scrape fallback until key set |
| Facebook Pages / LinkedIn | Scaffold only | Provider architecture present; not enabled without credentials |

### Engagement formula (documented)

`engagementRate = average(likes + comments) per sampled post / followers × 100`  
Sample size: up to **12** recent media (`SOCIAL_SAMPLE_SIZE`). Missing metrics return `null` / UI **N/A** — never invent zeros.

### Compatibility score (documented)

`niche overlap (40) + budget fit (30) + verified social (20) + availability (10)`. Returns `null` with fewer than 2 signals. **Not** a campaign success probability.

## Credentials checklist

Configured in server env (do not commit secrets): Instagram App ID/Secret/Config ID/Redirect URI.  
Still needed: `YOUTUBE_API_KEY`, Razorpay, FCM service account, Meta app review permissions for insights where required.
