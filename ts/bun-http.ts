import { deleteReview, getBook, getBooksIn, getGenre, getReview, NOT_FOUND, putReview, type Reply, type Store } from "./api.ts";

const JSON_TYPE = { headers: { "Content-Type": "application/json" } };
const send = (r: Reply): Response => new Response(r.json, r.status === 200 ? JSON_TYPE : { status: r.status, ...JSON_TYPE });

export const serve = (store: Store, port: number): void => {
	Bun.serve({
		port,
		routes: {
			"/health": { GET: () => new Response('{"ok":true}', JSON_TYPE) },
			"/books/:isbn": { GET: async (req) => send(await getBook(store, req.params.isbn)) },
			"/genre/:code": { GET: async (req) => send(await getGenre(store, req.params.code)) },
			"/genre/:code/books": { GET: async (req) => send(await getBooksIn(store, req.params.code)) },
			"/reviews/:isbn": {
				GET: async (req) => send(await getReview(store, req.params.isbn)),
				PUT: async (req) => send(await putReview(store, req.params.isbn, await req.text())),
				DELETE: async (req) => send(await deleteReview(store, req.params.isbn)),
			},
		},
		fetch: () => send(NOT_FOUND),
		error: (e) => {
			console.error(String(e));
			return new Response('{"error":"Internal error"}', { status: 500, ...JSON_TYPE });
		},
	});
	console.log("ready");
};
