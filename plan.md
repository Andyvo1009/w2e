# Walk & Earn Vietnam

## MVP implementation plan \| Epics, feature estimates and delivery roadmap

Planning baseline: 19 December 2026 • Draft for two-engineer team

Source: [PROJECT PROPOSAL – WALK & EARN VIETNAM](https://docs.google.com/document/d/1E2SAdZJQz6pYuC-TeGLZO9fccuxA0AwIarWCib03cDs/edit) (sections 1, 3–11).

# 1\. Delivery scope and estimate

Goal: validate the complete walk → valid steps → points → wallet → voucher loop with a small closed beta in Ho Chi Minh City. The MVP includes iOS and Android, an operational admin interface, basic fraud controls, and pilot analytics.

Core MVP (E1–E8): 50 person-days (PD). Optional activity maps and sharing (E9): \+10 PD. Core plus 15–20% reserve: 58–60 PD. Full scope plus reserve: 69–72 PD.

For two full-time engineers at 4 productive PD each per week (80% of nominal capacity), core scope is approximately 7–8 weeks; full scope approximately 9 weeks. The proposal’s six weeks provides 48 productive PD, less than the core base estimate even before contingency. Treat six weeks as a stretch pilot, not a committed production release.

Sizing: XS \= ≤1 PD; S \= \>1–2 PD; M \= \>2–3 PD; L \= \>3–5 PD; XL \= \>5 PD (split before implementation). A PD is one engineer’s focused workday. Feature estimates include implementation, review and feature-level tests; E8 covers integration/release. Design is lightweight; no dedicated PM, designer or QA assumed. Estimates are not story points.

## Scope decision: route maps

The proposal requests Strava-like walk/run maps and sharing in the overview, but excludes continuous GPS tracking in the MVP. Assume passive step collection is P0, explicit user-started GPS recording is P1, and all-day location tracking remains out of scope. If route sharing is required at launch, include E9 and extend the timeline. GPS is optional context, not a prerequisite for earning from daily steps.

# 2\. Feature backlog and epic estimates

P0 \= core pilot; P1 \= optional follow-on. Owners are suggested primary workstreams, not individual assignments. Shared tasks require both mobile and backend changes; the estimate is the combined total.

## E1 — Foundation & technical design \| 5 PD • P0

| Feature | Lead | Size / PD | Implementation scope |
| :---- | :---- | :---- | :---- |
| E1.1 Product flow & technical design | Shared | S / 2 | Confirm MVP screens, contracts, earning rules, consent and architecture. |
| E1.2 App/API/database setup | Shared | S / 2 | React Native shell, Go modules, PostgreSQL migrations, CI and local Docker. |
| E1.3 Staging environment | Backend | XS / 1 | Deploy API/DB, secrets, TLS, basic logging and health checks. |

Exit: app builds on both platforms; migrations and API run locally and in staging; contracts agreed.

## E2 — Account & onboarding \| 5 PD • P0

| Feature | Lead | Size / PD | Implementation scope |
| :---- | :---- | :---- | :---- |
| E2.1 Authentication | Shared | M / 2.5 | One sign-in method, session refresh, logout, auth guards and recovery. |
| E2.2 User profile | Shared | XS / 1 | View/edit basic profile and daily step goal. |
| E2.3 Consent & account deletion | Shared | S / 1.5 | Permission rationale, consent state, revocation and deletion flow. |

Exit: users can sign in, manage profile, understand health permissions and request deletion; protected APIs enforce ownership.

## E3 — Step tracking & dashboard \| 10 PD • P0

| Feature | Lead | Size / PD | Implementation scope |
| :---- | :---- | :---- | :---- |
| E3.1 iOS HealthKit adapter | Mobile | M / 3 | Read permitted step samples, provenance, daily aggregation and denied access. |
| E3.2 Android Health Connect adapter | Mobile | M / 3 | Equivalent read/aggregate flow and source metadata; real-device checks. |
| E3.3 Step ingestion & reconciliation | Shared | S / 2 | Upload bounded time windows, retry safely, reconcile revisions and deduplicate overlapping data. |
| E3.4 Daily dashboard | Mobile | S / 2 | Steps, goal progress, points earned, balance and permission/sync states. |

Exit: real-device sync works on both platforms, offline/replayed uploads do not inflate totals, dashboard handles denied permissions.

## E4 — Rewards & wallet \| 7 PD • P0

| Feature | Lead | Size / PD | Implementation scope |
| :---- | :---- | :---- | :---- |
| E4.1 Server-side earning engine | Backend | M / 2.5 | Eligible steps → configurable points; daily cap, timezone and duplicate-credit protection. |
| E4.2 Ledger & balance | Backend | S / 2 | Immutable credit/debit entries, atomic updates and consistent balance. |
| E4.3 Wallet & history | Shared | M / 2.5 | Balance, paginated credit/debit history, statuses and refresh after sync/redemption. |

Exit: repeated sync yields no duplicate credit, daily cap holds and balance equals ledger entries.

## E5 — Voucher marketplace & redemption \| 7 PD • P0

| Feature | Lead | Size / PD | Implementation scope |
| :---- | :---- | :---- | :---- |
| E5.1 Marketplace | Shared | S / 2 | List/details, partner, point price, validity, restrictions and availability. |
| E5.2 Atomic redemption | Backend | M / 3 | Check points and inventory, reserve unique code, debit ledger and create redemption in one transaction; idempotency. |
| E5.3 My vouchers | Shared | S / 2 | Show assigned codes, copy code, expiration and redemption history. |

Exit: two concurrent attempts cannot oversell the last voucher or spend the same points twice; retry returns the original outcome.

## E6 — Admin & pilot operations \| 5 PD • P0

| Feature | Lead | Size / PD | Implementation scope |
| :---- | :---- | :---- | :---- |
| E6.1 Admin access | Backend | XS / 1 | Role checks and admin-only endpoints; separate authorization from customer access. |
| E6.2 Voucher & partner inventory | Shared | M / 2.5 | Minimal admin web screens via simple server-rendered pages: create/edit campaign, import unique codes, stock and deactivate. |
| E6.3 User & operational view | Shared | S / 1.5 | Search users, view ledger/vouchers and suspicious claims; suspend earning with audited action. |

Exit: authorized operator can load codes, adjust availability, inspect claims and review users; customer cannot access admin.

## E7 — Anti-cheat & integrity \| 4 PD • P0

| Feature | Lead | Size / PD | Implementation scope |
| :---- | :---- | :---- | :---- |
| E7.1 Provenance and validation | Shared | S / 2 | Filter known manual entries where metadata permits; reject future/impossible windows, replay and excessive rate. |
| E7.2 Anomaly decisions & abuse limits | Backend | S / 2 | Rules for implausible volume/speed where available, flag/reject policy, rate limits, review audit and tests. |

Exit: known disallowed sources and repeated payloads are rejected or flagged, legitimate activity is not automatically penalized for missing GPS.

## E8 — Analytics, QA & closed beta \| 7 PD • P0

| Feature | Lead | Size / PD | Implementation scope |
| :---- | :---- | :---- | :---- |
| E8.1 Pilot analytics | Shared | S / 2 | Track signup, permission connect, activity, earning, voucher conversion and cohort retention; aggregate reporting. |
| E8.2 Cross-platform & integrity QA | Shared | M / 3 | Real devices, retries, concurrent redemptions, permission changes, timezone and background/resume cases. |
| E8.3 Release & feedback loop | Shared | S / 2 | Internal distribution, seed partner codes, smoke test, support process and pilot feedback triage. |

Exit: complete end-to-end flow passes on physical iOS/Android devices; beta telemetry, support and rollback process ready.

## E9 — Optional: recorded activity & route sharing \| 10 PD • P1

| Feature | Lead | Size / PD | Implementation scope |
| :---- | :---- | :---- | :---- |
| E9.1 Activity recording | Mobile | M / 3 | Explicit start/stop walk/run; permission, background session handling, pause/resume and interruption recovery. |
| E9.2 Route processing & storage | Backend | S / 2 | Store session GPS points, calculate distance/quality; PostGIS query support; bounded retention. |
| E9.3 Route summary & map | Mobile | M / 2.5 | Render recorded polyline, distance, duration, pace; handle missing GPS. |
| E9.4 Shareable activity card | Mobile | XS / 1 | Generate preview and open native share sheet; hide sensitive endpoints by default. |
| E9.5 GPS fraud signals & tests | Shared | S / 1.5 | Use implausible speed/location only as supporting evidence; test poor GPS and privacy. |

Exit: an opt-in walk/run generates a map and shareable summary; interruption states tested; no background location outside recorded activity.

# 3\. Delivery sequence and capacity

Suggested workstreams: Engineer A owns React Native, native health bridges, screens and device testing. Engineer B owns Go API, PostgreSQL, reward/ledger transactions, admin and deployment. Both agree contracts in week 1 and review cross-cutting rules. Rebalance tasks as needed; mobile health adapters are a critical path.

## Milestones (core scope)

Week 1 — Foundations and identity. E1, E2: define the product flow, database schema, API contracts and permissions; app and backend build; sign-in vertical slice. Start HealthKit/Health Connect technical spike on physical devices.

Weeks 2–3 — Steps and points. E3, E4, start E7: mobile integrates health data and dashboard; backend implements ingestion, qualification, earning and ledger. Gate: one legitimate day earns the correct points exactly once.

Weeks 4–5 — Rewards marketplace. E5, E6: mobile marketplace and voucher screens; backend redemption transaction and minimal admin; import test codes. Gate: sign-in → sync → earn → redeem works on both platforms, including insufficient balance and last-stock races.

Week 6 — Integrity and pilot readiness. Complete E7, E8: fraud checks, analytics, device and race tests, release signing, staging smoke tests. With 48 productive PD available, full core work will likely spill into week 7; do not remove atomic redemption, consent or fraud safeguards to meet a date.

Weeks 7–8 — Core pilot launch and stabilization. Finish integration, closed beta, fix launch blockers and observe the proposal’s D1/D7 retention metrics. E9 can begin after core stability or run earlier only with an explicit scope/capacity trade-off.

If six weeks is non-negotiable: launch one mobile platform first (defer the second adapter: \~3 PD plus platform QA), simplify the admin to protected endpoints and CSV import (save \~1–2 PD), and defer E9. Re-estimate after week 1\. This is a smaller pilot than the proposal’s two-platform core; do not promise D7 results until seven days of cohort observation have elapsed.

## Dependency chain

E1 → E2 → E3 → E4 → E5 → E8. E6 follows the E4/E5 schemas and can overlap marketplace UI. Build E7 validation into E3/E4 rather than bolting it on later. E9 can use a separate activity route module; it depends on E1/E2 and is not required by the points wallet.

# 4\. Technical implementation decisions

## Architecture and trade-offs

Mobile: React Native with native HealthKit/Health Connect integration. Share UI and REST client across platforms; native bridges, OS permissions, background behavior and physical-device validation still require platform-specific effort. Begin with foreground sync on open/resume and manual refresh; do not promise real-time background updates.

Backend: Go modular monolith with REST endpoints for identity, health ingestion, rewards, wallets, vouchers, admin and analytics. Low deployment overhead and straightforward transaction boundaries; explicit validation, middleware and module discipline require more engineering effort than a batteries-included framework.

Data: PostgreSQL as authoritative store; use constraints and transactions, not client-side balance or inventory checks. Add PostGIS only when E9 needs spatial querying; it simplifies geometry operations but adds extension/migration complexity. Do not introduce Kafka, Redis, Kubernetes or microservices until measured need.

Deployment: Docker, CI in GitHub, one staged API deployment and managed PostgreSQL if budget allows. Managed DB reduces backup/maintenance burden but adds recurring cost; self-hosting is cheaper at small scale only if the team accepts operational responsibility.

## Minimum data model and API contracts

Users and consents; health sync windows and source/provenance metadata; daily accepted steps and reward policy version; append-only point ledger and wallet; partners, voucher campaigns, unique voucher codes and redemptions; fraud flags and admin audit; analytics events. E9 adds activity sessions and route points.

REST groups: /auth, /me, /health/sync, /dashboard, /wallet/transactions, /vouchers, /redemptions, /me/vouchers, /admin/\*, /events; optional /activities. Agree request/response schemas and idempotency keys before parallel frontend/backend work.

## Core correctness rules

Steps: read authorized daily aggregate plus available source metadata; do not sum overlap between devices or health sources blindly. Store minimal evidence and reconcile revised totals. Route GPS is probabilistic and can be spoofed; it is not proof of genuine walking. Health data sent by a client cannot be treated as tamper-proof.

Points: compute on the server using a versioned policy and Asia/Ho\_Chi\_Minh business day for the pilot. Illustrative proposal values: 1,000 steps \= 10 points, maximum 100/day; final rate, rounding, revisions and delayed-sync handling must be approved before implementation. Use a unique earning key or atomic eligible-delta calculation; no repeated credit on replay.

Redemption: lock/conditionally update wallet and claimable code rows in a consistent order; check balance, campaign validity and inventory; insert debit and redemption in the same DB transaction. Enforce unique code assignment and redemption idempotency. Never send codes before the transaction commits.

Privacy/security: least-privilege health/location permissions, explicit consent, minimize retained data, encrypt transport, avoid logging sensitive details or voucher codes, restrict admin access, allow deletion and define retention before beta. Share route endpoints only after preview and explicit action.

# 5\. Pilot acceptance and monitoring

Launch gate: two physical devices can complete the core flow (one per platform for the dual-platform pilot); no duplicate earning, overspending, code reuse or oversell under retry/concurrency; permission-denied paths work; operators can replenish inventory; test restores and release rollback procedure documented.

Pilot reporting: signup count; percentage of registered users connecting health data; D1/D7 retention; average daily accepted steps; percentage earning and redeeming points; reward cost per user (from assigned voucher cost and agreed accounting method); partner interest captured by operations. Do not log raw health or location data into analytics.

Voucher usage caveat: track issued/redeemed points accurately. Actual in-store voucher consumption cannot be verified without partner confirmation or a partner integration; use manual partner reports for pilot reconciliation.

# 6\. Decisions needed before development

Confirm launch platforms and whether E9 is P0; choose the primary authentication mechanism; approve step-to-point rate/cap, timezone, source eligibility and correction rules; choose voucher code model, partner restrictions and expiry; budget rewards; decide map provider if E9 is in scope; define fraud appeal/review workflow, data retention, pilot cohort and distribution channel.

Out of scope: cash withdrawal, social feed, leaderboard, group challenges, AI health coach, always-on GPS, direct partner-system integration, subscriptions and complex ads. Daily missions, streaks, referrals, sponsored campaigns and a partner self-service portal belong to post-MVP discovery.

