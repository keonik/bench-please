package api

import (
	"bytes"
	"encoding/json"
	"math"
	"unicode/utf16"
)

const maxReviewUnits = 500

var byteOrderMark = []byte("\ufeff")

type reviewInput struct {
	rating int64
	body   string
}

func parseReview(raw []byte) (reviewInput, bool) {
	var fields map[string]json.RawMessage
	if json.Unmarshal(bytes.TrimPrefix(raw, byteOrderMark), &fields) != nil {
		return reviewInput{}, false
	}
	var rating *float64
	if json.Unmarshal(fields["rating"], &rating) != nil || rating == nil {
		return reviewInput{}, false
	}
	if *rating != math.Trunc(*rating) || *rating < 1 || *rating > 5 {
		return reviewInput{}, false
	}
	var body *string
	if json.Unmarshal(fields["body"], &body) != nil || body == nil {
		return reviewInput{}, false
	}
	if *body == "" || (len(*body) > maxReviewUnits && utf16Units(*body) > maxReviewUnits) {
		return reviewInput{}, false
	}
	return reviewInput{rating: int64(*rating), body: *body}, true
}

func utf16Units(s string) int {
	units := 0
	for _, r := range s {
		units += utf16.RuneLen(r)
	}
	return units
}
