package repository

import (
	"github.com/Andyvo1009/w2e/backend/internal/auth/service"
	"github.com/jackc/pgx/v5/pgxpool"
)

type Postgres struct {
	db *pgxpool.Pool
}

var _ service.Store = (*Postgres)(nil)

func New(db *pgxpool.Pool) *Postgres {
	return &Postgres{db: db}
}
