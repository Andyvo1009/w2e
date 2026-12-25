package challenge

import "time"

// SetNow fixes the service's clock.
func (s *Service) SetNow(now time.Time) { s.now = func() time.Time { return now } }

var ToResponse = toResponse
