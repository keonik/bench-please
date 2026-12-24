import type { Book, Genre, Review } from "./types.ts";

export type Db = {
	genre(code: string): Promise<Genre | null>;
	book(isbn: string): Promise<Book | null>;
	booksIn(genreCode: string): Promise<Book[]>;
	review(isbn: string): Promise<Review | null>;
	saveReview(review: Review): Promise<void>;
	removeReview(isbn: string): Promise<boolean>;
};

const BOOK_COLUMNS = "isbn, title, author, genre_code, pages, price_cents, published, in_stock";

export const SQL = {
	genre: "select code, name, section from genres where code = $1",
	book: `select ${BOOK_COLUMNS} from books where isbn = $1`,
	booksIn: `select ${BOOK_COLUMNS} from books where genre_code = $1 order by isbn limit 20`,
	review: "select isbn, rating, body, updated_at from reviews where isbn = $1",
	saveReview:
		"insert into reviews (isbn, rating, body, updated_at) values ($1, $2, $3, $4) on conflict (isbn) do update set rating = excluded.rating, body = excluded.body, updated_at = excluded.updated_at",
	removeReview: "delete from reviews where isbn = $1 returning isbn",
};

export const SQLITE_SETUP = "pragma journal_mode = wal; pragma synchronous = normal; pragma foreign_keys = on;";
