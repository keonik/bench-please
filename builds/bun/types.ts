export type Section = "fiction" | "nonfiction" | "arts";

export type Genre = {
	code: string;
	name: string;
	section: Section;
};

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

export type Review = {
	isbn: string;
	rating: number;
	body: string;
	updatedAt: number;
};

export type ErrorMessage =
	| "Not found"
	| "Genre not found"
	| "Book not found"
	| "Review not found"
	| "Invalid ISBN"
	| "Invalid review"
	| "Internal error";

export type Ok<Body> = { status: 200; body: Body };
export type Fail<Status extends number, Message extends ErrorMessage> = { status: Status; body: { error: Message } };

type BadIsbn = Fail<400, "Invalid ISBN">;

export type Routes = {
	"GET /health": {
		params: {};
		response: Ok<{ ok: true }>;
	};
	"GET /genre/:code": {
		params: { code: string };
		response: Ok<Genre & { shelf: string }> | Fail<404, "Genre not found">;
	};
	"GET /genre/:code/books": {
		params: { code: string };
		response: Ok<{ books: Book[] }>;
	};
	"GET /books/:isbn": {
		params: { isbn: string };
		response: Ok<Book> | BadIsbn | Fail<404, "Book not found">;
	};
	"GET /reviews/:isbn": {
		params: { isbn: string };
		response: Ok<{ isbn: string; rating: number; body: string }> | BadIsbn | Fail<404, "Review not found">;
	};
	"PUT /reviews/:isbn": {
		params: { isbn: string };
		request: { rating: number; body: string };
		response:
			| Ok<{ isbn: string; rating: number; body: string; saved: true }>
			| BadIsbn
			| Fail<400, "Invalid review">
			| Fail<404, "Book not found">;
	};
	"DELETE /reviews/:isbn": {
		params: { isbn: string };
		response: Ok<{ isbn: string; removed: true }> | BadIsbn | Fail<404, "Review not found">;
	};
};
