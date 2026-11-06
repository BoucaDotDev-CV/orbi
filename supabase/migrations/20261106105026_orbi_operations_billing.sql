-- Apply after the account plans migration. All financial amounts are simulated EUR cents.
begin;

create table orbi_private.members (
  account_id uuid primary key references auth.users(id) on delete cascade,
  enrolled_at timestamptz not null default clock_timestamp()
);
create table orbi_private.admin_roles (
  account_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner', 'support', 'operations', 'billing', 'auditor')),
  primary key (account_id, role)
);
create table orbi_private.billing_accounts (
  id uuid primary key,
  created_at timestamptz not null default clock_timestamp(),
  member_id uuid unique references orbi_private.members(account_id) on delete cascade,
  synthetic boolean not null default false,
  plan text not null default 'basic',
  period text not null default 'free',
  amount_cents integer not null default 0 check (amount_cents >= 0),
  anchor_at timestamptz,
  next_at timestamptz,
  cycle integer not null default 0,
  sandbox_at timestamptz,
  invoice_id uuid,
  credit_cents bigint not null default 0 check (credit_cents >= 0),
  check ((synthetic and member_id is null and sandbox_at is not null)
      or (not synthetic and member_id is not null and member_id = id and sandbox_at is null)),
  foreign key (plan, period) references orbi_private.plan_prices
);
create table orbi_private.invoices (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references orbi_private.billing_accounts(id) on delete cascade,
  plan text not null,
  period text not null,
  period_start timestamptz not null,
  period_end timestamptz not null check (period_end > period_start),
  issued_at timestamptz not null,
  amount_cents integer not null check (amount_cents > 0),
  credit_cents integer not null check (credit_cents between 0 and amount_cents),
  status text not null check (status in ('paid', 'open', 'void')),
  foreign key (plan, period) references orbi_private.plan_prices
);
create index orbi_invoice_history on orbi_private.invoices (account_id, issued_at desc, id desc);
create index orbi_renew_due on orbi_private.billing_accounts (next_at) where not synthetic;
create table orbi_private.billing_movements (
  id bigint generated always as identity primary key,
  invoice_id uuid not null references orbi_private.invoices(id) on delete cascade,
  occurred_at timestamptz not null,
  kind text not null check (kind in ('payment', 'failure', 'refund', 'credit_granted', 'credit_used', 'credit_restored')),
  amount_cents integer not null check (amount_cents >= 0)
);
create index orbi_movement_history on orbi_private.billing_movements (invoice_id, id desc);
create table orbi_private.admin_events (
  request_id uuid primary key,
  actor uuid,
  action text not null,
  subject uuid,
  occurred_at timestamptz not null default clock_timestamp(),
  result text not null,
  reason text not null,
  target_invoice uuid,
  input_value text
);
create index orbi_audit_recent on orbi_private.admin_events (occurred_at desc, request_id desc);

revoke all on all tables in schema orbi_private from public, anon, authenticated;
lock table public.orbi_subscriptions, public.orbi_plan_changes in share row exclusive mode;
insert into orbi_private.members (account_id, enrolled_at)
  select s.user_id, least(s.changed_at, (
    select min(c.changed_at) from public.orbi_plan_changes c where c.user_id = s.user_id
  )) from public.orbi_subscriptions s;

create function orbi_private.cycle_date(anchor timestamptz, cadence text, n integer)
returns timestamptz language sql immutable security invoker set search_path = '' as $$
  select ((anchor at time zone 'UTC') + make_interval(months => n * case when cadence = 'annual' then 12 else 1 end))
    at time zone 'UTC'
$$;

-- Existing simulations get a renewal date from activation. Their earlier history
-- remains visible as plan changes, without inventing invoices or payments.
insert into orbi_private.billing_accounts (id, member_id, plan, period, amount_cents, anchor_at, next_at, cycle)
  select user_id, user_id, plan, period, amount_cents, changed_at,
    orbi_private.cycle_date(changed_at, period, 1), 1
  from public.orbi_subscriptions where not courtesy and amount_cents > 0;

create function orbi_private.enrol() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise insufficient_privilege; end if;
  insert into orbi_private.members (account_id) values (auth.uid()) on conflict do nothing;
end;
$$;

