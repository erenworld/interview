// Share images (Open Graph) in the site's style, rendered by headless Chrome
// so they use the site's own fonts. Laid out at 1200×630 and captured at 3.2×,
// so the files are 3840×2016 (4K wide). Interviews get the guest's name and
// role; every other page gets the four teal portraits.
//
//   node tools/duotone.mjs   # first, if a guest is new
//   node tools/og.mjs
//
// Writes public/assets/og/<slug>.jpg for every interview and
// public/assets/og-default.jpg for every other page. An interview uses its
// image through `ogImage: assets/og/<slug>.jpg` in its frontmatter.
// Needs Google Chrome installed in /Applications.
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, extname, join } from "node:path";

const root = new URL("..", import.meta.url).pathname;
const chromePath = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const fonts = join(root, "public/assets/fonts");
const duotone = (photo) => join(root, "src/assets/duotone", `${basename(photo, extname(photo))}.jpg`);

const guests = readdirSync(join(root, "src/content/interviews"))
  .filter((f) => f.endsWith(".mdx"))
  .map((f) => {
    const text = readFileSync(join(root, "src/content/interviews", f), "utf8");
    const field = (key) => text.match(new RegExp(`^${key}:\\s*(.+)$`, "m"))?.[1].trim().replace(/^["']|["']$/g, "");
    const quote = field("quote");
    return { slug: f.replace(/\.mdx$/, ""), name: field("name"), role: field("role"), photo: field("photo"), quote: quote && quote !== "null" ? quote : "" };
  });

const escape = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const page = (body) => `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face { font-family: "Instrument Sans"; font-weight: 400; src: url("file://${fonts}/instrument-sans-latin-400-normal.woff2"); }
@font-face { font-family: "Instrument Sans"; font-weight: 500; src: url("file://${fonts}/instrument-sans-latin-500-normal.woff2"); }
@font-face { font-family: "Instrument Sans"; font-weight: 700; src: url("file://${fonts}/instrument-sans-latin-700-normal.woff2"); }
* { box-sizing: border-box; margin: 0; }
html, body { width: 1200px; height: 630px; overflow: hidden; }
body { display: flex; background: #fbfbf6; color: #000503; font-family: "Instrument Sans", sans-serif; }
.text { flex: 1; display: flex; flex-direction: column; padding: 64px 64px 56px 72px; }
.mark { align-self: flex-start; padding: 12px 15px 13px; background: #000; color: #fff; font-size: 27px; font-weight: 700; line-height: 0.98; letter-spacing: -0.035em; }
.label { margin-top: auto; font-size: 18px; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; }
.title { margin-top: 18px; font-size: 92px; font-weight: 500; line-height: 0.96; letter-spacing: -0.045em; }
.title.long { font-size: 76px; }
.sub { margin-top: 22px; font-size: 30px; line-height: 1.25; color: rgba(0,5,3,0.62); letter-spacing: -0.01em; }
.foot { display: flex; align-items: center; gap: 12px; margin-top: auto; font-size: 22px; font-weight: 500; }
.dot { width: 14px; height: 14px; border-radius: 50%; background: #21fbac; }
.photo { width: 440px; height: 630px; object-fit: cover; }
.row { display: flex; align-items: flex-start; justify-content: space-between; }
.quote { margin-top: 34px; max-width: 980px; font-size: 40px; font-weight: 500; line-height: 1.16; letter-spacing: -0.03em;
  display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
.solo .title { font-size: 104px; }
.solo .sub { font-size: 32px; }
.grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; width: 470px; padding: 32px 32px 32px 0; }
.grid img { width: 100%; height: 279px; object-fit: cover; }
</style></head><body>${body}</body></html>`;

const interviewCard = (g) => page(`
  <div class="text solo">
    <div class="row"><div class="mark">Database<br>Story</div><p class="label" style="margin-top:0">Interview</p></div>
    <h1 class="title" style="margin-top:auto">${escape(g.name)}</h1>
    <p class="sub" style="margin-bottom:8px">${escape(g.role)}</p>
  </div>`);

const homeFaces = ["flora-barriele", "damien-clochard", "cornelia-biacsics", "yves-colin"].map((slug) => guests.find((g) => g.slug === slug));
const defaultCard = page(`
  <div class="text">
    <div class="mark">Database<br>Story</div>
    <p class="label">Long-form interviews</p>
    <h1 class="title long" style="margin-bottom:8px">The people behind the databases</h1>
  </div>
  <div class="grid">${homeFaces.map((g) => `<img src="file://${duotone(g.photo)}">`).join("")}</div>`);

// Headless Chrome, driven over the DevTools protocol
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const profile = mkdtempSync(join(tmpdir(), "og-chrome-"));
const chrome = spawn(chromePath, ["--headless=new", "--remote-debugging-port=9334", "--no-first-run", `--user-data-dir=${profile}`, "--allow-file-access-from-files", "about:blank"], { stdio: "ignore" });
let wsUrl;
for (let i = 0; i < 50 && !wsUrl; i++) {
  await sleep(200);
  try { wsUrl = (await (await fetch("http://127.0.0.1:9334/json")).json()).find((t) => t.type === "page")?.webSocketDebuggerUrl; } catch {}
}
const ws = new WebSocket(wsUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0;
const pending = new Map();
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
const send = (method, params = {}) => new Promise((resolve) => { const n = ++id; pending.set(n, resolve); ws.send(JSON.stringify({ id: n, method, params })); });

await send("Page.enable");
const SCALE = 3.2; // 1200×630 → 3840×2016
await send("Emulation.setDeviceMetricsOverride", { width: 1200, height: 630, deviceScaleFactor: SCALE, mobile: false });
const tmp = mkdtempSync(join(tmpdir(), "og-html-"));
const render = async (html, out) => {
  const file = join(tmp, "card.html");
  writeFileSync(file, html);
  await send("Page.navigate", { url: `file://${file}` });
  await sleep(700);
  await send("Runtime.evaluate", { expression: "document.fonts.ready", awaitPromise: true });
  const shot = await send("Page.captureScreenshot", { format: "jpeg", quality: 90, clip: { x: 0, y: 0, width: 1200, height: 630, scale: 1 } });
  writeFileSync(out, Buffer.from(shot.result.data, "base64"));
  console.log(out.replace(root, ""));
};

for (const g of guests) await render(interviewCard(g), join(root, "public/assets/og", `${g.slug}.jpg`));
await render(defaultCard, join(root, "public/assets/og-default.jpg"));
ws.close();
chrome.kill();
