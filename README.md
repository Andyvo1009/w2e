# Dibo

- [apps/](apps/) contains the Expo mobile app.
- [backend/](backend/) contains the Go API.

## Local development

Run these commands from the repository root. Start the mobile app and backend in separate terminals.

| Command | Starts |
| --- | --- |
| `make infra-up` | Local PostgreSQL. The command waits for the database to be ready. |
| `make migrate` | Applies pending SQL migrations with Flyway. Compose waits for PostgreSQL. |
| `make backend` | The Go API in `backend/cmd/api` on port 8080. Start PostgreSQL first. |
| `make admin-web` | Installs and builds the [operator dashboard](#admin-dashboard), which the API then serves at `/admin`. Needs Node.js 22. |
| `make mobile` | The Expo dev server on port 8081. Install the app dependencies first with `npm --prefix apps ci`. |

The default local database URL is `postgres://postgres:postgres@127.0.0.1:5432/walkearn?sslmode=disable`. Export `DATABASE_URL` to use another database or `PORT` to change the API port. The health endpoint is [localhost:8080/health](http://localhost:8080/health). Use `make infra-down` to stop PostgreSQL and keep its data.

See the [mobile app guide](apps/AGENTS.md) for platform and development instructions.

### Database migrations

Run `make migrate` for a fresh database. If your local database was migrated
by the previous Makefile, run `make migrate-baseline` once, then
`make migrate`. Flyway starts at version 0 and records the three existing,
idempotent setup scripts while preserving data.

The database image is `postgis/postgis` on PostgreSQL 17 Alpine, because recorded
routes use PostGIS. It reuses the existing `postgres_data` volume. The image is
published for amd64 only, so Apple silicon runs it through emulation; the first
`make infra-up` after switching recreates the container.

Name new files in `backend/migrations` using `V<number>__<description>.sql`.
Keep the contents of migrations that have already run. Inspect the migration
history with `docker compose run --rm flyway info`.

### Deployment

Railway builds [backend/Dockerfile](backend/Dockerfile) and deploys each push to `main`.
Before each release it runs [backend/migrate.sh](backend/migrate.sh), which applies pending
migrations to the database in `DATABASE_URL`. If a migration fails, the release stops and the
current version keeps running.

Set the Railway service's root directory to `/backend` and its config file path to
`/backend/railway.toml`. Without that path, Railway skips the migrations. The image holds only the
backend, so `/admin` on the live API does not show the dashboard; its endpoints still work.

The current version keeps serving while migrations run, so each migration must also work with
the code that is already live. Keep the Flyway version in `backend/Dockerfile` and
`docker-compose.yaml` the same.

See [docs/pilot-release.md](docs/pilot-release.md) for releasing to the pilot, undoing a release,
restoring the database and support, and [docs/pilot-checklist.md](docs/pilot-checklist.md) for checks on phones.

## Pilot authentication

Start PostgreSQL with `make infra-up` and apply the local SQL migrations with `make migrate`.
Export `GOOGLE_CLIENT_ID` with the Google OAuth web client ID and set `JWT_SECRET` to a
random secret of at least 32 bytes before running `make backend`. Keep the secret in local
or deployment configuration. With auth settings unset, the API still serves its health endpoint.

Under `/api/v1`, mobile exchanges a Google ID token using `POST /auth/google` with
`{"id_token":"..."}`. The API returns `access_token`, `refresh_token`, `expires_in` (seconds),
and `user`. Send the access token as `Authorization: Bearer …` to `GET /me`. Send
`{"refresh_token":"..."}` to `POST /auth/refresh` to rotate the session token or
`POST /auth/logout` to end that session. After expiry, users can sign in through Google again.
The app keeps the refresh token and the user's profile in secure storage. When the API cannot
be reached, or does not answer within 3 seconds, it opens as that user and checks the session
again on the next request or when it returns to the foreground. Only `401 invalid_session`
signs the user out.

For the mobile sign-in flow, create Google OAuth clients for the web audience and for the
iOS bundle ID and Android package/signing certificate used by the app. Set these public
variables in `apps/.env.local` or the development build environment:

| Variable | Value |
| --- | --- |
| `EXPO_PUBLIC_API_URL` | Backend origin reachable by the device, such as your development machine's LAN address and API port. The app also opens the privacy policy and terms from it |
| `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` | The same OAuth web client ID used by `GOOGLE_CLIENT_ID` |
| `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` | The platform OAuth client ID for iOS |
| `EXPO_PUBLIC_SUPPORT_EMAIL` | Optional. Public support address that users can email from the app; without it, the app hides the contact action |
| `EXPO_PUBLIC_EMAIL_SIGN_IN` | Optional. `true` offers email sign-in. Set it only when the API can send email; see [Email and password sign-in](#email-and-password-sign-in) |
| `EXPO_PUBLIC_APPLE_SIGN_IN` | Optional. `true` offers Apple sign-in on iOS; see [Sign in with Apple](#sign-in-with-apple) |
| `EXPO_PUBLIC_SENTRY_DSN` | Optional. Where release builds send crash reports, see [Crash reports](#crash-reports); without it, nothing is sent |
| `IOS_BUNDLE_IDENTIFIER` | Bundle identifier registered for the iOS client |
| `ANDROID_PACKAGE` | Package name registered for the Android client |
| `GOOGLE_MAPS_ANDROID_API_KEY` | Optional. Google Maps key for the maps on Android, see [below](#google-maps-on-android); without it, the app shows no map there |

Use an iOS or Android development build for Google sign-in. For a local build, run
`npx expo run:ios` or `npx expo run:android` from `apps/`.

### Sign in with Apple

Apple sign-in is off until the API and the app build are both configured. It has not been
tried against Apple's servers yet. Set all of these for the API:

| Variable | Value |
| --- | --- |
| `APPLE_CLIENT_ID` | The app's bundle ID, the same as `IOS_BUNDLE_IDENTIFIER` |
| `APPLE_TEAM_ID` | Team ID of the Apple developer account |
| `APPLE_KEY_ID` | ID of a key with Sign in with Apple enabled |
| `APPLE_PRIVATE_KEY` | Content of that key's `.p8` file. Line breaks may be written as `\n` |
| `APPLE_TOKEN_KEY` | `openssl rand -base64 32`. Encrypts the stored Apple tokens, so keep it unchanged |

With a value missing or invalid, the API logs the reason and leaves only Apple sign-in off
(`404`). It needs the private key to revoke Apple's authorization when an account is deleted.

To finish the setup, enable Sign in with Apple for the App ID, create the key, and set the
variables above. Then build the iOS app with `EXPO_PUBLIC_APPLE_SIGN_IN=true`, which adds the
entitlement and shows the button on devices that support it. Apple delivers mail to hidden
addresses only from sender domains registered in the developer account.

The app sends `{"identity_token":"...","authorization_code":"...","nonce":"...","full_name":"..."}`
to `POST /auth/apple` and gets a session. `nonce` is a random value whose SHA-256, in hex, the
app gave to Apple, and each one works once. The name is only used for a new account. Accounts
are matched by Apple's user ID, never by email. A rejected identity returns
`401 invalid_identity`, and `503 apple_unavailable` means Apple could not confirm it.

The API exchanges the authorization code for a refresh token and stores it encrypted, only to
revoke it later. Deleting an account does not wait for Apple: the encrypted token moves to
`apple_revocations` without any link to the user, and a background task revokes it right away
and then every hour until Apple confirms.

### Google Maps on Android

iOS uses Apple Maps and needs no key. On Android the maps need a Google Maps key:

1. In a Google Cloud project with billing, enable **Maps SDK for Android**.
2. Under **Credentials**, create an API key. Restrict it to **Android apps** with the app's
   `ANDROID_PACKAGE` and the SHA-1 of each signing certificate: the development or EAS build
   keystore, and the app signing key in Play Console for releases.
3. Under **API restrictions**, allow only **Maps SDK for Android**.
4. Set `GOOGLE_MAPS_ANDROID_API_KEY` in `apps/.env.local`, or as an environment variable of the
   EAS build. Never commit it, and do not give it an `EXPO_PUBLIC_` name.

The key is written to the Android manifest when Expo generates the native project. The app
itself only learns whether there is one, because Google Maps closes an app that shows a map
without a key. After adding, changing or removing the key, run
`npx expo prebuild --platform android --clean` from `apps/` before the next local build. An
older `apps/android` folder keeps the previous manifest, so the app could close.

### Crash reports

Release builds can report JavaScript crashes and unexpected errors to [Sentry](https://sentry.io).
It is off until `EXPO_PUBLIC_SENTRY_DSN` is set, and always off in development and on the web.

To turn it on, the owner:

1. Creates a Sentry organization. Choose the **European Union** under **Data Storage Location**,
   so reports are stored in Germany. The region cannot be changed later, and some account and
   project settings stay in the US with either choice.
2. Creates a **React Native** project and copies its DSN. The DSN is public: it only allows sending.
3. Under the project's **Security & Privacy** settings, turns on data scrubbing and turns off
   storing IP addresses. Check these before the first build, because Sentry sees the address of
   each phone that sends a report.
4. Creates a token under **Organization Settings > Developer Settings > Organization Tokens**.
5. Sets these for the release build, then generates the native projects again with
   `npx expo prebuild --clean` from `apps/`:

| Variable | Value |
| --- | --- |
| `EXPO_PUBLIC_SENTRY_DSN` | The project's DSN |
| `SENTRY_ORG`, `SENTRY_PROJECT` | The slugs of the organization and project |
| `SENTRY_AUTH_TOKEN` | The token, as a secret of the build. Never commit it, and never give it an `EXPO_PUBLIC_` name |

6. Reviews the privacy policy, which describes these reports, and the data answers in both stores.
7. Installs the build and checks that a report arrives with readable file names and lines.

The last three variables upload the source maps that make reports readable. Unless all three are
set, the build uploads nothing and works as before. They must be set the same way when the
native projects are generated and when they are built.

A report holds the kind of error, its place in the code, the time, the app version, the system and its
version, and for some errors the part of the app and the HTTP status. `filter.ts` in
`apps/src/features/crash-reports/` builds it from that list and leaves out the rest, including
the error's text, which can quote data. Lost connections, refused requests (4xx), cancelled
requests and missing permissions are not reported.

Two kinds of crash are missing. Crashes in native code are not reported, because Sentry's native part sends
them without passing the filter; look for them in App Store Connect and Play Console. Reports are not
stored on the phone, so an error without a connection is lost.

### Email and password sign-in

Run `make migrate` to add the nullable `users.password_hash` column. Existing
accounts keep their profile. Email users can set a password after verifying a
code, and Google users retain their existing sign-in method. PostgreSQL only
stores a salted Argon2id hash for a password. New passwords must have 15–128
characters.

For password setup and recovery, set
`SMTP_ADDR` to your SMTP relay's host and submission port (for example, port 587),
`SMTP_FROM` to a verified sender address, and `SMTP_USERNAME` and `SMTP_PASSWORD`
if the relay requires SMTP authentication. The API requires STARTTLS for delivery.
The password sign-in endpoint works with `JWT_SECRET` even when SMTP is offline.
Railway blocks SMTP below its Pro plan. The app shows email sign-in only in builds with
`EXPO_PUBLIC_EMAIL_SIGN_IN=true`, since nobody can create an account without a code.
Set `EXPO_PUBLIC_API_URL` to an HTTPS origin for release builds.

All paths below use the `/api/v1` prefix.

| Endpoint | Request body | Result |
| --- | --- | --- |
| `POST /auth/email/password` | `{"email":"...","password":"..."}` | Returns a session. An incorrect credential returns `401 invalid_credentials`. |
| `POST /auth/email/password/code` | `{"email":"..."}` | Sends an 8-digit setup or recovery code. Returns `204` on delivery. |
| `POST /auth/email/password/reset` | `{"email":"...","code":"...","password":"..."}` | Consumes the code, saves the password hash, revokes existing sessions, and returns `204`. Sign in with the saved password afterward. |

Password-code requests share the one-minute cooldown with legacy email codes.
Codes expire after 10 minutes and allow five guesses. Password sign-in allows
ten attempts per normalized address in a 15-minute window. A successful
sign-in or password reset clears the count. Apply request rate
limits at the API ingress when exposing these endpoints publicly.

The legacy `POST /auth/email/code` and `POST /auth/email/verify` endpoints still
support older clients for accounts that have yet to set a password.

### Adding a sign-in method

Google, Apple and email are separate sign-in identities, and signing in with a new one
creates a new account. A signed-in user can add the methods that the account does not have
in **Cá nhân**. Accounts are never linked because their email addresses match, and a method
cannot be removed yet. All paths below use the `/api/v1` prefix and need a bearer access token.

| Endpoint | Request body | Result |
| --- | --- | --- |
| `GET /me/sign-in-methods` | — | Returns `{"linked":[{"provider":"google","email":"..."}],"available":["apple","email"],"recent_sign_in":true}`. `available` lists what this API offers and the account does not have. |
| `POST /me/sign-in-methods/google` | `{"id_token":"..."}` | Adds the Google account and returns the same body as `GET`. |
| `POST /me/sign-in-methods/apple` | Same as `POST /auth/apple` | Adds the Apple account and returns the same body as `GET`. The name is ignored. |
| `POST /me/sign-in-methods/email/code` | `{"email":"..."}` | Sends an 8-digit code. Returns `204` on delivery, whether or not the address has an account. |
| `POST /me/sign-in-methods/email` | `{"email":"...","code":"...","password":"..."}` | Uses the code, adds the address with the password, and returns the same body as `GET`. |

- The session must come from a sign-in within the last 15 minutes. Refreshing it does not
  count, and sessions from before migration V24 never do. Otherwise the `POST` endpoints
  return `403 recent_sign_in_required` and the app asks the user to sign in again.
- `409 identity_taken` means that the identity already has its own account. It is only
  returned after the caller proved that they own the identity. Nothing is merged, and points
  and vouchers never move. `409 method_already_linked` means that this account already uses a
  different identity of that kind.
- Adding the same identity again succeeds and changes nothing; an email keeps its password.
- A rejected identity, code or password returns `400` with `invalid_identity`, `invalid_code`
  or `invalid_password`. `401` is only used for the session itself.
- The `POST` endpoints share a limit of ten requests per minute for each user. Codes have the
  same cooldown, expiry and guess limit as above, and only work for adding a method.
- Existing sessions stay valid. The account keeps its name and the `email` in `GET /me`.

### Profile and daily step goal

`GET /api/v1/me` returns the signed-in user's profile. Send a bearer access token
with `PUT /api/v1/me` to update the display name and goal. The email remains
read-only. For example, send `{"full_name":"An Nguyễn","daily_step_goal":6500}`.
The API returns the saved profile, including its `id` and `email`. Use an empty
name to clear it or `null` to clear the goal. A goal must be a positive integer
when set. New and existing accounts start without a goal.

The user returned by sign-in, refresh and `GET /me` also has `onboarded_at`, which
is `null` until the first-time setup is done. `POST /api/v1/me/onboarding` takes no
body, records the time and returns the user. Repeating it keeps the first time.
While the value is `null`, the app asks for a display name, a daily goal, health
consent and a first reward before **Hôm nay**. Only the name is required. Skipping
consent leaves it `not_set`, and the chosen reward is saved on the phone only.

### Health consent and account deletion

The **Cá nhân** tab lets a signed-in user choose whether to share step counts
for goal progress and point calculation. The app records the choice on the
account and explains that the device connection is still pending. HealthKit
and Health Connect permissions are handled by their separate integrations,
which must also check device access before reading steps.

Step sync requires a grant of the current consent version. The app checks
consent before it reads any step data and shows a prompt on **Hôm nay** that
opens the consent sheet until consent is granted. The server also rejects
`POST /api/v1/health/sync` with `403 consent_required` when consent is not
set, declined, withdrawn, or granted for an older version. Withdrawing consent
stops new syncs but keeps stored daily totals, and `GET /api/v1/dashboard`
still returns them. Account deletion removes them.

The app saves today's last steps and points on the phone, so **Hôm nay** shows them while it
syncs. They are not shown on another day or to another account, and are deleted on sign-out,
account deletion and when the user stops sharing steps.

All endpoints below require a bearer access token and operate on its account.

| Endpoint | Request body | Result |
| --- | --- | --- |
| `GET /api/v1/me/health-consent` | — | Returns the account's current decision. |
| `PUT /api/v1/me/health-consent` | `{"granted":true,"policy_version":1}` or `{"granted":false}` | Grants, declines, or withdraws consent and returns the saved decision. |
| `DELETE /api/v1/me` | — | Deletes the account and returns `204` after commit. The app asks for confirmation first and returns to Welcome afterward. |

A new or existing account without a decision receives
`{"status":"not_set","policy_version":null,"updated_at":null}`. The other
statuses are `granted`, `denied`, and `revoked`. A saved decision includes an
RFC 3339 timestamp. Repeating the same choice preserves its timestamp.
Missing or unsupported policy versions on grants return
`400 invalid_consent_version`. Withdrawing consent is independent of the
policy version, so older clients can withdraw it. Account deletion removes
the profile, linked credentials, active sessions, consent, step reports, point
awards, and pending email
codes and attempt records for linked email identities. Old access and refresh
tokens return `401 invalid_session` after deletion.

### Privacy policy, terms and support

The API serves two public Vietnamese pages, `GET /privacy` and `GET /terms`, without
sign-in, cookies or scripts. Their text is in `backend/internal/legal/templates/`.
**It is a draft for the closed pilot and still needs the owner's or a lawyer's approval.**
It describes what the code stores and for how long, so update it and its date together
with any change to data collection, retention, the earning policy or service providers.

Set `SUPPORT_EMAIL` on the API to a public support address to show a contact section on
both pages. Without it the section is left out; an invalid address stops the API at start.

The app links the pages from Welcome, the health consent sheet and **Cá nhân**, which also
has **Hỗ trợ và góp ý** when `EXPO_PUBLIC_SUPPORT_EMAIL` is set. On Android,
`apps/plugins/with-health-privacy-policy.js` makes the privacy link in Health Connect open
`/privacy` in the browser. It takes the address from `EXPO_PUBLIC_API_URL` when the native
project is generated, so run `npx expo prebuild --platform android` again after changing it.

### Operator access

Every account starts as a `customer`. Operators can use the admin endpoints
under `/api/v1/admin`; customers receive `403 forbidden` and requests without
a session receive `401 invalid_session`. The role is read from PostgreSQL on
every request, so revoking it applies from the next request, even with an
unexpired access token. The customer `GET /api/v1/me` response does not include
the role.

With PostgreSQL running (`make infra-up`) and migrations applied, grant or
revoke access for the local accounts that use an email address:

```sh
make grant-operator EMAIL=ops@example.com
make revoke-operator EMAIL=ops@example.com
```

The address matches regardless of case. If you signed in with both Google and
email using that address, both accounts change. The command prints the changed
accounts, or `UPDATE 0` when none match. Access belongs to the account, so every sign-in
method that the account has or adds later can use it. The command matches the account's own
`email`, which does not change when a sign-in method is added. `GET /api/v1/admin/me` returns
`{"id":"...","email":"...","role":"operator"}` for an operator.

### Admin dashboard

Operators manage partners, campaigns, voucher codes and users at `/admin` on the API's
address, for example `http://localhost:8080/admin`. The dashboard is a React app in
`admin-web` that the Go API serves, and it gets all its data from the
[admin endpoints](#admin-endpoints). A sign-in lasts 12 hours. Changing a password or
revoking operator access ends it.

```sh
make admin-web       # build the dashboard, which make backend then serves
make admin-web-dev   # or, once installed, run it at http://localhost:5173/admin/ with live reload
```

The build goes into `admin-web/dist`, which Git ignores. The API reads it from there when a
page is opened, so a new build needs no restart. Set `ADMIN_WEB_DIR` to use another folder; the
default is relative to `backend/`. Without a build, `/admin` only says that the dashboard was not
built. The Docker image does not include the dashboard. The dev server passes API requests to
`http://localhost:8080`; set `API_URL` to use another address. Its checks are `npm run lint`,
`npm run typecheck`, `npm test` and `npm run build` in `admin-web`.

Operators sign in with email and password. The Google button also appears when
`GOOGLE_CLIENT_ID` is set. It works only after you add these to that OAuth web client
in the Google Cloud console, for each address the pages run on:

| Setting | Value |
| --- | --- |
| Authorized JavaScript origins | `https://<api host>` |
| Authorized redirect URIs | `https://<api host>/admin/login/google` |

- **Campaigns:** a new campaign is hidden until an operator turns it on. Edits apply to
  later redemptions; codes already redeemed keep their price and expiry. A campaign's
  partner cannot change.
- **Codes:** paste codes or upload a `.txt` or `.csv` file with one code per line, up to
  10,000 at a time. One bad line rejects the whole import. Codes the partner already
  has, in this or another campaign, are skipped, so an import can be repeated.
- **Stock:** pages show how many codes are left and redeemed, never the saved codes.
- **Cost per code:** optional, in whole VND, what the pilot pays the partner for each
  redeemed code. The report uses it for reward cost.
- **Limit per user:** optional, 1 to 1,000 redemptions per user over the whole campaign.
  A new campaign suggests 1; empty means no limit. Lowering it only blocks further
  redemptions.
- **Steps to unlock:** optional, 1 to 10,000,000 accepted steps a user must walk before
  redeeming, on top of the points price. They count from the campaign's start day.
- **Challenges:** a new challenge is hidden until an operator turns it on, no later than
  its first day. Then every user takes part. Challenges that are on cannot share a day.
  From the first day on, only the title can change; turning a challenge off then is final.
- **Users:** search by email, name or user ID. A user's page shows their balance,
  points history, redeemed vouchers with codes, and step flags. Operators can review
  each flag there, as with the flag endpoints below.
- **Suspending earning:** needs a note, which the page lists with the operator and
  time in an append-only trail. While earning is suspended, steps still sync and
  each day's award is recorded, but no points reach the wallet; the page shows them
  as held. Restoring earning credits the held points at once. Suspension does not
  stop redemptions with points the user already has. The app tells the user that
  new points are on hold and how many, but never the note, the operator or any flag.
- **Points review:** `/admin/holds` lists the days whose points wait for a decision, with
  the reasons, and the decisions already made. An operator approves or rejects the whole
  day with a note. The first decision is final. See [Points on hold](#points-on-hold).
- **Report:** `/admin/analytics` shows, for customers who signed up between two optional
  dates: sign-ups; how many granted health sharing, synced steps, earned points and
  redeemed vouchers; D1 and D7 retention; average accepted steps per earning day;
  points awarded, without rejected ones, and spent; and reward cost in total, per sign-up and per redeeming
  user. Operator accounts are left out. Redemptions from campaigns without a cost are
  counted separately, not as zero.

Dates are in Vietnam time. Outside `localhost` and `127.0.0.1` the dashboard needs HTTPS.

Retention counts a customer as back on day 1 or day 7 after sign-up if the app made
any signed-in request that day. Only the date is stored, in `user_active_days`; the
report holds no health or location data.

### Admin endpoints

The dashboard uses these JSON endpoints under `/api/v1/admin`. Without an operator
session they return `401 invalid_session`, and for a customer `403 forbidden`. Only the
two `/login` endpoints need no session.

| Endpoint | Request | Result |
| --- | --- | --- |
| `GET /login` | | `{"google_client_id":"..."}`, or `null` when Google sign-in is off |
| `POST /login` | `{"email":"...","password":"..."}` | `204` and the session cookie; `401 invalid_credentials`, `403 forbidden`, `429 retry_later` or `503 password_unavailable` |
| `POST /logout` | | `204`. Ends the session |
| `GET /me` | | `{"id":"...","email":"...","role":"operator"}` |
| `GET /partners` | | `{"partners":[{"id":"...","name":"...","campaigns":2}]}` |
| `POST /partners` | `{"id":"...","name":"..."}` | `204`, or `409 partner_exists` |
| `PUT /partners/{id}` | `{"name":"..."}` | `204`, or `409 partner_exists` |
| `GET /campaigns` | Optional `page`, from 1 | `{"campaigns":[...],"next_page":2}`, 50 a page, newest first. `next_page` is `null` on the last page |
| `POST /campaigns` | `id`, `partner_id` and the campaign's details | `204`. The campaign starts turned off |
| `GET /campaigns/{id}` | | The campaign |
| `PUT /campaigns/{id}` | The campaign's details | `204` |
| `PUT /campaigns/{id}/active` | `{"active":true}` | `204` |
| `POST /campaigns/{id}/codes` | A `multipart/form-data` form of up to 2 MB with `codes`, as text, or `file` | `{"added":2,"duplicates":1,"elsewhere":0}` |
| `GET /challenges` | Optional `page`, from 1 | `{"challenges":[...],"next_page":2}`, 50 a page, latest first day first |
| `POST /challenges` | `id` and the details: `title`, `first_day`, `last_day`, `target_steps` and `reward_points`, or `null` | `204`. The challenge starts turned off |
| `GET /challenges/{id}` | | The challenge |
| `PUT /challenges/{id}` | The challenge's details | `204`, `409 challenge_started` when more than the title changes too late, or `409 challenge_overlap` |
| `PUT /challenges/{id}/active` | `{"active":true}` | `204`, `409 first_day_passed`, `409 challenge_overlap`, or `409 challenge_started` once it was turned off for good |
| `GET /users` | Optional `q`, up to 200 characters | `{"users":[...],"limit":50}`, the newest 50 matches |
| `GET /users/{id}` | | The account with `balance`, `earning`, `flags`, `transactions`, `redemptions` and `gps`, each list with its latest 50 |
| `POST /users/{id}/earning` | `{"suspended":true,"note":"..."}` | `204`, or `400 invalid_note` |
| `POST /users/{id}/step-flags/{flag}/reviews` | `{"decision":"cleared","note":"..."}` | `204`, `400 invalid_review`, or `404 flag_not_found` when the flag is not this user's |
| `GET /holds` | Optional `status` (`open`, the default, or `decided`) and `cursor` | `{"holds":[...],"next_cursor":"42"}`, 20 a page. Open holds start with the oldest, decided ones with the newest |
| `POST /holds/{id}/decision` | `{"decision":"approved","note":"..."}`, or `rejected` | `204`, `400 invalid_note`, `404 hold_not_found`, or `409 hold_decided` when another decision came first |
| `GET /analytics` | Optional `from` and `to`, as `YYYY-MM-DD` | The report's totals |

The step flag endpoints below belong here too. A campaign looks like this; its details
are the fields from `title` to `required_steps`:

```json
{
  "id": "20ca67ba-1dd4-4b96-a3d5-59249d87ff19",
  "partner_id": "177fec1a-626f-476c-9420-89572a71e3e1",
  "partner": "Sample Coffee",
  "title": "30,000 VND off",
  "description": "",
  "category": "coffee",
  "points_price": 1000,
  "terms": "One drink per bill.",
  "valid_days": 30,
  "image_url": null,
  "starts_at": "2026-12-01T01:00:00Z",
  "ends_at": null,
  "unit_cost_vnd": 20000,
  "limit_per_user": 1,
  "required_steps": null,
  "active": true,
  "status": "live",
  "codes_left": 2,
  "codes_assigned": 0
}
```

`status` is `off`, `ended`, `scheduled`, `no_codes` or `live`. The caller chooses the
UUID of a new partner or campaign, so sending the request again creates nothing more.
Refused details return `400` with every field to fix, for example
`{"code":"invalid_fields","fields":["title","ends_at"]}`. A refused import adds no code
and returns `400` with `codes_and_file`, `no_codes`, `too_many_codes`, or
`{"code":"invalid_codes","lines":[2,5],"line_count":2}`, which lists the first 10 lines
to fix. Unknown IDs return `404`. No endpoint returns saved codes, except a user's
redeemed ones in `GET /users/{id}`.

**Session.** Signing in sets an `HttpOnly`, `Secure`, `SameSite=Strict` cookie that
browsers send only to `/api/v1/admin` (`Secure` is left out on `localhost` and
`127.0.0.1`). `GET /me` and the `/step-flags` endpoints also accept the bearer access
token of an operator's app session; the others accept only the cookie.

**CSRF.** Every request that changes data, including sign-in, must come from the API's
own address: the API checks `Sec-Fetch-Site`, or `Origin` in older browsers, and returns
`403 cross_site_request` otherwise. Tools that are not browsers send neither header and
are unaffected. Google posts its sign-in result from its own site to
`/admin/login/google`, which checks Google's double-submitted `g_csrf_token` instead.
There is no CORS.

### Abuse limits and step review

Step sync checks each day's total, without steps typed in by hand, against these
pilot limits:

| Rule | Broken when | Result |
| --- | --- | --- |
| `impossible_volume` | More than 100,000 steps in a day | Rejected: the total is not stored and the day is listed in `rejected`. Other days in the request still sync. |
| `high_volume` | More than 50,000 steps in a day | Flagged |
| `high_rate` | More than 250 steps a minute, nonstop since midnight | Flagged |
| `step_jump` | More than 200 steps a minute between two readings from one device | Flagged |

Both rates allow 5 extra minutes for clock differences and batched steps. A flagged
day keeps its steps and the points already in the wallet. Some flags put the rest of the
day's points on hold; see [Points on hold](#points-on-hold). Each rule is recorded once
per user and day. The app is not told about flags.

Walks and runs that users record themselves add three GPS rules. Each API process
checks them hourly, so a flag can take up to an hour to appear. They are evidence
for review, never hold points on their own, and most users never record:

| Rule | Broken when |
| --- | --- |
| `gps_speed` | A recording's average moving speed (distance over moving time) is over 6 m/s, judged after 60 seconds of moving, or it has at least 30 seconds of riding: stretches over 12 m/s, which its distance leaves out. |
| `gps_errors` | Over 30% of a recording's points were dropped as GPS errors: inaccurate fixes and impossible jumps, not standing still. Judged from 20 points. |
| `gps_distance` | A day's recorded distance is over 1.5 m per step of that day. Judged from 500 m, on days with steps, once the day is over and the phone has synced its steps since. |

The review covers recordings uploaded in the last 7 days and days in the last 7
days. A GPS flag stores the day's steps when it was raised, and `measured`: meters a
second (of the riding, if there was any), the share rejected, or meters a step.
`gps_speed` and `gps_errors` also store `recording_id`, which becomes `null` if the
user deletes the recording. The operator's user page shows the latest recordings and days with these values.

Operators can also use these endpoints under `/api/v1/admin`:

| Endpoint | Request | Result |
| --- | --- | --- |
| `GET /step-flags` | Optional `status` (`open`, the default, or `reviewed`), `limit` (1 to 50, default 20) and `cursor` | `{"flags":[...],"next_cursor":"42"}`, newest first |
| `POST /step-flags/{id}/reviews` | `{"decision":"cleared","note":"charity walk"}` | Records a `cleared` or `confirmed` decision. The note can be empty, up to 500 characters. |

```json
{
  "id": "42",
  "user_id": "5f0c...",
  "date": "2026-12-24",
  "rule": "high_volume",
  "steps": 60000,
  "rejected": false,
  "created_at": "2026-12-24T12:30:00Z",
  "review": null
}
```

A GPS flag adds `"recording_id"` (for `gps_speed` and `gps_errors`) and
`"measured"`, for example `"rule": "gps_speed", "measured": 9.8`.

Reviews are an append-only audit trail. A changed decision adds a review, and the
latest one applies. Reviews do not change points, but a flag whose latest review is
`cleared` no longer causes a new hold. Deleting an account removes its flags and their
reviews.

### Points on hold

A step sync puts a day on hold, in the transaction that awards it, when the day has points
that are not in the wallet yet and one of these flags:

| Flag | Holds the day |
| --- | --- |
| `impossible_volume`, `high_volume` or `high_rate` | Yes |
| `step_jump` | Only together with `gps_speed` or `gps_distance` on the same day |
| `gps_speed`, `gps_distance` or `gps_errors` | Not on their own |

- **What is held:** only the day's points that are not in the wallet. Points already there
  stay, and other days earn as usual. A challenge reward waits too when the user needs that
  day's steps to reach the target. Held days still count towards a voucher's required steps
  and the streak.
- **Decision:** an operator approves or rejects the whole day once, with a note. Approving
  credits the points at once and the day then earns as usual. Rejecting adds nothing: the
  day earns no more points, and its steps stop counting towards challenges. Wallet entries
  are never changed or removed.
- **No decision:** after 7 days the points are credited automatically. The API checks
  hourly and records the decision without an operator.
- **Suspended accounts:** a sync puts no day on hold while earning is suspended. Restoring
  earning credits everything except days that are on hold or were rejected. A day approved
  during a suspension is credited when earning is restored.
- **Concurrency:** syncs, decisions and suspension changes for one user run one at a time.
  Sending the same decision again returns `204`; a different one returns `409`.

Holds are in `award_holds` and decisions in the append-only `award_hold_decisions`. Days
flagged before holds existed are held only if a later sync finds points still to credit.
Deleting an account removes both. An item of `GET /api/v1/admin/holds` looks like this:

```json
{
  "id": "42",
  "user_id": "5f0c...",
  "email": "walker@example.com",
  "date": "2026-12-24",
  "steps": 60000,
  "points": 80,
  "reward_points": 200,
  "flags": [],
  "created_at": "2026-12-24T12:30:00Z",
  "release_at": "2026-12-31T12:30:00Z",
  "decision": null
}
```

`flags` lists all of the day's step flags in the form shown above, and `points` is the
day's part without `reward_points`. `decision` holds `decision`, `operator_id` (`null`
for an automatic release), `note` and `created_at`.

Each user can call `POST /health/sync` 30 times a minute and `POST /redemptions`
10 times a minute. Further requests return `429 retry_later` with a `Retry-After`
header in seconds. Counts are kept in memory, so each server instance counts
separately.

### Voucher marketplace

Both endpoints require a bearer access token. They only return campaigns that are
active and between `starts_at` and `ends_at`.

`GET /api/v1/vouchers` lists vouchers, cheapest first. `category` is optional and
is `coffee`, `food` or `lifestyle`. `limit` is 1 to 50 (default 20). To read the
next page, pass `next_cursor` as `cursor`; it is `null` on the last page. An
invalid value returns `400 invalid_request`.

```json
{
  "vouchers": [
    {
      "id": "00000000-0000-4000-8000-000000000011",
      "partner": "Sample Coffee",
      "title": "30,000 VND off",
      "description": "Iced milk coffee or black coffee at the partner shop.",
      "category": "coffee",
      "points_price": 1000,
      "terms": "One drink per bill.",
      "valid_days": 30,
      "image_url": null,
      "ends_at": null,
      "available": true,
      "limit_per_user": 1,
      "redeemed_count": 0,
      "unlock": {"required_steps": 50000, "steps": 21300, "first_day": "2026-12-20"}
    }
  ],
  "next_cursor": null
}
```

`GET /api/v1/vouchers/{id}` returns one voucher in the same shape, or
`404 voucher_not_found`. `valid_days` counts from redemption. `available` is
`false` when every code is assigned; these endpoints never return codes or stock counts.
`limit_per_user` is how many times one user can redeem the voucher over the whole
campaign, or `null` for no limit. `redeemed_count` is how many times the signed-in
user already has; it can exceed a limit that was lowered later.

`unlock` is `null` when the voucher only costs points. Otherwise the user must also walk
`required_steps` before redeeming. `steps` adds up their accepted daily totals, the same ones
that earn points, from `first_day`, the campaign's start day in `Asia/Ho_Chi_Minh`. The whole
start day counts, whatever the campaign's start time. GPS recordings are never needed.

### Redeeming a voucher

`POST /api/v1/redemptions` requires a bearer access token. It assigns one code,
takes the points and records the redemption in one transaction, or changes
nothing.

```json
{
  "voucher_id": "00000000-0000-4000-8000-000000000011",
  "points_price": 1000,
  "idempotency_key": "3f0c8a52-6f0e-4d55-9c39-0d3f0f1c2b7a"
}
```

`points_price` is the price the user saw. `idempotency_key` is a lowercase UUID
the app creates once per redemption the user confirms. After a timeout or a lost
response, send the same request again: it returns the original redemption, even if
the campaign has since ended or sold out, the user has reached the limit, or their steps
were corrected to fewer than required.

```json
{
  "id": "5b7f6c1e-2f43-4c55-8a39-7f1d8a0e6b11",
  "voucher_id": "00000000-0000-4000-8000-000000000011",
  "code": "SAMPLE-1",
  "points_price": 1000,
  "redeemed_at": "2026-12-23T12:30:00Z",
  "expires_at": "2027-01-22T12:30:00Z"
}
```

| Status | Code | Meaning |
| --- | --- | --- |
| 400 | `invalid_request` | A field is missing, malformed or unknown |
| 404 | `voucher_not_found` | The campaign does not exist or is not active now |
| 409 | `redemption_limit_reached` | The user already redeemed it `limit_per_user` times |
| 409 | `price_changed` | The voucher no longer costs `points_price` |
| 409 | `steps_required` | The user has not walked `required_steps` yet |
| 409 | `insufficient_points` | The balance is lower than the price |
| 409 | `sold_out` | No code is free |
| 409 | `idempotency_conflict` | The key was used for another voucher or price |

Never log voucher codes.

To add sample vouchers to a local database, run this after `make migrate`:

```sh
docker compose exec -T postgres psql -U postgres -d walkearn < backend/seeds/dev_vouchers.sql
```

### My vouchers

`GET /api/v1/redemptions` requires a bearer access token and lists only that
account's redemptions, newest first, with the assigned codes. Vouchers stay listed
after their campaign ends. `limit` is 1 to 50 and defaults to 20. Pass
`next_cursor` back as `cursor` for the next page; it is `null` on the last page.

```json
{
  "redemptions": [
    {
      "id": "5b7f6c1e-2f43-4c55-8a39-7f1d8a0e6b11",
      "voucher": {
        "id": "00000000-0000-4000-8000-000000000011",
        "partner": "Sample Coffee",
        "title": "Free iced coffee",
        "category": "coffee",
        "terms": "One drink per code.",
        "image_url": null
      },
      "code": "SAMPLE-1",
      "points_price": 1000,
      "redeemed_at": "2026-12-23T12:30:00Z",
      "expires_at": "2027-01-22T12:30:00Z",
      "status": "active"
    }
  ],
  "next_cursor": null
}
```

`status` is `active` until `expires_at`, then `expired`. An invalid `limit` or
`cursor` returns 400 `invalid_request`.

`GET /api/v1/redemptions/{id}` returns one redemption in the same shape. It returns
404 `redemption_not_found` when the redemption does not exist or belongs to another
account.

### Reading steps from the phone

The app reads daily step totals from Apple Health on iOS and Health Connect on
Android 8 or later. It asks for read access to steps only, after the user consents
to share them. Both sources need a native build, so run `npx expo run:ios` or
`npx expo run:android` from `apps/`. Expo Go sends generated steps instead, and only
in development.

- iOS: HealthKit works in the simulator. Add steps by hand in the Health app to test
  that they count as `manual_steps`. iOS does not tell the app when read access is
  refused, so the app shows the no-steps message.
- Android: Health Connect is built in from Android 14 and is a Google Play app before
  that. Another app has to share steps with it.

### Recording a walk or run

The app saves a route only after the user taps **Bắt đầu** on the recording screen, and
turns location off when they pause or finish. It asks for location access while using the
app, not all the time. iOS shows the location indicator and Android shows a notification
while a recording continues in the background. Both also show the recording on the
[lock screen](#recording-on-the-lock-screen).

- Recordings are kept in a SQLite database on the phone. Signing out finishes the current
  one, and deleting the account deletes that account's recordings from the phone.
- Uploading is opt-in per account. The app asks once, after a recording is finished, and
  **Sao lưu buổi tập** in **Cá nhân** changes the choice. Only recordings finished after
  agreeing are uploaded. Turning it off stops new uploads and keeps the saved copies until
  the user deletes them.
- Uploads run in the background after sign-in, when the app returns to the foreground or
  reconnects, and after a recording is finished or deleted. Without a connection they wait for the next of
  these. A recording the server refuses stays on the phone and is not sent again.
- Deleting a recording also deletes its server copy, later if the phone is offline. The
  phone remembers the ID, so the recording does not come back.
- Recordings that are only on the server, as after signing in on another phone, appear in
  the same list. Their route is loaded when one is opened, and is gone after 90 days. Their
  pace covers the whole time, because the server does not return gaps in the GPS signal.
- Recordings of more than 10,000 points, almost three hours, are thinned out evenly before
  the upload, so another phone can show a slightly different distance.
- If the app is closed during a recording, the recording is paused at its last location
  and the user can continue or finish it. The app does not record while it is closed.
- With location access, the recording screen looks for a GPS signal before the user starts and
  shows where they are. It does not save that position, and stops when the user leaves the
  screen or the app. Only starting a recording asks for access.
- The recording screen shows the route on a map as the user moves.
- The distance on screen is an estimate. Recording does not change the points a user earns.
- **Lịch sử buổi tập** in **Cá nhân** lists the user's finished recordings and this week's total. Each
  one shows its route on a map with distance, time and average pace. The pace leaves out the
  parts without a GPS signal, and a recording with no route still shows its time.
- **Chia sẻ buổi tập** previews an image with the route's shape, distance, time and pace, then
  opens the system share sheet. The user picks a design, a background, a line type such as dashed or dotted, and a line color.
  Most designs keep the numbers small, so the picture leads. It opens on the light map, or on blue without one.
  The background is a color, a light, dark or satellite map, one of the user's photos, or transparent for
  use as a sticker. The phone's own photo picker opens, so the app asks for no access to the photos.
  The image never shows the time of day. It leaves out the route within 200 m of the start and finish unless the user turns
  that off, and a map is centered on the visible part only. A recording without a visible route
  can be shared with its numbers.
- The map uses Apple Maps on iOS and Google Maps on Android. An Android build without a
  [Google Maps key](#google-maps-on-android) shows the numbers without a map.
- Recording needs a native build. In the iOS simulator, choose a moving location under
  **Features > Location**, or run `xcrun simctl location booted start`.

### Recording on the lock screen

From start to finish, the lock screen shows the activity, elapsed time, distance, average pace,
and whether the recording is running, paused, or has a weak GPS signal. On iOS, ten shoe
prints fill up on the way to the next kilometer. It never shows a map,
places or account details, and has no buttons. Tapping it opens the recording screen.

- The numbers come from the same functions as the recording screen. The system runs the clock;
  distance, pace and signal are updated about every 10 seconds. After 15 seconds without a
  position the signal counts as weak.
- iOS 16.4 or later uses a Live Activity, also in the Dynamic Island, through `expo-widgets`. iOS
  ends a Live Activity after 8 hours. The recording continues.
- Android uses the notification of the location service, and a separate one while paused, because
  the service stops then. `expo-location` cannot change its notification text without restarting
  the location updates, so the local Expo module `apps/modules/recording-notification` does it.
- It is removed when the recording is finished, on sign-out, and when the account is deleted. After
  the app was closed, it is corrected the next time the app is opened.
- Recording works the same when Live Activities or notifications are off.

It needs a new native build. The iOS build has a second target, `ExpoWidgetsTarget`, with the
bundle ID `<IOS_BUNDLE_IDENTIFIER>.widgets`. The app and this target share the app group
`group.<IOS_BUNDLE_IDENTIFIER>`. The simulator needs no setup. For a phone or a release:

1. In the Apple developer account, register both bundle IDs and the app group, and enable
   **App Groups** with that group for both. Xcode with automatic signing or EAS can do this.
2. Create new provisioning profiles for both targets. An older profile of the app does not include
   the app group.
3. For a local build on a phone, choose the same team for both targets in Xcode.

Without `IOS_BUNDLE_IDENTIFIER`, the project is generated without the target and the Live Activity
stays off. Run `npx expo prebuild --clean` from `apps/` once to add it to an existing `ios/` folder.

### Haptics

Screens use the named effects in `apps/src/components/haptics.ts` and never call `expo-haptics`
themselves. There is a firm tap when a recording starts, pauses, continues or finishes, and effects
for success, a refused redemption, a failed action, and a new selection. Always show the same thing
on screen, and do not add effects to navigation, scrolling or background work. The daily goal plays
once a day per account, when the user sees it. The app has no setting: the phone's own vibration
settings apply. Web and simulators do not vibrate. `expo-haptics` needs a new native build.

### Step sync

`POST /api/v1/health/sync` saves daily step totals from one device, for today and up
to 7 days before it:

```json
{
  "source": "healthkit",
  "device_id": "5b7f6c1e-2f43-4c55-8a39-7f1d8a0e6b11",
  "days": [
    {
      "date": "2026-12-21",
      "steps": 6420,
      "manual_steps": 400,
      "observed_at": "2026-12-21T02:15:00Z"
    }
  ]
}
```

`manual_steps` is the part of `steps` that the source marks as typed in by hand. Those
steps never count or earn points. Leave the field out when the source does not say.

Each day on a device counts for one account: the first to sync it. For any other account
the day is listed in `rejected` with `counted_for_other_account`. A day over the daily
limit is listed with `impossible_volume`; see
[abuse limits](#abuse-limits-and-step-review). The rest of the sync is still saved:

```json
{
  "days": [{"date":"2026-12-21","steps":6020,"points":60,"synced_at":"2026-12-21T02:15:00Z"}],
  "rejected": [{"date":"2026-12-20","reason":"counted_for_other_account"}]
}
```

A rejected day also appears in `days` if the account has an accepted total for it, for
example from another device. A day outside the window, a reading from the future or from
before its day, or `manual_steps` above `steps` returns `400 invalid_step_report`, and
nothing is saved.

### Earning points

The server turns each day's reconciled step total into points under a
versioned earning policy stored in `earning_policies`. Policy v1 earns 1 point
per full 100 steps (1,000 steps = 10 points) and at most 100 points per day.
An earning day is a calendar day in `Asia/Ho_Chi_Minh`. Today and the 7 days
before it can earn, the same window step sync accepts. A day earns under the
latest policy effective on or before it.

Each `days[]` item from `POST /api/v1/health/sync` and the
`GET /api/v1/dashboard` response include the day's points:

```json
{"date":"2026-12-21","steps":6420,"points":64,"synced_at":"2026-12-21T02:15:00Z"}
```

The dashboard response also has `earning_on_hold` and `held_points`; see
[Wallet and points ledger](#wallet-and-points-ledger).

`points` is `null` when the day has no award, for example before its first sync
or for steps synced before points were introduced. The next sync of that day
awards it. A day keeps its highest award: a replay, a concurrent sync, or a
lower revised total cannot reduce it or award it twice. Points are recorded per
day in `daily_point_awards`, and each increase is credited to the wallet in the
same transaction, unless it is [on hold](#points-on-hold). `points` includes points on
hold; for a day whose points were rejected, it shows only what was credited.

### Daily streak

`GET /api/v1/streak` requires a bearer access token and returns the account's run of
consecutive days that reached the daily goal:

```json
{
  "current_streak": 2,
  "longest_streak": 5,
  "today_done": false,
  "days": [
    {"date":"2026-12-15","steps":null,"goal":8000,"reached":false},
    {"date":"2026-12-16","steps":7100,"goal":8000,"reached":false},
    {"date":"2026-12-17","steps":4200,"goal":8000,"reached":false},
    {"date":"2026-12-18","steps":2600,"goal":6000,"reached":false},
    {"date":"2026-12-19","steps":6400,"goal":6000,"reached":true},
    {"date":"2026-12-20","steps":8250,"goal":6000,"reached":true},
    {"date":"2026-12-21","steps":3100,"goal":6000,"reached":false}
  ]
}
```

`days` holds today and the 6 days before it, oldest first; `steps` is `null` when nothing
was synced for the day. A day in `Asia/Ho_Chi_Minh` counts when the same reconciled total
that earns points reaches the goal, so steps typed in by hand and rejected totals do not
count. `current_streak` ends today, or yesterday while today's goal is not reached yet.
A streak earns no points.

The streak is calculated from the stored totals on each request, so a late or corrected
sync can lengthen or shorten it. A day keeps its own goal, stored in `step_goal_changes`:

- The last goal set during a day applies to that whole day and the days after it, never to earlier days.
- A goal set on the day the account was created also covers the days before it.
- Without a goal, 8,000 steps apply, the number the app suggests.
- Goals from before this table existed are unknown, so the goal at that time covers all earlier days.

### Weekly challenge

Operators set up a personal step challenge in the [dashboard](#admin-dashboard): a title,
the first and last day (both count, at most 31 days), a step target and an optional point
reward. Every user takes part; there is no joining, group or ranking.

`GET /api/v1/challenge` requires a bearer access token and returns the challenge that
covers today, else the next one, else the one that finished last:

```json
{
  "challenge": {
    "id": "5f0f6f0e-6d1c-4a55-9d0a-0d1f7c2b9a11",
    "title": "Tuần đi bộ",
    "status": "active",
    "first_day": "2026-12-28",
    "last_day": "2027-01-03",
    "target_steps": 50000,
    "steps": 21300,
    "reached": false,
    "reward_points": 200,
    "reward_credited": false
  }
}
```

`challenge` is `null` when none was turned on. `status` is `upcoming`, `active` or
`finished`, and `reward_points` is `null` for a challenge just for fun. `steps` adds up the
same reconciled daily totals that earn points, on each request, so steps typed in by hand
and rejected totals do not count. Days are in `Asia/Ho_Chi_Minh`.

A step sync that brings the total to the target records the reward in `challenge_rewards`
and credits it to the wallet, in the transaction that awards the synced days. Each user
gets a challenge's reward once:

- Steps of a challenge day that arrive after the last day still count, for as long as step
  sync accepts that day.
- A later correction to fewer steps does not take a reward back; `reached` stays `true`.
- While the account's earning is suspended, the reward is on hold with the daily awards
  and is credited when earning is restored.
- While a day the user needs to reach the target is [on hold](#points-on-hold), so is the
  reward. The steps of a rejected day do not count, and other days can still earn the reward.
- A challenge that was turned off gives no more rewards. Those already recorded stay.

### Wallet and points ledger

Every change to a user's points is an entry in `points_ledger_entries`: a
`credit` (positive), a `debit` (negative) or an `adjustment`. Entries are
append-only. A trigger rejects updates and deletes, except when deleting an
account removes that user's entries. `wallets.balance` always equals the sum of
the user's entries and never goes below zero.

Each entry has a per-user idempotency key, so a retried post returns the
original entry and changes nothing. Daily awards use `daily_award:<day>:<total>`
and credit only the difference from what the day already earned. A challenge reward's
reference is the challenge, and a unique index allows one per user. Writers lock
the wallet row before posting, so concurrent requests for one user apply one at
a time. Other features post inside their own transaction through
`wallet.Service.PostTx`.

`GET /api/v1/wallet` requires a bearer access token and returns that account's
balance, `0` before the first credit:

```json
{"balance":340,"earning_on_hold":false,"held_points":0,"rejected_points":0}
```

`earning_on_hold` is `true` while an operator has suspended the account's earning or some
points are [on hold](#points-on-hold). `held_points` is the total of awarded points, from
any day or challenge, that wait to be credited; it is not part of `balance` and cannot be
redeemed. `GET /api/v1/dashboard` returns the same two fields. A day's `points` can include
held points.

`rejected_points` is the total that reviews in the last 7 days did not add, so the app can
say so. The API never tells the app why points are on hold or were rejected.

`GET /api/v1/wallet/transactions` returns the account's history, newest first.
`limit` is 1 to 50 (default 20). To read the next page, pass `next_cursor` as
`cursor`; it is `null` on the last page. An invalid value returns
`400 invalid_request`.

```json
{
  "transactions": [
    {
      "id": "42",
      "kind": "credit",
      "reason": "daily_award",
      "status": "completed",
      "amount": 64,
      "balance_after": 340,
      "day": "2026-12-23",
      "created_at": "2026-12-23T12:30:00Z"
    }
  ],
  "next_cursor": "42"
}
```

`kind` is `credit`, `debit` or `adjustment`, and `reason` is `daily_award`, `challenge`,
`redemption` or `adjustment`. Apps must accept reasons they do not know. `amount` is negative when points leave the wallet.
`day` is the earning day of a daily award and `null` otherwise. One day can have
several credits, because each step sync adds only the points still missing.
`status` is always `completed`: an entry is written only when its change is final.

### Recorded walks and runs

Users start and stop each recording in the app; daily step earning never uses it.
All endpoints require a bearer access token and only reach the caller's own recordings.

`GET` and `PUT /api/v1/me/recording-consent` read and save whether the user agreed to
upload recordings. They work like the health consent above, with their own policy version,
currently 1: sending routes and times for backup, use on another phone and checking
activity, with routes deleted after 90 days. Uploads without a grant of the current version
return `403 consent_required`. Withdrawing keeps saved recordings, which can still be read
and deleted.

`POST /api/v1/recordings` stores a finished recording, up to 24 hours long, ended no
more than 30 days ago, with at most 10,000 points and a body of 2 MiB. `id` is a
lowercase UUID the app creates per recording; sending the same `id` again returns the
stored recording unchanged. Uploads are limited to 10 a minute and get a minute to arrive.

```json
{
  "id": "9b2f6c1e-2f43-4c55-8a39-7f1d8a0e6b11",
  "started_at": "2026-12-24T00:00:00Z",
  "ended_at": "2026-12-24T00:42:10Z",
  "active_seconds": 2410,
  "points": [
    {"recorded_at": "2026-12-24T00:00:05Z", "latitude": 10.7769, "longitude": 106.7009,
     "accuracy_meters": 8, "altitude_meters": null, "speed_mps": 1.4, "segment": 1}
  ]
}
```

`active_seconds` is the app's timer, without pauses. When it is omitted, the server adds up
each segment from its first point to its last.

`segment` numbers the stretches between pauses, from 1 (omitted means 1, at most 1,000).
The app starts a new segment whenever it resumes after a pause, after being closed, or
after location access returns. Points in different segments are never joined, so
whatever happens during a pause adds no distance.

The server measures the route with the app's rules, so both show the same distance: see
`apps/src/features/recording/distance.ts` and `backend/internal/recording/process.go`.
Change both together, then run `node backend/internal/recording/testdata/generate.mjs`; the
Go tests compare the server with the app's results for the same tracks.

- Within a segment it drops repeated times, fixes with a reported accuracy worse than 50 m
  and jumps faster than 12 m/s from the last good fix. When rejected jumps agree with each
  other and outnumber the fixes kept so far in the segment, as after a wrong first fix, the
  earlier fixes are dropped instead.
- Riding is left out: at least 10 seconds and 3 moves in which most moves, and the way from
  the first fix to the last, are faster than 12 m/s, without going back and forth as GPS
  jumps do. The route starts a new line after it, so the distance ridden never counts. These
  fixes are not GPS errors. The app tells the user that distance is not counted while they
  move this fast.
- A gap in the signal of over 30 seconds that was crossed faster than 6 m/s on average, as when
  riding through a tunnel, starts a new line too and adds no distance. It raises no flag. A
  slower gap is joined with a straight line.
- It evens out the jitter between the remaining fixes with a light Kalman filter.
- With an accuracy of 30 m or better, the phone's speed decides whether the user moves: below
  0.5 m/s adds nothing, and a move counts from 3 m. Without a reliable speed, a move counts
  once it is at least 5 m and longer than the reported errors of both fixes added together.
- `distance_meters` is rounded down to whole meters.
- `kind` in a response is `run` when `distance_meters` over `active_seconds` is faster than 2 m/s
  and the distance is at least 100 m, and `walk` otherwise. It is only a label, and the user does
  not choose it. A `kind` that an older app sends is ignored. The app labels recordings by the same
  rule, from the pace it shows. Recordings from before this keep the stored `kind` they were sent with.
- A gap between kept points counts as a stop in `moving_seconds` when it is over 30 seconds
  and slower than 0.5 m/s.

These rules only shape the route and never change points. Riding also raises the `gps_speed`
flag for review.

```json
{
  "id": "9b2f6c1e-2f43-4c55-8a39-7f1d8a0e6b11",
  "kind": "walk",
  "started_at": "2026-12-24T00:00:00Z",
  "ended_at": "2026-12-24T00:42:10Z",
  "duration_seconds": 2530,
  "active_seconds": 2410,
  "moving_seconds": 2390,
  "distance_meters": 3120,
  "quality": "good",
  "points_received": 506,
  "points_kept": 480,
  "route_status": "stored",
  "route_expires_at": "2027-03-24T00:42:10Z"
}
```

`quality` is `good` when at most 10% of points were dropped as errors and the median
accuracy is 15 m or better, `poor` when over 30% were dropped or the median is worse
than 30 m, `fair` otherwise, and `none` when there is no route. `route_status`
is `stored`, `none` (no route) or `deleted`. `duration_seconds` runs from `started_at` to
`ended_at`, pauses included.

`GET /api/v1/recordings` lists recordings newest first, with `limit` 1 to 50 (default
20) and `cursor` from `next_cursor`. `GET /api/v1/recordings/{id}` adds `route`, a
GeoJSON `MultiLineString` with one line per segment with a move, or more when the user rode
in between, longitude first, or `null`.
`DELETE /api/v1/recordings/{id}` deletes the recording, its route and its points, and
returns 204. Another account's recording returns 404 `recording_not_found`; an `id` used
by another account returns 409 `idempotency_conflict`.

Routes and points are kept for 90 days after a recording ends. Each API process checks
hourly and deletes expired routes and all their points, keeping the summary with
`route_status` `deleted`. Deleting the account deletes everything. Coordinates are
never logged.

