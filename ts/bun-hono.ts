import { Hono } from "hono";
import { deleteReview, getBook, getBooksIn, getGenre, getReview, NOT_FOUND, putReview, type Reply, type Store } from "./api.ts";

const JSON_TYPE = { "Content-Type": "application/json" };

export const serve = (store: Store, port: number): void => {
	const app = new Hono();
	const send = (r: Reply): Response => new Response(r.json, { status: r.status, headers: JSON_TYPE });
	app.get("/health", (c) => c.body('{"ok":true}', 200, JSON_TYPE));
	app.get("/books/:isbn", async (c) => send(await getBook(store, c.req.param("isbn"))));
	app.get("/genre/:code", async (c) => send(await getGenre(store, c.req.param("code"))));
	app.get("/genre/:code/books", async (c) => send(await getBooksIn(store, c.req.param("code"))));
	app.get("/reviews/:isbn", async (c) => send(await getReview(store, c.req.param("isbn"))));
	app.put("/reviews/:isbn", async (c) => send(await putReview(store, c.req.param("isbn"), await c.req.text())));
	app.delete("/reviews/:isbn", async (c) => send(await deleteReview(store, c.req.param("isbn"))));
	app.notFound(() => send(NOT_FOUND));
	app.onError((e) => {
		console.error(String(e));
		return send({ status: 500, json: '{"error":"Internal error"}' });
	});
	Bun.serve({ port, fetch: app.fetch });
	console.log("ready");
};
