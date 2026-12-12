# What changed (base = your email-change/index.html; originals kept in _backup-original/)

## Status of the four requests
1. Language button - NOT CHANGED. Cause not confirmed. The page code works when Google Translate is reachable; the symptom (stays English) is reproduced locally when translate.google.com is blocked or the file is opened from disk. Test on your live link: choose Telugu, wait 10 s; "Translation could not load" = Google not reachable. A reliable fix needs your diagnosis or approval of built-in translations.
2. Email OTP - BUILT + mock-tested (25/25 browser, 15/15 server). Real delivery NOT verified (needs your Brevo/Supabase/Netlify setup).
3. Aadhaar Last 4 Digits - BUILT + tested. Goes only into the PDF emailed to loans@; not stored in any database.
4. Six loan cards - NO FAULT FOUND, NOT CHANGED. All six open correctly (click + touch) in local tests; identical to your version. Live behaviour untested.

## Files
- public/index.html - MODIFIED (Loan Request Form only + new script; base file otherwise identical; all 45 images identical)
- public/config.js, public/config.example.js, public/portal/otp-test.html - NEW
- netlify/functions/submit-loan.mjs, netlify.toml, package.json, package-lock.json, .env.example, .gitignore - NEW
- tests/ - NEW (not deployed)
- OTP_SETUP_AND_TEST.md, CHANGES.md - NEW
- _backup-original/ - your original index.html + email-change version, untouched

## Edits inside index.html (exact)
1. New CSS classes appended (existing rules untouched)
2. Email field: required + Send OTP / OTP box / Verify OTP / message line
3. New "Aadhaar Last 4 Digits" field + purpose note under it
4. Removed hidden Web3Forms access_key input; form action now /.netlify/functions/submit-loan
5. send(): gate (verified + 4 digits) and post to the function with the session token
6. config.js + new script block at the end

## Design/feature checks vs email-change version
0 style/size differences in 876 elements outside the form (390 px and 1280 px); nav, services, EMI + CIBIL results, FAQ, footer text identical; six loan cards identical; no JS errors.
Mock tests only: Supabase and Brevo were simulated; real Netlify Blobs untested.
