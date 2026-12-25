# Railway builds this image. It holds the API with the admin dashboard inside, and
# Flyway to migrate the database before each release.
FROM node:22-alpine AS web
WORKDIR /src/admin-web
COPY admin-web/package.json admin-web/package-lock.json ./
RUN npm ci --no-fund --no-audit
COPY admin-web ./
RUN npm run build

FROM golang:1.27.4-alpine AS build
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY cmd ./cmd
COPY internal ./internal
COPY --from=web /src/internal/admin/dist ./internal/admin/dist
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/api ./cmd/api

# Keep this Flyway version the same as in docker-compose.yaml.
FROM redgate/flyway:11.20.3-alpine
COPY --from=build /out/api /usr/local/bin/api
COPY --chmod=755 migrate.sh /usr/local/bin/migrate
COPY migrations /flyway/sql
ENV HOME=/tmp
USER nobody
ENTRYPOINT []
CMD ["api"]
