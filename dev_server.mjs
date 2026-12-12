// LOCAL TEST SERVER: real page + real function code, MOCK Supabase Auth + MOCK Brevo. Not real email delivery.
import http from "node:http"; import fs from "node:fs";
import { createHandler } from "../netlify/functions/submit-loan.mjs";
import { memStore, jwt } from "./helpers.mjs";
const PORT = 54321, ORIGIN = `http://127.0.0.1:${PORT}`, KEY = "test-anon";
const THROTTLE = +(process.env.THROTTLE_MS || 8000);
let html = fs.readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
if (process.env.TEST_TIMERS) html = html.replace("OTP_TTL=600,COOLDOWN=60,MAX_TRIES=5", "OTP_TTL=6,COOLDOWN=3,MAX_TRIES=5");
const st = { inbox: {}, last: {}, sessions: {}, otpCalls: 0, verifyCalls: 0, brevo: [], brevoStatus: 201, logout: 0 };
const store = memStore();
const fetchFn = async (url, opt = {}) => {
  if (url.includes("api.brevo.com")) { st.brevo.push({ body: JSON.parse(opt.body) }); if (st.brevoStatus === "timeout") { const e = new Error("x"); e.name = "AbortError"; throw e; } return new Response("{}", { status: st.brevoStatus }); }
  return fetch(url, opt);
};
const handler = createHandler({ env: { SUPABASE_URL: ORIGIN, SUPABASE_ANON_KEY: KEY, BREVO_API_KEY: "k", BREVO_SENDER_EMAIL: "no-reply@suryaloanservices.in", BREVO_SENDER_NAME: "Surya", LEAD_RECIPIENT_EMAIL: "loans@suryaloanservices.in" }, fetchFn, getClaimStore: () => store });
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization,apikey,content-type,accept", "Access-Control-Allow-Methods": "POST,GET,OPTIONS" };
const send = (res, c, o, h = {}) => { res.writeHead(c, { "Content-Type": "application/json", ...CORS, ...h }); res.end(o === undefined ? "" : JSON.stringify(o)); };
http.createServer((req, res) => {
  const u = new URL(req.url, ORIGIN);
  if (req.method === "OPTIONS") return send(res, 204);
  if (u.pathname === "/") { res.writeHead(200, { "Content-Type": "text/html" }); return res.end(html); }
  if (u.pathname === "/config.js") { res.writeHead(200, { "Content-Type": "text/javascript" }); return res.end(`window.SURYA_CONFIG={SUPABASE_URL:'${ORIGIN}',SUPABASE_ANON_KEY:'${KEY}'}`); }
  if (u.pathname === "/_inbox") return send(res, 200, { code: (st.inbox[u.searchParams.get("email")] || {}).code || null });
  if (u.pathname === "/_state") return send(res, 200, { ...st, claims: [...store.m.entries()] });
  if (u.pathname === "/_brevo") { st.brevoStatus = u.searchParams.get("s") === "timeout" ? "timeout" : +u.searchParams.get("s"); return send(res, 200, {}); }
  let body = ""; req.on("data", (d) => (body += d)); req.on("end", async () => {
    if (u.pathname === "/.netlify/functions/submit-loan") {
      const r = await handler(new Request(ORIGIN + u.pathname, { method: req.method, headers: req.headers, body: req.method === "POST" ? body : undefined }));
      return send(res, r.status, JSON.parse(await r.text()));
    }
    let j = {}; try { j = body ? JSON.parse(body) : {}; } catch {}
    if (req.headers.apikey !== KEY) return send(res, 401, { message: "Invalid API key" });
    if (u.pathname === "/auth/v1/otp") {
      st.otpCalls++; const e = (j.email || "").toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e)) return send(res, 400, { error_code: "email_address_invalid", msg: "Email address is invalid" });
      const now = Date.now();
      if (now - (st.last[e] || 0) < THROTTLE) return send(res, 429, { error_code: "over_email_send_rate_limit", msg: `For security purposes, you can only request this after ${Math.ceil((THROTTLE - (now - st.last[e])) / 1000)} seconds.` });
      st.last[e] = now; st.inbox[e] = { code: String(Math.floor(Math.random() * 1e6)).padStart(6, "0"), at: now }; return send(res, 200, {});
    }
    if (u.pathname === "/auth/v1/verify") {
      st.verifyCalls++; const e = (j.email || "").toLowerCase(), m = st.inbox[e];
      if (j.type !== "email" || !m || m.code !== j.token) return send(res, 403, { error_code: "otp_expired", msg: "Token has expired or is invalid" });
      delete st.inbox[e]; const ts = Math.floor(Date.now() / 1000);
      const t = jwt({ email: e, session_id: "s_" + Math.random().toString(36).slice(2), iat: ts, amr: [{ method: "otp", timestamp: ts }] });
      st.sessions[t] = e; return send(res, 200, { access_token: t, token_type: "bearer", expires_in: 3600, user: { email: e } });
    }
    if (u.pathname === "/auth/v1/user") { const t = (req.headers.authorization || "").slice(7); return st.sessions[t] ? send(res, 200, { email: st.sessions[t] }) : send(res, 401, { msg: "invalid JWT" }); }
    if (u.pathname === "/auth/v1/logout") { st.logout++; return send(res, 204); }
    send(res, 404, {});
  });
}).listen(PORT, "127.0.0.1", () => console.log("up"));
