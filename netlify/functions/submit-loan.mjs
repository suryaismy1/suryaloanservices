// Server-side enforcement for the Loan Request Form.
// 1) validates the Supabase session (genuine + OTP sign-in <= 15 min old + email matches)
// 2) allows ONE submission per verified session (Netlify Blobs onlyIfNew)
// 3) builds the application PDF in memory and emails it through the Brevo API
// Secrets come only from environment variables. Nothing from the form is ever logged.
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

const MAX_BODY = 20000;
const FRESH_SECONDS = 900; // 15 minutes
const BREVO_URL = "https://api.brevo.com/v3/smtp/email";
const BREVO_TIMEOUT_MS = 8000;
const STORE_NAME = "loan-session-claims";

const FIELD_LABELS = [
  ["first_name", "First name"],
  ["last_name", "Last name"],
  ["mobile", "Mobile number"],
  ["email", "Email ID (verified)"],
  ["aadhaar_last4", "Aadhaar Last 4 Digits"],
  ["work_type", "Applicant work details"],
  ["work_other", "Work details (other)"],
  ["monthly_income", "Monthly income"],
  ["loan_type", "Loan type"],
  ["town", "Town or city"],
  ["city_other", "City (other)"],
  ["district", "District"],
  ["district_other", "District (other)"],
  ["amount", "Loan amount needed"],
];

function json(status, obj) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

function b64urlToJson(part) {
  const pad = "=".repeat((4 - (part.length % 4)) % 4);
  const b64 = (part + pad).replace(/-/g, "+").replace(/_/g, "/");
  return JSON.parse(Buffer.from(b64, "base64").toString("utf8"));
}

export function jwtClaims(token) {
  const parts = String(token || "").split(".");
  if (parts.length !== 3) return null;
  try {
    return b64urlToJson(parts[1]);
  } catch {
    return null;
  }
}

// Time the user actually signed in with an email OTP (amr entry), NOT the token's iat.
export function otpAuthTime(claims) {
  if (!claims || !Array.isArray(claims.amr)) return null;
  const times = claims.amr
    .filter((a) => a && a.method === "otp" && Number.isFinite(Number(a.timestamp)))
    .map((a) => Number(a.timestamp));
  return times.length ? Math.max(...times) : null;
}

const clean = (v, max = 200) =>
  String(v ?? "")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .trim()
    .slice(0, max);

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

export function validate(body) {
  const f = {};
  for (const [k] of FIELD_LABELS) f[k] = clean(body[k]);
  const mobileDigits = f.mobile.replace(/\D/g, "");
  if (!f.first_name || !f.last_name) return { error: "Please enter your name." };
  if (mobileDigits.length < 10 || mobileDigits.length > 13) return { error: "Please enter a valid mobile number." };
  if (!/^[0-9]{4}$/.test(f.aadhaar_last4)) return { error: "Aadhaar Last 4 Digits must be exactly 4 digits." };
  if (!f.loan_type) return { error: "Please select a loan type." };
  return { fields: f };
}

// pdf-lib standard fonts only support WinAnsi: keep Latin text, replace the rest.
function toWinAnsi(font, text) {
  const set = new Set(font.getCharacterSet());
  return String(text)
    .replace(/₹/g, "Rs. ")
    .split("")
    .map((ch) => (set.has(ch.codePointAt(0)) ? ch : "?"))
    .join("");
}

