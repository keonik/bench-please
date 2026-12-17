import pg from "pg";
import { type Book, type Genre, SQL, type Store } from "./api.ts";

type BookRow = { isbn: string; title: string; author: string; genre_code: string; pages: number; price_cents: number; published: string; in_stock: boolean };
type ReviewRow = { isbn: string; rating: number; body: string; updated_at: string };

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

// pg's own Pool lends a connection to one query at a time. Pipelining needs the clients shared, so take them in turn.
const connect = async (url: string, size: number): Promise<() => pg.Client | pg.Pool> => {
	if (process.env.PIPELINE === "0") {
		const pool = new pg.Pool({ connectionString: url, max: size });
		return () => pool;
	}
	const clients = Array.from({ length: size }, () => new pg.Client({ connectionString: url, pipeline: true }));
	await Promise.all(clients.map((c) => c.connect()));
	let turn = 0;
	return () => clients[turn++ % size]!;
};

export const openStore = async (url: string, size: number): Promise<Store> => {
	const connection = await connect(url, size);
	const query = async <T extends pg.QueryResultRow>(name: keyof typeof SQL, values: unknown[]): Promise<T[]> =>
		(await connection().query<T>({ name, text: SQL[name], values })).rows;
	return {
		genre: async (code: string) => (await query<Genre>("genre", [code]))[0] ?? null,
		book: async (isbn: string) => {
			const r = (await query<BookRow>("book", [isbn]))[0];
			return r === undefined ? null : toBook(r);
		},
		booksIn: async (code: string) => (await query<BookRow>("booksIn", [code])).map(toBook),
		review: async (isbn: string) => {
			const r = (await query<ReviewRow>("review", [isbn]))[0];
			return r === undefined ? null : { isbn: r.isbn, rating: r.rating, body: r.body, updatedAt: Number(r.updated_at) };
		},
		saveReview: async (isbn: string, rating: number, body: string, now: number) => {
			await query("saveReview", [isbn, rating, body, now]);
		},
		removeReview: async (isbn: string) => (await query("removeReview", [isbn])).length > 0,
	};
};
