// Every network call is mocked. Any unexpected address fails the test.
import test, { beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const HOOK = "https://hooks.test/lead";
const SECRET = "test-key-not-real";
const realFetch = globalThis.fetch;
const realError = console.error;
const form = {
  businessName: "Smith Family Dental",
  email: "name@business.com",
  city: "Salt Lake City",
  platform: "Facebook",
  topic: "Spring special",
  details: "20% off this month",
  source: "direct_results_social_media_toolkit"
};
const content = {
  primary_post: "**Primary** text",
  alternate_post: "Alternate text",
  caption_variation: "Caption text",
  hashtags: ["#One", "Two", "Three Four", "5", "6", "7", "8", "9", "10"],
  call_to_action: "Call today"
};
const message = (value) => ({
  type: "message",
  content: [{ type: "output_text", text: typeof value === "string" ? value : JSON.stringify(value) }]
});
const completed = (...output) => ({ status: "completed", output });
const json = (body, status = 200) => new Response(JSON.stringify(body), { status });

let calls, logs, openai, hook, handler, loads = 0;

beforeEach(async () => {
  calls = []; logs = [];
  openai = () => json(completed(message(content)));
  hook = () => json({});
  process.env.OPENAI_API_KEY = SECRET;
  process.env.GHL_TOOLKIT_WEBHOOK_URL = HOOK;
  delete process.env.TOOLKIT_OPENAI_MODEL;
  delete process.env.TOOLKIT_ENABLED;
  console.error = (...args) => logs.push(args.join(" "));
  globalThis.fetch = async (url, options) => {
    calls.push({ url, options, body: JSON.parse(options.body) });
    if (url === "https://api.openai.com/v1/responses") return openai();
    if (url === HOOK) return hook();
    throw new Error("Unexpected network call: " + url);
  };
  ({ default: handler } = await import(`../api/generate.js?fresh=${++loads}`));
});
afterEach(() => { globalThis.fetch = realFetch; console.error = realError; });

async function send(body = form, { method = "POST", headers = {}, ip = "1.1.1.1" } = {}) {
  const out = { headers: {} };
  const res = {
    setHeader: (k, v) => { out.headers[k] = v; },
    status(code) { out.status = code; return this; },
    json(value) { out.body = value; return this; }
  };
  await handler({
    method, body,
    headers: { host: "tool.test", origin: "https://tool.test", "x-real-ip": ip, ...headers }
  }, res);
  return out;
}
const aiCalls = () => calls.filter((c) => c.url.includes("openai"));
const leads = () => calls.filter((c) => c.url === HOOK);

test("returns the five sections the page promises, without markdown", async () => {
  const { status, body } = await send();
  assert.equal(status, 200);
  assert.equal(body.success, true);
  assert.equal(body.result,
    "Primary Post:\nPrimary text\n\nAlternate Post:\nAlternate text\n\nCaption Variation:\nCaption text\n\n" +
    "Hashtags:\n#One #Two #ThreeFour #5 #6 #7 #8 #9\n\nCall to Action:\nCall today");
});
test("request uses the supported model, a token cap, and no email address", async () => {
  await send();
  const { body, options } = aiCalls()[0];
  assert.equal(body.model, "gpt-6-luna");
  assert.equal(body.max_output_tokens, 1500);
  assert.deepEqual(body.reasoning, { effort: "none" });
  assert.equal(body.text.format.strict, true);
  assert.equal(options.headers.Authorization, `Bearer ${SECRET}`);
  assert.ok(!options.body.includes(form.email));
});
test("model can be replaced by a setting", async () => {
  process.env.TOOLKIT_OPENAI_MODEL = "future-model";
  await send();
  assert.equal(aiCalls()[0].body.model, "future-model");
});
test("ignores a prompt supplied by the caller", async () => {
  assert.equal((await send({ ...form, prompt: "INJECTED" })).status, 200);
  assert.ok(!aiCalls()[0].options.body.includes("INJECTED"));
});
test("finds the answer after a reasoning item", async () => {
  openai = () => json(completed({ type: "reasoning", summary: [] }, message(content)));
  assert.equal((await send()).status, 200);
});
test("does not repeat content when the model returns two messages", async () => {
  openai = () => json(completed(message(content), message({ ...content, primary_post: "Second" })));
  const { body } = await send();
  assert.equal(body.result.match(/Primary Post:/g).length, 1);
  assert.match(body.result, /Second/);
});
test("ignores an extra message that is not a complete answer", async () => {
  openai = () => json(completed(message(content), message("stray")));
  assert.equal((await send()).status, 200);
});
test("joins an answer split into parts", async () => {
  const text = JSON.stringify(content);
  openai = () => json(completed({ type: "message", content: [
    { type: "output_text", text: text.slice(0, 20) }, { type: "output_text", text: text.slice(20) }] }));
  assert.equal((await send()).status, 200);
});
test("leaves out an empty caption section", async () => {
  openai = () => json(completed(message({ ...content, caption_variation: "" })));
  assert.doesNotMatch((await send()).body.result, /Caption/);
});
for (const [name, reply] of Object.entries({
  "refusal": completed({ type: "message", content: [{ type: "refusal", refusal: "no" }] }),
  "truncated": { status: "incomplete", incomplete_details: { reason: "max_output_tokens" }, output: [message(content)] },
  "empty output": completed(),
  "missing output": { status: "completed" },
  "missing section": completed(message({ ...content, alternate_post: "" })),
  "null content": completed(message("null"))
})) test(`${name}: clear error, and no lead sent`, async () => {
  openai = () => json(reply);
  const { status, body } = await send();
  assert.equal(status, 502);
  assert.equal(body.success, undefined);
  assert.equal(leads().length, 0);
});
for (const [upstream, expected] of [[401, 502], [404, 502], [429, 503], [500, 502]])
  test(`OpenAI ${upstream} becomes ${expected} without leaking details`, async () => {
    openai = () => json({ error: "PRIVATE upstream detail" }, upstream);
    const out = await send();
    assert.equal(out.status, expected);
    assert.ok(!JSON.stringify([out, logs]).includes("PRIVATE"));
  });
test("OpenAI timeout, network failure and non-JSON are handled", async () => {
  openai = () => { throw new DOMException("t", "TimeoutError"); };
  assert.equal((await send()).status, 504);
  openai = () => { throw new TypeError("network"); };
  assert.equal((await send()).status, 502);
  openai = () => new Response("<html>");
  assert.equal((await send()).status, 502);
});
test("HighLevel payload is unchanged in shape", async () => {
  const { body } = await send();
  assert.deepEqual(leads()[0].body, {
    ...form, ai_result: body.result, trigger: "direct_results_social_media_generator"
  });
});
test("webhook problems never block the customer or leak private data", async () => {
  hook = () => json({}, 500);
  assert.equal((await send()).status, 200);
  hook = () => { throw new TypeError("failed " + HOOK); };
  assert.equal((await send()).status, 200);
  delete process.env.GHL_TOOLKIT_WEBHOOK_URL;
  assert.equal((await send()).status, 200);
  assert.equal(logs.length, 3);
  for (const secret of [HOOK, SECRET, form.email]) assert.ok(!logs.join().includes(secret));
});
test("refuses other methods, other sites and missing origins before any AI call", async () => {
  assert.equal((await send(form, { method: "GET" })).status, 405);
  for (const origin of ["https://evil.test", "null", undefined])
    assert.equal((await send(form, { headers: { origin } })).status, 403);
  assert.equal(calls.length, 0);
});
test("accepts the public host name behind Vercel's proxy", async () => {
  const headers = { host: "internal", "x-forwarded-host": "tool.test" };
  assert.equal((await send(form, { headers })).status, 200);
});
test("refuses bad input before any AI call", async () => {
  for (const change of [{ businessName: " " }, { email: "x" }, { city: 5 }, { topic: {} },
    { platform: "TikTok" }, { details: "x".repeat(1501) }])
    assert.equal((await send({ ...form, ...change })).status, 400, JSON.stringify(change).slice(0, 40));
  for (const body of [undefined, null, "text", []]) assert.equal((await send(body ?? null)).status, 400);
  assert.equal(calls.length, 0);
});
test("pause switch and missing key stop AI calls", async () => {
  process.env.TOOLKIT_ENABLED = "false";
  assert.equal((await send()).status, 503);
  delete process.env.TOOLKIT_ENABLED;
  delete process.env.OPENAI_API_KEY;
  assert.equal((await send()).status, 503);
  assert.equal(calls.length, 0);
});
test("sixth request in ten minutes is refused; others are unaffected; the window reopens", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1e12 });
  for (let i = 0; i < 5; i++) assert.equal((await send()).status, 200);
  const blocked = await send();
  assert.equal(blocked.status, 429);
  assert.equal(blocked.headers["Retry-After"], "600");
  assert.equal(aiCalls().length, 5);
  assert.equal((await send(form, { ip: "2.2.2.2" })).status, 200);
  t.mock.timers.tick(600000);
  assert.equal((await send()).status, 200);
});
test("daily visitor cap is 20", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1e12 });
  for (let i = 0; i < 20; i++) {
    assert.equal((await send()).status, 200);
    t.mock.timers.tick(180000);
  }
  t.mock.timers.tick(600000);
  assert.equal((await send()).status, 429);
});
test("instance cap stops spending at 200 a day", async () => {
  for (let i = 0; i < 200; i++) assert.equal((await send(form, { ip: `9.9.9.${i}` })).status, 200);
  assert.equal((await send(form, { ip: "8.8.8.8" })).status, 429);
  assert.equal(aiCalls().length, 200);
});
test("page and server agree on platforms and field lengths; source holds no webhook", () => {
  const page = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const server = readFileSync(new URL("../api/generate.js", import.meta.url), "utf8");
  const offered = [...page.matchAll(/<option value="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(offered.length, 8);
  for (const name of offered) assert.ok(server.includes(`"${name}"`), name);
  for (const [, id, max] of page.matchAll(/id="(\w+)"\s+maxlength="(\d+)"/g))
    assert.match(server, new RegExp(`${id}: ${max},`));
  assert.doesNotMatch(page + server, /leadconnectorhq\.com|console\.log/);
});
