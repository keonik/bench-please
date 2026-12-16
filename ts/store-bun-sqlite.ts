import { Database } from "bun:sqlite";
import { type Book, type Genre, SQL, SQLITE_SETUP, type Store, toSqlite } from "./api.ts";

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

export const openStore = (file: string): Store => {
	const db = new Database(file);
	db.exec(SQLITE_SETUP);
	const genre = db.prepare<Genre, [string]>(toSqlite(SQL.genre));
	const book = db.prepare<BookRow, [string]>(toSqlite(SQL.book));
	const booksIn = db.prepare<BookRow, [string]>(toSqlite(SQL.booksIn));
	const review = db.prepare<ReviewRow, [string]>(toSqlite(SQL.review));
	const save = db.prepare<unknown, [string, number, string, number]>(toSqlite(SQL.saveReview));
	const remove = db.prepare<{ isbn: string }, [string]>(toSqlite(SQL.removeReview));
	return {
		genre: async (code: string) => genre.get(code),
		book: async (isbn: string) => {
			const r = book.get(isbn);
			return r === null ? null : toBook(r);
		},
		booksIn: async (code: string) => booksIn.all(code).map(toBook),
		review: async (isbn: string) => {
			const r = review.get(isbn);
			return r === null ? null : { isbn: r.isbn, rating: r.rating, body: r.body, updatedAt: r.updated_at };
		},
		saveReview: async (isbn: string, rating: number, body: string, now: number) => {
			save.run(isbn, rating, body, now);
		},
		removeReview: async (isbn: string) => remove.all(isbn).length > 0,
	};
};
