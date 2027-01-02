import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { render } from "./build.js";
import { collect } from "./data.js";

const chromePath = [process.env.CHROME, "/usr/bin/google-chrome", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"].find((p) => p && existsSync(p));
const root = resolve(import.meta.dirname, "../..");

async function browser(directory) {
	const chrome = Bun.spawn([chromePath, "--headless=new", "--no-sandbox", "--remote-debugging-port=0", `--user-data-dir=${join(directory, "profile")}`, "--no-first-run", "about:blank"], { stdout: "ignore", stderr: "pipe" });
	let log = "";
	for await (const chunk of chrome.stderr) {
		log += new TextDecoder().decode(chunk);
		if (/DevTools listening on ws:\/\/\S+\n/.test(log)) break;
	}
	const port = log.match(/DevTools listening on ws:\/\/[\d.]+:(\d+)/)[1];
	let target;
	while (!target) {
		target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === "page");
		if (!target) await Bun.sleep(100);
	}
	const socket = new WebSocket(target.webSocketDebuggerUrl);
	await new Promise((done) => socket.addEventListener("open", done));
	const waiting = new Map();
	const exceptions = [];
	let id = 0;
	socket.addEventListener("message", ({ data }) => {
		const message = JSON.parse(data);
		if (message.id) waiting.get(message.id)(message.result);
		if (message.method === "Runtime.exceptionThrown") exceptions.push(message.params.exceptionDetails.exception?.description);
	});
	const send = (method, params = {}) => new Promise((done) => {
		waiting.set(++id, done);
		socket.send(JSON.stringify({ id, method, params }));
	});
	await send("Runtime.enable");
	await send("Page.enable");
	const evaluate = async (expression) => (await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true })).result.value;
	return {
		exceptions,
		evaluate,
		send,
		async until(expression) {
			while (!(await evaluate(expression))) await Bun.sleep(50);
		},
		async open(url, width = 1180, ready = "#controls > *") {
			await send("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: false });
			await send("Page.navigate", { url: "about:blank" });
			await send("Page.navigate", { url });
			while (!(await evaluate(`document.querySelector("${ready}") !== null`))) await Bun.sleep(50);
		},
		async press(key) {
			const code = { Enter: 13, ArrowRight: 39, End: 35, Home: 36, Tab: 9, Escape: 27 }[key];
			for (const type of ["keyDown", "keyUp"]) await send("Input.dispatchKeyEvent", { type, key, windowsVirtualKeyCode: code, ...(key === "Enter" && type === "keyDown" ? { text: "\r" } : {}) });
		},
		close() {
			socket.close();
			chrome.kill();
		},
	};
}

