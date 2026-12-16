//go:build mattn

package api

import (
	"context"
	"database/sql"
	"errors"
	"strings"

	_ "github.com/mattn/go-sqlite3"
)

type mattnStore struct{ genre, book, booksIn, review, save, remove *sql.Stmt }

func openStore() (Store, error) {
	db, err := sql.Open("sqlite3", "file:"+env("SQLITE_FILE", "/data/shop.db")+"?_journal_mode=wal&_synchronous=normal&_foreign_keys=on&_mutex=no")
	if err != nil {
		return nil, err
	}
	db.SetMaxOpenConns(1)
	s := &mattnStore{}
	for _, q := range []struct {
		stmt **sql.Stmt
		sql  string
	}{{&s.genre, genreSQL}, {&s.book, bookSQL}, {&s.booksIn, booksInSQL}, {&s.review, reviewSQL}, {&s.save, saveSQL}, {&s.remove, removeSQL}} {
		if *q.stmt, err = db.Prepare(strings.ReplaceAll(q.sql, "$", "?")); err != nil {
			return nil, err
		}
	}
	return s, nil
}

func (b *Book) fields() []any {
	return []any{&b.ISBN, &b.Title, &b.Author, &b.Genre, &b.Pages, &b.PriceCents, &b.Published, &b.InStock}
}

func missing(err error) error {
	if errors.Is(err, sql.ErrNoRows) {
		return errMissing
	}
	return err
}

func (s *mattnStore) Genre(_ context.Context, code string) (g Genre, err error) {
	err = missing(s.genre.QueryRow(code).Scan(&g.Code, &g.Name, &g.Section))
	return
}

func (s *mattnStore) Book(_ context.Context, isbn string) (b Book, err error) {
	err = missing(s.book.QueryRow(isbn).Scan(b.fields()...))
	return
}

func (s *mattnStore) BooksIn(_ context.Context, code string) ([]Book, error) {
	rows, err := s.booksIn.Query(code)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	books := make([]Book, 0, 20)
	for rows.Next() {
		var b Book
		if err := rows.Scan(b.fields()...); err != nil {
			return nil, err
		}
		books = append(books, b)
	}
	return books, rows.Err()
}

func (s *mattnStore) Review(_ context.Context, isbn string) (r Review, err error) {
	err = missing(s.review.QueryRow(isbn).Scan(&r.ISBN, &r.Rating, &r.Body))
	return
}

func (s *mattnStore) SaveReview(_ context.Context, r Review, now int64) error {
	_, err := s.save.Exec(r.ISBN, r.Rating, r.Body, now)
	return err
}

func (s *mattnStore) RemoveReview(_ context.Context, isbn string) (bool, error) {
	res, err := s.remove.Exec(isbn)
	if err != nil {
		return false, err
	}
	n, err := res.RowsAffected()
	return n > 0, err
}
