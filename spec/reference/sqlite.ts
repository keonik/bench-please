import { Database } from "bun:sqlite";
import { type Db, SQL, SQLITE_SETUP } from "../db.ts";
import type { Book, Genre } from "../types.ts";
import { serve } from "./serve.ts";

type BookRow = { isbn: string; title: string; author: string; genre_code: string; pages: number; price_cents: number; published: string; in_stock: number };
type ReviewRow = { isbn: string; rating: number; body: string; updated_at: number };

const file = new Database(process.env.SQLITE_FILE ?? "/data/shop.db");
file.run(SQLITE_SETUP);
const prepare = <Row>(sql: string) => file.prepare<Row, (string | number)[]>(sql.replaceAll("$", "?"));

const statements = {
	genre: prepare<Genre>(SQL.genre),
	book: prepare<BookRow>(SQL.book),
	booksIn: prepare<BookRow>(SQL.booksIn),
	review: prepare<ReviewRow>(SQL.review),
	saveReview: prepare<unknown>(SQL.saveReview),
	removeReview: prepare<{ isbn: string }>(SQL.removeReview),
};

const toBook = (r: BookRow): Book => ({
	isbn: r.isbn,
	title: r.title,
	author: r.author,
	genre: r.genre_code,
	pages: r.pages,
	priceCents: r.price_cents,
	published: r.published,
	inStock: r.in_stock !== 0,
});

const db: Db = {
	genre: async (code) => statements.genre.get(code),
	book: async (isbn) => {
		const row = statements.book.get(isbn);
		return row ? toBook(row) : null;
	},
	booksIn: async (genreCode) => statements.booksIn.all(genreCode).map(toBook),
	review: async (isbn) => {
		const row = statements.review.get(isbn);
		return row ? { isbn: row.isbn, rating: row.rating, body: row.body, updatedAt: row.updated_at } : null;
	},
	saveReview: async (r) => {
		statements.saveReview.run(r.isbn, r.rating, r.body, r.updatedAt);
	},
	removeReview: async (isbn) => statements.removeReview.all(isbn).length > 0,
};

serve(db);
