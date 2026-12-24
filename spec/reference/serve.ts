import type { Db } from "../db.ts";
import { handlers } from "../handlers.ts";
import type { Routes } from "../types.ts";

const json = (status: number, body: unknown): Response =>
	new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const notFound = () => json(404, { error: "Not found" });

export const serve = (db: Db): void => {
	const paths: Record<string, Record<string, (req: Bun.BunRequest) => Promise<Response>>> = {};
	for (const route of Object.keys(handlers) as (keyof Routes)[]) {
		const [method = "", path = ""] = route.split(" ");
		const handler = handlers[route] as (db: Db, params: object, body: string) => Promise<{ status: number; body: object }>;
		(paths[path] ??= {})[method] = async (req) => {
			const reply = await handler(db, req.params, method === "PUT" ? await req.text() : "");
			return json(reply.status, reply.body);
		};
	}
	Bun.serve({
		port: Number(process.env.PORT ?? "8080"),
		routes: paths,
		fetch: notFound,
		error: (e) => {
			console.error(String(e));
			return json(500, { error: "Internal error" });
		},
	});
};
