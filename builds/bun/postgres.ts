import { SQL } from "bun";
import type { Db } from "./db.ts";
import { serve } from "./serve.ts";
import type { Book, Genre, Review } from "./types.ts";

type ReviewRow = Omit<Review, "updatedAt"> & { updatedAt: string };

const sql = new SQL(process.env.DATABASE_URL ?? "", { max: Number(process.env.POOL ?? "10"), connectionTimeout: 5 });
await sql.connect();

serve({
	genre: async (code) => {
		const [row] = await sql<Genre[]>`select code, name, section from genres where code = ${code}`;
		return row ?? null;
	},
	book: async (isbn) => {
		const [row] = await sql<Book[]>`select isbn, title, author, genre_code as "genre", pages, price_cents as "priceCents", published, in_stock as "inStock" from books where isbn = ${isbn}`;
		return row ?? null;
	},
	booksIn: async (genreCode) => [
		...(await sql<Book[]>`select isbn, title, author, genre_code as "genre", pages, price_cents as "priceCents", published, in_stock as "inStock" from books where genre_code = ${genreCode} order by isbn limit 20`),
	],
	review: async (isbn) => {
		const [row] = await sql<ReviewRow[]>`select isbn, rating, body, updated_at as "updatedAt" from reviews where isbn = ${isbn}`;
		return row ? { ...row, updatedAt: Number(row.updatedAt) } : null;
	},
	saveReview: async ({ isbn, rating, body, updatedAt }) => {
		await sql`insert into reviews (isbn, rating, body, updated_at) values (${isbn}, ${rating}, ${body}, ${updatedAt}) on conflict (isbn) do update set rating = excluded.rating, body = excluded.body, updated_at = excluded.updated_at`;
	},
	removeReview: async (isbn) => (await sql`delete from reviews where isbn = ${isbn} returning isbn`).length > 0,
} satisfies Db);
