# AGENTS.md

## 1. Project

Dibo (formerly Walk & Earn Vietnam) helps users build a walking habit, earn points from eligible steps, and redeem points for vouchers from local partners. The MVP goal is to validate that flow in a closed beta in Ho Chi Minh City.

- Mobile uses Expo, React Native, TypeScript, and Expo Router. The planned backend stack is Go with Chi and PostgreSQL accessed through pgx/pgxpool.
- P0 covers account and consent flows, HealthKit on iOS, Health Connect on Android, step sync, earning and wallet, voucher redemption, pilot operations, and analytics. Use foreground sync on open or resume and provide manual refresh.
- User-started GPS recording, route maps and route sharing are also core (P0). Keep them opt-in, and collect location only between start and finish. Before the start, the open recording screen may show the current position without saving it. Daily step earning works without GPS.
- Google and Apple are the proposed sign-in providers. Use the approved sign-in method for the pilot. If Apple sign-in is enabled, show it on iOS and on other platforms only when explicitly supported.
- Use `plan.md` for MVP scope and sequencing. Follow approved requirements and designs for product decisions. Confirm the earning rate, cap, rounding, eligibility, fraud rules, and voucher terms before implementing them.

## 2. Repository and workflow

This monorepo builds the Expo app, the operator dashboard and the Go backend independently.

```text
/
├── AGENTS.md
├── apps/                 # Expo app, npm lockfile, and mobile AGENTS.md
│   └── src/app/          # Expo Router routes and layouts
├── admin-web/            # Operator dashboard: React app that the API serves at /admin
├── backend/
│   ├── cmd/api/main.go
│   └── go.mod
├── docker-compose.yaml  # Local PostgreSQL and Flyway
├── Makefile
├── plan.md
└── .github/workflows/     # Backend and mobile CI
```

- Before editing, inspect the relevant code, nearby tests, existing configuration, and any nested AGENTS.md.
- Follow the repository's actual paths; create directories only when needed.
- Make the smallest complete change that meets acceptance criteria. Keep unrelated refactors out of scope.
- Do not introduce dependencies, architectural layers, code generation, or infrastructure without a concrete need and an explanation of the trade-off.
- Prefer existing libraries, design tokens, abstractions, and conventions.
- Preserve user changes. Never use destructive Git commands, rewrite history, commit, push, or deploy unless requested.
- Build each feature in its own Git worktree, such as `git worktree add ../w2e-<feature> -b <branch> origin/main`, so other checkouts stay untouched. Once its pull request is merged, remove that worktree with `git worktree remove` and drop any test database created for it, to save disk space. Leave worktrees that other work still uses.
- Title every pull request `type(scope): description`. Use a conventional type (`feat`, `fix`, `refactor`, `docs`, `test`, `chore`, `ci`), the feature or area as scope (for example `auth`, `activity`, `earning`, `wallet`, `mobile`), and a lowercase, imperative description without a trailing period, for example `feat(wallet): add points ledger and wallet balance`.
- Keep every pull request description short, with only two sections: `## Change` (what changed) and `## Validation` (what was tested, and anything that was not). Use a few brief bullets in each. Leave out design rationale, file-by-file walkthroughs, and lists of individual test cases. A `Closes #<issue>` line may go at the top.
- Do not edit generated files manually. Commit relevant lockfiles, go.mod, go.sum and SQL migrations; ignore local credentials and build artifacts.

### Local commands

Run these from the repository root:

```sh
npm --prefix apps ci
make mobile
make infra-up
make migrate
make backend
```

- Run the long-lived mobile and backend processes in separate terminals. `make mobile` starts Expo on the host. `make infra-up` starts only PostgreSQL and waits for readiness.
- The local database uses `docker-compose.yaml` and a named volume. See `README.md` for the development connection URL.
- `backend/cmd/api/main.go` is the backend entry point. Start it with `make backend` after PostgreSQL is ready and Flyway migrations are applied.
- Mobile CI installs npm dependencies, runs Expo lint, generates Expo types, typechecks, and runs the Jest tests from `apps/`. Backend CI applies Flyway migrations to a local PostgreSQL container, then runs `go test` with PostgreSQL integration tests, `go vet`, and `go build` from `backend/`. Admin web CI lints, typechecks, tests and builds `admin-web/`. Each workflow runs for changes to its own area or when started manually.

## 3. Backend (Go)

### Structure

Use a modular monolith, organized primarily by feature. Each feature is a Go package or, only when complexity warrants it, a small group of packages.

```text
internal/activity/
├── handler.go
├── service.go
├── repository.go
├── model.go
└── service_test.go
```

