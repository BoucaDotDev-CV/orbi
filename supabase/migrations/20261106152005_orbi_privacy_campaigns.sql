begin;

alter table orbi_private.admin_roles drop constraint admin_roles_role_check;
alter table orbi_private.admin_roles add check (role in ('owner','support','operations','billing','auditor','privacy','campaigns'));

create table orbi_private.campaigns (
  id uuid primary key,
  kind text not null check (kind in ('banner','popup','newsletter')),
  title text not null check (char_length(btrim(title)) between 1 and 100),
  body text not null check (char_length(btrim(body)) between 1 and 600),
  cta text,
  destination text,
  segment text not null check (segment in ('all','basic','pro','ultra')),
  status text not null default 'draft' check (status in ('draft','published','paused')),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  version integer not null default 0,
  updated_at timestamptz not null default clock_timestamp(),
  check (isfinite(starts_at) and isfinite(ends_at) and ends_at > starts_at),
  check ((cta is null and destination is null) or (cta is not null and destination is not null
    and char_length(btrim(cta)) between 1 and 40 and destination in ('/app','/planos','/conta/plano','/app/partilhados'))),
  check (kind <> 'newsletter' or status = 'draft')
);
create index campaign_active on orbi_private.campaigns(kind, starts_at desc, id) where status = 'published';

create table orbi_private.campaign_tests (
  id uuid primary key,
  campaign_id uuid not null references orbi_private.campaigns(id) on delete cascade,
  version integer not null,
  recipient text not null check (recipient in ('basic@orbi.invalid','pro@orbi.invalid','ultra@orbi.invalid')),
  occurred_at timestamptz not null default clock_timestamp()
);
create index campaign_tests_recent on orbi_private.campaign_tests(campaign_id, occurred_at desc, id desc);

create function orbi_private.campaign_read(target uuid, skip integer) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
  if auth.uid() is null or not orbi_private.admin_allowed(array['campaigns']) then raise insufficient_privilege; end if;
  if target is null then
    return (select coalesce(jsonb_agg(to_jsonb(c) order by c.updated_at desc, c.id), '[]'::jsonb)
      from (select id, kind, title, status, segment, starts_at, ends_at, updated_at
        from orbi_private.campaigns order by updated_at desc, id limit 26 offset greatest(0, least(skip, 10000))) c);
  end if;
  select to_jsonb(c) into result from orbi_private.campaigns c where c.id = target;
  if result is null then return null; end if;
  return result || jsonb_build_object('window_status', case
    when (result->>'ends_at')::timestamptz <= statement_timestamp() then 'ended'
    when (result->>'starts_at')::timestamptz > statement_timestamp() then 'scheduled'
    else 'active' end, 'tests', (select coalesce(jsonb_agg(to_jsonb(t) order by t.occurred_at desc, t.id desc), '[]'::jsonb)
    from (select id, version, recipient, occurred_at from orbi_private.campaign_tests where campaign_id = target
      order by occurred_at desc, id desc limit 20) t));
end;
$$;

create function orbi_private.campaign_write(operation text, target uuid, expected integer, request_key uuid, fields jsonb)
returns text language plpgsql security definer set search_path = '' as $$
declare c orbi_private.campaigns;
  operator_id uuid := auth.uid();
  new_start timestamptz;
  new_end timestamptz;
  recipient text;
