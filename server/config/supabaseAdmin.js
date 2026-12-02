// server/config/supabaseAdmin.js
const { createClient } = require("@supabase/supabase-js");

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !supabaseKey) {
  const msg =
    "[SupabaseAdmin] CRITICAL: SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required. Refusing to fall back to anon key.";
  console.error(msg);
  throw new Error(msg);
}

const supabaseAdmin = createClient(supabaseUrl, supabaseKey, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
  },
});

module.exports = supabaseAdmin;
