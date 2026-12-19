BACKEND_PACKAGE ?= ./cmd/api
EXPO_PORT ?= 8081
POSTGRES_PORT ?= 5432

.PHONY: help backend mobile infra infra-up infra-down migrate

help:
	@printf '%s\n' 'make backend     Run the Go backend' 'make mobile      Run the Expo dev server' 'make infra-up    Start PostgreSQL and wait until it is ready' 'make infra-down  Stop PostgreSQL and keep its data' 'make migrate     Apply SQL migrations to local PostgreSQL'

backend: export DATABASE_URL ?= postgres://postgres:postgres@127.0.0.1:$(POSTGRES_PORT)/walkearn?sslmode=disable
backend:
	cd backend && go run "$(BACKEND_PACKAGE)"

mobile:
	npm --prefix apps start -- --port "$(EXPO_PORT)"

infra: infra-up

infra-up:
	docker compose up --wait postgres

migrate:
	@for file in backend/migrations/*.sql; do \
		docker compose exec -T postgres sh -c 'psql -X -v ON_ERROR_STOP=1 --single-transaction -U "$$POSTGRES_USER" -d "$$POSTGRES_DB" -f -' < "$$file" || exit; \
	done

infra-down:
	docker compose down
