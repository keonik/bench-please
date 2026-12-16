import { type Book, SQL, type Store } from "./api.ts";
import { Pool, type Row } from "./pg-wire.ts";

const toBook = (r: Row): Book => ({
	isbn: r[0] ?? "",
	title: r[1] ?? "",
	author: r[2] ?? "",
	genre: r[3] ?? "",
	pages: Number(r[4]),
	priceCents: Number(r[5]),
	published: r[6] ?? "",
	inStock: r[7] === "t",
});

export const openStore = (url: string, size: number): Store => {
	const pool = new Pool(url, size);
	return {
		genre: async (code: string) => {
			const r = (await pool.query(SQL.genre, [code]))[0];
			return r === undefined ? null : { code: r[0] ?? "", name: r[1] ?? "", section: r[2] ?? "" };
		},
		book: async (isbn: string) => {
			const r = (await pool.query(SQL.book, [isbn]))[0];
			return r === undefined ? null : toBook(r);
		},
		booksIn: async (genre: string) => (await pool.query(SQL.booksIn, [genre])).map(toBook),
		review: async (isbn: string) => {
			const r = (await pool.query(SQL.review, [isbn]))[0];
			return r === undefined ? null : { isbn: r[0] ?? "", rating: Number(r[1]), body: r[2] ?? "", updatedAt: Number(r[3]) };
		},
		saveReview: async (isbn: string, rating: number, body: string, now: number) => {
			await pool.query(SQL.saveReview, [isbn, String(rating), body, String(now)]);
		},
		removeReview: async (isbn: string) => (await pool.query(SQL.removeReview, [isbn])).length > 0,
	};
};
