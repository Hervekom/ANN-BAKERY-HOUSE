-- =============================================================================
-- ANN BAKERY HOUSE — Supabase Migration 006: Immediate reviews + blocking
-- -----------------------------------------------------------------------------
-- STATUS: PROPOSAL — NOT APPLIED. Prepared for owner review only.
-- Run this in the Supabase SQL editor BEFORE deploying the matching frontend.
--
-- New review workflow (owner decision):
--   * A signed-in customer's review is published on the website IMMEDIATELY
--     (no a-priori moderation).
--   * Admins keep two reactive tools: delete any review, and block a customer
--     who abuses/spams (blocked customers can no longer publish or edit).
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 1. Block flag on customer profiles.
-- -----------------------------------------------------------------------------
alter table public.profiles
  add column if not exists is_blocked boolean not null default false;

comment on column public.profiles.is_blocked is
  'When true, the customer may no longer publish or edit reviews (set by admins to stop spam).';

-- -----------------------------------------------------------------------------
-- 2. Let admins update any profile (toggle is_blocked, fix display names).
-- -----------------------------------------------------------------------------
-- RLS policies are permissive (OR-ed); admins previously had only select/delete
-- on profiles, so they could not flip the block flag. This adds the missing
-- update path, still gated by the JWT-derived admin predicate.
drop policy if exists profiles_update_admin on public.profiles;
create policy profiles_update_admin
  on public.profiles for update
  using (public.is_admin())
  with check (public.is_admin());

-- -----------------------------------------------------------------------------
-- 3. Helper: is the caller's own profile blocked?
-- -----------------------------------------------------------------------------
-- SECURITY DEFINER so the check does not depend on the caller's RLS visibility
-- of the profiles table. Mirrors the existing public.is_admin() helper style.
create or replace function public.current_user_is_blocked()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select p.is_blocked from public.profiles p where p.id = auth.uid()), false);
$$;

grant execute on function public.current_user_is_blocked() to authenticated;

-- -----------------------------------------------------------------------------
-- 4. Reviews publish immediately.
-- -----------------------------------------------------------------------------
-- A signed-in customer inserts their own review directly as 'approved' so it is
-- visible at once. They still cannot forge moderation metadata, and a blocked
-- customer cannot publish.
drop policy if exists reviews_insert_own_pending on public.reviews;
create policy reviews_insert_own_published
  on public.reviews for insert
  with check (
    auth.uid() = user_id
    and status = 'approved'
    and moderated_by is null
    and moderated_at is null
    and not public.current_user_is_blocked()
  );

-- Editing keeps the review published; blocked customers cannot edit.
drop policy if exists reviews_update_own_pending on public.reviews;
create policy reviews_update_own_published
  on public.reviews for update
  using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id
    and status = 'approved'
    and moderated_by is null
    and moderated_at is null
    and not public.current_user_is_blocked()
  );

commit;
