//go:build sqlite

package main

import (
	"context"
	"os"
	"strings"
	"sync"

	"zombiezen.com/go/sqlite"
	"zombiezen.com/go/sqlite/sqlitex"

	"bookshop/api"
)

var setup = []string{"pragma journal_mode = wal", "pragma synchronous = normal", "pragma foreign_keys = on"}

type store struct {
	mu           sync.Mutex
	genre        *sqlite.Stmt
	book         *sqlite.Stmt
	booksIn      *sqlite.Stmt
	review       *sqlite.Stmt
	saveReview   *sqlite.Stmt
	removeReview *sqlite.Stmt
}

func openStore(context.Context) (api.Store, error) {
	file := os.Getenv("SQLITE_FILE")
	if file == "" {
		file = "/data/shop.db"
	}
	conn, err := sqlite.OpenConn(file, sqlite.OpenReadWrite)
	if err != nil {
		return nil, err
	}
	conn.SetBusyTimeout(0)
	for _, pragma := range setup {
		if err := sqlitex.ExecuteTransient(conn, pragma, nil); err != nil {
			return nil, err
		}
	}
	s := &store{}
	for _, statement := range []struct {
		into **sqlite.Stmt
		sql  string
	}{
		{&s.genre, api.GenreSQL},
		{&s.book, api.BookSQL},
		{&s.booksIn, api.BooksInSQL},
		{&s.review, api.ReviewSQL},
		{&s.saveReview, api.SaveReviewSQL},
		{&s.removeReview, api.RemoveReviewSQL},
	} {
		if *statement.into, err = conn.Prepare(strings.ReplaceAll(statement.sql, "$", "?")); err != nil {
			return nil, err
		}
	}
	return s, nil
}

func (s *store) Genre(_ context.Context, code string) (genre *api.Genre, err error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.genre.BindText(1, code)
	err = each(s.genre, func(row *sqlite.Stmt) {
		genre = &api.Genre{Code: row.ColumnText(0), Name: row.ColumnText(1), Section: row.ColumnText(2)}
	})
	return genre, err
}

func (s *store) Book(_ context.Context, isbn string) (book *api.Book, err error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.book.BindText(1, isbn)
	err = each(s.book, func(row *sqlite.Stmt) {
		found := readBook(row)
		book = &found
	})
	return book, err
}

func (s *store) BooksIn(_ context.Context, genreCode string) ([]api.Book, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.booksIn.BindText(1, genreCode)
	books := make([]api.Book, 0, api.BooksLimit)
	err := each(s.booksIn, func(row *sqlite.Stmt) {
		books = append(books, readBook(row))
	})
	return books, err
}

func (s *store) Review(_ context.Context, isbn string) (review *api.Review, err error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.review.BindText(1, isbn)
	err = each(s.review, func(row *sqlite.Stmt) {
		review = &api.Review{ISBN: row.ColumnText(0), Rating: row.ColumnInt64(1), Body: row.ColumnText(2), UpdatedAt: row.ColumnInt64(3)}
	})
	return review, err
}

func (s *store) SaveReview(_ context.Context, r api.Review) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.saveReview.BindText(1, r.ISBN)
	s.saveReview.BindInt64(2, r.Rating)
	s.saveReview.BindText(3, r.Body)
	s.saveReview.BindInt64(4, r.UpdatedAt)
	return each(s.saveReview, func(*sqlite.Stmt) {})
}

func (s *store) RemoveReview(_ context.Context, isbn string) (removed bool, err error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.removeReview.BindText(1, isbn)
	err = each(s.removeReview, func(*sqlite.Stmt) { removed = true })
	return removed, err
}

func each(stmt *sqlite.Stmt, visit func(*sqlite.Stmt)) (err error) {
	defer func() {
		if resetErr := stmt.Reset(); err == nil {
			err = resetErr
		}
	}()
	for {
		hasRow, err := stmt.Step()
		if err != nil || !hasRow {
			return err
		}
		visit(stmt)
	}
}

func readBook(row *sqlite.Stmt) api.Book {
	return api.Book{
		ISBN:       row.ColumnText(0),
		Title:      row.ColumnText(1),
		Author:     row.ColumnText(2),
		Genre:      row.ColumnText(3),
		Pages:      row.ColumnInt64(4),
		PriceCents: row.ColumnInt64(5),
		Published:  row.ColumnText(6),
		InStock:    row.ColumnInt64(7) != 0,
	}
}
