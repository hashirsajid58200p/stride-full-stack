-- Migration 005: Consolidated Schema Sync & Security Hardening
-- Idempotent: Safe to run in Supabase SQL Editor on live database.

-- 1. Atomic stock decrement function (from 001) + strict role execution lock
CREATE OR REPLACE FUNCTION public.decrement_stock(
  p_product_id TEXT,
  p_size NUMERIC,
  p_qty INTEGER
)
RETURNS BOOLEAN AS $$
DECLARE
  rows_affected INTEGER;
BEGIN
  UPDATE public.product_sizes
  SET stock_quantity = stock_quantity - p_qty
  WHERE product_id = p_product_id
    AND size = p_size
    AND stock_quantity >= p_qty;

  GET DIAGNOSTICS rows_affected = ROW_COUNT;
  RETURN rows_affected > 0;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

REVOKE ALL ON FUNCTION public.decrement_stock(TEXT, NUMERIC, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.decrement_stock(TEXT, NUMERIC, INTEGER) TO service_role;

-- 2. Sync missing columns on public.orders (from 002 & 003)
ALTER TABLE public.orders
ADD COLUMN IF NOT EXISTS stripe_session_id TEXT UNIQUE;

CREATE INDEX IF NOT EXISTS idx_orders_stripe_session_id
ON public.orders(stripe_session_id);

ALTER TABLE public.orders
ADD COLUMN IF NOT EXISTS user_id TEXT;

CREATE INDEX IF NOT EXISTS idx_orders_user_id
ON public.orders(user_id);

-- 3. Prevent anonymous dumping of private coupon codes in public.offers
DROP POLICY IF EXISTS "Public read offers" ON public.offers;
DROP POLICY IF EXISTS "Public read active flash sales" ON public.offers;

CREATE POLICY "Public read active flash sales"
  ON public.offers FOR SELECT
  TO anon, authenticated
  USING (type = 'flash_sale' AND status = 'Active');

-- 4. Lock down legacy public.profiles table if present
DO $$
BEGIN
  IF to_regclass('public.profiles') IS NOT NULL THEN
    EXECUTE 'ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY';
  END IF;
END $$;
