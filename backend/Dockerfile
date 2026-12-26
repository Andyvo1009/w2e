# Railway builds this image from the repository root. It holds the API, the admin
# dashboard that the API serves, and Flyway to migrate the database before each release.
FROM node:22-alpine AS web
WORKDIR /src/admin-web
COPY admin-web/package.json admin-web/package-lock.json ./
RUN npm ci --no-fund --no-audit
COPY admin-web ./
RUN npm run build

FROM golang:1.27.4-alpine AS build
WORKDIR /src
COPY backend/go.mod backend/go.sum ./
RUN go mod download
COPY backend/cmd ./cmd
COPY backend/internal ./internal
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/api ./cmd/api

# Keep this Flyway version the same as in docker-compose.yaml.
FROM redgate/flyway:11.20.3-alpine
COPY --from=build /out/api /usr/local/bin/api
COPY --from=web /src/admin-web/dist /srv/admin-web
COPY --chmod=755 backend/migrate.sh /usr/local/bin/migrate
COPY backend/migrations /flyway/sql
ENV HOME=/tmp ADMIN_WEB_DIR=/srv/admin-web
USER nobody
ENTRYPOINT []
CMD ["api"]
