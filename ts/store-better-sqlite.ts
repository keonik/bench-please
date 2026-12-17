import Database from "better-sqlite3";
import { type Book, type Genre, SQL, SQLITE_SETUP, type Store } from "./api.ts";

type BookRow = { isbn: string; title: string; author: string; genre_code: string; pages: number; price_cents: number; published: string; in_stock: number };
type ReviewRow = { isbn: string; rating: number; body: string; updated_at: number };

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

// better-sqlite3 takes ?1 for a named parameter, so number them by position.
const toSqlite = (sql: string): string => sql.replace(/\$\d/g, "?");

export const openStore = (file: string): Store => {
	const db = new Database(file);
	db.exec(SQLITE_SETUP);
	const genre = db.prepare(toSqlite(SQL.genre));
	const book = db.prepare(toSqlite(SQL.book));
	const booksIn = db.prepare(toSqlite(SQL.booksIn));
	const review = db.prepare(toSqlite(SQL.review));
	const save = db.prepare(toSqlite(SQL.saveReview));
	const remove = db.prepare(toSqlite(SQL.removeReview));
	return {
		genre: async (code: string) => (genre.get(code) as Genre | undefined) ?? null,
		book: async (isbn: string) => {
			const r = book.get(isbn) as BookRow | undefined;
			return r === undefined ? null : toBook(r);
		},
		booksIn: async (code: string) => (booksIn.all(code) as BookRow[]).map(toBook),
		review: async (isbn: string) => {
			const r = review.get(isbn) as ReviewRow | undefined;
			return r === undefined ? null : { isbn: r.isbn, rating: r.rating, body: r.body, updatedAt: r.updated_at };
		},
		saveReview: async (isbn: string, rating: number, body: string, now: number) => {
			save.run(isbn, rating, body, now);
		},
		removeReview: async (isbn: string) => remove.all(isbn).length > 0,
	};
};
