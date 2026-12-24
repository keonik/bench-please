import { createServer, type IncomingMessage } from "node:http";
import { deleteReview, getBook, getBooksIn, getGenre, getReview, NOT_FOUND, putReview, type Reply, type Store } from "./api.ts";

const readBody = (req: IncomingMessage): Promise<string> =>
	new Promise((done, fail) => {
		let body = "";
		req.setEncoding("utf8");
		req.on("data", (chunk: string) => {
			body += chunk;
		});
		req.on("end", () => done(body));
		req.on("error", fail);
	});

const route = async (store: Store, req: IncomingMessage): Promise<Reply> => {
	const path = (req.url ?? "/").split("?")[0] ?? "";
	const seg = path.split("/");
	const key = seg[2] ?? "";
	if (seg.length > 2 && key === "") return NOT_FOUND;
	if (seg[1] === "reviews" && seg.length === 3) {
		if (req.method === "GET") return getReview(store, key);
		if (req.method === "PUT") return putReview(store, key, await readBody(req));
		if (req.method === "DELETE") return deleteReview(store, key);
		return NOT_FOUND;
	}
	if (req.method !== "GET") return NOT_FOUND;
	if (seg[1] === "health" && seg.length === 2) return { status: 200, json: '{"ok":true}' };
	if (seg[1] === "books" && seg.length === 3) return getBook(store, key);
	if (seg[1] === "genre" && seg.length === 3) return getGenre(store, key);
	if (seg[1] === "genre" && seg.length === 4 && seg[3] === "books") return getBooksIn(store, key);
	return NOT_FOUND;
};

export const serve = (store: Store, port: number): void => {
	createServer((req, res) => {
		route(store, req)
			.catch((e: unknown): Reply => {
				console.error(String(e));
				return { status: 500, json: '{"error":"Internal error"}' };
			})
			.then((reply) => {
				res.writeHead(reply.status, { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(reply.json) });
				res.end(reply.json);
			});
	}).listen(port, "0.0.0.0", () => console.log("ready"));
};
