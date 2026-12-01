-- =============================================================================
-- ANN BAKERY HOUSE — Supabase Migration 008: Explicit price range (min–max)
-- -----------------------------------------------------------------------------
-- Run this in the Supabase SQL editor.
--
-- Goal (owner request): keep the ability to give a dish a FIXED price, and also
-- allow an explicit PRICE RANGE (e.g. Brochette Beef from ₱50 to ₱500).
--
-- Design decisions:
--   * Two optional columns are added to `products`:
--       - price_min_php / price_max_php = the visible range (both set together).
--   * A product therefore uses one of two modes:
--       - fixed:  price_php set, price_min_php/price_max_php NULL.
--       - range:  price_php NULL, price_min_php + price_max_php set.
--   * A range is INDICATIVE ONLY: no price is ever invented. When a range-priced
--     dish is ordered, its unit price stays NULL, so the order total remains
--     "to be confirmed" exactly like today — the real price is agreed on
--     WhatsApp. `place_order` needs no change for this.
--   * No RLS change: the existing `products` policies already cover these
--     columns (they are written through the same admin INSERT/UPDATE paths).
-- =============================================================================

begin;

alter table public.products
  add column if not exists price_min_php numeric(10,2)
    check (price_min_php is null or price_min_php >= 0),
  add column if not exists price_max_php numeric(10,2)
    check (price_max_php is null or price_max_php >= 0);

comment on column public.products.price_min_php is
  'Lower bound of an indicative price range in PHP. NULL when the product uses a fixed price or no price.';
comment on column public.products.price_max_php is
  'Upper bound of an indicative price range in PHP. NULL when the product uses a fixed price or no price.';

-- When both bounds are provided the range must be coherent (max >= min).
alter table public.products
  drop constraint if exists products_price_range_check;
alter table public.products
  add constraint products_price_range_check
  check (
    price_min_php is null
    or price_max_php is null
    or price_max_php >= price_min_php
  );

commit;
