package benchplease;

import io.avaje.json.JsonException;
import io.avaje.json.JsonReader;
import io.avaje.jsonb.JsonType;
import io.avaje.jsonb.Jsonb;
import io.vertx.core.Future;
import java.nio.charset.StandardCharsets;

final class Api {
	record Reply(int status, byte[] json) {}

	private record Input(double rating, String body) {}

	private static final Jsonb JSON = Jsonb.builder().build();
	private static final JsonType<Wire.Genre> GENRE = JSON.type(Wire.Genre.class);
	private static final JsonType<Wire.Book> BOOK = JSON.type(Wire.Book.class);
	private static final JsonType<Wire.Books> BOOKS = JSON.type(Wire.Books.class);
	private static final JsonType<Wire.Review> REVIEW = JSON.type(Wire.Review.class);
	private static final JsonType<Wire.SavedReview> SAVED = JSON.type(Wire.SavedReview.class);
	private static final JsonType<Wire.RemovedReview> REMOVED = JSON.type(Wire.RemovedReview.class);

	static final Reply HEALTH = reply(200, "{\"ok\":true}");
	static final Reply NOT_FOUND = reply(404, "{\"error\":\"Not found\"}");
	static final Reply INTERNAL_ERROR = reply(500, "{\"error\":\"Internal error\"}");
	private static final Reply NO_GENRE = reply(404, "{\"error\":\"Genre not found\"}");
	private static final Reply NO_BOOK = reply(404, "{\"error\":\"Book not found\"}");
	private static final Reply NO_REVIEW = reply(404, "{\"error\":\"Review not found\"}");
	private static final Reply INVALID_ISBN = reply(400, "{\"error\":\"Invalid ISBN\"}");
	private static final Reply INVALID_REVIEW = reply(400, "{\"error\":\"Invalid review\"}");

	private final Store store;

	Api(Store store) {
		this.store = store;
	}

	private static Reply reply(int status, String json) {
		return new Reply(status, json.getBytes(StandardCharsets.UTF_8));
	}

	private static <T> Reply ok(JsonType<T> type, T value) {
		return new Reply(200, type.toJsonBytes(value));
	}

	private static boolean badIsbn(String s) {
		if (s.length() != 13) return true;
		for (int i = 0; i < 13; i++) if (s.charAt(i) < '0' || s.charAt(i) > '9') return true;
		return false;
	}

	Future<Reply> genre(String raw) {
		return store.genre(raw.toUpperCase()).map(g -> {
			if (g == null) return NO_GENRE;
			String floor = switch (g.section()) {
				case "fiction" -> "1-";
				case "nonfiction" -> "2-";
				default -> "3-";
			};
			return ok(GENRE, new Wire.Genre(g.code(), g.name(), g.section(), floor + g.code()));
		});
	}

	Future<Reply> booksIn(String raw) {
		return store.booksIn(raw.toUpperCase()).map(books -> ok(BOOKS, new Wire.Books(books)));
	}

	Future<Reply> book(String isbn) {
		if (badIsbn(isbn)) return Future.succeededFuture(INVALID_ISBN);
		return store.book(isbn).map(b -> b == null ? NO_BOOK : ok(BOOK, b));
	}

	Future<Reply> review(String isbn) {
		if (badIsbn(isbn)) return Future.succeededFuture(INVALID_ISBN);
		return store.review(isbn).map(r -> r == null ? NO_REVIEW : ok(REVIEW, r));
	}

	private static boolean textAfterObject(byte[] raw) {
		int depth = 0;
		boolean quoted = false;
		for (int i = 0; i < raw.length; i++) {
			byte c = raw[i];
			if (quoted) {
				if (c == '\\') i++;
				else if (c == '"') quoted = false;
			} else if (c == '"') quoted = true;
			else if (c == '{' || c == '[') depth++;
			else if ((c == '}' || c == ']') && --depth == 0) {
				for (i++; i < raw.length; i++) if (raw[i] != ' ' && raw[i] != '\t' && raw[i] != '\n' && raw[i] != '\r') return true;
			}
		}
		return false;
	}

	private static Input parse(byte[] raw) {
		double rating = 0;
		String body = null;
		try (JsonReader in = JSON.reader(raw)) {
			if (in.currentToken() != JsonReader.Token.BEGIN_OBJECT) return null;
			in.beginObject();
			while (in.hasNextField()) {
				switch (in.nextField()) {
					case "rating" -> {
						if (in.currentToken() != JsonReader.Token.NUMBER) return null;
						rating = in.readDouble();
					}
					case "body" -> {
						if (in.currentToken() != JsonReader.Token.STRING) return null;
						body = in.readString();
					}
					default -> in.skipValue();
				}
			}
			in.endObject();
		} catch (JsonException e) {
			return null;
		}
		boolean valid = !textAfterObject(raw) && rating >= 1 && rating <= 5 && rating == (int) rating && body != null && !body.isEmpty() && body.length() <= 500;
		return valid ? new Input(rating, body) : null;
	}

	Future<Reply> saveReview(String isbn, byte[] raw) {
		if (badIsbn(isbn)) return Future.succeededFuture(INVALID_ISBN);
		Input input = parse(raw);
		if (input == null) return Future.succeededFuture(INVALID_REVIEW);
		int rating = (int) input.rating();
		return store.book(isbn).compose(book -> book == null
			? Future.succeededFuture(NO_BOOK)
			: store.saveReview(isbn, rating, input.body(), System.currentTimeMillis()).map(done -> ok(SAVED, new Wire.SavedReview(isbn, rating, input.body(), true))));
	}

	Future<Reply> removeReview(String isbn) {
		if (badIsbn(isbn)) return Future.succeededFuture(INVALID_ISBN);
		return store.removeReview(isbn).map(gone -> gone ? ok(REMOVED, new Wire.RemovedReview(isbn, true)) : NO_REVIEW);
	}
}
