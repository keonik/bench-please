import { Elysia } from "elysia";
import { deleteReview, getBook, getBooksIn, getGenre, getReview, NOT_FOUND, putReview, type Reply, type Store } from "./api.ts";

const JSON_TYPE = { "Content-Type": "application/json" };
const send = (r: Reply): Response => new Response(r.json, { status: r.status, headers: JSON_TYPE });

export const serve = (store: Store, port: number): void => {
	new Elysia()
		.onError(({ code, error }) => {
			if (code === "NOT_FOUND") return send(NOT_FOUND);
			console.error(String(error));
			return send({ status: 500, json: '{"error":"Internal error"}' });
		})
		.get("/health", () => new Response('{"ok":true}', { headers: JSON_TYPE }))
		.get("/books/:isbn", async ({ params }) => send(await getBook(store, params.isbn)))
		.get("/genre/:code", async ({ params }) => send(await getGenre(store, params.code)))
		.get("/genre/:code/books", async ({ params }) => send(await getBooksIn(store, params.code)))
		.get("/reviews/:isbn", async ({ params }) => send(await getReview(store, params.isbn)))
		.put("/reviews/:isbn", async ({ params, body }) => send(await putReview(store, params.isbn, String(body))), { parse: "text" })
		.delete("/reviews/:isbn", async ({ params }) => send(await deleteReview(store, params.isbn)))
		.listen(port);
	console.log("ready");
};
