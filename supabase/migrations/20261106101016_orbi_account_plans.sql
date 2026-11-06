-- Apply once after the category guard migration, before deploying this version.
begin;

create schema orbi_private;
revoke all on schema orbi_private from public, anon, authenticated;
grant usage on schema orbi_private to authenticated;

create table orbi_private.plan_prices (
  plan text not null,
  period text not null,
  amount_cents integer not null check (amount_cents >= 0),
  primary key (plan, period)
);
insert into orbi_private.plan_prices values
  ('basic', 'free', 0), ('pro', 'monthly', 500), ('pro', 'annual', 4788),
  ('ultra', 'monthly', 1000), ('ultra', 'annual', 9588);

create table public.orbi_subscriptions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  plan text not null default 'basic',
  period text not null default 'free',
  amount_cents integer not null default 0 check (amount_cents >= 0),
  courtesy boolean not null default false check (not courtesy or (plan = 'pro' and amount_cents = 0)),
  version integer not null default 0 check (version >= 0),
  changed_at timestamptz not null default now(),
  foreign key (plan, period) references orbi_private.plan_prices
);

create table public.orbi_plan_changes (
  user_id uuid not null references public.orbi_subscriptions(user_id) on delete cascade,
  version integer not null,
  request_id uuid not null,
  previous_plan text not null,
  plan text not null,
  period text not null,
  amount_cents integer not null check (amount_cents >= 0),
  changed_at timestamptz not null,
  primary key (user_id, version),
  unique (user_id, request_id),
  foreign key (plan, period) references orbi_private.plan_prices
);

alter table public.orbi_subscriptions enable row level security;
alter table public.orbi_plan_changes enable row level security;
revoke all on public.orbi_subscriptions, public.orbi_plan_changes from public, anon, authenticated;
grant select on public.orbi_subscriptions, public.orbi_plan_changes to authenticated;
create policy orbi_subscription_read on public.orbi_subscriptions for select to authenticated
  using ((select auth.uid()) = user_id);
create policy orbi_plan_change_read on public.orbi_plan_changes for select to authenticated
  using ((select auth.uid()) = user_id);

-- Preserve workspaces already synced to Orbi. Auth may be shared with other apps,
-- so an Auth account without Orbi data starts on the implicit free plan.
lock table public.orbi_projects, public.orbi_categories, public.orbi_tasks
  in share row exclusive mode;
insert into public.orbi_subscriptions (user_id, plan, period, courtesy)
  select user_id, 'pro', 'monthly', true from (
    select user_id from public.orbi_tasks
    union select user_id from public.orbi_projects
    union select user_id from public.orbi_categories
  ) as existing_workspaces;

create function orbi_private.change_plan(
  requested_plan text, requested_period text, expected_version integer, operation_id uuid
) returns text language plpgsql security definer set search_path = '' as $$
declare
  account_id uuid := auth.uid();
  current_plan public.orbi_subscriptions;
  prior_request public.orbi_plan_changes;
  price integer;
  effective_at timestamptz;
begin
  if account_id is null then
    raise exception using errcode = '42501', message = 'Authentication required';
  end if;
  select amount_cents into price from orbi_private.plan_prices
    where plan = requested_plan and period = requested_period;
  if not found or expected_version is null or expected_version < 0 or operation_id is null then
    raise exception using errcode = '22023', message = 'Invalid plan change';
  end if;

  -- Use the same account lock as quota, import, recurrence and workspace writes.
  perform pg_advisory_xact_lock(hashtextextended(account_id::text, 0));
  select * into current_plan from public.orbi_subscriptions where user_id = account_id;
  if not found then
    if expected_version <> 0 then return 'conflict'; end if;
    if requested_plan = 'basic' then return 'unchanged'; end if;
    insert into public.orbi_subscriptions (user_id) values (account_id)
      returning * into current_plan;
  end if;
  select * into prior_request from public.orbi_plan_changes
    where user_id = account_id and request_id = operation_id;
  if found then
    if prior_request.plan = requested_plan and prior_request.period = requested_period
      and prior_request.version = expected_version + 1::bigint then
      return 'replayed';
    end if;
    return 'conflict';
  end if;
  if current_plan.version <> expected_version then return 'conflict'; end if;
  if not current_plan.courtesy and current_plan.plan = requested_plan
    and current_plan.period = requested_period then return 'unchanged'; end if;

  effective_at := clock_timestamp();
  insert into public.orbi_plan_changes
    (user_id, version, request_id, previous_plan, plan, period, amount_cents, changed_at)
  values (account_id, current_plan.version + 1, operation_id, current_plan.plan,
    requested_plan, requested_period, price, effective_at);
  update public.orbi_subscriptions
    set plan = requested_plan, period = requested_period, amount_cents = price,
        version = current_plan.version + 1, changed_at = effective_at, courtesy = false
    where user_id = account_id;
  return 'changed';
end;
$$;
revoke all on function orbi_private.change_plan(text, text, integer, uuid) from public, anon, authenticated;
grant execute on function orbi_private.change_plan(text, text, integer, uuid) to authenticated;

create function public.orbi_change_plan(
  requested_plan text, requested_period text, expected_version integer, operation_id uuid
) returns text language sql security invoker set search_path = '' as $$
  select orbi_private.change_plan(requested_plan, requested_period, expected_version, operation_id);
$$;
revoke all on function public.orbi_change_plan(text, text, integer, uuid) from public, anon, authenticated;
grant execute on function public.orbi_change_plan(text, text, integer, uuid) to authenticated;

-- Check after taking the account lock and before taking any workspace row lock.
-- The existing RLS ownership checks still apply to every affected row.
create function orbi_private.require_cloud_plan() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare
  account_id uuid := auth.uid();
begin
  if account_id is null then return null; end if;
  perform pg_advisory_xact_lock(hashtextextended(account_id::text, 0));
  if not exists (
    select 1 from public.orbi_subscriptions
    where user_id = account_id and plan in ('pro', 'ultra')
  ) then
    raise exception using errcode = '42501', message = 'ORBI_CLOUD_PLAN_REQUIRED';
  end if;
  return null;
end;
$$;
revoke all on function orbi_private.require_cloud_plan() from public, anon, authenticated;
create trigger orbi_tasks_plan_write before insert or update or delete on public.orbi_tasks
  for each statement execute function orbi_private.require_cloud_plan();
create trigger orbi_projects_plan_write before insert or update or delete on public.orbi_projects
  for each statement execute function orbi_private.require_cloud_plan();
create trigger orbi_categories_plan_write before insert or update or delete on public.orbi_categories
  for each statement execute function orbi_private.require_cloud_plan();

notify pgrst, 'reload schema';
commit;
