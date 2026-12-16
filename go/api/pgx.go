//go:build !zombiezen && !mattn

package api

import (
	"context"
	"errors"
	"strconv"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type pgxStore struct{ pool *pgxpool.Pool }

func openStore() (Store, error) {
	cfg, err := pgxpool.ParseConfig(env("DATABASE_URL", ""))
	if err != nil {
		return nil, err
	}
	size, err := strconv.Atoi(env("POOL", "10"))
	if err != nil {
		return nil, err
	}
	cfg.MaxConns, cfg.MinConns = int32(size), int32(size)
	pool, err := pgxpool.NewWithConfig(context.Background(), cfg)
	return pgxStore{pool}, err
}

func (b *Book) fields() []any {
	return []any{&b.ISBN, &b.Title, &b.Author, &b.Genre, &b.Pages, &b.PriceCents, &b.Published, &b.InStock}
}

func missing(err error) error {
	if errors.Is(err, pgx.ErrNoRows) {
		return errMissing
	}
	return err
}

func (s pgxStore) Genre(ctx context.Context, code string) (g Genre, err error) {
	err = missing(s.pool.QueryRow(ctx, genreSQL, code).Scan(&g.Code, &g.Name, &g.Section))
	return
}

func (s pgxStore) Book(ctx context.Context, isbn string) (b Book, err error) {
	err = missing(s.pool.QueryRow(ctx, bookSQL, isbn).Scan(b.fields()...))
	return
}

func (s pgxStore) BooksIn(ctx context.Context, code string) ([]Book, error) {
	rows, err := s.pool.Query(ctx, booksInSQL, code)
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

func (s pgxStore) Review(ctx context.Context, isbn string) (r Review, err error) {
	err = missing(s.pool.QueryRow(ctx, reviewSQL, isbn).Scan(&r.ISBN, &r.Rating, &r.Body))
	return
}

func (s pgxStore) SaveReview(ctx context.Context, r Review, now int64) error {
	_, err := s.pool.Exec(ctx, saveSQL, r.ISBN, r.Rating, r.Body, now)
	return err
}

func (s pgxStore) RemoveReview(ctx context.Context, isbn string) (bool, error) {
	tag, err := s.pool.Exec(ctx, removeSQL, isbn)
	return tag.RowsAffected() > 0, err
}
