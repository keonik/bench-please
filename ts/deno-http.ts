import { deleteReview, getBook, getBooksIn, getGenre, getReview, NOT_FOUND, putReview, type Reply, type Store } from "./api.ts";

declare const Deno: {
	serve(
		options: { port: number; hostname: string; onListen: () => void; onError: (e: unknown) => Response },
		handler: (req: Request) => Response | Promise<Response>,
	): unknown;
};

const JSON_TYPE = { "Content-Type": "application/json" };
const send = (r: Reply): Response => new Response(r.json, { status: r.status, headers: JSON_TYPE });

const route = async (store: Store, req: Request): Promise<Reply> => {
	const url = req.url.split("?")[0] ?? "";
	const seg = url.split("/");
	const key = seg[4] ?? "";
	if (seg.length > 4 && key === "") return NOT_FOUND;
	if (seg[3] === "reviews" && seg.length === 5) {
		if (req.method === "GET") return getReview(store, key);
		if (req.method === "PUT") return putReview(store, key, await req.text());
		if (req.method === "DELETE") return deleteReview(store, key);
		return NOT_FOUND;
	}
	if (req.method !== "GET") return NOT_FOUND;
	if (seg[3] === "health" && seg.length === 4) return { status: 200, json: '{"ok":true}' };
	if (seg[3] === "books" && seg.length === 5) return getBook(store, key);
	if (seg[3] === "genre" && seg.length === 5) return getGenre(store, key);
	if (seg[3] === "genre" && seg.length === 6 && seg[5] === "books") return getBooksIn(store, key);
	return NOT_FOUND;
};

export const serve = (store: Store, port: number): void => {
	Deno.serve(
		{
			port,
			hostname: "0.0.0.0",
			onListen: () => console.log("ready"),
			onError: (e) => {
				console.error(String(e));
				return send({ status: 500, json: '{"error":"Internal error"}' });
			},
		},
		async (req) => send(await route(store, req)),
	);
};
