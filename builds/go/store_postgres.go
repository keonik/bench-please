//go:build !sqlite

package main

import (
	"context"
	"errors"
	"fmt"
	"log"
	"os"
	"strconv"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"bookshop/api"
)

type postgres struct {
	pool *pgxpool.Pool
}

func openStore(ctx context.Context) (api.Store, error) {
	config, err := pgxpool.ParseConfig(os.Getenv("DATABASE_URL"))
	if err != nil {
		return nil, err
	}
	size := 10
	if text := os.Getenv("POOL"); text != "" {
		if size, err = strconv.Atoi(text); err != nil || size < 1 {
			return nil, fmt.Errorf("POOL must be a positive integer, got %q", text)
		}
	}
	config.MaxConns = int32(size)
	config.MinConns = int32(size)
	config.ConnConfig.TLSConfig = nil
	config.ConnConfig.Fallbacks = nil

	pool, err := pgxpool.NewWithConfig(ctx, config)
	if err != nil {
		return nil, err
	}
	for {
		err := pool.Ping(ctx)
		if err == nil {
			return postgres{pool}, nil
		}
		log.Print(err)
		time.Sleep(200 * time.Millisecond)
	}
}

func (p postgres) Genre(ctx context.Context, code string) (*api.Genre, error) {
	var g api.Genre
	err := p.pool.QueryRow(ctx, api.GenreSQL, code).Scan(&g.Code, &g.Name, &g.Section)
	return found(&g, err)
}

func (p postgres) Book(ctx context.Context, isbn string) (*api.Book, error) {
	var b api.Book
	err := scanBook(p.pool.QueryRow(ctx, api.BookSQL, isbn), &b)
	return found(&b, err)
}

func (p postgres) BooksIn(ctx context.Context, genreCode string) ([]api.Book, error) {
	rows, err := p.pool.Query(ctx, api.BooksInSQL, genreCode)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	books := make([]api.Book, 0, api.BooksLimit)
	for rows.Next() {
		var b api.Book
		if err := scanBook(rows, &b); err != nil {
			return nil, err
		}
		books = append(books, b)
	}
	return books, rows.Err()
}

func (p postgres) Review(ctx context.Context, isbn string) (*api.Review, error) {
	var r api.Review
	err := p.pool.QueryRow(ctx, api.ReviewSQL, isbn).Scan(&r.ISBN, &r.Rating, &r.Body, &r.UpdatedAt)
	return found(&r, err)
}

func (p postgres) SaveReview(ctx context.Context, r api.Review) error {
	_, err := p.pool.Exec(ctx, api.SaveReviewSQL, r.ISBN, r.Rating, r.Body, r.UpdatedAt)
	return err
}

func (p postgres) RemoveReview(ctx context.Context, isbn string) (bool, error) {
	tag, err := p.pool.Exec(ctx, api.RemoveReviewSQL, isbn)
	return tag.RowsAffected() > 0, err
}

func scanBook(row pgx.Row, b *api.Book) error {
	return row.Scan(&b.ISBN, &b.Title, &b.Author, &b.Genre, &b.Pages, &b.PriceCents, &b.Published, &b.InStock)
}

func found[T any](value *T, err error) (*T, error) {
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return value, nil
}
