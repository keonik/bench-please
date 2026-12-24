package api

import "context"

type Genre struct {
	Code    string `json:"code"`
	Name    string `json:"name"`
	Section string `json:"section"`
}

type ShelvedGenre struct {
	Genre
	Shelf string `json:"shelf"`
}

type Book struct {
	ISBN       string `json:"isbn"`
	Title      string `json:"title"`
	Author     string `json:"author"`
	Genre      string `json:"genre"`
	Pages      int64  `json:"pages"`
	PriceCents int64  `json:"priceCents"`
	Published  string `json:"published"`
	InStock    bool   `json:"inStock"`
}

type Review struct {
	ISBN      string
	Rating    int64
	Body      string
	UpdatedAt int64
}

type Store interface {
	Genre(ctx context.Context, code string) (*Genre, error)
	Book(ctx context.Context, isbn string) (*Book, error)
	BooksIn(ctx context.Context, genreCode string) ([]Book, error)
	Review(ctx context.Context, isbn string) (*Review, error)
	SaveReview(ctx context.Context, review Review) error
	RemoveReview(ctx context.Context, isbn string) (bool, error)
}

const BooksLimit = 20

const bookColumns = "isbn, title, author, genre_code, pages, price_cents, published, in_stock"

const (
	GenreSQL        = "select code, name, section from genres where code = $1"
	BookSQL         = "select " + bookColumns + " from books where isbn = $1"
	BooksInSQL      = "select " + bookColumns + " from books where genre_code = $1 order by isbn limit 20"
	ReviewSQL       = "select isbn, rating, body, updated_at from reviews where isbn = $1"
	SaveReviewSQL   = "insert into reviews (isbn, rating, body, updated_at) values ($1, $2, $3, $4) on conflict (isbn) do update set rating = excluded.rating, body = excluded.body, updated_at = excluded.updated_at"
	RemoveReviewSQL = "delete from reviews where isbn = $1 returning isbn"
)

type errorBody struct {
	Error string `json:"error"`
}

type healthBody struct {
	OK bool `json:"ok"`
}

type booksBody struct {
	Books []Book `json:"books"`
}

type reviewBody struct {
	ISBN   string `json:"isbn"`
	Rating int64  `json:"rating"`
	Body   string `json:"body"`
}

type savedBody struct {
	ISBN   string `json:"isbn"`
	Rating int64  `json:"rating"`
	Body   string `json:"body"`
	Saved  bool   `json:"saved"`
}

type removedBody struct {
	ISBN    string `json:"isbn"`
	Removed bool   `json:"removed"`
}
