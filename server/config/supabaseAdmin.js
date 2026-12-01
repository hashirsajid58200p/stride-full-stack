// server/config/supabaseAdmin.js
const { createClient } = require("@supabase/supabase-js");

const supabaseUrl = process.env.SUPABASE_URL;
const isProduction = process.env.NODE_ENV === "production" || process.env.VERCEL_ENV === "production";
const supabaseKey = isProduction
  ? process.env.SUPABASE_SERVICE_ROLE_KEY
  : process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseKey) {
  const msg = isProduction
    ? "[SupabaseAdmin] CRITICAL: SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is missing in production."
    : "[SupabaseAdmin] SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is missing in environment variables.";
  console.error(msg);
  if (isProduction) throw new Error(msg);
}

const supabaseAdmin = createClient(supabaseUrl || "", supabaseKey || "", {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
  },
});

module.exports = supabaseAdmin;
