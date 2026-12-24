import type { Db } from "./db.ts";
import { type Handler, handlers } from "./handlers.ts";
import type { Routes } from "./types.ts";

const headers = { "Content-Type": "application/json" };
const reply = ({ status, body }: { status: number; body: object }): Response =>
	new Response(JSON.stringify(body), { status, headers });

export const serve = (db: Db): void => {
	const read =
		<Route extends keyof Routes>(handler: Handler<Route>) =>
		async (req: { params: Routes[Route]["params"] }) =>
			reply(await handler(db, req.params, ""));

	const write =
		<Route extends keyof Routes>(handler: Handler<Route>) =>
		async (req: { params: Routes[Route]["params"]; text(): Promise<string> }) =>
			reply(await handler(db, req.params, await req.text()));

	Bun.serve({
		hostname: "0.0.0.0",
		port: Number(process.env.PORT ?? "8080"),
		routes: {
			"/health": { GET: read<"GET /health">(handlers["GET /health"]) },
			"/genre/:code": { GET: read<"GET /genre/:code">(handlers["GET /genre/:code"]) },
			"/genre/:code/books": { GET: read<"GET /genre/:code/books">(handlers["GET /genre/:code/books"]) },
			"/books/:isbn": { GET: read<"GET /books/:isbn">(handlers["GET /books/:isbn"]) },
			"/reviews/:isbn": {
				GET: read<"GET /reviews/:isbn">(handlers["GET /reviews/:isbn"]),
				PUT: write<"PUT /reviews/:isbn">(handlers["PUT /reviews/:isbn"]),
				DELETE: read<"DELETE /reviews/:isbn">(handlers["DELETE /reviews/:isbn"]),
			},
		},
		fetch: () => reply({ status: 404, body: { error: "Not found" } }),
		error: (cause) => {
			console.error(cause);
			return reply({ status: 500, body: { error: "Internal error" } });
		},
	});
};
