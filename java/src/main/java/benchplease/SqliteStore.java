package benchplease;

import io.vertx.core.Future;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.List;

/** One connection, used only from the one event loop, so it needs no lock. */
final class SqliteStore implements Store {
	private interface Query<T> {
		T run() throws SQLException;
	}

	private interface Read<T> {
		T row(ResultSet r) throws SQLException;
	}

	private final PreparedStatement genre, book, booksIn, review, save, remove;

	SqliteStore(String file) throws SQLException {
		Connection db = DriverManager.getConnection("jdbc:sqlite:" + file);
		try (var setup = db.createStatement()) {
			setup.executeUpdate("pragma journal_mode = wal; pragma synchronous = normal; pragma foreign_keys = on;");
		}
		genre = prepare(db, GENRE);
		book = prepare(db, BOOK);
		booksIn = prepare(db, BOOKS_IN);
		review = prepare(db, REVIEW);
		save = prepare(db, SAVE);
		remove = prepare(db, REMOVE);
	}

	private static PreparedStatement prepare(Connection db, String sql) throws SQLException {
		return db.prepareStatement(sql.replaceAll("\\$[0-9]", "?"));
	}

	private static <T> Future<T> run(Query<T> query) {
		try {
			return Future.succeededFuture(query.run());
		} catch (SQLException e) {
			return Future.failedFuture(e);
		}
	}

	private static <T> Future<T> one(PreparedStatement query, String key, Read<T> read) {
		return run(() -> {
			query.setString(1, key);
			try (ResultSet r = query.executeQuery()) {
				return r.next() ? read.row(r) : null;
			}
		});
	}

	private static Wire.Book toBook(ResultSet r) throws SQLException {
		return new Wire.Book(r.getString(1), r.getString(2), r.getString(3), r.getString(4), r.getInt(5), r.getInt(6), r.getString(7), r.getBoolean(8));
	}

	public Future<Wire.GenreRow> genre(String code) {
		return one(genre, code, r -> new Wire.GenreRow(r.getString(1), r.getString(2), r.getString(3)));
	}

	public Future<Wire.Book> book(String isbn) {
		return one(book, isbn, SqliteStore::toBook);
	}

	public Future<List<Wire.Book>> booksIn(String code) {
		return run(() -> {
			booksIn.setString(1, code);
			try (ResultSet r = booksIn.executeQuery()) {
				List<Wire.Book> books = new ArrayList<>(20);
				while (r.next()) books.add(toBook(r));
				return books;
			}
		});
	}

	public Future<Wire.Review> review(String isbn) {
		return one(review, isbn, r -> new Wire.Review(r.getString(1), r.getInt(2), r.getString(3)));
	}

	public Future<Void> saveReview(String isbn, int rating, String body, long now) {
		return run(() -> {
			save.setString(1, isbn);
			save.setInt(2, rating);
			save.setString(3, body);
			save.setLong(4, now);
			save.executeUpdate();
			return null;
		});
	}

	public Future<Boolean> removeReview(String isbn) {
		return run(() -> {
			remove.setString(1, isbn);
			return remove.executeUpdate() > 0;
		});
	}
}