create function orbi_private.change_credit(subject_id uuid, at_time timestamptz)
returns integer language sql stable security invoker set search_path = '' as $$
  select coalesce((
    select round(
      greatest(0, i.amount_cents - coalesce((
        select sum(m.amount_cents) from orbi_private.billing_movements m
        where m.invoice_id = i.id and m.kind = 'refund'
      ), 0))::numeric *
      greatest(0, extract(epoch from i.period_end - greatest(at_time, i.period_start))) /
      extract(epoch from i.period_end - i.period_start)
    )::integer
    from orbi_private.billing_accounts b join orbi_private.invoices i on i.id = b.invoice_id
    where b.id = subject_id and i.status = 'paid'
  ), 0)
$$;

-- Callers hold the account lock. Credit funding and its cash settlement use
-- the same transaction as the corresponding document.
create function orbi_private.issue_invoice(subject_id uuid, start_at timestamptz,
  end_at timestamptz, effective_at timestamptz, fail_payment boolean)
returns void language plpgsql security invoker set search_path = '' as $$
declare
  b orbi_private.billing_accounts;
  doc_id uuid;
  applied integer;
  cash integer;
begin
  select * into strict b from orbi_private.billing_accounts where id = subject_id;
  applied := least(b.amount_cents, b.credit_cents);
  cash := b.amount_cents - applied;
  insert into orbi_private.invoices (account_id, plan, period, period_start, period_end, issued_at, amount_cents, credit_cents, status)
    values (b.id, b.plan, b.period, start_at, end_at, effective_at, b.amount_cents, applied,
      case when fail_payment and cash > 0 then 'open' else 'paid' end)
    returning id into doc_id;
  if applied > 0 then
    insert into orbi_private.billing_movements (invoice_id, occurred_at, kind, amount_cents)
      values (doc_id, effective_at, 'credit_used', applied);
  end if;
  if cash > 0 then
    insert into orbi_private.billing_movements (invoice_id, occurred_at, kind, amount_cents)
      values (doc_id, effective_at, case when fail_payment then 'failure' else 'payment' end, cash);
  end if;
  update orbi_private.billing_accounts set invoice_id = doc_id, credit_cents = credit_cents - applied where id = b.id;
end;
$$;

create function orbi_private.start_plan(subject_id uuid, new_plan text, new_period text,
  price integer, effective_at timestamptz)
returns void language plpgsql security invoker set search_path = '' as $$
declare
  prior_invoice orbi_private.invoices;
  credit integer := orbi_private.change_credit(subject_id, effective_at);
  next_date timestamptz;
begin
  select i.* into prior_invoice from orbi_private.billing_accounts b
    join orbi_private.invoices i on i.id = b.invoice_id where b.id = subject_id;
  if prior_invoice.status = 'open' then
    update orbi_private.invoices set status = 'void' where id = prior_invoice.id;
    credit := prior_invoice.credit_cents;
  end if;
  if credit > 0 then
    insert into orbi_private.billing_movements (invoice_id, occurred_at, kind, amount_cents)
      values (prior_invoice.id, effective_at,
        case when prior_invoice.status = 'open' then 'credit_restored' else 'credit_granted' end, credit);
  end if;

  next_date := case when price > 0 then orbi_private.cycle_date(effective_at, new_period, 1) end;
  update orbi_private.billing_accounts set plan = new_plan, period = new_period, amount_cents = price,
    anchor_at = case when price > 0 then effective_at end, next_at = next_date,
    cycle = case when price > 0 then 1 else 0 end, invoice_id = null,
    credit_cents = credit_cents + credit
    where id = subject_id;
  if price > 0 then
    perform orbi_private.issue_invoice(subject_id, effective_at, next_date, effective_at, false);
  end if;
end;
$$;

create function orbi_private.bill_plan_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into orbi_private.members (account_id) values (new.user_id) on conflict do nothing;
  insert into orbi_private.billing_accounts (id, member_id) values (new.user_id, new.user_id) on conflict do nothing;
  perform orbi_private.start_plan(new.user_id, new.plan, new.period, new.amount_cents, new.changed_at);
  return new;
end;
$$;
create trigger orbi_bill_plan_change after insert on public.orbi_plan_changes
  for each row execute function orbi_private.bill_plan_change();