describe.skipIf(!chromePath)("page in a browser", () => {
	let directory;
	let page;
	const View = { cardOrder: ["web-apis", "html-parsing", "diagram-rendering", "captcha-ocr", "compilers-build", "coding-agents", "browser-testing"] };
	const url = (spec) => `file://${join(directory, "index.html")}${spec ? `#view=${encodeURIComponent(JSON.stringify(spec))}` : ""}`;

	beforeAll(async () => {
		directory = mkdtempSync(join(tmpdir(), "results-page-"));
		writeFileSync(join(directory, "index.html"), render(collect(root, { record: false }), {}));
		page = await browser(directory);
	}, 30000);

	afterAll(() => {
		page?.close();
		rmSync(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
	});

	test("opens on a card per category, and one click from a card reaches a chart", async () => {
		await page.open(url(), 1180, "#cards article");
		expect(await page.evaluate("[...document.querySelectorAll('#cards article')].map((a) => a.dataset.category)")).toEqual(View.cardOrder);
		expect(await page.evaluate("document.querySelector('#controls').hidden")).toBe(true);
		await page.evaluate("document.querySelector('[data-category=html-parsing] a.button').click()");
		await page.until("document.querySelectorAll('#panels svg .hit').length > 0");
		expect(await page.evaluate("document.querySelector('#title').textContent")).toBe("Which library parses HTML fastest?");
		await page.evaluate("document.querySelector('#back a').click()");
		await page.until("!document.querySelector('#landing').hidden");
	});

	test("the runtime stability note sits with the TypeScript results and nowhere else", async () => {
		const notes = "[...document.querySelectorAll('.runtimes')].map((n) => n.closest('article')?.dataset.category ?? n.parentElement.id)";
		await page.open(url(), 1180, "#cards article");
		expect(await page.evaluate(notes)).toEqual(["web-apis"]);
		await page.open(url({}));
		expect(await page.evaluate(notes)).toEqual(["runtime-note"]);
		await page.open(url({ project: "fibrin" }));
		expect(await page.evaluate(notes)).toEqual([]);
	});

	test("landing filters narrow the cards and stay in the address", async () => {
		await page.open(`${url()}#language=c`, 1180, "#cards article");
		const shown = "[...document.querySelectorAll('#cards article')].map((a) => a.dataset.category)";
		expect(await page.evaluate(shown)).toEqual(["html-parsing", "diagram-rendering"]);
		await page.evaluate(`(() => { const s = document.querySelector('[data-filter=category]'); s.value = "html-parsing"; s.dispatchEvent(new Event("change")); })()`);
		expect(await page.evaluate(shown)).toEqual(["html-parsing"]);
		expect(await page.evaluate("location.hash")).toBe("#language=c&category=html-parsing");
	});

	test("the landing fits a 390 px screen", async () => {
		await page.open(url(), 390, "#cards article");
		expect(await page.evaluate("document.documentElement.scrollWidth")).toBeLessThanOrEqual(390);
	});

	test("opens on the latest results with trend switched off", async () => {
		await page.open(url({}));
		expect(await page.evaluate("document.querySelector('option[value=trend]').disabled")).toBe(true);
		expect(await page.evaluate("document.querySelectorAll('#panels .multiples').length")).toBe(0);
		expect(await page.evaluate("document.querySelectorAll('#panels svg .hit').length")).toBeGreaterThan(20);
	});

	test("each session is a labelled block, newest first, with older ones one click away", async () => {
		await page.open(url({ filters: { to: "2027-01-02" } }));
		const headings = await page.evaluate("[...document.querySelectorAll('#panels h2')].map((h) => h.textContent)");
		expect(headings[0]).toStartWith("2027-01-02 18:36 · server (Hetzner), hetzner-ccx-hel1, harness 3 · some versions only · postgres · book");
		expect(headings.map((h) => h.slice(0, 16))).toEqual(headings.map((h) => h.slice(0, 16)).sort().reverse());
		const open = "[...document.querySelectorAll('#panels details.session')].map((d) => d.open)";
		expect((await page.evaluate(open)).slice(0, 3)).toEqual([true, true, false]);
		await page.evaluate("document.querySelectorAll('#panels details.session > summary')[2].click()");
		await page.evaluate("document.querySelector('[data-path=highlight][value=blood]').click()");
		expect((await page.evaluate(open)).slice(0, 3)).toEqual([true, true, true]);
	});

	test("a seccomp off row says so wherever it is named", async () => {
		const mark = "seccomp off, not like for like";
		await page.open(url({}));
		const blocks = await page.evaluate(`[...document.querySelectorAll('#panels section')].filter((s) => s.textContent.includes('blood-iouring')).map((s) => {
			const row = [...s.querySelectorAll('tbody tr')].find((r) => r.cells[0].textContent.startsWith('blood-iouring'));
			const hit = [...s.querySelectorAll('svg .hit')].find((g) => g.getAttribute('aria-label').startsWith('blood-iouring'));
			hit.dispatchEvent(new MouseEvent('click', { bubbles: true }));
			return [s.querySelector('svg').textContent, row.cells[0].textContent, hit.getAttribute('aria-label'), document.querySelector('#tooltip').textContent, s.querySelector('.looser').textContent];
		})`);
		expect(blocks.length).toBeGreaterThan(0);
		for (const shown of blocks.flat()) expect(shown).toContain(mark);
		expect(await page.evaluate("[...document.querySelectorAll('#controls label.check')].filter((l) => l.textContent.startsWith('blood-iouring')).map((l) => l.textContent)")).toEqual(Array(2).fill(`blood-iouring (${mark})`));
		await page.open(url({ chart: "scatter", yMetric: "warm_rss_bytes" }), 390);
		expect(await page.evaluate("document.querySelector('#panels .looser').textContent")).toContain(mark);
		expect(await page.evaluate("document.documentElement.scrollWidth")).toBeLessThanOrEqual(390);
	});

	test("the latest view warns that absolute figures differ between sessions and says when controls are hidden", async () => {
		await page.open(url({ filters: { to: "2027-01-02" } }));
		expect(await page.evaluate("document.querySelector('#panels > .across').textContent")).toBe("Absolute figures differ between sessions (the frozen controls cost 15% to 86% more CPU on 2 January 2027 than on 26 December 2026, cause unknown), so compare versions within a session, or gaps across sessions.");
		expect(await page.evaluate("document.querySelector('#panels section .controls-ran').textContent")).toContain("The frozen controls also ran in this session");
		await page.open(url({ filters: { to: "2027-01-02", kinds: ["benchmark", "control"] } }));
		expect(await page.evaluate("document.querySelector('#panels section .controls-ran')")).toBe(null);
		await page.open(url({ filters: { runs: ["2026-12-26-1024-postgres-x86_64"] } }));
		expect(await page.evaluate("document.querySelector('#panels > .across')")).toBe(null);
	});

	test("a null annotation shows an error and keeps the controls", async () => {
		await page.open(url({ annotations: [null] }));
		expect(await page.evaluate("document.querySelector('#messages .error').textContent")).toContain("Each entry of annotations");
		expect(await page.evaluate("document.querySelectorAll('#controls details').length")).toBeGreaterThan(5);
	});

	test("fits a 390 px screen, with every menu inside it and text at full size", async () => {
		for (const spec of [{}, { chart: "ratio", baseline: "rust-axum" }, { chart: "trend", filters: { environments: ["laptop"] } }]) {
			await page.open(url(spec), 390);
			expect(await page.evaluate("document.documentElement.scrollWidth")).toBeLessThanOrEqual(390);
			expect(await page.evaluate("Math.min(...[...document.querySelectorAll('#panels svg')].map((s) => s.getBoundingClientRect().width / s.viewBox.baseVal.width))")).toBeGreaterThan(0.95);
		}
		const outside = await page.evaluate(`(async () => {
			const names = [...document.querySelectorAll("#controls details")].map((d) => d.dataset.group);
			const out = [];
			for (const name of names) {
				const details = document.querySelector('#controls details[data-group="' + name + '"]');
				details.open = true;
				await new Promise((done) => setTimeout(done, 50));
				const { left, right } = details.querySelector(".menu").getBoundingClientRect();
				if (left < 0 || right > 390) out.push([name, left, right]);
				details.open = false;
			}
			return out;
		})()`);
		expect(outside).toEqual([]);
	}, 20000);

	test("a scatter fits both widths, names points and says what was not measured", async () => {
		const spec = { chart: "scatter", yMetric: "warm_rss_bytes", filters: { to: "2026-12-26" } };
		for (const width of [1180, 390]) {
			await page.open(url(spec), width);
			expect(await page.evaluate("document.documentElement.scrollWidth")).toBeLessThanOrEqual(width);
			expect(await page.evaluate("document.querySelectorAll('#panels svg .hit').length")).toBeGreaterThan(20);
			expect(await page.evaluate("document.querySelectorAll('#panels svg text.meta').length")).toBeGreaterThan(10);
		}
		expect(await page.evaluate("document.querySelector('[data-path=yMetric]').value")).toBe("warm_rss_bytes");
		await page.open(url({ metric: "peak_rss_bytes", filters: { environments: ["laptop"] } }));
		expect(await page.evaluate("document.querySelector('#messages .error').textContent")).toContain("Not measured");
	});

	test("each chart is one tab stop, arrows move inside it and Enter reaches the commit link", async () => {
		await page.open(url({ filters: { routes: ["book", "list"], runs: ["2026-12-26-1024-postgres-x86_64"] } }));
		expect(await page.evaluate("[...document.querySelectorAll('#panels svg')].map((s) => s.querySelectorAll('.hit[tabindex=\"0\"]').length)")).toEqual([1, 1]);
		const focused = "[...document.querySelector('#panels svg').querySelectorAll('.hit')].indexOf(document.activeElement)";
		await page.evaluate("document.querySelector('#panels svg .hit[tabindex=\"0\"]').focus()");
		await page.press("ArrowRight");
		expect(await page.evaluate(focused)).toBe(1);
		await page.press("Home");
		expect(await page.evaluate(focused)).toBe(0);
		await page.press("Enter");
		expect(await page.evaluate("document.activeElement.closest('#tooltip') !== null && document.activeElement.tagName")).toBe("A");
		await page.press("Escape");
		expect(await page.evaluate(focused)).toBe(0);
	});

	test("ties are grey and each row carries its date and version", async () => {
		await page.open(url({ chart: "ratio", filters: { kinds: ["experiment"], environments: ["laptop"], to: "2026-12-24" } }));
		expect(await page.evaluate("document.querySelector('#panels h2').textContent")).toContain("its own base");
		expect(await page.evaluate("[...document.querySelectorAll('#panels .hit')].filter((g) => g.innerHTML.includes('var(--tie)')).length")).toBeGreaterThan(0);
		expect(await page.evaluate("document.querySelector('#panels svg text.meta').textContent")).toMatch(/^12-\d\d · \w+ /);
	});

	test("picking a project swaps the metrics and versions, and picking bench-please swaps them back", async () => {
		await page.open(url({ filters: { databases: ["sqlite"] } }));
		const pick = (project) => page.evaluate(`(() => { const s = document.querySelector('[data-path=project]'); s.value = "${project}"; s.dispatchEvent(new Event("change")); })()`);
		const metric = "document.querySelector('[data-path=metric]').value";
		const rows = "document.querySelectorAll('#panels svg .hit').length";
		await pick("fibrin");
		expect(await page.evaluate(metric)).toBe("mb_per_s");
		expect(await page.evaluate("document.querySelector('#panels h2').textContent")).toContain("parsers · corpus");
		expect(await page.evaluate("document.querySelector('#panels a, #panels td a').href")).toContain("keonik/aloha-html/commit/");
		expect(await page.evaluate("document.querySelector('[data-path=project]').selectedOptions[0].textContent")).toBe("aloha-html");
		expect(await page.evaluate("[document.querySelector('#panels svg').textContent, document.querySelector('#controls').textContent].join().includes('fibrin')")).toBe(false);
		await pick("bench-please");
		expect(await page.evaluate(metric)).toBe("app_cpu_us");
		expect(await page.evaluate(rows)).toBeGreaterThan(5);
	});

	test("a binary size table shows image size beside it and leaves unrecorded figures empty", async () => {
		await page.open(url({ metric: "binary_bytes", filters: { runs: ["2026-12-26-1024-postgres-x86_64"] } }));
		const head = await page.evaluate("[...document.querySelectorAll('#panels th')].map((h) => h.textContent)");
		expect(head.slice(4, 7)).toEqual(["Image size (MB)", "Install size (MB)", "Clean image build time (s)"]);
		const axum = await page.evaluate("[...[...document.querySelectorAll('#panels tbody tr')].find((r) => r.cells[0].textContent === 'rust-axum').cells].slice(1, 7).map((c) => c.textContent)");
		expect([axum[0], axum[3], axum[4], axum[5]]).toEqual(["1.55", "172.6", "", ""]);
	});

	test("nothing threw", () => {
		expect(page.exceptions).toEqual([]);
	});
});
