-- 004_enable_rls.sql
-- Locks down public anon access so PII (orders) and database writes are restricted
-- to the Express backend using the Supabase service_role key.

-- 0. Drop ANY pre-existing permissive policies on these tables first
DO $$
DECLARE
  pol record;
BEGIN
  FOR pol IN
    SELECT schemaname, tablename, policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename IN (
        'products', 'product_colors', 'product_sizes',
        'delivery_options', 'offers', 'reviews',
        'orders', 'platform_notifications', 'chat_messages'
      )
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I.%I', pol.policyname, pol.schemaname, pol.tablename);
  END LOOP;
END $$;

-- 1. Enable Row Level Security on all tables
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_colors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_sizes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_options ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.offers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_messages ENABLE ROW LEVEL SECURITY;

-- 2. Public storefront read policies (SELECT only; all writes go through backend service_role)
CREATE POLICY "Public read products"
  ON public.products FOR SELECT
  TO anon, authenticated
  USING (true);

CREATE POLICY "Public read product_colors"
  ON public.product_colors FOR SELECT
  TO anon, authenticated
  USING (true);

CREATE POLICY "Public read product_sizes"
  ON public.product_sizes FOR SELECT
  TO anon, authenticated
  USING (true);

CREATE POLICY "Public read delivery_options"
  ON public.delivery_options FOR SELECT
  TO anon, authenticated
  USING (true);

CREATE POLICY "Public read active flash sales"
  ON public.offers FOR SELECT
  TO anon, authenticated
  USING (type = 'flash_sale' AND status = 'Active');

CREATE POLICY "Public read reviews"
  ON public.reviews FOR SELECT
  TO anon, authenticated
  USING (true);

CREATE POLICY "Public read platform_notifications"
  ON public.platform_notifications FOR SELECT
  TO anon, authenticated
  USING (true);

-- 3. Sensitive / internal tables: NO anon or client policies
-- - public.orders: customer PII & order totals accessed only via backend (/api/payments/*, /api/admin/orders)
-- - public.chat_messages: legacy table locked down completely