create function orbi_private.renew_cycle(subject_id uuid, effective_at timestamptz, fail_payment boolean)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare b orbi_private.billing_accounts; next_date timestamptz;
begin
  select * into b from orbi_private.billing_accounts where id = subject_id;
  if b.next_at is null or b.next_at > effective_at or exists (
    select 1 from orbi_private.invoices where id = b.invoice_id and status = 'open'
  ) then return false; end if;
  next_date := orbi_private.cycle_date(b.anchor_at, b.period, b.cycle + 1);
  perform orbi_private.issue_invoice(b.id, b.next_at, next_date, effective_at, fail_payment);
  update orbi_private.billing_accounts set next_at = next_date, cycle = cycle + 1,
    sandbox_at = case when synthetic then effective_at end where id = b.id;
  return true;
end;
$$;

-- Owner-only entry point for a scheduler. A batch advances one cycle per
-- eligible account, and the transaction lock excludes concurrent plan changes.
create function orbi_private.renew_due() returns integer
language plpgsql security invoker set search_path = '' as $$
declare subject uuid; renewed integer := 0; effective_at timestamptz := clock_timestamp();
begin
  for subject in select b.id from orbi_private.billing_accounts b
    where not b.synthetic and b.next_at <= effective_at
    order by b.next_at, b.id limit 100
  loop
    continue when not pg_try_advisory_xact_lock(hashtextextended(subject::text, 0));
    if orbi_private.renew_cycle(subject, effective_at, false) then
      renewed := renewed + 1;
    end if;
  end loop;
  return renewed;
end;
$$;

