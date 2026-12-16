package api

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"log"
	"math"
	"os"
	"strconv"
	"strings"
	"time"
	"unicode/utf16"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	genreSQL    = "select code, name, section from genres where code = $1"
	bookSQL     = "select isbn, title, author, genre_code, pages, price_cents, published, in_stock from books where isbn = $1"
	booksInSQL  = "select isbn, title, author, genre_code, pages, price_cents, published, in_stock from books where genre_code = $1 order by isbn limit 20"
	reviewSQL   = "select isbn, rating, body from reviews where isbn = $1"
	saveSQL     = "insert into reviews (isbn, rating, body, updated_at) values ($1, $2, $3, $4) on conflict (isbn) do update set rating = excluded.rating, body = excluded.body, updated_at = excluded.updated_at"
	removeSQL   = "delete from reviews where isbn = $1"
	maxBodySize = 500
)

type Genre struct {
	Code    string `json:"code"`
	Name    string `json:"name"`
	Section string `json:"section"`
	Shelf   string `json:"shelf"`
}

type Book struct {
	ISBN       string `json:"isbn"`
	Title      string `json:"title"`
	Author     string `json:"author"`
	Genre      string `json:"genre"`
	Pages      int32  `json:"pages"`
	PriceCents int32  `json:"priceCents"`
	Published  string `json:"published"`
	InStock    bool   `json:"inStock"`
}

type bookList struct {
	Books []Book `json:"books"`
}

type Review struct {
	ISBN   string `json:"isbn"`
	Rating int32  `json:"rating"`
	Body   string `json:"body"`
}

type savedReview struct {
	Review
	Saved bool `json:"saved"`
}

type removedReview struct {
	ISBN    string `json:"isbn"`
	Removed bool   `json:"removed"`
}

type Reply struct {
	Status int
	JSON   []byte
}

var (
	Health        = Reply{200, []byte(`{"ok":true}`)}
	NotFound      = Reply{404, []byte(`{"error":"Not found"}`)}
	internalError = Reply{500, []byte(`{"error":"Internal error"}`)}
	noGenre       = Reply{404, []byte(`{"error":"Genre not found"}`)}
	noBook        = Reply{404, []byte(`{"error":"Book not found"}`)}
	noReview      = Reply{404, []byte(`{"error":"Review not found"}`)}
	invalidISBN   = Reply{400, []byte(`{"error":"Invalid ISBN"}`)}
	invalidReview = Reply{400, []byte(`{"error":"Invalid review"}`)}
)

type API struct{ pool *pgxpool.Pool }

func Open() *API {
	cfg, err := pgxpool.ParseConfig(os.Getenv("DATABASE_URL"))
	if err != nil {
		log.Fatal(err)
	}
	size, err := strconv.Atoi(os.Getenv("POOL"))
	if err != nil {
		size = 10
	}
	cfg.MaxConns, cfg.MinConns = int32(size), int32(size)
	pool, err := pgxpool.NewWithConfig(context.Background(), cfg)
	if err != nil {
		log.Fatal(err)
	}
	return &API{pool}
}

func Addr() string {
	if port := os.Getenv("PORT"); port != "" {
		return ":" + port
	}
	return ":8080"
}

func ok(v any) Reply {
	var buf bytes.Buffer
	enc := json.NewEncoder(&buf)
	enc.SetEscapeHTML(false)
	if err := enc.Encode(v); err != nil {
		return fault(err)
	}
	return Reply{200, bytes.TrimSuffix(buf.Bytes(), []byte("\n"))}
}

func fault(err error) Reply {
	log.Print(err)
	return internalError
}

func orMissing(err error, missing Reply) Reply {
	if errors.Is(err, pgx.ErrNoRows) {
		return missing
	}
	return fault(err)
}

func validISBN(s string) bool {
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

func (b *Book) fields() []any {
	return []any{&b.ISBN, &b.Title, &b.Author, &b.Genre, &b.Pages, &b.PriceCents, &b.Published, &b.InStock}
}

func (a *API) Genre(ctx context.Context, code string) Reply {
	var g Genre
	if err := a.pool.QueryRow(ctx, genreSQL, strings.ToUpper(code)).Scan(&g.Code, &g.Name, &g.Section); err != nil {
		return orMissing(err, noGenre)
	}
	floor := "3"
	switch g.Section {
	case "fiction":
		floor = "1"
	case "nonfiction":
		floor = "2"
	}
	g.Shelf = floor + "-" + g.Code
	return ok(&g)
}

func (a *API) BooksIn(ctx context.Context, code string) Reply {
	rows, err := a.pool.Query(ctx, booksInSQL, strings.ToUpper(code))
	if err != nil {
		return fault(err)
	}
	defer rows.Close()
	list := bookList{Books: make([]Book, 0, 20)}
	for rows.Next() {
		var b Book
		if err := rows.Scan(b.fields()...); err != nil {
			return fault(err)
		}
		list.Books = append(list.Books, b)
	}
	if err := rows.Err(); err != nil {
		return fault(err)
	}
	return ok(&list)
}

func (a *API) Book(ctx context.Context, isbn string) Reply {
	if !validISBN(isbn) {
		return invalidISBN
	}
	var b Book
	if err := a.pool.QueryRow(ctx, bookSQL, isbn).Scan(b.fields()...); err != nil {
		return orMissing(err, noBook)
	}
	return ok(&b)
}

func (a *API) Review(ctx context.Context, isbn string) Reply {
	if !validISBN(isbn) {
		return invalidISBN
	}
	var r Review
	if err := a.pool.QueryRow(ctx, reviewSQL, isbn).Scan(&r.ISBN, &r.Rating, &r.Body); err != nil {
		return orMissing(err, noReview)
	}
	return ok(&r)
}

func (a *API) SaveReview(ctx context.Context, isbn string, raw []byte) Reply {
	if !validISBN(isbn) {
		return invalidISBN
	}
	var in struct {
		Rating *float64 `json:"rating"`
		Body   *string  `json:"body"`
	}
	if json.Unmarshal(raw, &in) != nil || in.Rating == nil || in.Body == nil {
		return invalidReview
	}
	if *in.Rating != math.Trunc(*in.Rating) || *in.Rating < 1 || *in.Rating > 5 {
		return invalidReview
	}
	if n := len(*in.Body); n < 1 || n > maxBodySize && len(utf16.Encode([]rune(*in.Body))) > maxBodySize {
		return invalidReview
	}
	var b Book
	if err := a.pool.QueryRow(ctx, bookSQL, isbn).Scan(b.fields()...); err != nil {
		return orMissing(err, noBook)
	}
	rating := int32(*in.Rating)
	if _, err := a.pool.Exec(ctx, saveSQL, isbn, rating, *in.Body, time.Now().UnixMilli()); err != nil {
		return fault(err)
	}
	return ok(savedReview{Review{isbn, rating, *in.Body}, true})
}

func (a *API) RemoveReview(ctx context.Context, isbn string) Reply {
	if !validISBN(isbn) {
		return invalidISBN
	}
	tag, err := a.pool.Exec(ctx, removeSQL, isbn)
	if err != nil {
		return fault(err)
	}
	if tag.RowsAffected() == 0 {
		return noReview
	}
	return ok(removedReview{isbn, true})
}