export async function buildPdf(fields, whenText) {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const page = pdf.addPage([595, 842]);
  const t = (s) => toWinAnsi(font, s);
  let y = 790;
  page.drawText("Surya Loan Services", { x: 50, y, size: 20, font: bold, color: rgb(0.04, 0.23, 0.55) });
  y -= 24;
  page.drawText("Loan Request Application", { x: 50, y, size: 13, font, color: rgb(0.2, 0.2, 0.2) });
  y -= 18;
  page.drawText(t("Submitted: " + whenText), { x: 50, y, size: 10, font, color: rgb(0.4, 0.4, 0.4) });
  y -= 14;
  page.drawText("Email verified by one-time code before submission.", { x: 50, y, size: 10, font, color: rgb(0.4, 0.4, 0.4) });
  y -= 28;
  for (const [k, label] of FIELD_LABELS) {
    const v = fields[k];
    if (!v) continue;
    page.drawText(t(label), { x: 50, y, size: 10, font: bold });
    page.drawText(t(v).slice(0, 80), { x: 230, y, size: 10, font });
    y -= 22;
  }
  y -= 14;
  page.drawText("CONFIDENTIAL - contains the last 4 digits of the applicant's Aadhaar only. Do not forward.", {
    x: 50, y, size: 8, font, color: rgb(0.6, 0.1, 0.1),
  });
  return Buffer.from(await pdf.save());
}

function emailBodies(fields, whenText) {
  const rows = FIELD_LABELS.filter(([k]) => k !== "aadhaar_last4" && fields[k]);
  const text =
    "New Loan Request (email verified by OTP)\n\n" +
    rows.map(([k, l]) => `${l}: ${fields[k]}`).join("\n") +
    `\n\nSubmitted: ${whenText}\nThe full application is attached as a PDF.`;
  const html =
    "<h3>New Loan Request (email verified by OTP)</h3><table cellpadding='4'>" +
    rows.map(([k, l]) => `<tr><td><b>${esc(l)}</b></td><td>${esc(fields[k])}</td></tr>`).join("") +
    `</table><p>Submitted: ${esc(whenText)}<br>The full application is attached as a PDF.</p>`;
  return { text, html };
}