begin
  if operator_id is null or not orbi_private.admin_allowed(array['campaigns']) then raise insufficient_privilege; end if;
  if target is null or request_key is null or jsonb_typeof(fields) is distinct from 'object'
    or pg_column_size(fields) > 4096 then raise invalid_parameter_value; end if;
  perform pg_advisory_xact_lock(hashtextextended(request_key::text, 43));
  if exists (select 1 from orbi_private.admin_events e where e.request_id = request_key and e.actor = operator_id
    and e.action = 'campaign_' || operation and e.subject = target) then return 'done'; end if;
  select * into c from orbi_private.campaigns where id = target for update;
  if operation = 'create' then
    if c.id is not null then return 'conflict'; end if;
  elsif c.id is null then
    return 'missing';
  elsif c.version is distinct from expected then
    return 'conflict';
  end if;

  if operation in ('create','save') then
    if coalesce(fields->>'starts_at','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z$'
      or coalesce(fields->>'ends_at','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z$'
      then raise invalid_parameter_value; end if;
    new_start := (fields->>'starts_at')::timestamptz;
    new_end := (fields->>'ends_at')::timestamptz;
    if operation = 'create' then
      insert into orbi_private.campaigns(id, kind, title, body, cta, destination, segment, starts_at, ends_at)
        values(target, fields->>'kind', btrim(fields->>'title'), btrim(fields->>'body'),
          nullif(btrim(fields->>'cta'),''), nullif(fields->>'destination',''), fields->>'segment', new_start, new_end);
    else
      if c.status = 'published' then return 'state'; end if;
      update orbi_private.campaigns set title = btrim(fields->>'title'), body = btrim(fields->>'body'),
        cta = nullif(btrim(fields->>'cta'),''), destination = nullif(fields->>'destination',''),
        segment = fields->>'segment', starts_at = new_start, ends_at = new_end,
        version = version + 1, updated_at = clock_timestamp() where id = target;
    end if;
  elsif operation in ('publish','pause') then
    if c.kind = 'newsletter' or (operation = 'publish' and (c.status = 'published' or c.ends_at <= statement_timestamp()))
      or (operation = 'pause' and c.status <> 'published') then return 'state'; end if;
    update orbi_private.campaigns set status = case operation when 'publish' then 'published' else 'paused' end,
      version = version + 1, updated_at = clock_timestamp() where id = target;
  elsif operation = 'test' then
    if c.kind <> 'newsletter' then return 'state'; end if;
    recipient := fields->>'recipient';
    if recipient not in ('basic@orbi.invalid','pro@orbi.invalid','ultra@orbi.invalid') or recipient is null
      or (c.segment <> 'all' and split_part(recipient,'@',1) <> c.segment) then return 'segment'; end if;
    insert into orbi_private.campaign_tests(id,campaign_id,version,recipient) values (request_key,target,c.version,recipient);
    delete from orbi_private.campaign_tests t where t.campaign_id = target and t.id in (
      select id from orbi_private.campaign_tests where campaign_id = target order by occurred_at desc, id desc offset 50
    );
  else
    raise invalid_parameter_value;
  end if;
  insert into orbi_private.admin_events(request_id,actor,action,subject,result,reason)
    values(request_key,operator_id,'campaign_' || operation,target,'done','completed');
  return 'done';
end;
$$;

create table orbi_private.privacy_requests (
  id uuid primary key,
  subject uuid references auth.users(id) on delete set null,
  assignee uuid references auth.users(id) on delete set null,
  kind text not null check (kind in ('access','export','delete')),
  status text not null default 'received' check (status in ('received','review','running','completed','refused','failed')),
  version integer not null default 0,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  verified_at timestamptz,
  verified_email text,
  export_until timestamptz,
  note text not null default '' check (char_length(note) <= 1000),
  failure text
);
create unique index privacy_one_open_request on orbi_private.privacy_requests(subject, kind)
  where status in ('received','review','running','failed');
create index privacy_queue on orbi_private.privacy_requests(created_at desc, id);
create index privacy_subject on orbi_private.privacy_requests(subject, created_at desc);
create table orbi_private.privacy_settings (
  singleton boolean primary key default true check (singleton),
  deletion_enabled boolean not null default false
);
insert into orbi_private.privacy_settings default values;
create table orbi_private.privacy_closed_accounts (subject uuid primary key);

alter table orbi_private.campaigns enable row level security;
alter table orbi_private.campaign_tests enable row level security;
alter table orbi_private.privacy_requests enable row level security;
alter table orbi_private.privacy_settings enable row level security;
alter table orbi_private.privacy_closed_accounts enable row level security;
revoke all on orbi_private.campaigns, orbi_private.campaign_tests, orbi_private.privacy_requests,
  orbi_private.privacy_settings, orbi_private.privacy_closed_accounts from public, anon, authenticated;

create function orbi_private.active_campaigns() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(item) order by item.kind), '[]'::jsonb) from (
    select distinct on (c.kind) c.id, c.kind, c.title, c.body, c.cta, c.destination
    from orbi_private.campaigns c
    where auth.uid() is not null
      and not exists (select 1 from orbi_private.privacy_closed_accounts where subject = auth.uid())
      and c.status = 'published' and c.kind in ('banner','popup')
      and c.starts_at <= statement_timestamp() and c.ends_at > statement_timestamp()
      and (c.segment = 'all' or (auth.uid() is not null and c.segment = coalesce(
        (select s.plan from public.orbi_subscriptions s where s.user_id = auth.uid()), 'basic')))
    order by c.kind, c.starts_at desc, c.id
  ) item
