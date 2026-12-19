BACKEND_PACKAGE ?= .
EXPO_PORT ?= 8081

.PHONY: help backend mobile infra

help:
	@printf '%s\n' 'make backend  Run the Go backend' 'make mobile   Run the Expo dev server' 'make infra    Start PostgreSQL and wait until it is ready'

backend:
	cd backend && go run "$(BACKEND_PACKAGE)"

mobile:
	npm --prefix apps start -- --port "$(EXPO_PORT)"

infra:
	docker compose up --wait postgres
