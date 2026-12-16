export type Genre = { code: string; name: string; section: string };
export type Book = {
	isbn: string;
	title: string;
	author: string;
	genre: string;
	pages: number;
	priceCents: number;
	published: string;
	inStock: boolean;
};
export type Review = { isbn: string; rating: number; body: string; updatedAt: number };

export type Store = {
	genre(code: string): Promise<Genre | null>;
	book(isbn: string): Promise<Book | null>;
	booksIn(genre: string): Promise<Book[]>;
	review(isbn: string): Promise<Review | null>;
	saveReview(isbn: string, rating: number, body: string, now: number): Promise<void>;
	removeReview(isbn: string): Promise<boolean>;
};

export const SQL = {
	genre: "select code, name, section from genres where code = $1",
	book: "select isbn, title, author, genre_code, pages, price_cents, published, in_stock from books where isbn = $1",
	booksIn:
		"select isbn, title, author, genre_code, pages, price_cents, published, in_stock from books where genre_code = $1 order by isbn limit 20",
	review: "select isbn, rating, body, updated_at from reviews where isbn = $1",
	saveReview:
		"insert into reviews (isbn, rating, body, updated_at) values ($1, $2, $3, $4) on conflict (isbn) do update set rating = excluded.rating, body = excluded.body, updated_at = excluded.updated_at",
	removeReview: "delete from reviews where isbn = $1 returning isbn",
};

export type Reply = { status: number; json: string };

const ok = (value: unknown): Reply => ({ status: 200, json: JSON.stringify(value) });
const fail = (status: number, error: string): Reply => ({ status, json: JSON.stringify({ error }) });

export const NOT_FOUND = fail(404, "Not found");
const INVALID_ISBN = fail(400, "Invalid ISBN");
const INVALID_REVIEW = fail(400, "Invalid review");

const ISBN = /^[0-9]{13}$/;

const shelf = (genre: Genre): string => {
	const floor = genre.section === "fiction" ? 1 : genre.section === "nonfiction" ? 2 : 3;
	return `${floor}-${genre.code}`;
};

export const getGenre = async (store: Store, raw: string): Promise<Reply> => {
	const genre = await store.genre(raw.toUpperCase());
	if (genre === null) return fail(404, "Genre not found");
	return ok({ code: genre.code, name: genre.name, section: genre.section, shelf: shelf(genre) });
};

export const getBooksIn = async (store: Store, raw: string): Promise<Reply> => ok({ books: await store.booksIn(raw.toUpperCase()) });

export const getBook = async (store: Store, isbn: string): Promise<Reply> => {
	if (!ISBN.test(isbn)) return INVALID_ISBN;
	const book = await store.book(isbn);
	return book === null ? fail(404, "Book not found") : ok(book);
};

export const getReview = async (store: Store, isbn: string): Promise<Reply> => {
	if (!ISBN.test(isbn)) return INVALID_ISBN;
	const review = await store.review(isbn);
	return review === null ? fail(404, "Review not found") : ok({ isbn: review.isbn, rating: review.rating, body: review.body });
};

const parseJson = (text: string): unknown => {
	try {
		return JSON.parse(text);
	} catch {
		return null;
	}
};

export const putReview = async (store: Store, isbn: string, text: string): Promise<Reply> => {
	if (!ISBN.test(isbn)) return INVALID_ISBN;
	const input = parseJson(text);
	if (typeof input !== "object" || input === null || !("rating" in input) || !("body" in input)) return INVALID_REVIEW;
	const { rating, body } = input;
	if (typeof rating !== "number" || !Number.isInteger(rating) || rating < 1 || rating > 5) return INVALID_REVIEW;
	if (typeof body !== "string" || body.length < 1 || body.length > 500) return INVALID_REVIEW;
	if ((await store.book(isbn)) === null) return fail(404, "Book not found");
	await store.saveReview(isbn, rating, body, Date.now());
	return ok({ isbn, rating, body, saved: true });
};

export const deleteReview = async (store: Store, isbn: string): Promise<Reply> => {
	if (!ISBN.test(isbn)) return INVALID_ISBN;
	return (await store.removeReview(isbn)) ? ok({ isbn, removed: true }) : fail(404, "Review not found");
};

export const SQLITE_SETUP = "pragma journal_mode = wal; pragma synchronous = normal; pragma foreign_keys = on;";
export const toSqlite = (sql: string): string => sql.replaceAll("$", "?");
