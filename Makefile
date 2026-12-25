BACKEND_PACKAGE ?= ./cmd/api
EXPO_PORT ?= 8081
POSTGRES_PORT ?= 5432

.PHONY: help backend admin-web admin-web-dev mobile infra infra-up infra-down migrate migrate-baseline grant-operator revoke-operator

help:
	@printf '%s\n' 'make backend           Run the Go backend' 'make admin-web         Build the operator dashboard into the backend' 'make admin-web-dev     Run the dashboard dev server against a local backend' 'make mobile            Run the Expo dev server' 'make infra-up          Start PostgreSQL and wait until it is ready' 'make infra-down        Stop PostgreSQL and keep its data' 'make migrate           Apply SQL migrations with Flyway' 'make migrate-baseline  Register a database migrated before Flyway' 'make grant-operator EMAIL=...   Give an account operator access' 'make revoke-operator EMAIL=...  Return an account to customer access'

backend: export DATABASE_URL ?= postgres://postgres:postgres@127.0.0.1:$(POSTGRES_PORT)/walkearn?sslmode=disable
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
