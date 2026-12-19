# Walk & Earn Vietnam

- [apps/](apps/) contains the Expo mobile app.
- [backend/](backend/) contains the Go API.

## Local development

Run these commands from the repository root. Start the mobile app and backend in separate terminals.

| Command | Starts |
| --- | --- |
| `make infra-up` | Local PostgreSQL. The command waits for the database to be ready. |
| `make backend` | The Go API in `backend/cmd/api` on port 8080. Start PostgreSQL first. |
| `make mobile` | The Expo dev server on port 8081. Install the app dependencies first with `npm --prefix apps ci`. |

The default local database URL is `postgres://postgres:postgres@127.0.0.1:5432/walkearn?sslmode=disable`. Export `DATABASE_URL` to use another database or `PORT` to change the API port. The health endpoint is [localhost:8080/health](http://localhost:8080/health). Use `make infra-down` to stop PostgreSQL and keep its data.

See the [mobile app README](apps/README.md) for platform and development instructions.

## Pilot authentication

Start PostgreSQL with `make infra-up` and apply the local SQL migrations with `make migrate`.
Export `GOOGLE_CLIENT_ID` with the Google OAuth web client ID and set `JWT_SECRET` to a
random secret of at least 32 bytes before running `make backend`. Keep the secret in local
or deployment configuration. With both settings unset, the API still serves its health endpoint.

Under `/api/v1`, mobile exchanges a Google ID token using `POST /auth/google` with
`{"id_token":"..."}`. The API returns `access_token`, `refresh_token`, `expires_in` (seconds),
and `user`. Send the access token as `Authorization: Bearer …` to `GET /me`. Send
`{"refresh_token":"..."}` to `POST /auth/refresh` to rotate the session token or
`POST /auth/logout` to end that session. After expiry, users can sign in through Google again.
