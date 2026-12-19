BACKEND_PACKAGE ?= ./cmd/api
EXPO_PORT ?= 8081
POSTGRES_PORT ?= 5432

.PHONY: help backend mobile infra infra-up infra-down

help:
	@printf '%s\n' 'make backend     Run the Go backend' 'make mobile      Run the Expo dev server' 'make infra-up    Start PostgreSQL and wait until it is ready' 'make infra-down  Stop PostgreSQL and keep its data'

backend: export DATABASE_URL ?= postgres://postgres:postgres@127.0.0.1:$(POSTGRES_PORT)/walkearn?sslmode=disable
backend:
	cd backend && go run "$(BACKEND_PACKAGE)"

mobile:
	npm --prefix apps start -- --port "$(EXPO_PORT)"

infra: infra-up

infra-up:
	docker compose up --wait postgres

infra-down:
	docker compose down
