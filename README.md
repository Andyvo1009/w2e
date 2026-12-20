# Walk & Earn Vietnam

- [apps/](apps/) contains the Expo mobile app.
- [backend/](backend/) contains the Go API.

## Local development

Run these commands from the repository root. Start the mobile app and backend in separate terminals.

| Command | Starts |
| --- | --- |
| `make infra-up` | Local PostgreSQL. The command waits for the database to be ready. |
| `make migrate` | Applies pending SQL migrations with Flyway. Compose waits for PostgreSQL. |
| `make backend` | The Go API in `backend/cmd/api` on port 8080. Start PostgreSQL first. |
| `make mobile` | The Expo dev server on port 8081. Install the app dependencies first with `npm --prefix apps ci`. |

The default local database URL is `postgres://postgres:postgres@127.0.0.1:5432/walkearn?sslmode=disable`. Export `DATABASE_URL` to use another database or `PORT` to change the API port. The health endpoint is [localhost:8080/health](http://localhost:8080/health). Use `make infra-down` to stop PostgreSQL and keep its data.

See the [mobile app README](apps/README.md) for platform and development instructions.

### Database migrations

Run `make migrate` on a fresh local database. If you already ran the SQL files
with the old Makefile, run `make migrate-baseline` once, then `make migrate`.
The baseline is version 0, so Flyway records the three existing, idempotent
schema setup scripts and applies the profile migration. Existing rows are retained.

Add new files under `backend/migrations` using Flyway's
`V<number>__<description>.sql` naming. Keep applied migration contents unchanged.
Inspect local history with `docker compose run --rm flyway info`.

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

For the mobile sign-in flow, create Google OAuth clients for the web audience and for the
iOS bundle ID and Android package/signing certificate used by the app. Set these public
variables in `apps/.env.local` or the development build environment:

| Variable | Value |
| --- | --- |
| `EXPO_PUBLIC_API_URL` | Backend origin reachable by the device, such as your development machine's LAN address and API port |
| `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` | The same OAuth web client ID used by `GOOGLE_CLIENT_ID` |
| `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` | The platform OAuth client ID for iOS |
| `IOS_BUNDLE_IDENTIFIER` | Bundle identifier registered for the iOS client |
| `ANDROID_PACKAGE` | Package name registered for the Android client |

Use an iOS or Android development build for Google sign-in. For a local build, run
`npx expo run:ios` or `npx expo run:android` from `apps/`.

### Email sign-in

Run `make migrate` to add the email-code table. To enable email sign-in, set
`SMTP_ADDR` to your SMTP relay's host and submission port (for example, port 587),
`SMTP_FROM` to a verified sender address, and `SMTP_USERNAME` and `SMTP_PASSWORD`
if the relay requires SMTP authentication. The API requires STARTTLS for delivery.
Use the same server-side `JWT_SECRET` for both sign-in methods. The SMTP settings
stay on the API, and the app uses its existing `EXPO_PUBLIC_API_URL`.

On the Welcome screen, choose **Tiếp tục với email**. The app requests a one-time
code with `POST /api/v1/auth/email/code` (`{"email":"..."}`) and submits it with
`POST /api/v1/auth/email/verify` (`{"email":"...","code":"..."}`). The verify endpoint
returns the same session shape as Google sign-in. Codes expire after 10 minutes.
Requests for the same address have a one-minute cooldown and each code allows
five guesses. Apply request rate limits at the API ingress when exposing it publicly.

Google and email are separate sign-in identities. Keep using the same method for
an existing account until account linking is supported.

### Profile and daily step goal

`GET /api/v1/me` returns the signed-in user's profile. Send a bearer access token
with `PUT /api/v1/me` to update the display name and goal. The email remains
read-only. For example, send `{"full_name":"An Nguyễn","daily_step_goal":6500}`.
The API returns the saved profile, including its `id` and `email`. Use an empty
name to clear it or `null` to clear the goal. A goal must be a positive integer
when set. New and existing accounts start without a goal.