- Handler: HTTP parsing, validation, authenticated identity, response mapping and status codes.
- Service: use cases, business rules, authorization, transaction boundaries, and cross-feature coordination.
- Repository: SQL, persistence and database result mapping.
- Model: feature-specific data structures; keep public request/response models separate from database models when their contracts differ.
- `backend/cmd/api/main.go` wires config, dependencies, routes, middleware, server startup, and graceful shutdown. Put business logic in feature packages.
- Shared technical components belong in focused internal packages. Do not create generic utils, common, or base packages as dumping grounds.
- Keep dependencies explicit through constructors. Use small interfaces at consumer boundaries when swapping implementations or testing is useful, not an interface for every struct.
- Avoid cyclic package dependencies. Prefer service contracts rather than directly reaching into another feature's repository.

### Go conventions

- Use idiomatic Go, gofmt, meaningful names, early returns and explicit error handling.
- Pass context.Context as the first parameter to I/O and request-scoped operations; propagate cancellation and deadlines to PostgreSQL and external APIs.
- Wrap errors using %w where callers need the cause, and classify expected errors using errors.Is/errors.As. Do not expose internal errors to clients.
- Follow standard net/http semantics and Chi routing; keep route registration explicit.
- Use structured logging (prefer slog if no logging convention exists). Never log tokens, credentials, raw location traces, or unnecessary personal information.
- Avoid globals for mutable application state. Use one appropriately configured database pool per process.
- Use goroutines only for actual concurrency needs; bound concurrent work, handle cancellation, ensure ownership and prevent leaks. Do not launch untracked goroutines for durable business operations.
- Configure server timeouts, request size limits, graceful shutdown, and readiness checks as needed.
- Do not add Redis, Kafka, microservices, Kubernetes or CQRS by default. Start with PostgreSQL and the Go application; revisit when measurements or requirements justify them.

### PostgreSQL

- Parameterize every query. Avoid constructing SQL with untrusted input.
- Use explicit migrations, constraints, appropriate indexes and foreign keys.
- Use Flyway for schema migrations. Add a new `backend/migrations/V<number>__<description>.sql` file for each schema change. Keep already applied migrations unchanged.
- Use transactions for atomic multi-step business operations; all statements in a transaction must use the same transaction handle.
- Keep transactions short, avoid calling external services inside them, and use row locks or atomic conditional updates where concurrent writes require protection.
- Avoid N+1 queries; paginate unbounded collections. Add indexes based on query patterns and inspect plans for expensive queries.
- Store timestamps consistently in UTC (including timestamptz where appropriate). Use integer points and integer minor currency units if money is represented; never float for balances.
- Use PostgreSQL constraints and unique idempotency keys for invariants that must hold under concurrency.

## 4. Mobile (Expo / React Native)

See [apps/AGENTS.md](apps/AGENTS.md) for SDK documentation, commands, routing, and native build guidance.

### Architecture and coding

- Use strict TypeScript and functional components.
- Keep routing and navigation layouts in `apps/src/app/`. Keep business logic in feature modules outside the route directory.
- Prefer feature folders such as features/auth, features/activity, features/wallet and features/rewards for UI, logic, API calls (`api.ts`) and DTOs (`dto.ts`). Keep the shared API client in `apps/src/api/` and all styles in `apps/src/styles/`; keep shared UI and platform services separate.
- Keep server state separate from local UI state and device sensor state. Reuse existing state/data-fetching libraries; do not introduce global state for everything.
- Centralize HTTP requests, auth headers, request cancellation, timeouts, and normalized API errors. Do not hardcode API hosts; use EXPO_PUBLIC_API_URL for non-secret environment configuration.
- Never put private keys, backend credentials or OAuth client secrets into the app, including EXPO_PUBLIC_* variables.
- Use secure platform-backed storage for sensitive session credentials. Never store tokens in ordinary AsyncStorage.
- Treat iOS and Android capabilities independently. Guard platform-specific code and follow permission, lifecycle and background execution constraints.
- Prefer Expo-compatible libraries and verify native compatibility with the existing Expo SDK before adding native dependencies. Document dev-build requirements when Expo Go is insufficient.
- Do not claim background tracking works when the app is terminated, permissions are denied, or the OS restricts execution. Handle those situations explicitly.

### UI and UX

- Prioritize a focused, polished, native-feeling experience designed for real daily use, not generic template-style dashboards.
- Reuse existing design tokens, component patterns, icon styles and approved designs. Do not change branding or invent a new visual system unasked.
- Make today's activity, progress, points balance and next action clear; avoid misleading precision or unnecessary decoration.
- Design meaningful loading, empty, error, offline, permission-denied, and retry states. Preserve user progress through navigation and recoverable interruptions.
- Respect safe areas, font scaling, screen sizes, contrast, touch targets, screen readers and reduced motion.
- Keep UI responsive during sensor processing, map rendering and network calls. Batch or throttle updates based on measured needs.
- Use Vietnamese-friendly localization; keep user-facing strings in localization resources when available, format numbers and dates correctly, and avoid concatenating translated fragments.

## 5. Shared API contract

