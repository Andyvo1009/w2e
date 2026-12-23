#!/bin/sh
# Applies pending migrations to the database in DATABASE_URL. Railway runs this
# before each release and keeps the current version running if it fails.
set -eu

: "${DATABASE_URL:?Set DATABASE_URL to the database to migrate}"

# Flyway needs a JDBC URL and decoded credentials.
decode() {
	printf '%b' "$(printf '%s' "$1" | sed 's/\\/\\\\/g; s/%\([0-9A-Fa-f][0-9A-Fa-f]\)/\\x\1/g')"
}

address=${DATABASE_URL#*://}
credentials=${address%%@*}
FLYWAY_URL="jdbc:postgresql://${address#*@}"
FLYWAY_USER=$(decode "${credentials%%:*}")
FLYWAY_PASSWORD=$(decode "${credentials#*:}")
export FLYWAY_URL FLYWAY_USER FLYWAY_PASSWORD

export FLYWAY_LOCATIONS=filesystem:/flyway/sql
export FLYWAY_CLEAN_DISABLED=true
export FLYWAY_VALIDATE_MIGRATION_NAMING=true
exec flyway migrate