create function orbi_private.my_billing(requested_plan text, requested_period text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  subject uuid := auth.uid();
  b orbi_private.billing_accounts;
  price integer;
  added integer;
  available bigint;
begin
  if subject is null then raise insufficient_privilege; end if;
  select * into b from orbi_private.billing_accounts where id = subject and not synthetic;
  if requested_plan is not null then
    select amount_cents into price from orbi_private.plan_prices
      where plan = requested_plan and period = requested_period;
    if not found then raise invalid_parameter_value; end if;
    added := orbi_private.change_credit(subject, statement_timestamp());
    available := coalesce(b.credit_cents, 0) + added;
    return jsonb_build_object('credit_added', added, 'credit_used', least(price, available),
      'charge', greatest(0, price - available), 'balance', greatest(0, available - price));
  end if;
  return jsonb_build_object('next_at', b.next_at, 'credit_cents', coalesce(b.credit_cents, 0),
    'invoices', coalesce((select jsonb_agg(to_jsonb(i) order by i.issued_at desc, i.id desc) from (
      select id, plan, period, period_start, period_end, issued_at, amount_cents, credit_cents, status
      from orbi_private.invoices where account_id = subject order by issued_at desc, id desc limit 12
    ) i), '[]'::jsonb));
end;
$$;

create function orbi_private.admin_allowed(required_roles text[])
returns boolean language sql stable security invoker set search_path = '' as $$
  select exists (select 1 from orbi_private.admin_roles
    where account_id = auth.uid() and (role = 'owner' or role = any(required_roles)))
$$;

create function orbi_private.admin_action(operation text, subject uuid, doc_id uuid,
  input text, request_key uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  actor_id uuid := auth.uid();
  prior orbi_private.admin_events;
  b orbi_private.billing_accounts;
  i orbi_private.invoices;
  effective_at timestamptz;
  amount integer;
  price integer;
  result_code text := 'done';
  reason_code text := 'completed';
begin
  if not coalesce(orbi_private.admin_allowed(case operation
    when 'probe' then array['operations'] else array['billing'] end), false) then
    raise insufficient_privilege;
  end if;
  if operation is null or operation not in ('probe', 'create', 'change', 'advance', 'decline', 'retry', 'refund', 'renew_due')
    or request_key is null
    or (operation = 'change' and coalesce(input, '') !~ '^(basic/free|(pro|ultra)/(monthly|annual))$')
    or (operation = 'refund' and coalesce(input, '') !~ '^[0-9]{1,5}$')
    or (operation not in ('change', 'refund') and input is not null)
    or (operation not in ('retry', 'refund') and doc_id is not null)
    or (operation in ('probe', 'create', 'renew_due') and subject is not null)
    then raise invalid_parameter_value;
  end if;

  -- Serialize replays even when the same request is sent from two app instances.
  perform pg_advisory_xact_lock(hashtextextended(request_key::text, 42));
  select * into prior from orbi_private.admin_events where request_id = request_key;
  if found then
    if prior.actor is distinct from actor_id or prior.action <> operation
      or prior.subject is distinct from (case when operation = 'create' then request_key else subject end)
      or prior.target_invoice is distinct from doc_id or prior.input_value is distinct from input then
      raise invalid_parameter_value;
    end if;
    return jsonb_build_object('result', prior.result, 'id', prior.subject, 'reference', request_key);
  end if;

  if operation = 'probe' then
    reason_code := 'database_checked';
  elsif operation = 'renew_due' then
    reason_code := 'cycles_' || orbi_private.renew_due()::text;
  elsif operation = 'create' then
    subject := request_key;
    effective_at := clock_timestamp();
    insert into orbi_private.billing_accounts (id, synthetic, sandbox_at) values (subject, true, effective_at);
    select amount_cents into strict price from orbi_private.plan_prices where plan = 'pro' and period = 'monthly';
    perform orbi_private.start_plan(subject, 'pro', 'monthly', price, effective_at);
  else
    if subject is null then raise invalid_parameter_value; end if;
    perform pg_advisory_xact_lock(hashtextextended(subject::text, 0));
    select * into b from orbi_private.billing_accounts where id = subject and synthetic;
    if not found then
      result_code := 'rejected';
      reason_code := 'sandbox_only';
    elsif operation in ('advance', 'decline') then
      if not orbi_private.renew_cycle(subject, greatest(b.sandbox_at, b.next_at), operation = 'decline') then
        result_code := 'rejected';
        reason_code := 'no_due_cycle';
      end if;
    elsif operation = 'change' then
      select amount_cents into price from orbi_private.plan_prices
        where (plan || '/' || period) = input and (plan, period) <> (b.plan, b.period);
      if found then
        perform orbi_private.start_plan(subject, split_part(input, '/', 1), split_part(input, '/', 2), price, b.sandbox_at);
        reason_code := 'previous_' || b.plan;
      else
        result_code := 'rejected';
        reason_code := 'invalid_plan';
      end if;
    else
      select * into i from orbi_private.invoices where id = doc_id and account_id = subject;
      if not found then
        result_code := 'rejected';
        reason_code := 'invoice_unavailable';
      elsif operation = 'retry' and i.status = 'open' and i.id = b.invoice_id then
        update orbi_private.invoices set status = 'paid' where id = i.id;
        insert into orbi_private.billing_movements (invoice_id, occurred_at, kind, amount_cents)
          values (i.id, b.sandbox_at, 'payment', i.amount_cents - i.credit_cents);
      elsif operation = 'refund' and i.status = 'paid' and input ~ '^[0-9]{1,5}$' then
        amount := input::integer;
        if amount between 1 and (i.amount_cents - i.credit_cents - coalesce((
          select sum(amount_cents) from orbi_private.billing_movements
            where invoice_id = i.id and kind in ('refund', 'credit_granted')
        ), 0)) then
          insert into orbi_private.billing_movements (invoice_id, occurred_at, kind, amount_cents)
            values (i.id, b.sandbox_at, 'refund', amount);
        else
          result_code := 'rejected';
          reason_code := 'refund_limit';
        end if;
      else
        result_code := 'rejected';
        reason_code := 'invalid_invoice_state';
      end if;
    end if;
  end if;

  insert into orbi_private.admin_events (request_id, actor, action, subject, result, reason, target_invoice, input_value)
    values (request_key, actor_id, operation, subject, result_code, reason_code, doc_id, input);
  return jsonb_build_object('result', result_code, 'id', subject, 'reference', request_key);
end;
$$;

create view orbi_private.admin_accounts with (security_invoker = true) as
  select m.account_id as id, u.email, u.email_confirmed_at is not null as confirmed, m.enrolled_at,
    false as synthetic, coalesce(s.plan, 'basic') as plan, coalesce(s.period, 'free') as period,
    coalesce(s.courtesy, false) as courtesy, coalesce(b.amount_cents, 0) as amount_cents,
    coalesce(b.credit_cents, 0) as credit_cents, b.next_at, null::timestamptz as sandbox_at,
    case when s.courtesy then 'courtesy' when b.amount_cents > 0 then
      case when i.status = 'open' then 'overdue' else 'active' end else 'free' end as state
  from orbi_private.members m join auth.users u on u.id = m.account_id
    left join public.orbi_subscriptions s on s.user_id = m.account_id
    left join orbi_private.billing_accounts b on b.id = m.account_id and not b.synthetic
    left join orbi_private.invoices i on i.id = b.invoice_id
  union all
  select b.id, null::text, false, b.created_at, true, b.plan, b.period, false, b.amount_cents,
    b.credit_cents, b.next_at, b.sandbox_at, case when b.amount_cents = 0 then 'free'
      when i.status = 'open' then 'overdue' else 'active' end
  from orbi_private.billing_accounts b left join orbi_private.invoices i on i.id = b.invoice_id
  where b.synthetic;

create function orbi_private.quotas(subject uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'tasks', (select count(*) from public.orbi_tasks where user_id = subject),
    'projects', (select count(*) from public.orbi_projects where user_id = subject),
    'categories', (select count(*) from public.orbi_categories where user_id = subject)
  )
$$;

create function orbi_private.admin_read(section text, filters jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  required text[];
  sandbox boolean := coalesce(filters->>'cohort', '') = 'sandbox';
  days integer := case when filters->>'days' = '7' then 7 else 30 end;
  skip integer := case when filters->>'offset' ~ '^[0-9]{1,5}$' then least(10000, (filters->>'offset')::integer) else 0 end;
  subject_filter uuid := case when filters->>'id' ~* '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$' then (filters->>'id')::uuid end;
  actor_filter uuid := case when filters->>'actor' ~* '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$' then (filters->>'actor')::uuid end;
  reference_filter uuid := case when filters->>'reference' ~* '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$' then (filters->>'reference')::uuid end;
  search_term text := lower(left(btrim(coalesce(filters->>'q', '')), 254));
  now_at timestamptz := statement_timestamp();
  since timestamptz := now_at - make_interval(days => days);
  account orbi_private.admin_accounts;
  data jsonb;
  metric_data jsonb;
begin
  if auth.uid() is null then raise insufficient_privilege; end if;
  if section = 'roles' then
    return coalesce((select jsonb_agg(role order by role) from orbi_private.admin_roles
      where account_id = auth.uid()), '[]'::jsonb);
  end if;
  required := case section
    when 'overview' then array['support', 'operations', 'billing', 'auditor']
    when 'users' then array['support']
    when 'user' then array['support']
    when 'subscriptions' then array['billing']
    when 'subscription' then array['billing']
    when 'audit' then array['auditor']
    when 'operations' then array['operations']
  end;
  if required is null or not orbi_private.admin_allowed(required) then raise insufficient_privilege; end if;

  if section = 'overview' then
    select jsonb_build_object(
      'accounts', count(*), 'confirmed', count(*) filter (where a.confirmed),
      'registered', count(*) filter (where a.enrolled_at >= since and a.enrolled_at <= now_at),
      'basic', count(*) filter (where a.plan = 'basic'), 'pro', count(*) filter (where a.plan = 'pro'),
      'ultra', count(*) filter (where a.plan = 'ultra'), 'courtesy', count(*) filter (where a.courtesy),
      'renewals', count(*) filter (where a.next_at between coalesce(a.sandbox_at, now_at) and coalesce(a.sandbox_at, now_at) + interval '7 days'),
      'mrr', coalesce(round(sum(case when a.period = 'annual' then a.amount_cents::numeric / 12 else a.amount_cents end)
        filter (where a.state = 'active')), 0),
      'near_quota', count(*) filter (where not a.synthetic and (
        (q.value->>'tasks')::integer >= 450 or (q.value->>'projects')::integer >= 45
        or (q.value->>'categories')::integer >= 36))
    ) into data from orbi_private.admin_accounts a
      left join lateral (select orbi_private.quotas(a.id) as value) q on not a.synthetic
    where a.synthetic = sandbox;

    select jsonb_build_object(
      'received', coalesce(sum(case when m.kind = 'payment' then m.amount_cents
        when m.kind = 'refund' then -m.amount_cents else 0 end), 0),
      'failures', count(*) filter (where m.kind = 'failure')
    ) into metric_data from orbi_private.billing_movements m
      join orbi_private.invoices i on i.id = m.invoice_id
      join orbi_private.billing_accounts b on b.id = i.account_id
    where b.synthetic = sandbox and m.occurred_at between
      (case when sandbox then b.sandbox_at else now_at end) - make_interval(days => days)
      and case when sandbox then b.sandbox_at else now_at end;
    return data || metric_data || jsonb_build_object('billed', coalesce((
      select sum(i.amount_cents - i.credit_cents) from orbi_private.invoices i
      join orbi_private.billing_accounts b on b.id = i.account_id
      where b.synthetic = sandbox and i.status <> 'void' and i.issued_at between
        (case when sandbox then b.sandbox_at else now_at end) - make_interval(days => days)
        and case when sandbox then b.sandbox_at else now_at end
    ), 0));
  end if;

  if section in ('users', 'subscriptions') then
    select jsonb_agg(to_jsonb(rows) order by rows.enrolled_at desc, rows.id) into data from (
      select a.* from orbi_private.admin_accounts a
      where a.synthetic = (section = 'subscriptions' and sandbox)
        and (search_term = '' or strpos(lower(coalesce(a.email, '')), search_term) > 0 or a.id::text = search_term)
        and (coalesce(filters->>'plan', '') = '' or a.plan = filters->>'plan')
        and (coalesce(filters->>'period', '') = '' or a.period = filters->>'period')
        and (coalesce(filters->>'confirmed', '') = '' or a.confirmed::text = filters->>'confirmed')
        and (coalesce(filters->>'state', '') = '' or a.state = filters->>'state')
        and (coalesce(filters->>'recent', '') <> 'true' or a.enrolled_at between since and now_at)
        and (coalesce(filters->>'failures', '') <> 'true' or exists (
          select 1 from orbi_private.invoices i join orbi_private.billing_movements m on m.invoice_id = i.id
          where i.account_id = a.id and m.kind = 'failure' and m.occurred_at between
            (case when sandbox then a.sandbox_at else now_at end) - make_interval(days => days)
            and (case when sandbox then a.sandbox_at else now_at end)
        ))
        and (coalesce(filters->>'renewal', '') <> 'true' or a.next_at between coalesce(a.sandbox_at, now_at) and coalesce(a.sandbox_at, now_at) + interval '7 days')
        and (coalesce(filters->>'near', '') <> 'true' or exists (
          select 1 from orbi_private.quotas(a.id) as q(value) where
            (q.value->>'tasks')::integer >= 450 or (q.value->>'projects')::integer >= 45
            or (q.value->>'categories')::integer >= 36
        ))
      order by a.enrolled_at desc, a.id limit 26 offset skip
    ) rows;
    return coalesce(data, '[]'::jsonb);
  end if;

  if section in ('user', 'subscription') then
    select * into account from orbi_private.admin_accounts a
      where a.id = subject_filter and (section = 'subscription' or not a.synthetic);
    if not found then return null; end if;
    data := jsonb_build_object('account', to_jsonb(account), 'quota',
      case when section = 'user' then orbi_private.quotas(subject_filter) end,
      'changes', coalesce(case when account.synthetic then (
        select jsonb_agg(jsonb_build_object('version', c.version, 'previous_plan', substring(c.reason from 10),
          'plan', split_part(c.input_value, '/', 1), 'period', split_part(c.input_value, '/', 2),
          'changed_at', c.occurred_at) order by c.version desc)
        from (select row_number() over (order by occurred_at, request_id) as version,
            reason, input_value, occurred_at from orbi_private.admin_events
          where admin_events.subject = account.id and action = 'change' and result = 'done'
          order by occurred_at desc, request_id desc limit 20) c
      ) else (select jsonb_agg(to_jsonb(c) order by c.version desc) from (
        select version, previous_plan, plan, period, changed_at
        from public.orbi_plan_changes where user_id = subject_filter and not account.synthetic
        order by version desc limit 20
      ) c) end, '[]'::jsonb));
    if section = 'user' then return data; end if;
    return data || jsonb_build_object('invoices', coalesce((
      select jsonb_agg(to_jsonb(i) || jsonb_build_object(
        'movements', coalesce((
          select jsonb_agg(to_jsonb(m) order by m.id) from (
            select id, occurred_at, kind, amount_cents from orbi_private.billing_movements m
              where m.invoice_id = i.id order by m.id desc limit 25
          ) m
        ), '[]'::jsonb),
        'refundable', greatest(0, i.amount_cents - i.credit_cents - coalesce((
          select sum(amount_cents) from orbi_private.billing_movements m
            where m.invoice_id = i.id and m.kind in ('refund', 'credit_granted')
        ), 0))
      ) order by i.issued_at desc, i.id desc) from (
        select id, plan, period, issued_at, period_start, period_end, amount_cents, credit_cents, status
        from orbi_private.invoices where account_id = subject_filter
        order by issued_at desc, id desc limit 26 offset skip
      ) i
    ), '[]'::jsonb));
  end if;

  if section in ('operations', 'audit') then
    select jsonb_agg(to_jsonb(e) order by e.occurred_at desc, e.request_id desc) into data from (
      select request_id, actor, action, subject, occurred_at, result, reason from orbi_private.admin_events e
      where (section = 'audit' or e.action = 'probe')
        and (section = 'operations' or e.occurred_at >= since or reference_filter is not null)
        and (reference_filter is null or e.request_id = reference_filter)
        and (actor_filter is null or e.actor = actor_filter)
        and (subject_filter is null or e.subject = subject_filter)
        and (coalesce(filters->>'action', '') = '' or e.action = filters->>'action')
      order by e.occurred_at desc, e.request_id desc
      limit case when section = 'operations' then 10 else 26 end offset skip
    ) e;
    return coalesce(data, '[]'::jsonb);
  end if;

  raise invalid_parameter_value;
end;
$$;

-- Explicit narrow invoker bridges into a non-exposed schema. The internal
-- definers authorise from auth.uid(), independent of UI or request metadata.
create function public.orbi_enrol() returns void
language sql security invoker set search_path = '' as $$ select orbi_private.enrol() $$;
create function public.orbi_my_billing(requested_plan text default null, requested_period text default null) returns jsonb
language sql stable security invoker set search_path = '' as $$ select orbi_private.my_billing(requested_plan, requested_period) $$;
create function public.orbi_admin_read(section text, filters jsonb default '{}'::jsonb) returns jsonb
language sql stable security invoker set search_path = '' as $$ select orbi_private.admin_read(section, filters) $$;
create function public.orbi_admin_action(operation text, subject uuid, doc_id uuid, input text, request_key uuid) returns jsonb
language sql security invoker set search_path = '' as $$ select orbi_private.admin_action(operation, subject, doc_id, input, request_key) $$;

revoke all on function orbi_private.cycle_date(timestamptz, text, integer),
  orbi_private.enrol(), orbi_private.change_credit(uuid, timestamptz),
  orbi_private.issue_invoice(uuid, timestamptz, timestamptz, timestamptz, boolean),
  orbi_private.start_plan(uuid, text, text, integer, timestamptz), orbi_private.bill_plan_change(),
  orbi_private.renew_cycle(uuid, timestamptz, boolean), orbi_private.renew_due(),
  orbi_private.my_billing(text, text), orbi_private.admin_allowed(text[]),
  orbi_private.admin_action(text, uuid, uuid, text, uuid), orbi_private.quotas(uuid),
  orbi_private.admin_read(text, jsonb) from public, anon, authenticated;
revoke all on orbi_private.admin_accounts from public, anon, authenticated;
revoke all on function public.orbi_enrol(), public.orbi_my_billing(text, text),
  public.orbi_admin_read(text, jsonb), public.orbi_admin_action(text, uuid, uuid, text, uuid)
  from public, anon, authenticated;
grant execute on function public.orbi_enrol(), public.orbi_my_billing(text, text),
  public.orbi_admin_read(text, jsonb), public.orbi_admin_action(text, uuid, uuid, text, uuid),
  orbi_private.enrol(), orbi_private.my_billing(text, text),
  orbi_private.admin_read(text, jsonb), orbi_private.admin_action(text, uuid, uuid, text, uuid) to authenticated;

notify pgrst, 'reload schema';
commit;
