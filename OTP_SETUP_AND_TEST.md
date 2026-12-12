# Setup, deployment and real-delivery test

Nothing has been deployed and no Supabase/Brevo/Netlify setting has been changed by the build. Everything below is for YOU to do.

## 1. Brevo (verify before anything else)
- Domain suryaloanservices.in authenticated (DKIM + DMARC) and sender no-reply@suryaloanservices.in verified.
- Brevo "send test" from no-reply@ to loans@ arrives in the inbox (not spam; headers show SPF/DKIM pass).
- Account active, within the daily limit. Security > Authorised IPs must not block Netlify (its IPs change).
- Create an API key (separate from the SMTP key) -> Netlify env var BREVO_API_KEY.
- Settings > Transactional logs/previews: set previews to "Never store" (Brevo keeps logs/previews indefinitely by default; the PDF contains Aadhaar last 4).

## 2. Supabase (settings only; no SQL, no schema change)
- Authentication > Email provider on. Phone/SMS OFF (no SMS is used anywhere).
- Authentication > SMTP: custom SMTP = Brevo (smtp-relay.brevo.com, 587, SMTP login + SMTP key typed only in Supabase).
- Email OTP length 6; Email OTP expiration 600 seconds (must be >= OTP_TTL=600 in public/index.html).
- Email templates "Magic Link" AND "Confirm signup": include {{ .Token }} (e.g. "Your Surya Loan Services code is {{ .Token }}").
- Note: each verified email creates a user record in Supabase Auth.
- Confirm on a real token that the amr entry method is "otp" (the function rejects anything else).

## 3. Config
- public/config.js: your Supabase URL + public anon/publishable key ONLY (template: config.example.js).
- Netlify environment variables (names in .env.example): SUPABASE_URL, SUPABASE_ANON_KEY, BREVO_API_KEY, BREVO_SENDER_EMAIL, BREVO_SENDER_NAME, LEAD_RECIPIENT_EMAIL.

## 4. Deploy (Git or CLI; plain ZIP drag-and-drop is not supported for functions with dependencies)
- Git: push this folder to a repo; Netlify reads netlify.toml (publish=public, functions=netlify/functions, runs npm install).
- or CLI: npm install, then netlify deploy --prod.
- After the new flow works live, disable/delete the OLD Web3Forms access key (it was public in the old page).

## 5. Real tests you must run on the live site (NOT verified by the builder)
1. /portal/otp-test.html: send OTP to your own email; it must arrive.
2. Wrong code -> "NOT verified". Old/expired code -> "NOT verified".
3. Main form: verify email, enter Aadhaar last 4, submit. loans@ must receive the email WITH the PDF; the PDF must show the Aadhaar last 4; the email body must not.
4. Submit again without re-verifying: must be refused.
5. Language button and six loan cards on the live URL (see CHANGES.md).

## Known limits
- PDF uses a standard font: Telugu/other Indic text shows as "?" in the PDF (the email body keeps the original text).
- If Brevo times out, the customer is told not to resubmit (to avoid duplicate leads); check loans@ / Brevo logs.
- Netlify Blobs single-use behaviour is mock-tested only; confirm live (step 4).
