/* ─────────────────────────────────────────────────────────────────────────
   SavvPro — BaseEcho config
   ─────────────────────────────────────────────────────────────────────────
   Imported at the top of app.js, so these globals are set before the
   terminal boots.

   The defaults are COMMITTED. BaseEcho's API token is a publishable
   token — security comes from the backend's domain-allowlist on the token,
   not from keeping the token secret. This is the same security model used
   by Stripe publishable keys (`pk_live_*`) and Google Maps API keys.

   To override per environment, set these at build time (e.g. in .env.local):
     PUBLIC_SAVVPRO_API_URL / PUBLIC_SAVVPRO_CHATBOT_ID / PUBLIC_SAVVPRO_API_TOKEN

   IMPORTANT: Make sure savv.pro (and any dev origins like localhost:4321)
   are whitelisted on this API token in the BaseEcho dashboard. That is
   where the actual security lives.

   When all three are empty, the agent falls back to a polite placeholder
   reply so the site still functions.
   ───────────────────────────────────────────────────────────────────────── */

const env = import.meta.env;

window.SAVVPRO_API_URL    = env.PUBLIC_SAVVPRO_API_URL    ?? "https://baseecho.savv.pro";
window.SAVVPRO_CHATBOT_ID = env.PUBLIC_SAVVPRO_CHATBOT_ID ?? "savv-pro-website-chatbot-86031c97";
window.SAVVPRO_API_TOKEN  = env.PUBLIC_SAVVPRO_API_TOKEN  ?? "base_echo_431c5aba443084a46b75ed5b2337cb4188b9cb43c220bd713f9a1332cc44dad1";
