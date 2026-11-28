import { createClient } from "@supabase/supabase-js";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

const supabase = createClient(supabaseUrl, supabaseKey);

window.supabase = supabase;
window.stripePublishableKey = import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY;
window.dispatchEvent(new Event("supabaseInitialized"));

export { supabase };
