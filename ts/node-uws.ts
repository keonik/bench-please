import uWS from "uWebSockets.js";
import { deleteReview, getBook, getBooksIn, getGenre, getReview, NOT_FOUND, putReview, type Reply, type Store } from "./api.ts";

const STATUS: Record<number, string> = { 200: "200 OK", 400: "400 Bad Request", 404: "404 Not Found", 500: "500 Internal Server Error" };

const send = (res: uWS.HttpResponse, r: Reply): void => {
	res.cork(() => {
		if (r.status !== 200) res.writeStatus(STATUS[r.status] ?? String(r.status));
		res.writeHeader("Content-Type", "application/json").end(r.json);
	});
};

// uWebSockets.js frees the response when the client leaves, so every async answer has to check first.
const answer = (res: uWS.HttpResponse, work: Promise<Reply>): void => {
	work
		.catch((e: unknown): Reply => {
			console.error(String(e));
			return { status: 500, json: '{"error":"Internal error"}' };
		})
		.then((reply) => {
			if (!res.gone) send(res, reply);
		});
};
const watch = (res: uWS.HttpResponse): void => {
	res.onAborted(() => {
		res.gone = true;
	});
};

const readBody = (res: uWS.HttpResponse): Promise<string> =>
	new Promise((done) => {
		const parts: Buffer[] = [];
		res.onData((chunk, last) => {
			if (last && parts.length === 0) return done(Buffer.from(chunk).toString());
			parts.push(Buffer.from(chunk.slice(0)));
			if (last) done(Buffer.concat(parts).toString());
		});
	});

export const serve = (store: Store, port: number): void => {
	const get = (handler: (store: Store, key: string) => Promise<Reply>) => (res: uWS.HttpResponse, req: uWS.HttpRequest) => {
		watch(res);
		answer(res, handler(store, req.getParameter(0) ?? ""));
	};
	uWS
		.App()
		.get("/health", (res) => {
			res.writeHeader("Content-Type", "application/json").end('{"ok":true}');
		})
		.get("/books/:isbn", get(getBook))
		.get("/genre/:code", get(getGenre))
		.get("/genre/:code/books", get(getBooksIn))
		.get("/reviews/:isbn", get(getReview))
		.del("/reviews/:isbn", get(deleteReview))
		.put("/reviews/:isbn", (res, req) => {
			const isbn = req.getParameter(0) ?? "";
			watch(res);
			answer(res, readBody(res).then((text) => putReview(store, isbn, text)));
		})
		.any("/*", (res) => send(res, NOT_FOUND))
		.listen(port, (socket) => {
			if (!socket) throw new Error(`could not listen on ${port}`);
			console.log("ready");
		});
};
