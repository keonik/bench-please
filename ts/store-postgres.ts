import postgres from "postgres";
import { type Book, type Genre, type Store } from "./api.ts";

type Dirty = { isbn: string; rating: number; body: string; updated_at: string };

export const openStore = (url: string, size: number): Store => {
	const sql = postgres(url, { max: size });
	return {
		genre: async (code: string) => (await sql<Genre[]>`select code, name, section from genres where code = ${code}`)[0] ?? null,
		book: async (isbn: string) =>
			(await sql<Book[]>`select isbn, title, author, genre_code as genre, pages, price_cents as "priceCents", published, in_stock as "inStock" from books where isbn = ${isbn}`)[0] ?? null,
		booksIn: async (genre: string) => [
			...(await sql<Book[]>`select isbn, title, author, genre_code as genre, pages, price_cents as "priceCents", published, in_stock as "inStock" from books where genre_code = ${genre} order by isbn limit 20`),
		],
		review: async (isbn: string) => {
			const r = (await sql<Dirty[]>`select isbn, rating, body, updated_at from reviews where isbn = ${isbn}`)[0];
			return r === undefined ? null : { isbn: r.isbn, rating: r.rating, body: r.body, updatedAt: Number(r.updated_at) };
		},
		saveReview: async (isbn: string, rating: number, body: string, now: number) => {
			await sql`insert into reviews (isbn, rating, body, updated_at) values (${isbn}, ${rating}, ${body}, ${now}) on conflict (isbn) do update set rating = excluded.rating, body = excluded.body, updated_at = excluded.updated_at`;
		},
		removeReview: async (isbn: string) => (await sql`delete from reviews where isbn = ${isbn} returning isbn`).length > 0,
	};
};
