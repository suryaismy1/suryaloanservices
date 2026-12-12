import test from "node:test";
import assert from "node:assert/strict";
import { setup } from "./helpers.mjs";
import { PDFDocument } from "pdf-lib";
import zlib from "node:zlib";
function pdfText(buf){const s=buf.toString("latin1");let out="";const re=/stream\r?\n([\s\S]*?)\r?\nendstream/g;let m;while((m=re.exec(s))){try{out+=zlib.inflateSync(Buffer.from(m[1],"latin1")).toString("latin1")}catch{out+=m[1]}}return out}
const j = async (r) => ({ s: r.status, b: await r.json() });

test("happy path: PDF + email to loans@, Aadhaar only in PDF, claim marked submitted, session signed out", async () => {
  const t = setup(); const tok = t.token();
  const r = await j(await t.call(tok, t.form()));
  assert.equal(r.s, 200); assert.equal(r.b.success, true);
  assert.equal(t.sent.length, 1);
  const m = t.sent[0].body;
  assert.equal(m.to[0].email, "loans@suryaloanservices.in");
  assert.equal(m.sender.email, "no-reply@suryaloanservices.in");
  assert.equal(m.replyTo.email, "cust@example.com");
  assert.match(m.subject, /New Loan Request - Asha Rao - Home Loan/);
  assert.ok(!JSON.stringify({ t: m.textContent, h: m.htmlContent, s: m.subject }).includes("7391"), "Aadhaar must not be in email body/subject");
  assert.equal(t.sent[0].headers["api-key"], "brevo-key");
  const pdfBytes = Buffer.from(m.attachment[0].content, "base64");
  assert.equal(pdfBytes.subarray(0, 5).toString(), "%PDF-");
  const doc = await PDFDocument.load(pdfBytes); assert.equal(doc.getPageCount(), 1);
  const txt=pdfText(pdfBytes); assert.ok(/7391|37333931/.test(txt), "Aadhaar last 4 present in PDF content"); assert.ok(/Surya|5375727961|53757279/.test(txt)||txt.length>100,"PDF has text content");
  assert.equal([...t.store.m.values()][0].state, "submitted");
  await new Promise((r) => setTimeout(r, 20)); assert.equal(t.state.logout, 1);
});
test("replay of the same verified session is refused (one submission per session)", async () => {
  const t = setup(); const tok = t.token();
  assert.equal((await t.call(tok, t.form())).status, 200);
  const r = await j(await t.call(tok, t.form()));
  assert.equal(r.s, 409); assert.equal(r.b.code, "already_used"); assert.equal(t.sent.length, 1);
});
test("simultaneous requests with the same session: exactly one succeeds", async () => {
  const t = setup(); const tok = t.token();
  const rs = await Promise.all(Array.from({ length: 8 }, () => t.call(tok, t.form())));
  const codes = rs.map((r) => r.status).sort();
  assert.equal(codes.filter((c) => c === 200).length, 1); assert.equal(codes.filter((c) => c === 409).length, 7);
  assert.equal(t.sent.length, 1);
});
test("no token / forged token / not-OTP token are rejected", async () => {
  const t = setup();
  assert.equal((await t.call(null, t.form())).status, 401);
  assert.equal((await t.call(t.token({ invalid: true }), t.form())).status, 401);
  const noAmr = await j(await t.call(t.token({ amr: [{ method: "password", timestamp: 1790000000 }] }), t.form()));
  assert.equal(noAmr.s, 401); assert.equal(noAmr.b.code, "not_fresh");
  assert.equal((await t.call(t.token({ noSession: true }), t.form())).status, 401);
  assert.equal(t.sent.length, 0);
});
test("freshness uses the amr OTP timestamp, not iat: old OTP login with fresh iat is rejected", async () => {
  const t = setup(); const now = Math.floor(Date.UTC(2026, 11, 12, 6, 0, 0) / 1000);
  const old = await j(await t.call(t.token({ ts: now - 901 }), t.form())); assert.equal(old.s, 401); assert.equal(old.b.code, "not_fresh");
  assert.equal((await t.call(t.token({ ts: now - 899 }), t.form())).status, 200);
  assert.equal((await t.call(t.token({ ts: now + 600 }), t.form())).status, 401); // future timestamp
});
test("email must match the verified email", async () => {
  const t = setup(); const r = await j(await t.call(t.token(), t.form({ email: "other@example.com" })));
  assert.equal(r.s, 401); assert.equal(r.b.code, "email_mismatch"); assert.equal(t.sent.length, 0);
});
test("email is matched case-insensitively and the verified address is used", async () => {
  const t = setup(); assert.equal((await t.call(t.token(), t.form({ email: "Cust@Example.com" }))).status, 200);
  assert.equal(t.sent[0].body.replyTo.email, "cust@example.com");
});
test("validation: Aadhaar must be exactly 4 digits; failed validation does not consume the session", async () => {
  const t = setup(); const tok = t.token();
  for (const bad of ["123", "12345", "12ab", "", "٣٤٥٦", "1 234"]) assert.equal((await t.call(tok, t.form({ aadhaar_last4: bad }))).status, 400, "bad:" + bad);
  assert.equal(t.store.m.size, 0);
  assert.equal((await t.call(tok, t.form({ aadhaar_last4: "0123" }))).status, 200);
});
test("honeypot: pretends success, sends nothing, consumes nothing", async () => {
  const t = setup(); const r = await t.call(t.token(), t.form({ botcheck: "on" }));
  assert.equal(r.status, 200); assert.equal(t.sent.length, 0); assert.equal(t.store.m.size, 0);
});
test("Brevo definitive rejection (4xx): claim released, retry allowed", async () => {
  const t = setup({ brevo: 400 }); const tok = t.token();
  const r = await j(await t.call(tok, t.form())); assert.equal(r.s, 502); assert.equal(r.b.code, "rejected");
  assert.equal(t.store.m.size, 0);
  t.state.brevo = 201; assert.equal((await t.call(tok, t.form())).status, 200);
});
test("Brevo timeout: claim KEPT, retry blocked (no duplicate lead)", async () => {
  const t = setup({ brevo: "timeout" }); const tok = t.token();
  const r = await j(await t.call(tok, t.form())); assert.equal(r.s, 202); assert.equal(r.b.code, "unconfirmed");
  assert.equal([...t.store.m.values()][0].state, "unconfirmed");
  t.state.brevo = 201; assert.equal((await t.call(tok, t.form())).status, 409); assert.equal(t.sent.length, 1);
});
test("Brevo 5xx: claim KEPT, retry blocked", async () => {
  const t = setup({ brevo: 503 }); const tok = t.token();
  assert.equal((await t.call(tok, t.form())).status, 202); t.state.brevo = 201;
  assert.equal((await t.call(tok, t.form())).status, 409);
});
test("PDF with non-Latin text and rupee sign does not crash (non-Latin shown as ?)", async () => {
  const t = setup(); const r = await t.call(t.token(), t.form({ first_name: "సూర్య", amount: "₹5,00,000" }));
  assert.equal(r.status, 200);
  assert.ok(t.sent[0].body.htmlContent.includes("సూర్య"), "original Unicode name is kept in the email body");
});
test("HTML in fields is escaped in the email", async () => {
  const t = setup(); await t.call(t.token(), t.form({ first_name: "<img src=x onerror=1>" }));
  assert.ok(!t.sent[0].body.htmlContent.includes("<img")); 
});
test("only POST allowed; oversize and bad JSON rejected; missing config fails closed", async () => {
  const t = setup();
  assert.equal((await t.call(t.token(), null, "GET")).status, 405);
  assert.equal((await t.call(t.token(), { x: "a".repeat(25000) })).status, 413);
  const bad = await (await import("../netlify/functions/submit-loan.mjs")).createHandler({ env: {}, fetchFn: null, getClaimStore: null })(new Request("http://x", { method: "POST", body: "{}" }));
  assert.equal(bad.status, 500);
});
