// Public Supabase settings only. NEVER put service_role keys, SMTP passwords or Brevo keys here.
window.APP_CONFIG = {
  SUPABASE_URL: "https://riuglryjgfzhccdaohuj.supabase.co",
  SUPABASE_ANON_KEY: "sb_publishable_TZSbAAUS_AOgVedKbJbYxQ_Sr7WTkOA"
};
// The site code reads window.SURYA_CONFIG, so point it at the same settings.
window.SURYA_CONFIG = window.APP_CONFIG;