$$;

create function orbi_private.privacy_submit(target uuid, requested text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid();
  result uuid;
begin
  if actor is null then raise insufficient_privilege; end if;
  if target is null or requested not in ('access','export','delete') or requested is null then raise invalid_parameter_value; end if;
  perform pg_advisory_xact_lock(hashtextextended(actor::text, 0));
  if exists (select 1 from orbi_private.privacy_closed_accounts where subject = actor) then raise insufficient_privilege; end if;
  select id into result from orbi_private.privacy_requests where subject = actor and kind = requested
    and (id = target or status in ('received','review','running','failed')) order by (id = target) desc limit 1;
  if result is not null then return result; end if;
  insert into orbi_private.privacy_requests(id,subject,kind) values(target,actor,requested);
  return target;
end;
$$;

create function orbi_private.privacy_read(scope text, target uuid, filter_status text, skip integer) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare actor uuid := auth.uid();
  result jsonb;
begin
  if actor is null then raise insufficient_privilege; end if;
  if scope = 'own' then
    return jsonb_build_object('closed', exists (select 1 from orbi_private.privacy_closed_accounts where subject = actor),
      'requests', (select coalesce(jsonb_agg(to_jsonb(r) order by r.created_at desc, r.id), '[]'::jsonb)
      from (select p.id,p.kind,p.status,p.created_at,p.export_until,
        coalesce(p.export_until > statement_timestamp() and u.email_confirmed_at is not null
          and lower(btrim(u.email)) = p.verified_email, false) as export_available
        from orbi_private.privacy_requests p join auth.users u on u.id = p.subject
        where p.subject = actor order by p.created_at desc, p.id limit 26
        offset greatest(0, least(skip,10000))) r));
  end if;
  if not orbi_private.admin_allowed(array['privacy']) then raise insufficient_privilege; end if;
  if scope = 'pending' then
    return (select to_jsonb(count(*)) from orbi_private.privacy_requests where status in ('received','review','running','failed'));
  elsif scope = 'queue' then
    return (select coalesce(jsonb_agg(to_jsonb(r) order by r.created_at desc, r.id), '[]'::jsonb) from (
      select p.id,p.kind,p.status,p.created_at,p.assignee,u.email
      from orbi_private.privacy_requests p left join auth.users u on u.id = p.subject
      where (target is null or p.subject = target) and (
        filter_status is null or p.status = filter_status or
        (filter_status = 'pending' and p.status in ('received','review','running','failed')))
      order by p.created_at desc,p.id limit 26 offset greatest(0, least(skip,10000))
    ) r);
  elsif scope = 'detail' then
    select (to_jsonb(p) - 'verified_email') || jsonb_build_object(
      'email',u.email,'email_confirmed',coalesce(u.email_confirmed_at is not null,false),
      'assignee_active',exists (select 1 from orbi_private.admin_roles a
        where a.account_id = p.assignee and a.role in ('owner','privacy')),
      'deletion_enabled',(select deletion_enabled from orbi_private.privacy_settings),
      'owned_projects',(select count(*) from orbi_private.team_projects t where t.owner_id = p.subject)
    ) into result from orbi_private.privacy_requests p left join auth.users u on u.id = p.subject where p.id = target;
    return result;
  end if;
  raise invalid_parameter_value;
end;
$$;

-- A closed Orbi account must not re-enrol or acquire another plan via an old token.
create function orbi_private.privacy_check_reentry() returns trigger
language plpgsql security definer set search_path = '' as $$
declare subject_id uuid;
begin
  subject_id := case when TG_TABLE_NAME = 'members' then (to_jsonb(new)->>'account_id')::uuid
    else (to_jsonb(new)->>'user_id')::uuid end;
  perform pg_advisory_xact_lock(hashtextextended(subject_id::text, 0));
  if exists (select 1 from orbi_private.privacy_closed_accounts where subject = subject_id) then
    raise insufficient_privilege;
  end if;
  return new;
end;
$$;
create trigger orbi_member_reentry before insert on orbi_private.members
  for each row execute function orbi_private.privacy_check_reentry();
create trigger orbi_subscription_reentry before insert on public.orbi_subscriptions
  for each row execute function orbi_private.privacy_check_reentry();

alter table orbi_private.team_tasks alter column created_by drop not null;
-- Delete invitations by the former participant instead of retaining a live invite with a NULL creator.

create function orbi_private.privacy_remove(subject_id uuid, email_address text) returns text
language plpgsql set search_path = '' as $$
begin
  if (select deletion_enabled from orbi_private.privacy_settings for share) is not true then return 'disabled'; end if;
  perform pg_advisory_xact_lock(hashtextextended(subject_id::text, 0));
  if exists (select 1 from orbi_private.admin_roles where account_id = subject_id) then return 'operator_access'; end if;
  if exists (select 1 from orbi_private.team_projects where owner_id = subject_id) then return 'owned_projects'; end if;
  perform p.id from orbi_private.team_projects p
    where exists (select 1 from orbi_private.team_members m where m.project_id = p.id and m.user_id = subject_id)
    order by p.id for update nowait;
  insert into orbi_private.privacy_closed_accounts values(subject_id) on conflict do nothing;

  delete from public.orbi_tasks where user_id = subject_id;
  delete from public.orbi_categories where user_id = subject_id;
  delete from public.orbi_projects where user_id = subject_id;
  delete from public.orbi_subscriptions where user_id = subject_id;
  delete from orbi_private.members where account_id = subject_id;

  delete from orbi_private.team_members where user_id = subject_id;
  delete from orbi_private.team_invites where created_by = subject_id or recipient_id = subject_id
    or accepted_by = subject_id or email = lower(btrim(email_address));
  update orbi_private.team_tasks set created_by = null where created_by = subject_id;
  update orbi_private.team_tasks set assignee_id = null, revision = revision + 1 where assignee_id = subject_id;
  delete from orbi_private.team_comments where author_id = subject_id;
  update orbi_private.team_comments set mentioned_id = null where mentioned_id = subject_id;
  delete from orbi_private.team_attachments where added_by = subject_id;

  update orbi_private.privacy_requests set assignee = null, version = version + 1 where assignee = subject_id;
  update orbi_private.admin_events set subject = null where subject = subject_id;
  update orbi_private.admin_events set actor = null where actor = subject_id;
  return null;
exception when lock_not_available or foreign_key_violation or serialization_failure or deadlock_detected then
  return 'retry';
end;
$$;

create function orbi_private.privacy_write(operation text, target uuid, expected integer, request_key uuid, fields jsonb)
returns text language plpgsql security definer set search_path = '' as $$
declare r orbi_private.privacy_requests;
  operator_id uuid := auth.uid();
  confirmed_email text;
  subject_id uuid;
  failure_code text;
begin
  if operator_id is null or not orbi_private.admin_allowed(array['privacy']) then raise insufficient_privilege; end if;
  if target is null or request_key is null or jsonb_typeof(fields) is distinct from 'object'
    or pg_column_size(fields) > 4096 then raise invalid_parameter_value; end if;
  perform pg_advisory_xact_lock(hashtextextended(request_key::text, 44));
  if exists (select 1 from orbi_private.admin_events e where e.request_id = request_key and e.actor = operator_id
    and e.action = 'privacy_' || operation and e.target_invoice = target) then return 'done'; end if;

  -- Serialise all requests for one account before taking any request row lock.
  select subject into subject_id from orbi_private.privacy_requests where id = target;
  perform pg_advisory_xact_lock(hashtextextended(subject_id::text, 0));
  select * into r from orbi_private.privacy_requests where id = target for update;
  if r.id is null then return 'missing'; end if;
  if r.version is distinct from expected then return 'conflict'; end if;
  if r.status in ('completed','refused') then return 'state'; end if;
  if r.subject = operator_id then raise insufficient_privilege; end if;
  if operation = 'claim' then
    if exists (select 1 from orbi_private.admin_roles a
      where a.account_id = r.assignee and a.role in ('owner','privacy')) then return 'claimed'; end if;
    r.assignee := operator_id;
    if r.status = 'received' then r.status := 'review'; end if;
  else
    if r.assignee is distinct from operator_id then raise insufficient_privilege; end if;
    if operation = 'release' then
      if r.status = 'running' then return 'state'; end if;
      r.assignee := null;
      r.verified_at := null;
      r.verified_email := null;
      r.status := 'received';
      r.failure := null;
    elsif operation = 'note' then
      r.note := btrim(coalesce(fields->>'note',''));
    elsif operation = 'refuse' then
      r.status := 'refused';
      r.verified_email := null;
      r.failure := null;
    elsif operation in ('verify','prepare','complete') then
      select lower(btrim(u.email)) into confirmed_email from auth.users u
        where u.id = r.subject and u.email_confirmed_at is not null;
      if operation = 'verify' then
        if r.status not in ('review','failed') or fields->>'confirmed' is distinct from 'true' then return 'state'; end if;
        if confirmed_email is null then return 'identity'; end if;
        r.verified_at := clock_timestamp();
        r.verified_email := confirmed_email;
        r.status := 'review';
        r.failure := null;
      elsif r.verified_at is null or confirmed_email is distinct from r.verified_email then
        r.status := 'failed';
        r.failure := 'identity';
        r.verified_at := null;
        r.verified_email := null;
      elsif operation = 'prepare' then
        if r.status not in ('review','failed') then return 'state'; end if;
        if r.kind = 'delete' then
          r.failure := case
            when (select deletion_enabled from orbi_private.privacy_settings) is not true then 'disabled'
            when exists (select 1 from orbi_private.admin_roles where account_id = r.subject) then 'operator_access'
            when exists (select 1 from orbi_private.team_projects where owner_id = r.subject) then 'owned_projects'
          end;
        end if;
        r.status := case when r.failure is null then 'running' else 'failed' end;
      else
        if r.status <> 'running' or fields->>'confirmed' is distinct from 'true' then return 'state'; end if;
        if r.kind = 'delete' then
          failure_code := orbi_private.privacy_remove(r.subject, confirmed_email);
          if failure_code is null then
            update orbi_private.privacy_requests set subject = null, verified_email = null, note = '', export_until = null,
              status = case when status in ('received','review','running','failed') then 'refused' else status end,
              failure = null, version = version + 1, updated_at = clock_timestamp()
            where subject = r.subject and id <> target;
            r.subject := null;
            r.verified_email := null;
            r.note := '';
          end if;
        else
          r.export_until := clock_timestamp() + interval '48 hours';
        end if;
        r.failure := failure_code;
        r.status := case when r.failure is null then 'completed' else 'failed' end;
      end if;
    else
      raise invalid_parameter_value;
    end if;
  end if;
  update orbi_private.privacy_requests set subject = r.subject, assignee = r.assignee, status = r.status,
    note = r.note, failure = r.failure, verified_at = r.verified_at, verified_email = r.verified_email,
    export_until = r.export_until, version = version + 1, updated_at = clock_timestamp()
    where id = target;
  insert into orbi_private.admin_events(request_id,actor,action,subject,result,reason,target_invoice)
    values(request_key,operator_id,'privacy_' || operation,r.subject,case when r.failure is null then 'done' else 'rejected' end,
      coalesce(r.failure,'completed'),target);
  return 'done';
end;
$$;

create function orbi_private.privacy_export(request_id uuid, part text, skip integer, file_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare actor uuid := auth.uid();
  result jsonb;
  offset_count integer := greatest(0, coalesce(skip, 0));
begin
  if actor is null then raise insufficient_privilege; end if;
  if not exists (
    select 1 from orbi_private.privacy_requests p join auth.users u on u.id = p.subject
    where p.id = request_id and p.subject = actor and p.kind in ('access','export')
      and p.status = 'completed' and p.verified_at is not null and p.export_until > statement_timestamp()
      and u.email_confirmed_at is not null and lower(btrim(u.email)) = p.verified_email
  ) then return null; end if;

  if part = 'core' then
    return jsonb_build_object('format',1,'generated_at',statement_timestamp(),
      'account',(select jsonb_build_object('id',u.id,'email',u.email,'email_confirmed_at',u.email_confirmed_at,
        'name',u.raw_user_meta_data->>'name') from auth.users u where u.id = actor),
      'personal_tasks',(select coalesce(jsonb_agg(to_jsonb(t) order by t.id),'[]'::jsonb) from public.orbi_tasks t where t.user_id = actor),
      'personal_projects',(select coalesce(jsonb_agg(to_jsonb(p) order by p.id),'[]'::jsonb) from public.orbi_projects p where p.user_id = actor),
      'personal_categories',(select coalesce(jsonb_agg(to_jsonb(c) order by c.id),'[]'::jsonb) from public.orbi_categories c where c.user_id = actor),
      'subscription',(select to_jsonb(s) from public.orbi_subscriptions s where s.user_id = actor),
      'plan_history',(select coalesce(jsonb_agg(to_jsonb(p) order by p.version),'[]'::jsonb) from public.orbi_plan_changes p where p.user_id = actor),
      'billing_simulated',(select to_jsonb(b) from orbi_private.billing_accounts b where b.member_id = actor),
      'documents_simulated',(select coalesce(jsonb_agg(to_jsonb(i) || jsonb_build_object('movements',(
        select coalesce(jsonb_agg(to_jsonb(m) order by m.id),'[]'::jsonb) from orbi_private.billing_movements m where m.invoice_id = i.id
      )) order by i.issued_at,i.id),'[]'::jsonb) from orbi_private.invoices i where i.account_id = actor),
      'shared_memberships',(select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name,
        'role',case when p.owner_id = actor then 'owner' else m.role end) order by p.id),'[]'::jsonb)
        from orbi_private.team_projects p left join orbi_private.team_members m on m.project_id = p.id and m.user_id = actor
        where p.owner_id = actor or m.user_id = actor),
      'privacy_requests',(select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'kind',p.kind,'status',p.status,
        'created_at',p.created_at,'export_until',p.export_until) order by p.created_at,p.id),'[]'::jsonb)
        from orbi_private.privacy_requests p where p.subject = actor));
  elsif part = 'tasks' then
    select jsonb_agg(to_jsonb(t) order by t.id) into result from (
      select t.id,t.project_id,t.title,t.notes,t.status,t.priority,t.due_date,t.created_at,
        t.created_by = actor as authored,t.assignee_id = actor as assigned
      from orbi_private.team_tasks t where (t.created_by = actor or t.assignee_id = actor)
        and orbi_private.team_role(t.project_id, actor) is not null
      order by t.id limit 101 offset offset_count
    ) t;
  elsif part = 'comments' then
    select jsonb_agg(to_jsonb(c) order by c.id) into result from (
      select c.id,c.task_id,c.body,c.created_at from orbi_private.team_comments c
      join orbi_private.team_tasks t on t.id = c.task_id
      where c.author_id = actor and orbi_private.team_role(t.project_id, actor) is not null
      order by c.id limit 101 offset offset_count
    ) c;
  elsif part in ('attachments','file') then
    if part = 'file' then
      return (select jsonb_build_object('filename',a.filename,'data',encode(a.content,'base64'))
        from orbi_private.team_attachments a join orbi_private.team_tasks t on t.id = a.task_id
        where a.id = file_id and a.added_by = actor and orbi_private.team_role(t.project_id, actor) is not null);
    end if;
    select jsonb_agg(to_jsonb(a) order by a.id) into result from (
      select a.id,a.task_id,a.filename,a.size_bytes,a.created_at from orbi_private.team_attachments a
      join orbi_private.team_tasks t on t.id = a.task_id
      where a.added_by = actor and orbi_private.team_role(t.project_id, actor) is not null
      order by a.id limit 101 offset offset_count
    ) a;
  else
    raise invalid_parameter_value;
  end if;
  return coalesce(result,'[]'::jsonb);
