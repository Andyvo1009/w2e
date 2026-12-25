package handler

import (
	"context"

	"github.com/Andyvo1009/w2e/backend/internal/auth/service"
)

// WithSession returns a context for a session that was checked another way than by
// RequireAuth, such as an operator's cookie, so UserFromContext finds its user.
func WithSession(ctx context.Context, session service.SessionRecord) context.Context {
	return context.WithValue(ctx, sessionContextKey{}, session)
}

func SessionFromContext(ctx context.Context) (service.SessionRecord, bool) {
	session, ok := ctx.Value(sessionContextKey{}).(service.SessionRecord)
	return session, ok
}
