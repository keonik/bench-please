package benchplease;

import io.vertx.core.Future;
import io.vertx.core.Vertx;
import io.vertx.pgclient.PgBuilder;
import io.vertx.pgclient.PgConnectOptions;
import io.vertx.sqlclient.PoolOptions;
import io.vertx.sqlclient.PreparedQuery;
import io.vertx.sqlclient.Row;
import io.vertx.sqlclient.RowSet;
import io.vertx.sqlclient.SqlClient;
import io.vertx.sqlclient.Tuple;
import java.util.ArrayList;
import java.util.List;
import java.util.function.Function;

/** PgBuilder.client() rather than pool(): it sends queries on a busy connection instead of waiting for a free one. */
final class PostgresStore implements Store {
	private final PreparedQuery<RowSet<Row>> genre, book, booksIn, review, save, remove;

	PostgresStore(Vertx vertx, String url, int size) {
		PgConnectOptions to = PgConnectOptions.fromUri(url).setCachePreparedStatements(true);
		SqlClient db = PgBuilder.client().with(new PoolOptions().setMaxSize(size)).connectingTo(to).using(vertx).build();
		genre = db.preparedQuery(GENRE);
		book = db.preparedQuery(BOOK);
		booksIn = db.preparedQuery(BOOKS_IN);
		review = db.preparedQuery(REVIEW);
		save = db.preparedQuery(SAVE);
		remove = db.preparedQuery(REMOVE);
	}

	private static Wire.Book toBook(Row r) {
		return new Wire.Book(r.getString(0), r.getString(1), r.getString(2), r.getString(3), r.getInteger(4), r.getInteger(5), r.getString(6), r.getBoolean(7));
	}

	private static <T> Future<T> one(PreparedQuery<RowSet<Row>> query, String key, Function<Row, T> read) {
		return query.execute(Tuple.of(key)).map(rows -> rows.size() == 0 ? null : read.apply(rows.iterator().next()));
	}

	public Future<Wire.GenreRow> genre(String code) {
		return one(genre, code, r -> new Wire.GenreRow(r.getString(0), r.getString(1), r.getString(2)));
	}

	public Future<Wire.Book> book(String isbn) {
		return one(book, isbn, PostgresStore::toBook);
	}

	public Future<List<Wire.Book>> booksIn(String code) {
		return booksIn.execute(Tuple.of(code)).map(rows -> {
			List<Wire.Book> books = new ArrayList<>(rows.size());
			for (Row r : rows) books.add(toBook(r));
			return books;
		});
	}

	public Future<Wire.Review> review(String isbn) {
		return one(review, isbn, r -> new Wire.Review(r.getString(0), r.getInteger(1), r.getString(2)));
	}

	public Future<Void> saveReview(String isbn, int rating, String body, long now) {
		return save.execute(Tuple.of(isbn, rating, body, now)).mapEmpty();
	}

	public Future<Boolean> removeReview(String isbn) {
		return remove.execute(Tuple.of(isbn)).map(rows -> rows.rowCount() > 0);
	}
}