end;
$$;

create index privacy_team_task_author on orbi_private.team_tasks(created_by);
create index privacy_team_task_assignee on orbi_private.team_tasks(assignee_id);
create index privacy_team_comment_author on orbi_private.team_comments(author_id);
create index privacy_team_attachment_author on orbi_private.team_attachments(added_by);

create function public.orbi_campaign_read(target uuid default null, skip integer default 0) returns jsonb
language sql stable security invoker set search_path = '' as $$ select orbi_private.campaign_read(target,skip) $$;
create function public.orbi_campaign_write(operation text, target uuid, expected integer, request_key uuid, fields jsonb)
returns text language sql security invoker set search_path = '' as $$
  select orbi_private.campaign_write(operation,target,expected,request_key,fields)
$$;
create function public.orbi_active_campaigns() returns jsonb
language sql stable security invoker set search_path = '' as $$ select orbi_private.active_campaigns() $$;
create function public.orbi_privacy_submit(target uuid, requested text) returns uuid
language sql security invoker set search_path = '' as $$ select orbi_private.privacy_submit(target,requested) $$;
create function public.orbi_privacy_read(scope text, target uuid default null, filter_status text default null, skip integer default 0)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select orbi_private.privacy_read(scope,target,filter_status,skip)
$$;
create function public.orbi_privacy_write(operation text, target uuid, expected integer, request_key uuid, fields jsonb)
returns text language sql security invoker set search_path = '' as $$
  select orbi_private.privacy_write(operation,target,expected,request_key,fields)
