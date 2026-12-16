//go:build zombiezen

package api

import (
	"context"
	"strings"
	"sync"

	"zombiezen.com/go/sqlite"
	"zombiezen.com/go/sqlite/sqlitex"
)

// One connection behind a lock: the benchmark gives each service one CPU, so a pool would only add hand-offs.
type zombiezenStore struct {
	mu                                         sync.Mutex
	conn                                       *sqlite.Conn
	genre, book, booksIn, review, save, remove *sqlite.Stmt
}

func openStore() (Store, error) {
	conn, err := sqlite.OpenConn(env("SQLITE_FILE", "/data/shop.db"), sqlite.OpenReadWrite)
	if err != nil {
		return nil, err
	}
	for _, pragma := range []string{"pragma journal_mode = wal", "pragma synchronous = normal", "pragma foreign_keys = on"} {
		if err := sqlitex.ExecuteTransient(conn, pragma, nil); err != nil {
			return nil, err
		}
	}
	s := &zombiezenStore{conn: conn}
	for _, q := range []struct {
		stmt **sqlite.Stmt
		sql  string
	}{{&s.genre, genreSQL}, {&s.book, bookSQL}, {&s.booksIn, booksInSQL}, {&s.review, reviewSQL}, {&s.save, saveSQL}, {&s.remove, removeSQL}} {
		if *q.stmt, err = conn.Prepare(strings.ReplaceAll(q.sql, "$", "?")); err != nil {
			return nil, err
		}
	}
	return s, nil
}

func (s *zombiezenStore) each(stmt *sqlite.Stmt, key string, row func(*sqlite.Stmt)) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	stmt.BindText(1, key)
	n := 0
	for {
		more, err := stmt.Step()
		if err != nil {
			_ = stmt.Reset()
			return err
		}
		if !more {
			break
		}
		n++
		row(stmt)
	}
	if err := stmt.Reset(); err != nil {
		return err
	}
	if n == 0 {
		return errMissing
	}
	return nil
}

func readBook(q *sqlite.Stmt) Book {
	return Book{q.ColumnText(0), q.ColumnText(1), q.ColumnText(2), q.ColumnText(3), q.ColumnInt32(4), q.ColumnInt32(5), q.ColumnText(6), q.ColumnBool(7)}
}

func (s *zombiezenStore) Genre(_ context.Context, code string) (g Genre, err error) {
	err = s.each(s.genre, code, func(q *sqlite.Stmt) { g.Code, g.Name, g.Section = q.ColumnText(0), q.ColumnText(1), q.ColumnText(2) })
	return
}

func (s *zombiezenStore) Book(_ context.Context, isbn string) (b Book, err error) {
	err = s.each(s.book, isbn, func(q *sqlite.Stmt) { b = readBook(q) })
	return
}

func (s *zombiezenStore) BooksIn(_ context.Context, code string) ([]Book, error) {
	books := make([]Book, 0, 20)
	err := s.each(s.booksIn, code, func(q *sqlite.Stmt) { books = append(books, readBook(q)) })
	if err == errMissing {
		err = nil
	}
	return books, err
}

func (s *zombiezenStore) Review(_ context.Context, isbn string) (r Review, err error) {
	err = s.each(s.review, isbn, func(q *sqlite.Stmt) { r = Review{q.ColumnText(0), q.ColumnInt32(1), q.ColumnText(2)} })
	return
}

func (s *zombiezenStore) run(stmt *sqlite.Stmt) (int, error) {
	if _, err := stmt.Step(); err != nil {
		_ = stmt.Reset()
		return 0, err
	}
	return s.conn.Changes(), stmt.Reset()
}

func (s *zombiezenStore) SaveReview(_ context.Context, r Review, now int64) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.save.BindText(1, r.ISBN)
	s.save.BindInt64(2, int64(r.Rating))
	s.save.BindText(3, r.Body)
	s.save.BindInt64(4, now)
	_, err := s.run(s.save)
	return err
}

func (s *zombiezenStore) RemoveReview(_ context.Context, isbn string) (bool, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.remove.BindText(1, isbn)
	n, err := s.run(s.remove)
	return n > 0, err
}
