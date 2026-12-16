//go:build profile

package api

import (
	"net/http"
	_ "net/http/pprof"
)

func init() { go func() { _ = http.ListenAndServe(":6060", nil) }() }
