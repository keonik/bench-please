package benchplease;

import io.avaje.jsonb.Json;
import java.util.List;

final class Wire {
	private Wire() {}

	record GenreRow(String code, String name, String section) {}

	@Json record Genre(String code, String name, String section, String shelf) {}

	@Json record Book(String isbn, String title, String author, String genre, int pages, int priceCents, String published, boolean inStock) {}

	@Json record Books(List<Book> books) {}

	@Json record Review(String isbn, int rating, String body) {}

	@Json record SavedReview(String isbn, int rating, String body, boolean saved) {}

	@Json record RemovedReview(String isbn, boolean removed) {}
}
