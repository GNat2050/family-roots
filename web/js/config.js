// Supabase URL + key come from env.js (generated on deploy from GitHub repo variables).
// The publishable/anon key is meant to be public; security comes from RLS + RPCs.
export { SUPABASE_URL, SUPABASE_KEY } from './env.js';

// Base URL encoded in QR badges / invite cards (works on github.io/<repo>/ too)
export const APP_URL = location.origin + location.pathname.replace(/index\.html$/, '');
