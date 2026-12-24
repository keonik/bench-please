package benchplease;

import io.vertx.core.Future;
import io.vertx.core.Vertx;
import io.vertx.core.VertxOptions;
import io.vertx.core.buffer.Buffer;
import io.vertx.core.http.HttpHeaders;
import io.vertx.core.http.HttpMethod;
import io.vertx.core.http.HttpServerRequest;

final class Server {
	private static final CharSequence JSON = HttpHeaders.createOptimized("application/json");
	private static final Future<Api.Reply> HEALTH = Future.succeededFuture(Api.HEALTH);
	private static final Future<Api.Reply> NOT_FOUND = Future.succeededFuture(Api.NOT_FOUND);

	private Server() {}

	static String env(String name, String fallback) {
		String value = System.getenv(name);
		return value == null || value.isEmpty() ? fallback : value;
	}

	static Vertx vertx() {
		return Vertx.vertx(new VertxOptions().setEventLoopPoolSize(1).setPreferNativeTransport(true));
	}

	private static Future<Api.Reply> route(Api api, HttpServerRequest req) {
		String[] seg = req.path().split("/", -1);
		HttpMethod method = req.method();
		if (seg.length > 2 && seg[2].isEmpty()) return NOT_FOUND;
		if (seg.length == 3 && seg[1].equals("reviews")) {
			if (method == HttpMethod.GET) return api.review(seg[2]);
			if (method == HttpMethod.PUT) return req.body().compose(raw -> api.saveReview(seg[2], raw.getBytes()));
			if (method == HttpMethod.DELETE) return api.removeReview(seg[2]);
			return NOT_FOUND;
		}
		if (method != HttpMethod.GET) return NOT_FOUND;
		if (seg.length == 2 && seg[1].equals("health")) return HEALTH;
		if (seg.length == 3 && seg[1].equals("books")) return api.book(seg[2]);
		if (seg.length == 3 && seg[1].equals("genre")) return api.genre(seg[2]);
		if (seg.length == 4 && seg[1].equals("genre") && seg[3].equals("books")) return api.booksIn(seg[2]);
		return NOT_FOUND;
	}

	static void serve(Vertx vertx, Store store) {
		Api api = new Api(store);
		vertx.createHttpServer()
			.requestHandler(req -> route(api, req).otherwise(e -> {
				System.err.println(e);
				return Api.INTERNAL_ERROR;
			}).onSuccess(r -> req.response().setStatusCode(r.status()).putHeader(HttpHeaders.CONTENT_TYPE, JSON).end(Buffer.buffer(r.json()))))
			.listen(Integer.parseInt(env("PORT", "8080")), "0.0.0.0")
			.onSuccess(s -> System.out.println("ready"))
			.onFailure(e -> {
				System.err.println(e);
				System.exit(1);
			});
	}
}
