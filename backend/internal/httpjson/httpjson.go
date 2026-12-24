// Package httpjson reads and writes the API's JSON bodies.
package httpjson

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"
)

// Read decodes one JSON value of at most 16 KiB and rejects unknown fields.
func Read(w http.ResponseWriter, r *http.Request, target any) bool {
	return ReadLimit(w, r, target, 16<<10)
}

// ReadLimit is Read for a body of up to limit bytes.
func ReadLimit(w http.ResponseWriter, r *http.Request, target any, limit int64) bool {
	input := http.MaxBytesReader(w, r.Body, limit)
	decoder := json.NewDecoder(input)
	decoder.DisallowUnknownFields()
	return decoder.Decode(target) == nil && errors.Is(decoder.Decode(new(any)), io.EOF)
}

func WriteError(w http.ResponseWriter, status int, code string) {
	Write(w, status, struct {
		Code string `json:"code"`
	}{Code: code})
}

func Write(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(value)
}
