package benchplease;

import io.vertx.core.Future;
import java.util.List;

interface Store {
	String BOOK_COLUMNS = "select isbn, title, author, genre_code, pages, price_cents, published, in_stock from books ";
	String GENRE = "select code, name, section from genres where code = $1";
	String BOOK = BOOK_COLUMNS + "where isbn = $1";
	String BOOKS_IN = BOOK_COLUMNS + "where genre_code = $1 order by isbn limit 20";
	String REVIEW = "select isbn, rating, body from reviews where isbn = $1";
	String SAVE = "insert into reviews (isbn, rating, body, updated_at) values ($1, $2, $3, $4) on conflict (isbn) do update set rating = excluded.rating, body = excluded.body, updated_at = excluded.updated_at";
	String REMOVE = "delete from reviews where isbn = $1";

	/** Null when there is no such row, like every lookup here. */
	Future<Wire.GenreRow> genre(String code);

	Future<Wire.Book> book(String isbn);

	Future<List<Wire.Book>> booksIn(String code);

	Future<Wire.Review> review(String isbn);

	Future<Void> saveReview(String isbn, int rating, String body, long now);

	Future<Boolean> removeReview(String isbn);
}
