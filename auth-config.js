/* Honest Screens login settings.
   Nothing in this file is secret: these are the public values that every visitor's browser needs.
   The Supabase secret key, the database password and the Cloudflare secret key must never go here.

   If url and key are emptied, sign-in switches off and the site goes back to the shared password. */
window.HS_AUTH = {
  logos: 'https://cdn.brandfetch.io/ticker/{T}/w/64/h/64/fallback/lettermark?c=1idmrmhJweZuSeQflas',   // company logos on the Screener and Compare pages (Brandfetch client ID, made to be public); {T} is where the ticker goes
  url: 'https://ozbizrdsqnflozzcnxwz.supabase.co',   // Supabase project URL (public)
  key: 'sb_publishable_ocWWUf4vhrdUUGXZbvntfA_SIvVasfk',   // Supabase publishable key (public)
  turnstile: '0x4AAAAAAG5y1rxxv3IfFBK4',   // Cloudflare Turnstile site key (public)
  sharedPassword: false  // the members' content now comes from the database, so the old shared password opens nothing
};