export function createHandler(deps) {
  const { env, fetchFn, getClaimStore, now = () => Date.now() } = deps;

  return async function handler(req) {
    if (req.method !== "POST") return json(405, { success: false, message: "Method not allowed." });

    const need = ["SUPABASE_URL", "SUPABASE_ANON_KEY", "BREVO_API_KEY", "BREVO_SENDER_EMAIL", "LEAD_RECIPIENT_EMAIL"];
    if (need.some((k) => !env[k])) return json(500, { success: false, code: "not_configured", message: "Service is not configured." });

    let raw;
    try {
      raw = await req.text();
      if (raw.length > MAX_BODY) return json(413, { success: false, message: "Request too large." });
    } catch {
      return json(400, { success: false, message: "Bad request." });
    }
    let body;
    try {
      body = JSON.parse(raw);
    } catch {
      return json(400, { success: false, message: "Bad request." });
    }
    if (!body || typeof body !== "object") return json(400, { success: false, message: "Bad request." });

    // Spam traps: pretend success, send nothing (same as the original page behaviour).
    if (body.botcheck === true || body.botcheck === "on" || body["bot-field"]) return json(200, { success: true });

    // --- 1. genuine, fresh, OTP-authenticated Supabase session
    const auth = req.headers.get("authorization") || "";
    const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
    if (!token) return json(401, { success: false, code: "not_verified", message: "Please verify your email with the OTP before submitting." });

    let user;
    try {
      const r = await fetchFn(`${env.SUPABASE_URL}/auth/v1/user`, {
        headers: { apikey: env.SUPABASE_ANON_KEY, Authorization: `Bearer ${token}` },
      });
      if (!r.ok) return json(401, { success: false, code: "not_verified", message: "Your email verification is not valid. Please verify again." });
      user = await r.json();
    } catch {
      return json(503, { success: false, code: "auth_unavailable", message: "Verification service unavailable. Please try again." });
    }

    const claims = jwtClaims(token);
    const sessionId = claims && claims.session_id;
    const authTime = otpAuthTime(claims);
    const nowSec = Math.floor(now() / 1000);
    if (!sessionId || authTime === null || authTime > nowSec + 60 || nowSec - authTime > FRESH_SECONDS) {
      return json(401, { success: false, code: "not_fresh", message: "Your email verification has expired. Please verify again." });
    }

    // --- 2. validate form and bind it to the verified email
    const v = validate(body);
    if (v.error) return json(400, { success: false, code: "invalid", message: v.error });
    const fields = v.fields;
    const verifiedEmail = String(user.email || "").trim().toLowerCase();
    if (!verifiedEmail || verifiedEmail !== fields.email.toLowerCase() || verifiedEmail !== String(claims.email || verifiedEmail).toLowerCase()) {
      return json(401, { success: false, code: "email_mismatch", message: "The email does not match the verified email. Please verify again." });
    }
    fields.email = verifiedEmail; // always use the verified address

    // --- 3. one submission per verified session (atomic claim)
    const store = getClaimStore();
    let claimed;
    try {
      const res = await store.setJSON(sessionId, { state: "processing", at: now() }, { onlyIfNew: true });
      claimed = res && res.modified;
    } catch {
      return json(503, { success: false, code: "claim_unavailable", message: "Please try again in a moment." });
    }
    if (!claimed) {
      return json(409, { success: false, code: "already_used", message: "This verification was already used. Please verify your email again to submit another request." });
    }

    // --- 4. build PDF + email via Brevo
    const whenText = new Date(now()).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", hour12: true }) + " IST";
    let pdfB64;
    try {
      pdfB64 = (await buildPdf(fields, whenText)).toString("base64");
    } catch {
      await store.delete(sessionId).catch(() => {}); // nothing was sent: safe to allow a retry
      return json(500, { success: false, code: "pdf_failed", message: "Could not prepare your application. Please try again." });
    }
    const { text, html } = emailBodies(fields, whenText);
    const subject = clean(`New Loan Request - ${fields.first_name} ${fields.last_name} - ${fields.loan_type}`, 150);
    const payload = {
      sender: { name: env.BREVO_SENDER_NAME || "Surya Loan Services", email: env.BREVO_SENDER_EMAIL },
      to: [{ email: env.LEAD_RECIPIENT_EMAIL }],
      replyTo: { email: verifiedEmail, name: clean(`${fields.first_name} ${fields.last_name}`, 100) },
      subject,
      textContent: text,
      htmlContent: html,
      attachment: [{ name: "loan-request.pdf", content: pdfB64 }],
    };

    let status = 0;
    try {
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), BREVO_TIMEOUT_MS);
      const r = await fetchFn(BREVO_URL, {
        method: "POST",
        headers: { "api-key": env.BREVO_API_KEY, "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify(payload),
        signal: ctl.signal,
      });
      clearTimeout(timer);
      status = r.status;
    } catch {
      status = 0; // timeout / network error: outcome unknown
    }

    if (status === 201) {
      await store.setJSON(sessionId, { state: "submitted", at: now() }).catch(() => {});
      // best effort: end the Supabase session
      fetchFn(`${env.SUPABASE_URL}/auth/v1/logout`, { method: "POST", headers: { apikey: env.SUPABASE_ANON_KEY, Authorization: `Bearer ${token}` } }).catch(() => {});
      return json(200, { success: true });
    }
    if (status >= 400 && status < 500) {
      // Brevo clearly refused it: nothing was sent, a retry is safe.
      await store.delete(sessionId).catch(() => {});
      return json(502, { success: false, code: "rejected", message: "We could not send your request right now. Please try again." });
    }
    // Ambiguous (timeout, network error, 5xx): keep the claim to avoid a duplicate lead.
    await store.setJSON(sessionId, { state: "unconfirmed", at: now() }).catch(() => {});
    return json(202, {
      success: false,
      code: "unconfirmed",
      message: "We could not confirm that your request was received. Please do not submit again - contact us at loans@suryaloanservices.in or by phone.",
    });
  };
}

// ---- Netlify entry point (real dependencies)
export default async (req) => {
  const { getStore } = await import("@netlify/blobs");
  const handler = createHandler({
    env: process.env,
    fetchFn: fetch,
    getClaimStore: () => getStore({ name: STORE_NAME, consistency: "strong" }),
  });
  return handler(req);
};
