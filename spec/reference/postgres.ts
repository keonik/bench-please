import { SQL as Pool } from "bun";
import { type Db, SQL } from "../db.ts";
import type { Book, Genre, Review } from "../types.ts";
import { serve } from "./serve.ts";

type BookRow = { isbn: string; title: string; author: string; genre_code: string; pages: number; price_cents: number; published: string; in_stock: boolean };
type ReviewRow = { isbn: string; rating: number; body: string; updated_at: string };

const pool = new Pool(process.env.DATABASE_URL ?? "", { max: Number(process.env.POOL ?? "10"), connectionTimeout: 5 });
const query = <Row>(sql: string, ...values: unknown[]) => pool.unsafe<Row[]>(sql, values);

const toBook = (r: BookRow): Book => ({
	isbn: r.isbn,
	title: r.title,
	author: r.author,
	genre: r.genre_code,
	pages: r.pages,
	priceCents: r.price_cents,
	published: r.published,
	inStock: r.in_stock,
});

const db: Db = {
	genre: async (code) => (await query<Genre>(SQL.genre, code))[0] ?? null,
	book: async (isbn) => {
		const row = (await query<BookRow>(SQL.book, isbn))[0];
		return row ? toBook(row) : null;
	},
	booksIn: async (genreCode) => (await query<BookRow>(SQL.booksIn, genreCode)).map(toBook),
	review: async (isbn): Promise<Review | null> => {
		const row = (await query<ReviewRow>(SQL.review, isbn))[0];
		return row ? { isbn: row.isbn, rating: row.rating, body: row.body, updatedAt: Number(row.updated_at) } : null;
	},
	saveReview: async (r) => {
		await query(SQL.saveReview, r.isbn, r.rating, r.body, r.updatedAt);
	},
	removeReview: async (isbn) => (await query(SQL.removeReview, isbn)).length > 0,
};

await pool.connect();
serve(db);
