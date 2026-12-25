package challenge

import (
	"net/http"
	"time"

	authhandler "github.com/Andyvo1009/w2e/backend/internal/auth/handler"
	"github.com/Andyvo1009/w2e/backend/internal/httpjson"
	"github.com/go-chi/chi/v5"
)

type Handler struct {
	service *Service
}

func NewHandler(service *Service) *Handler {
	return &Handler{service: service}
}

// Register expects r to require an authenticated session.
func (h *Handler) Register(r chi.Router) {
	r.Get("/challenge", h.challenge)
}

type progressResponse struct {
	ID             string `json:"id"`
	Title          string `json:"title"`
	Status         Status `json:"status"`
	FirstDay       string `json:"first_day"`
	LastDay        string `json:"last_day"`
	TargetSteps    int32  `json:"target_steps"`
	Steps          int64  `json:"steps"`
	Reached        bool   `json:"reached"`
	RewardPoints   *int32 `json:"reward_points"`
	RewardCredited bool   `json:"reward_credited"`
}

type challengeResponse struct {
	Challenge *progressResponse `json:"challenge"`
}

func (h *Handler) challenge(w http.ResponseWriter, r *http.Request) {
	user, _ := authhandler.UserFromContext(r.Context())
	progress, err := h.service.Progress(r.Context(), user.ID)
	if err != nil {
		httpjson.WriteError(w, http.StatusInternalServerError, "internal_error")
		return
	}
	httpjson.Write(w, http.StatusOK, toResponse(progress))
}

func toResponse(p *Progress) challengeResponse {
	if p == nil {
		return challengeResponse{}
	}
	return challengeResponse{&progressResponse{
		ID: p.ID, Title: p.Title, Status: p.Status,
		FirstDay: p.FirstDay.Format(time.DateOnly), LastDay: p.LastDay.Format(time.DateOnly),
		TargetSteps: p.TargetSteps, Steps: p.Steps, Reached: p.Reached,
		RewardPoints: p.Reward, RewardCredited: p.Credited,
	}}
}
