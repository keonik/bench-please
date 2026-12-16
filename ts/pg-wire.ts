import { connect, type Socket } from "node:net";

export type Row = (string | null)[];
type Waiter = { done: (rows: Row[]) => void; fail: (e: Error) => void; rows: Row[] };

const PARSE = 80;
const BIND = 66;
const EXECUTE = 69;
const SYNC = 83;
const DATA_ROW = 68;
const ERROR = 69;
const READY = 90;
const AUTH = 82;

class Conn {
	#sock: Socket;
	#buf: Buffer = Buffer.alloc(0);
	#queue: Waiter[] = [];
	#error: string | null = null;
	#names = new Map<string, string>();

	constructor(host: string, port: number, user: string, db: string) {
		this.#sock = connect({ host, port });
		this.#sock.setNoDelay(true);
		const body = Buffer.from(`user\0${user}\0database\0${db}\0\0`);
		const head = Buffer.alloc(8);
		head.writeInt32BE(body.length + 8, 0);
		head.writeInt32BE(196608, 4);
		this.#queue.push({ done: () => {}, fail: (e: Error) => console.error(e.message), rows: [] });
		this.#sock.write(Buffer.concat([head, body]));
		this.#sock.on("data", (chunk: Buffer) => this.#read(chunk));
		this.#sock.on("error", (e: Error) => this.#drop(e));
		this.#sock.on("close", () => this.#drop(new Error("connection closed")));
	}

	get waiting(): number {
		return this.#queue.length;
	}

	#drop(e: Error): void {
		const queue = this.#queue;
		this.#queue = [];
		for (const w of queue) w.fail(e);
	}

	#read(chunk: Buffer): void {
		const buf = this.#buf.length === 0 ? chunk : Buffer.concat([this.#buf, chunk]);
		let at = 0;
		while (buf.length - at >= 5) {
			const len = buf.readInt32BE(at + 1);
			if (buf.length - at < len + 1) break;
			const type = buf[at];
			if (type === DATA_ROW) this.#queue[0]?.rows.push(readRow(buf, at + 5));
			else if (type === ERROR) this.#error = buf.toString("utf8", at + 5, at + len + 1).replaceAll("\0", " ");
			else if (type === AUTH && buf.readInt32BE(at + 5) !== 0) this.#error = "pg-wire supports only trust authentication";
			else if (type === READY) this.#settle();
			at += len + 1;
		}
		this.#buf = buf.subarray(at);
		if (this.#error !== null && this.#names.size === 0) this.#settle();
	}

	#settle(): void {
		const w = this.#queue.shift();
		const error = this.#error;
		this.#error = null;
		if (w === undefined) return;
		if (error === null) w.done(w.rows);
		else w.fail(new Error(error));
	}

	query(sql: string, params: string[]): Promise<Row[]> {
		return new Promise((done, fail) => {
			this.#queue.push({ done, fail, rows: [] });
			let name = this.#names.get(sql);
			let parse = 0;
			if (name === undefined) {
				name = `s${this.#names.size}`;
				this.#names.set(sql, name);
				parse = 1 + 4 + name.length + 1 + sql.length + 1 + 2;
			}
			let bind = 1 + 4 + 1 + name.length + 1 + 2 + 2 + 2;
			for (const p of params) bind += 4 + Buffer.byteLength(p);
			const out = Buffer.allocUnsafe(parse + bind + 10 + 5);
			let at = 0;
			if (parse > 0) {
				out[at] = PARSE;
				out.writeInt32BE(parse - 1, at + 1);
				at += 5;
				at += out.write(`${name}\0${sql}\0`, at);
				out.writeInt16BE(0, at);
				at += 2;
			}
			out[at] = BIND;
			out.writeInt32BE(bind - 1, at + 1);
			at += 5;
			at += out.write(`\0${name}\0`, at);
			out.writeInt16BE(0, at);
			out.writeInt16BE(params.length, at + 2);
			at += 4;
			for (const p of params) {
				const size = out.write(p, at + 4);
				out.writeInt32BE(size, at);
				at += 4 + size;
			}
			out.writeInt16BE(0, at);
			at += 2;
			out[at] = EXECUTE;
			out.writeInt32BE(9, at + 1);
			out[at + 5] = 0;
			out.writeInt32BE(0, at + 6);
			at += 10;
			out[at] = SYNC;
			out.writeInt32BE(4, at + 1);
			this.#sock.write(out);
		});
	}
}

const readRow = (buf: Buffer, start: number): Row => {
	const row: Row = [];
	const n = buf.readInt16BE(start);
	let p = start + 2;
	for (let i = 0; i < n; i++) {
		const size = buf.readInt32BE(p);
		p += 4;
		if (size < 0) row.push(null);
		else {
			row.push(buf.toString("utf8", p, p + size));
			p += size;
		}
	}
	return row;
};

export class Pool {
	#conns: Conn[] = [];
	constructor(url: string, size: number) {
		const u = new URL(url);
		for (let i = 0; i < size; i++) this.#conns.push(new Conn(u.hostname, Number(u.port || "5432"), u.username, u.pathname.slice(1)));
	}
	query(sql: string, params: string[]): Promise<Row[]> {
		let best = this.#conns[0];
		for (const c of this.#conns) if (best === undefined || c.waiting < best.waiting) best = c;
		if (best === undefined) return Promise.reject(new Error("empty pool"));
		return best.query(sql, params);
	}
}
