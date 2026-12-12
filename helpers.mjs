import { createHandler } from "../netlify/functions/submit-loan.mjs";
export const ENV = { SUPABASE_URL: "http://sb.test", SUPABASE_ANON_KEY: "anon", BREVO_API_KEY: "brevo-key", BREVO_SENDER_EMAIL: "no-reply@suryaloanservices.in", BREVO_SENDER_NAME: "Surya Loan Services", LEAD_RECIPIENT_EMAIL: "loans@suryaloanservices.in" };
const b64u = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
export const jwt = (c) => `${b64u({ alg: "HS256", typ: "JWT" })}.${b64u(c)}.sig`;
export function memStore() { // same contract as Netlify Blobs onlyIfNew
  const m = new Map();
  return { m,
    async setJSON(k, v, o = {}) { await Promise.resolve(); if (o.onlyIfNew && m.has(k)) return { modified: false }; m.set(k, v); return { modified: true }; },
    async delete(k) { m.delete(k); } };
}
export function setup({ brevo = 201, nowMs = Date.UTC(2026, 11, 12, 6, 0, 0) } = {}) {
  const store = memStore(), sent = [], valid = new Map(), state = { brevo, logout: 0 };
  const fetchFn = async (url, opt = {}) => {
    if (url.endsWith("/auth/v1/user")) { const t = (opt.headers.Authorization || "").slice(7); return valid.has(t) ? new Response(JSON.stringify({ email: valid.get(t) }), { status: 200 }) : new Response("{}", { status: 401 }); }
    if (url.endsWith("/auth/v1/logout")) { state.logout++; return new Response(null, { status: 204 }); }
    if (url.includes("api.brevo.com")) {
      sent.push({ headers: opt.headers, body: JSON.parse(opt.body) });
      if (state.brevo === "timeout") { const e = new Error("aborted"); e.name = "AbortError"; throw e; }
      return new Response("{}", { status: state.brevo });
    }
    throw new Error("unexpected " + url);
  };
  const handler = createHandler({ env: ENV, fetchFn, getClaimStore: () => store, now: () => nowMs });
  const token = (o = {}) => {
    const email = o.email ?? "cust@example.com", sid = o.sid ?? "sess-" + Math.random().toString(36).slice(2);
    const ts = o.ts ?? Math.floor(nowMs / 1000) - 30;
    const claims = { email, session_id: sid, iat: Math.floor(nowMs / 1000) - 30, amr: o.amr ?? [{ method: "otp", timestamp: ts }] };
    if (o.noSession) delete claims.session_id;
    const t = jwt(claims); if (!o.invalid) valid.set(t, email); return t;
  };
  const form = (o = {}) => ({ first_name: "Asha", last_name: "Rao", mobile: "9876543210", email: "cust@example.com", work_type: "Salaried", monthly_income: "50000", loan_type: "Home Loan", town: "Tenali", district: "Guntur", amount: "500000", aadhaar_last4: "7391", ...o });
  const call = (tok, body, method = "POST") => handler(new Request("http://x/.netlify/functions/submit-loan", { method, headers: { "content-type": "application/json", ...(tok ? { authorization: "Bearer " + tok } : {}) }, body: method === "POST" ? JSON.stringify(body) : undefined }));
  return { store, sent, state, token, form, call, valid };
}
