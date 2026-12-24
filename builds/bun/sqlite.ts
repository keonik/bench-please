import { Database } from "bun:sqlite";
import { type Db, SQL, SQLITE_SETUP } from "./db.ts";
import { serve } from "./serve.ts";
import type { Book, Genre, Review } from "./types.ts";

type BookRow = Omit<Book, "inStock"> & { inStock: number };

const BOOK_COLUMNS = 'isbn, title, author, genre_code as "genre", pages, price_cents as "priceCents", published, in_stock as "inStock"';

const db = new Database(process.env.SQLITE_FILE ?? "/data/shop.db");
db.run(SQLITE_SETUP);
const prepare = <Row>(query: string) => db.prepare<Row, (string | number)[]>(query.replaceAll("$", "?"));

const genre = prepare<Genre>(SQL.genre);
const book = prepare<BookRow>(`select ${BOOK_COLUMNS} from books where isbn = $1`);
const booksIn = prepare<BookRow>(`select ${BOOK_COLUMNS} from books where genre_code = $1 order by isbn limit 20`);
const review = prepare<Review>('select isbn, rating, body, updated_at as "updatedAt" from reviews where isbn = $1');
const saveReview = prepare<unknown>(SQL.saveReview);
const removeReview = prepare<{ isbn: string }>(SQL.removeReview);

const toBook = (row: BookRow): Book => ({ ...row, inStock: row.inStock !== 0 });

serve({
	genre: async (code) => genre.get(code),
	book: async (isbn) => {
		const row = book.get(isbn);
		return row ? toBook(row) : null;
	},
	booksIn: async (genreCode) => booksIn.all(genreCode).map(toBook),
	review: async (isbn) => review.get(isbn),
	saveReview: async ({ isbn, rating, body, updatedAt }) => {
		saveReview.run(isbn, rating, body, updatedAt);
	},
	removeReview: async (isbn) => removeReview.all(isbn).length > 0,
} satisfies Db);
