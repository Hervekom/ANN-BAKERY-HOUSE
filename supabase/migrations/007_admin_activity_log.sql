-- =============================================================================
-- ANN BAKERY HOUSE — Supabase Migration 007: Administrator activity log (audit)
-- -----------------------------------------------------------------------------
-- STATUS: PROPOSAL — NOT APPLIED. Prepared for owner review only.
-- Run this in the Supabase SQL editor BEFORE deploying the matching frontend.
--
-- Goal (owner request): a tamper-proof record of what every administrator does,
-- so when something is deleted, ownership cannot be shifted onto someone else.
--
-- Design decisions:
--   * The log is written ONLY by database triggers, never by the browser. A
--     trigger captures the real actor from the signed JWT (`auth.jwt()`), so an
--     admin cannot forge, skip or rewrite an entry from the client.
--   * Only administrator actions are recorded (`public.is_admin()`), so
--     customer activity (orders, their own reviews) does not pollute the log.
--   * The table is append-only for clients: RLS exposes SELECT to admins and
--     provides NO insert/update/delete policy. The trigger runs as the table
--     owner (SECURITY DEFINER), so it writes past RLS while clients cannot.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 1. The append-only log table.
-- -----------------------------------------------------------------------------
create table if not exists public.admin_activity_log (
  id           uuid primary key default gen_random_uuid(),
  actor_id     uuid,
  actor_email  text,
  action       text not null check (action in ('insert', 'update', 'delete')),
  entity_type  text not null,
  entity_id    text,
  entity_label text,
  details      jsonb,
  created_at   timestamptz not null default now()
);

comment on table public.admin_activity_log is
  'Append-only audit trail of administrator actions. Written exclusively by database triggers; no client role may insert, update or delete rows.';
comment on column public.admin_activity_log.actor_id is
  'auth.uid() of the administrator who performed the action (from the signed JWT).';
comment on column public.admin_activity_log.actor_email is
  'Email claim from the administrator''s JWT, kept as a readable snapshot.';
comment on column public.admin_activity_log.details is
  'For inserts/deletes: the row snapshot (after/before). For updates: only the changed columns, each with its before and after value.';

create index if not exists admin_activity_log_created_at_idx
  on public.admin_activity_log (created_at desc);
create index if not exists admin_activity_log_actor_idx
  on public.admin_activity_log (actor_id);
create index if not exists admin_activity_log_entity_idx
  on public.admin_activity_log (entity_type);

-- -----------------------------------------------------------------------------
-- 2. Generic trigger function — records one entry per administrator change.
-- -----------------------------------------------------------------------------
-- The entity type is passed per trigger (e.g. 'product'); the human label is
-- best-effort derived from the row (name / order number / setting key / …).
create or replace function public.log_admin_activity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  j         jsonb;
  v_type    text := coalesce(nullif(tg_argv[0], ''), tg_table_name);
  v_id      text;
  v_label   text;
  v_details jsonb;
  v_changed jsonb;
begin
  -- Only administrators are audited (JWT claim, server-controlled).
  if not public.is_admin() then
    return null;
  end if;

  j := coalesce(to_jsonb(new), to_jsonb(old));

  -- The media bucket lives in the storage schema; ignore any other bucket.
  if tg_table_schema = 'storage' and (j ->> 'bucket_id') is distinct from 'ann-bakery-assets' then
    return null;
  end if;

  v_id := j ->> 'id';
  v_label := coalesce(
    j ->> 'name',
    j ->> 'order_number',
    j ->> 'product_name',
    j ->> 'key',
    j ->> 'full_name',
    j ->> 'author_name',
    j ->> 'group_label',
    j ->> 'email',
    v_id
  );

  if tg_op = 'INSERT' then
    v_details := jsonb_build_object('after', to_jsonb(new));
  elsif tg_op = 'DELETE' then
    v_details := jsonb_build_object('before', to_jsonb(old));
  else
    select coalesce(
             jsonb_object_agg(n.key, jsonb_build_object('before', o.value, 'after', n.value)),
             '{}'::jsonb
           )
      into v_changed
      from jsonb_each(to_jsonb(new)) as n(key, value)
      join jsonb_each(to_jsonb(old)) as o(key, value) on o.key = n.key
     where o.value is distinct from n.value;

    -- Skip no-op updates (e.g. a column rewrite that changed nothing).
    if v_changed = '{}'::jsonb then
      return null;
    end if;

    v_details := jsonb_build_object('changed', v_changed);
  end if;

  insert into public.admin_activity_log
    (actor_id, actor_email, action, entity_type, entity_id, entity_label, details)
  values
    (auth.uid(), auth.jwt() ->> 'email', lower(tg_op), v_type, v_id, v_label, v_details);

  return null;
end;
$$;

-- -----------------------------------------------------------------------------
-- 3. Attach the audit trigger to every administrator-mutable table.
-- -----------------------------------------------------------------------------
drop trigger if exists trg_audit_categories on public.categories;
create trigger trg_audit_categories
  after insert or update or delete on public.categories
  for each row execute function public.log_admin_activity('category');

drop trigger if exists trg_audit_products on public.products;
create trigger trg_audit_products
  after insert or update or delete on public.products
  for each row execute function public.log_admin_activity('product');

drop trigger if exists trg_audit_product_options on public.product_options;
create trigger trg_audit_product_options
  after insert or update or delete on public.product_options
  for each row execute function public.log_admin_activity('product_option');

drop trigger if exists trg_audit_site_settings on public.site_settings;
create trigger trg_audit_site_settings
  after insert or update or delete on public.site_settings
  for each row execute function public.log_admin_activity('site_setting');

drop trigger if exists trg_audit_reviews on public.reviews;
create trigger trg_audit_reviews
  after insert or update or delete on public.reviews
  for each row execute function public.log_admin_activity('review');

drop trigger if exists trg_audit_profiles on public.profiles;
create trigger trg_audit_profiles
  after insert or update or delete on public.profiles
  for each row execute function public.log_admin_activity('customer');

drop trigger if exists trg_audit_orders on public.orders;
create trigger trg_audit_orders
  after insert or update or delete on public.orders
  for each row execute function public.log_admin_activity('order');

drop trigger if exists trg_audit_order_items on public.order_items;
create trigger trg_audit_order_items
  after insert or update or delete on public.order_items
  for each row execute function public.log_admin_activity('order_item');

-- Media uploads/deletions (Supabase Storage). Wrapped so a role that cannot
-- alter storage.objects does not abort the whole migration.
do $$
begin
  create trigger trg_audit_storage_objects
    after insert or update or delete on storage.objects
    for each row execute function public.log_admin_activity('media');
exception
  when insufficient_privilege then
    raise notice 'Skipped storage.objects audit trigger (insufficient privilege).';
  when duplicate_object then
    null;
end $$;

-- -----------------------------------------------------------------------------
-- 4. RLS — read for admins only; no client write path at all.
-- -----------------------------------------------------------------------------
alter table public.admin_activity_log enable row level security;

drop policy if exists admin_activity_log_select_admin on public.admin_activity_log;
create policy admin_activity_log_select_admin
  on public.admin_activity_log for select
  using (public.is_admin());

-- Defence in depth: even the SQL-level grants deny writes; the SECURITY
-- DEFINER trigger still inserts as the table owner.
revoke all on public.admin_activity_log from anon, authenticated;
grant select on public.admin_activity_log to authenticated;

commit;
