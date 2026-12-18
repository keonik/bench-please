import { SQL } from "bun";
import { type Book, type Genre, type Store } from "./api.ts";

type Row = Record<string, unknown>;

// Bun.SQL's rows have no layout the compiler knows, so copy them into objects that do.
const toBook = (r: Row): Book => ({
	isbn: String(r.isbn),
	title: String(r.title),
	author: String(r.author),
	genre: String(r.genre),
	pages: Number(r.pages),
	priceCents: Number(r.priceCents),
	published: String(r.published),
	inStock: r.inStock === true,
});

export const openStore = (url: string, size: number): Store => {
	const sql = new SQL(url, { max: size });
	return {
		genre: async (code: string): Promise<Genre | null> => {
			const r = (await sql<Row[]>`select code, name, section from genres where code = ${code}`)[0];
			return r === undefined ? null : { code: String(r.code), name: String(r.name), section: String(r.section) };
		},
		book: async (isbn: string): Promise<Book | null> => {
			const r = (await sql<Row[]>`select isbn, title, author, genre_code as genre, pages, price_cents as "priceCents", published, in_stock as "inStock" from books where isbn = ${isbn}`)[0];
			return r === undefined ? null : toBook(r);
		},
		booksIn: async (genre: string): Promise<Book[]> => {
			const books: Book[] = [];
			for (const r of await sql<Row[]>`select isbn, title, author, genre_code as genre, pages, price_cents as "priceCents", published, in_stock as "inStock" from books where genre_code = ${genre} order by isbn limit 20`)
				books.push(toBook(r));
			return books;
		},
		review: async (isbn: string) => {
			const r = (await sql<Row[]>`select isbn, rating, body, updated_at from reviews where isbn = ${isbn}`)[0];
			return r === undefined ? null : { isbn: String(r.isbn), rating: Number(r.rating), body: String(r.body), updatedAt: Number(r.updated_at) };
		},
		saveReview: async (isbn: string, rating: number, body: string, now: number) => {
			await sql`insert into reviews (isbn, rating, body, updated_at) values (${isbn}, ${rating}, ${body}, ${now}) on conflict (isbn) do update set rating = excluded.rating, body = excluded.body, updated_at = excluded.updated_at`;
		},
		removeReview: async (isbn: string) => (await sql`delete from reviews where isbn = ${isbn} returning isbn`).length > 0,
	};
};
