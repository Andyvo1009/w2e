# Walk & Earn Vietnam

- [apps/](apps/) contains the Expo mobile app.
- [backend/](backend/) is reserved for the Go backend.

## Local development

Run these commands from the repository root. Start the mobile app and backend in separate terminals.

| Command | Starts |
| --- | --- |
| `make infra` | Local PostgreSQL. The command waits for the database to be ready. |
| `make backend` | The Go main package in `backend/`. This target needs a runnable package. If the entry point lives under `backend/cmd/api`, use `make backend BACKEND_PACKAGE=./cmd/api`. |
| `make mobile` | The Expo dev server on port 8081. Install the app dependencies first with `npm --prefix apps ci`. |

The default local database URL is `postgres://w2e:w2e@127.0.0.1:5432/w2e?sslmode=disable`. Stop PostgreSQL with `docker compose stop postgres`. The named volume keeps its data between runs.

See the [mobile app README](apps/README.md) for platform and development instructions.