- The Go backend owns business decisions; the mobile app consumes documented APIs.
- Use /api/v1 for public API routes unless the repository already has another convention.
- Keep JSON request/response and error contracts consistent. Use explicit DTO fields, RFC 3339 timestamps, stable machine-readable error codes, and pagination for lists.
- Validate request shapes and bounds on the backend even when validated in the app.
- Do not expose persistence models, private fraud signals, internal logs or sensitive account data through APIs.
- If an OpenAPI specification exists, keep it and generated clients in sync; otherwise document new or changed endpoint request/response examples. Avoid unnecessary code-generation tools.
- Coordinate breaking API changes with mobile updates. Prefer additive/backward-compatible changes because deployed mobile clients cannot be updated instantly.
- Retries must be safe. Use idempotency identifiers for activity submission, earning points and reward redemption; do not blindly retry non-idempotent requests.

## 6. Activity, rewards, and security invariants

- The server is authoritative for eligibility, points earned, balances, reward availability and redemption.
- Treat step counts, GPS samples, and device metadata as untrusted input. Retain only the provenance needed for eligibility decisions and review.
- Use `Asia/Ho_Chi_Minh` for the pilot earning day. Store timestamps in UTC. Apply the approved, versioned earning policy on the server and reconcile overlapping sources and delayed or revised totals without duplicate credit.
- Keep raw activity data, normalized activity, eligibility decisions and point awards conceptually separate. Record enough provenance for audit without collecting unnecessary personal data.
- Support duplicate/out-of-order submissions, intermittent connectivity, and delayed synchronization. Use stable event/session identifiers and define deduplication behavior.
- Fraud screening should use multiple signals where available. Do not invent thresholds or automatically penalize users based solely on noisy GPS or device differences. Keep rejection reasons and reviewability appropriate to the product.
- Maintain an auditable, append-only points ledger for credits, debits, and adjustments. Check balance, campaign validity, and stock, assign a unique voucher code, debit the ledger, and record redemption in one transaction. Return the original outcome on retry and expose the code only after commit.
- If voucher fulfillment involves an external provider, use an explicit pending/success/failure flow with reconciliation and safe retries rather than treating a network call as part of a database transaction.
- Verify provider identity tokens server-side (signature, issuer, audience, expiration and nonce where applicable). Do not accept client-supplied identity as authenticated identity. Follow the existing session and revocation strategy.
- Authorize access to every resource using authenticated identity, not a user ID supplied by the client. Validate privileges separately for administrative or sponsor operations.
- Rate-limit sensitive endpoints where appropriate, validate input and avoid leaking account existence or secrets.
- Collect step and location data only with appropriate permission, a clear user-facing purpose and data minimization. Request background location only when necessary.
- Make route sharing explicit and opt-in. Provide a preview and hide sensitive start and end locations by default.
- Implement retention and deletion consistent with approved product and privacy requirements. Never add analytics containing raw GPS points or health/activity data by default.

## 7. Testing and acceptance

### Backend

- Use Testify's `require` and `assert` packages for Go test assertions. Use `require` when a failed check prevents the test from continuing.
- Add table-driven unit tests for business rules and failure paths; integration tests with PostgreSQL for queries, transactions, constraints and concurrent writes.
- Test HTTP handlers with httptest and verify validation, auth, error mapping and response contracts.
- For points and redemption, test retries, duplicates, insufficient balance, inventory races, rollback and concurrent redemption.
- Run from backend/:
  ```sh
  gofmt -w <changed-go-files>
  go test ./...
  go vet ./...
  go build ./...
  ```
- Run go test -race ./... when changing concurrency-sensitive code and the environment supports it.

### Admin web

- Run `npm run lint`, `npm run typecheck`, `npm test` and `npm run build` from `admin-web/`. Go commands work without a built dashboard.

### Mobile

- Follow the verification commands in `apps/AGENTS.md` and existing test tooling.
- Test loading, empty, permission-denied, offline, retry and slow-network states.
- Test auth, foreground/background transitions, activity recovery and platform-specific behavior on iOS and Android when hardware/builds are available.
- Do not claim real-device tests or native capability verification unless performed. Clearly state what remains to validate.

### Completion checklist

- Scope and acceptance criteria are met on both sides of the API where applicable.
- API contracts, migrations, environment examples and documentation are updated if affected.
- Security and privacy invariants are preserved.
- Existing behavior is not unintentionally changed.
- Relevant checks pass; report exact failures or checks not run.
- Summarize changed files, decisions and trade-offs, and any remaining work. Never hide assumptions or silently broaden scope.

## 8. Working with uncertainty

- Choose simple, maintainable implementations compatible with the existing repository.
- Ask before making a consequential product decision, adopting another framework, introducing a new service, or performing an irreversible action.
- If the task specifies an approach that conflicts with these conventions, explain the trade-off and follow the user's explicit direction where safe.
- Distinguish implemented behavior from recommendations, placeholders and future work.