$$;
create function public.orbi_privacy_export(request_id uuid, part text, skip integer default 0, file_id uuid default null)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select orbi_private.privacy_export(request_id,part,skip,file_id)
$$;

revoke all on function orbi_private.privacy_check_reentry(), orbi_private.privacy_remove(uuid,text),
  orbi_private.campaign_read(uuid,integer), orbi_private.campaign_write(text,uuid,integer,uuid,jsonb),
  orbi_private.active_campaigns(), orbi_private.privacy_submit(uuid,text), orbi_private.privacy_read(text,uuid,text,integer),
  orbi_private.privacy_write(text,uuid,integer,uuid,jsonb), orbi_private.privacy_export(uuid,text,integer,uuid),
  public.orbi_campaign_read(uuid,integer), public.orbi_campaign_write(text,uuid,integer,uuid,jsonb),
  public.orbi_active_campaigns(), public.orbi_privacy_submit(uuid,text), public.orbi_privacy_read(text,uuid,text,integer),
  public.orbi_privacy_write(text,uuid,integer,uuid,jsonb), public.orbi_privacy_export(uuid,text,integer,uuid)
  from public, anon, authenticated;
grant execute on function orbi_private.campaign_read(uuid,integer), orbi_private.campaign_write(text,uuid,integer,uuid,jsonb),
  orbi_private.privacy_submit(uuid,text), orbi_private.privacy_read(text,uuid,text,integer),
  orbi_private.privacy_write(text,uuid,integer,uuid,jsonb), orbi_private.privacy_export(uuid,text,integer,uuid),
  public.orbi_campaign_read(uuid,integer), public.orbi_campaign_write(text,uuid,integer,uuid,jsonb),
  public.orbi_privacy_submit(uuid,text), public.orbi_privacy_read(text,uuid,text,integer),
  public.orbi_privacy_write(text,uuid,integer,uuid,jsonb), public.orbi_privacy_export(uuid,text,integer,uuid) to authenticated;
grant execute on function orbi_private.active_campaigns(), public.orbi_active_campaigns() to authenticated;

notify pgrst, 'reload schema';
commit;
