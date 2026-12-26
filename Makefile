BACKEND_PACKAGE ?= ./cmd/api
BACKEND_PORT ?= 8080
EXPO_PORT ?= 8081
POSTGRES_PORT ?= 5432

# App builds always take these from apps/.env.local, never from the shell.
APP_KEYS := IOS_BUNDLE_IDENTIFIER ANDROID_PACKAGE EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID
EXPO_RUN = cd apps && env $(APP_KEYS:%=-u %)

.PHONY: help backend admin-web admin-web-dev mobile ios-dev android-dev ios-local android-local check-app-env check-local-backend infra infra-up infra-down migrate migrate-baseline grant-operator revoke-operator

help:
	@printf '%s\n' 'make backend           Run the Go backend' 'make admin-web         Build the operator dashboard into the backend' 'make admin-web-dev     Run the dashboard dev server against a local backend' 'make mobile            Run the Expo dev server' 'make ios-dev           Build and run the iOS app with the dev backend in apps/.env.local' 'make android-dev       Build and run the Android app with the dev backend in apps/.env.local' 'make ios-local         Build and run the iOS app with the backend on this computer' 'make android-local     Build and run the Android app with the backend on this computer' 'make infra-up          Start PostgreSQL and wait until it is ready' 'make infra-down        Stop PostgreSQL and keep its data' 'make migrate           Apply SQL migrations with Flyway' 'make migrate-baseline  Register a database migrated before Flyway' 'make grant-operator EMAIL=...   Give an account operator access' 'make revoke-operator EMAIL=...  Return an account to customer access'

backend: export DATABASE_URL ?= postgres://postgres:postgres@127.0.0.1:$(POSTGRES_PORT)/walkearn?sslmode=disable
backend: export PORT ?= $(BACKEND_PORT)
backend:
	cd backend && go run "$(BACKEND_PACKAGE)"

# The backend embeds the dashboard when it is compiled, so start it again afterwards.
admin-web:
	npm --prefix backend/admin-web ci
	npm --prefix backend/admin-web run build

admin-web-dev:
	npm --prefix backend/admin-web run dev

mobile:
	npm --prefix apps start -- --port "$(EXPO_PORT)"

# Pass Expo options with ARGS, for example ARGS=--device to pick a phone.
ios-dev android-dev: check-app-env
	@grep -q '^EXPO_PUBLIC_API_URL=.' apps/.env.local || { echo 'Set EXPO_PUBLIC_API_URL to the dev backend in apps/.env.local.' >&2; exit 1; }
	$(EXPO_RUN) -u EXPO_PUBLIC_API_URL npx --no-install expo run:$(@:-dev=) --port "$(EXPO_PORT)" $(ARGS)

# API_HOST is this computer as the device sees it. Use its LAN address for a phone.
ios-local: API_HOST ?= localhost
android-local: API_HOST ?= 10.0.2.2
ios-local android-local: check-app-env check-local-backend
	$(EXPO_RUN) EXPO_PUBLIC_API_URL="http://$(API_HOST):$(BACKEND_PORT)" npx --no-install expo run:$(@:-local=) --port "$(EXPO_PORT)" $(ARGS)

# Expo reuses a server already on its port, along with that server's backend URL.
check-app-env:
	@test -f apps/.env.local || { echo 'Missing apps/.env.local. In a Git worktree, link it from the main checkout.' >&2; exit 1; }
	@for key in $(APP_KEYS); do grep -q "^$$key=." apps/.env.local || { echo "Set $$key in apps/.env.local." >&2; exit 1; }; done
	@! lsof -nP -iTCP:$(EXPO_PORT) -sTCP:LISTEN >/dev/null || { echo 'Port $(EXPO_PORT) is in use. Stop the running Expo server first.' >&2; exit 1; }

# A current backend with sign-in enabled answers 401 here; an outdated one answers 404.
check-local-backend:
	@test "$$(curl -s -m 5 -o /dev/null -w '%{http_code}' http://localhost:$(BACKEND_PORT)/api/v1/wallet)" = 401 || { echo 'No up-to-date local backend with sign-in on port $(BACKEND_PORT). Start it with JWT_SECRET set; see apps/AGENTS.md.' >&2; exit 1; }

infra: infra-up

infra-up:
	docker compose up --wait postgres

migrate:
	docker compose run --rm flyway migrate

migrate-baseline:
	docker compose run --rm flyway baseline

infra-down:
	docker compose down

# Sets the role of every local account with EMAIL. psql quotes the address with
# :'email', so it is never part of the SQL text. PostgreSQL must be running.
grant-operator: ROLE := operator
revoke-operator: ROLE := customer
grant-operator revoke-operator:
	@test -n "$$EMAIL" || { echo 'Usage: make $@ EMAIL=person@example.com' >&2; exit 2; }
	@echo "UPDATE users SET role = '$(ROLE)' WHERE lower(email) = lower(:'email') RETURNING id, email, role;" \
		| docker compose exec -T postgres psql -v ON_ERROR_STOP=1 -v email="$$EMAIL" \
			-U "$${POSTGRES_USER:-postgres}" -d "$${POSTGRES_DB:-walkearn}"
