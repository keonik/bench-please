package api

import (
	"context"
	"net/http"
	"strings"
	"time"
)

type Reply struct {
	Status int
	Body   any
}

var (
	NotFound      = fail(http.StatusNotFound, "Not found")
	InternalError = fail(http.StatusInternalServerError, "Internal error")

	genreNotFound  = fail(http.StatusNotFound, "Genre not found")
	bookNotFound   = fail(http.StatusNotFound, "Book not found")
	reviewNotFound = fail(http.StatusNotFound, "Review not found")
	invalidISBN    = fail(http.StatusBadRequest, "Invalid ISBN")
	invalidReview  = fail(http.StatusBadRequest, "Invalid review")
)

var shelfFloor = map[string]string{"fiction": "1", "nonfiction": "2", "arts": "3"}

func fail(status int, message string) Reply {
	return Reply{status, errorBody{message}}
}

func ok(body any) Reply {
	return Reply{http.StatusOK, body}
}

type Service struct {
	Store Store
}

func (s Service) Health() Reply {
	return ok(healthBody{true})
}

func (s Service) Genre(ctx context.Context, code string) (Reply, error) {
	genre, err := s.Store.Genre(ctx, strings.ToUpper(code))
	if err != nil {
		return Reply{}, err
	}
	if genre == nil {
		return genreNotFound, nil
	}
	return ok(ShelvedGenre{*genre, shelfFloor[genre.Section] + "-" + genre.Code}), nil
}

func (s Service) GenreBooks(ctx context.Context, code string) (Reply, error) {
	books, err := s.Store.BooksIn(ctx, strings.ToUpper(code))
	if err != nil {
		return Reply{}, err
	}
	return ok(booksBody{books}), nil
}

func (s Service) Book(ctx context.Context, isbn string) (Reply, error) {
	if !isISBN(isbn) {
		return invalidISBN, nil
	}
	book, err := s.Store.Book(ctx, isbn)
	if err != nil {
		return Reply{}, err
	}
	if book == nil {
		return bookNotFound, nil
	}
	return ok(book), nil
}

func (s Service) Review(ctx context.Context, isbn string) (Reply, error) {
	if !isISBN(isbn) {
		return invalidISBN, nil
	}
	review, err := s.Store.Review(ctx, isbn)
	if err != nil {
		return Reply{}, err
	}
	if review == nil {
		return reviewNotFound, nil
	}
	return ok(reviewBody{isbn, review.Rating, review.Body}), nil
}

func (s Service) SaveReview(ctx context.Context, isbn string, requestBody []byte) (Reply, error) {
	if !isISBN(isbn) {
		return invalidISBN, nil
	}
	input, valid := parseReview(requestBody)
	if !valid {
		return invalidReview, nil
	}
	book, err := s.Store.Book(ctx, isbn)
	if err != nil {
		return Reply{}, err
	}
	if book == nil {
		return bookNotFound, nil
	}
	err = s.Store.SaveReview(ctx, Review{isbn, input.rating, input.body, time.Now().UnixMilli()})
	if err != nil {
		return Reply{}, err
	}
	return ok(savedBody{isbn, input.rating, input.body, true}), nil
}

func (s Service) RemoveReview(ctx context.Context, isbn string) (Reply, error) {
	if !isISBN(isbn) {
		return invalidISBN, nil
	}
	removed, err := s.Store.RemoveReview(ctx, isbn)
	if err != nil {
		return Reply{}, err
	}
	if !removed {
		return reviewNotFound, nil
	}
	return ok(removedBody{isbn, true}), nil
}

func isISBN(s string) bool {
	if len(s) != 13 {
		return false
	}
	for i := range len(s) {
		if s[i] < '0' || s[i] > '9' {
			return false
		}
	}
	return true
}
