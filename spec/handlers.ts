import type { Db } from "./db.ts";
import type { ErrorMessage, Fail, Ok, Routes, Section } from "./types.ts";

export type Handler<Route extends keyof Routes> = (
	db: Db,
	params: Routes[Route]["params"],
	requestBody: string,
) => Promise<Routes[Route]["response"]>;

const ok = <Body>(body: Body): Ok<Body> => ({ status: 200, body });
const fail = <Status extends number, Message extends ErrorMessage>(status: Status, error: Message): Fail<Status, Message> => ({
	status,
	body: { error },
});

const FLOOR: Record<Section, number> = { fiction: 1, nonfiction: 2, arts: 3 };

const isIsbn = (text: string): boolean => /^[0-9]{13}$/.test(text);

const parseReview = (text: string): { rating: number; body: string } | null => {
	let input: unknown;
	try {
		input = JSON.parse(text);
	} catch {
		return null;
	}
	if (typeof input !== "object" || input === null || !("rating" in input) || !("body" in input)) return null;
	const { rating, body } = input;
	if (typeof rating !== "number" || !Number.isInteger(rating) || rating < 1 || rating > 5) return null;
	if (typeof body !== "string" || body.length < 1 || body.length > 500) return null;
	return { rating, body };
};

export const handlers: { [Route in keyof Routes]: Handler<Route> } = {
	"GET /health": async () => ok({ ok: true }),

	"GET /genre/:code": async (db, { code }) => {
		const genre = await db.genre(code.toUpperCase());
		if (!genre) return fail(404, "Genre not found");
		return ok({ code: genre.code, name: genre.name, section: genre.section, shelf: `${FLOOR[genre.section]}-${genre.code}` });
	},

	"GET /genre/:code/books": async (db, { code }) => ok({ books: await db.booksIn(code.toUpperCase()) }),

	"GET /books/:isbn": async (db, { isbn }) => {
		if (!isIsbn(isbn)) return fail(400, "Invalid ISBN");
		const book = await db.book(isbn);
		return book ? ok(book) : fail(404, "Book not found");
	},

	"GET /reviews/:isbn": async (db, { isbn }) => {
		if (!isIsbn(isbn)) return fail(400, "Invalid ISBN");
		const review = await db.review(isbn);
		return review ? ok({ isbn, rating: review.rating, body: review.body }) : fail(404, "Review not found");
	},

	"PUT /reviews/:isbn": async (db, { isbn }, requestBody) => {
		if (!isIsbn(isbn)) return fail(400, "Invalid ISBN");
		const input = parseReview(requestBody);
		if (!input) return fail(400, "Invalid review");
		if (!(await db.book(isbn))) return fail(404, "Book not found");
		await db.saveReview({ isbn, rating: input.rating, body: input.body, updatedAt: Date.now() });
		return ok({ isbn, rating: input.rating, body: input.body, saved: true });
	},

	"DELETE /reviews/:isbn": async (db, { isbn }) => {
		if (!isIsbn(isbn)) return fail(400, "Invalid ISBN");
		return (await db.removeReview(isbn)) ? ok({ isbn, removed: true }) : fail(404, "Review not found");
	},
};
