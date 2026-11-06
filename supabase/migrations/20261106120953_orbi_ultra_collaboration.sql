-- Shared resources live outside the Data API's exposed schemas and the personal archive.
begin;

create table orbi_private.team_projects (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete restrict,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  created_at timestamptz not null default clock_timestamp()
);
create index orbi_team_owned on orbi_private.team_projects (owner_id);
create table orbi_private.team_members (
  project_id uuid not null references orbi_private.team_projects(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('editor', 'viewer')),
  primary key (project_id, user_id)
);
create index orbi_team_member_lookup on orbi_private.team_members (user_id, project_id);

create table orbi_private.team_invites (
  id uuid primary key,
  project_id uuid not null references orbi_private.team_projects(id) on delete cascade,
  created_by uuid not null,
  email text not null check (char_length(email) between 3 and 254),
  role text not null check (role in ('editor', 'viewer', 'transfer')),
  recipient_id uuid,
  expires_at timestamptz not null default clock_timestamp() + interval '7 days',
  accepted_by uuid,
  closed_at timestamptz,
  check ((role = 'transfer') = (recipient_id is not null))
);
create index orbi_team_invite_email on orbi_private.team_invites (email, expires_at) where closed_at is null;
create index orbi_team_invite_recipient on orbi_private.team_invites (recipient_id, expires_at) where closed_at is null;
create index orbi_team_invite_project on orbi_private.team_invites (project_id) where closed_at is null;

create table orbi_private.team_tasks (
  id uuid primary key,
  project_id uuid not null references orbi_private.team_projects(id) on delete cascade,
  created_by uuid not null,
  title text not null check (char_length(btrim(title)) between 1 and 160),
  notes text not null default '' check (char_length(notes) <= 3000),
  priority text not null default 'medium' check (priority in ('high', 'medium', 'low')),
  status text not null default 'todo' check (status in ('todo', 'doing', 'done')),
  due_date date,
  assignee_id uuid references auth.users(id) on delete set null,
  revision integer not null default 0 check (revision >= 0),
  created_at timestamptz not null default clock_timestamp()
);
create index orbi_team_task_board on orbi_private.team_tasks (project_id, created_at desc, id);
create table orbi_private.team_comments (
  id uuid primary key,
  task_id uuid not null references orbi_private.team_tasks(id) on delete cascade,
  author_id uuid references auth.users(id) on delete set null,
  mentioned_id uuid references auth.users(id) on delete set null,
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default clock_timestamp()
);
create index orbi_team_comment_thread on orbi_private.team_comments (task_id, created_at desc, id);
create index orbi_team_mention_inbox on orbi_private.team_comments (mentioned_id, created_at desc) where mentioned_id is not null;
create table orbi_private.team_attachments (
  id uuid primary key,
  task_id uuid not null references orbi_private.team_tasks(id) on delete cascade,
  added_by uuid references auth.users(id) on delete set null,
  filename text not null check (char_length(btrim(filename)) between 1 and 120 and filename !~ '[[:cntrl:]/\\]'),
  content bytea not null check (octet_length(content) between 1 and 524288),
  size_bytes integer generated always as (octet_length(content)) stored,
  created_at timestamptz not null default clock_timestamp()
);
create index orbi_team_attachment_task on orbi_private.team_attachments (task_id);

revoke all on orbi_private.team_projects, orbi_private.team_members, orbi_private.team_invites,
  orbi_private.team_tasks, orbi_private.team_comments, orbi_private.team_attachments from public, anon, authenticated;

create function orbi_private.team_is_ultra(person uuid) returns boolean
language sql stable security invoker set search_path = '' as $$
  select exists (select 1 from public.orbi_subscriptions s where s.user_id = person and s.plan = 'ultra')
$$;

create function orbi_private.team_role(project uuid, person uuid) returns text
language sql stable security invoker set search_path = '' as $$
  select case when p.owner_id = person then 'owner' else m.role end
  from orbi_private.team_projects p
    left join orbi_private.team_members m on m.project_id = p.id and m.user_id = person
  where p.id = project
$$;

create function orbi_private.team_label(person uuid) returns text
language sql stable security invoker set search_path = '' as $$
  select coalesce((
    select nullif(left(btrim(u.raw_user_meta_data->>'name'), 60), '') from auth.users u where u.id = person
  ), case when person is null then 'Conta indisponível' else 'Membro ' || left(person::text, 8) end)
$$;

create function orbi_private.team_read(project uuid, task uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  p orbi_private.team_projects;
  t orbi_private.team_tasks;
  access_role text;
  owner_ultra boolean;
  member_ultra boolean;
  confirmed_email text;
  members jsonb;
  result jsonb;
begin
  if actor is null then raise insufficient_privilege; end if;
  member_ultra := orbi_private.team_is_ultra(actor);
  select lower(btrim(u.email)) into confirmed_email from auth.users u
    where u.id = actor and u.email_confirmed_at is not null;

  if project is null and task is null then
    return jsonb_build_object('can_create', member_ultra,
      'projects', coalesce((select jsonb_agg(jsonb_build_object(
          'id', listed.id, 'name', listed.name, 'role', orbi_private.team_role(listed.id, actor),
          'owner_ultra', orbi_private.team_is_ultra(listed.owner_id)) order by lower(listed.name), listed.id)
        from orbi_private.team_projects listed where listed.owner_id = actor or exists (
          select 1 from orbi_private.team_members m where m.project_id = listed.id and m.user_id = actor
        )), '[]'::jsonb),
      'invites', coalesce((select jsonb_agg(to_jsonb(i) order by i.expires_at, i.id) from (
        select i.id, i.role, i.expires_at, listed.name as project_name,
          (i.role = 'transfer' or orbi_private.team_is_ultra(listed.owner_id)) and member_ultra as can_accept
        from orbi_private.team_invites i join orbi_private.team_projects listed on listed.id = i.project_id
        where i.closed_at is null and i.expires_at > statement_timestamp() and i.created_by = listed.owner_id
          and ((i.role = 'transfer' and i.recipient_id = actor) or (i.role <> 'transfer' and i.email = confirmed_email))
        order by i.expires_at, i.id limit 50
      ) i), '[]'::jsonb),
      'mentions', coalesce((select jsonb_agg(to_jsonb(m) order by m.created_at desc, m.task_id) from (
        select mentioned_task.id as task_id, mentioned_task.title, listed.id as project_id, listed.name as project_name, c.created_at
        from orbi_private.team_comments c join orbi_private.team_tasks mentioned_task on mentioned_task.id = c.task_id
          join orbi_private.team_projects listed on listed.id = mentioned_task.project_id
        where c.mentioned_id = actor and orbi_private.team_role(listed.id, actor) is not null
        order by c.created_at desc, c.id desc limit 20
      ) m), '[]'::jsonb));
  end if;

  select * into p from orbi_private.team_projects where id = project;
  access_role := orbi_private.team_role(project, actor);
  if access_role is null then return null; end if;
  owner_ultra := orbi_private.team_is_ultra(p.owner_id);

  select jsonb_agg(jsonb_build_object('id', r.id, 'name', orbi_private.team_label(r.id), 'role', r.role,
    'ultra', orbi_private.team_is_ultra(r.id),
    'assigned', (select count(*) from orbi_private.team_tasks a where a.project_id = p.id and a.assignee_id = r.id),
    'done', (select count(*) from orbi_private.team_tasks a where a.project_id = p.id and a.assignee_id = r.id and a.status = 'done')
  ) order by (r.role <> 'owner'), r.id) into members from (
    select p.owner_id as id, 'owner'::text as role
    union all select m.user_id, m.role from orbi_private.team_members m where m.project_id = p.id
  ) r;

  result := jsonb_build_object('id', p.id, 'name', p.name, 'role', access_role,
    'owner_ultra', owner_ultra, 'can_edit', owner_ultra and member_ultra and access_role in ('owner','editor'),
    'members', members);
  if task is null then
    return result || jsonb_build_object(
      'tasks', coalesce((select jsonb_agg(to_jsonb(board) order by board.created_at desc, board.id) from (
        select id, title, priority, status, due_date, assignee_id, revision, created_at
        from orbi_private.team_tasks where project_id = p.id
      ) board), '[]'::jsonb),
      'invites', case when access_role = 'owner' then coalesce((
        select jsonb_agg(jsonb_build_object('id', i.id, 'email', i.email, 'role', i.role,
          'expires_at', i.expires_at) order by i.expires_at, i.id)
        from orbi_private.team_invites i where i.project_id = p.id and i.closed_at is null
          and i.expires_at > statement_timestamp()
      ), '[]'::jsonb) else '[]'::jsonb end);
  end if;

  select * into t from orbi_private.team_tasks where id = task and project_id = p.id;
  if not found then return null; end if;
  return result || jsonb_build_object(
    'task', jsonb_build_object('id', t.id, 'title', t.title, 'notes', t.notes, 'priority', t.priority,
      'status', t.status, 'due_date', t.due_date, 'assignee_id', t.assignee_id, 'revision', t.revision),
    'comments', coalesce((select jsonb_agg(jsonb_build_object(
      'id', c.id, 'author', orbi_private.team_label(c.author_id), 'body', c.body, 'created_at', c.created_at,
      'mention', case when c.mentioned_id is not null then orbi_private.team_label(c.mentioned_id) end)
      order by c.created_at desc, c.id desc)
      from orbi_private.team_comments c where c.task_id = t.id), '[]'::jsonb),
    'attachments', coalesce((select jsonb_agg(jsonb_build_object(
      'id', a.id, 'filename', a.filename, 'size_bytes', a.size_bytes) order by a.created_at, a.id)
      from orbi_private.team_attachments a where a.task_id = t.id), '[]'::jsonb));
end;
$$;

create function orbi_private.team_write(operation text, target uuid, fields jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  p orbi_private.team_projects;
  t orbi_private.team_tasks;
  i orbi_private.team_invites;
  requested_id uuid := (fields->>'id')::uuid;
  member_id uuid := (fields->>'member')::uuid;
  access_role text;
  new_role text := fields->>'role';
  address text := lower(btrim(fields->>'email'));
  owner_ultra boolean;
  actor_ultra boolean;
  bytes bytea;
begin
  if actor is null then raise insufficient_privilege; end if;
  if target is null or operation is null or jsonb_typeof(fields) is distinct from 'object'
    or pg_column_size(fields) > 740000 then raise invalid_parameter_value; end if;

  if operation = 'create_project' then
    perform pg_advisory_xact_lock(hashtextextended(actor::text, 0));
    if not orbi_private.team_is_ultra(actor) then raise insufficient_privilege; end if;
    if exists(select 1 from orbi_private.team_projects where id = target and owner_id = actor) then return target; end if;
    if (select count(*) from orbi_private.team_projects where owner_id = actor) +
      (select count(*) from orbi_private.team_members where user_id = actor) >= 50
      then raise exception using errcode = '54000', message = 'Team project limit'; end if;
    insert into orbi_private.team_projects(id, owner_id, name) values(target, actor, btrim(fields->>'name'));
    return target;
  end if;

  if operation = 'accept' then
    select * into i from orbi_private.team_invites where id = target;
    if not found then raise insufficient_privilege; end if;
    select * into p from orbi_private.team_projects where id = i.project_id for update;
    if not found then raise insufficient_privilege; end if;
    select * into i from orbi_private.team_invites where id = target;
    if i.accepted_by = actor and orbi_private.team_role(p.id, actor) is not null then return p.id; end if;
    if i.closed_at is not null or i.expires_at <= clock_timestamp() or i.created_by <> p.owner_id or actor = p.owner_id
      then raise insufficient_privilege; end if;
    if i.role = 'transfer' then
      if i.recipient_id is distinct from actor or orbi_private.team_role(p.id, actor) is null
        then raise insufficient_privilege; end if;
    elsif not exists (select 1 from auth.users u where u.id = actor and u.email_confirmed_at is not null
      and lower(btrim(u.email)) = i.email) then raise insufficient_privilege;
    end if;
    perform pg_advisory_xact_lock(hashtextextended(actor::text, 0));
    -- SHARE conflicts with a concurrent change of plan. Lock both rows in UUID order.
    perform s.user_id from public.orbi_subscriptions s
      where s.user_id in (p.owner_id, actor) order by s.user_id for share;
    if not orbi_private.team_is_ultra(actor) then raise insufficient_privilege; end if;
    if i.role = 'transfer' then
      delete from orbi_private.team_members where project_id = p.id and user_id = actor;
      insert into orbi_private.team_members(project_id, user_id, role) values (p.id, p.owner_id, 'editor');
      update orbi_private.team_projects set owner_id = actor where id = p.id;
      update orbi_private.team_invites set closed_at = clock_timestamp()
        where project_id = p.id and closed_at is null and id <> i.id;
    else
      if not orbi_private.team_is_ultra(p.owner_id) then raise insufficient_privilege; end if;
      if exists (select 1 from orbi_private.team_members m where m.project_id = p.id and m.user_id = actor)
        then raise exception using errcode = '23505', message = 'Already a member'; end if;
      if (select count(*) from orbi_private.team_projects where owner_id = actor) +
        (select count(*) from orbi_private.team_members where user_id = actor) >= 50
        or (select count(*) from orbi_private.team_members where project_id = p.id) >= 19
        then raise exception using errcode = '54000', message = 'Team member limit'; end if;
      insert into orbi_private.team_members(project_id, user_id, role) values (p.id, actor, i.role);
    end if;
    update orbi_private.team_invites set accepted_by = actor, closed_at = clock_timestamp() where id = i.id;
    return p.id;
  end if;

  if operation in ('update_task', 'comment', 'attach') then
    select * into t from orbi_private.team_tasks where id = target;
    if not found then raise insufficient_privilege; end if;
    select * into p from orbi_private.team_projects where id = t.project_id for update;
    select * into t from orbi_private.team_tasks where id = target;
  else
    select * into p from orbi_private.team_projects where id = target for update;
  end if;
  access_role := orbi_private.team_role(p.id, actor);
  if access_role is null then raise insufficient_privilege; end if;
  perform s.user_id from public.orbi_subscriptions s
    where s.user_id in (p.owner_id, actor) order by s.user_id for share;
  owner_ultra := orbi_private.team_is_ultra(p.owner_id);
  actor_ultra := orbi_private.team_is_ultra(actor);

  if operation in ('invite', 'revoke_invite', 'change_role', 'remove_member', 'transfer') and access_role <> 'owner'
    then raise insufficient_privilege; end if;
  if operation in ('invite', 'change_role') and not owner_ultra then raise insufficient_privilege; end if;

  if operation = 'revoke_invite' then
    update orbi_private.team_invites set closed_at = clock_timestamp()
      where id = requested_id and project_id = p.id and closed_at is null;
    return p.id;
  elsif operation in ('leave', 'remove_member') then
    if operation = 'leave' then member_id := actor; end if;
    if member_id is null or member_id = p.owner_id then raise insufficient_privilege; end if;
    delete from orbi_private.team_members where project_id = p.id and user_id = member_id;
    update orbi_private.team_tasks set assignee_id = null, revision = revision + 1
      where project_id = p.id and assignee_id = member_id;
    update orbi_private.team_invites pending set closed_at = clock_timestamp()
      where pending.project_id = p.id and pending.closed_at is null and (
        pending.recipient_id = member_id or pending.email = (select lower(btrim(u.email)) from auth.users u where u.id = member_id)
      );
    return p.id;
  elsif operation = 'change_role' then
    if new_role is null or new_role not in ('editor','viewer') then raise invalid_parameter_value; end if;
    update orbi_private.team_members set role = new_role where project_id = p.id and user_id = member_id;
    if not found then raise insufficient_privilege; end if;
    return p.id;
  elsif operation in ('invite', 'transfer') then
    if exists(select 1 from orbi_private.team_invites where id = requested_id and project_id = p.id and created_by = actor)
      then return p.id; end if;
    if operation = 'transfer' then
      if member_id = actor or orbi_private.team_role(p.id, member_id) is null
        or not orbi_private.team_is_ultra(member_id) then raise insufficient_privilege; end if;
      select lower(btrim(u.email)) into address from auth.users u where u.id = member_id and u.email_confirmed_at is not null;
      new_role := 'transfer';
    elsif new_role is null or new_role not in ('editor','viewer') then raise invalid_parameter_value;
    else
      member_id := null;
      if exists(select 1 from auth.users u where lower(btrim(u.email)) = address
        and orbi_private.team_role(p.id, u.id) is not null) then
        raise exception using errcode = '23505', message = 'Already a member';
      end if;
    end if;
    if address is null or address !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' or char_length(address) > 254
      then raise invalid_parameter_value; end if;
    if exists(select 1 from orbi_private.team_invites pending where pending.project_id = p.id and pending.email = address
      and (pending.role = 'transfer') = (new_role = 'transfer') and pending.closed_at is null and pending.expires_at > clock_timestamp())
      then raise exception using errcode = '23505', message = 'Active invitation'; end if;
    if (select count(*) from orbi_private.team_invites where project_id = p.id
      and closed_at is null and expires_at > clock_timestamp()) >= 20
      then raise exception using errcode = '54000', message = 'Team invitation limit'; end if;
    insert into orbi_private.team_invites (id, project_id, created_by, email, role, recipient_id)
      values (requested_id, p.id, actor, address, new_role, member_id);
    return p.id;
  end if;

  if not owner_ultra or not actor_ultra or access_role not in ('owner','editor')
    then raise insufficient_privilege; end if;

  if operation = 'create_task' then
    if exists(select 1 from orbi_private.team_tasks where id = requested_id and project_id = p.id and created_by = actor)
      then return requested_id; end if;
    if member_id is not null and orbi_private.team_role(p.id, member_id) is null then raise insufficient_privilege; end if;
    if (select count(*) from orbi_private.team_tasks where project_id = p.id) >= 500
      then raise exception using errcode = '54000', message = 'Team task limit'; end if;
    insert into orbi_private.team_tasks (id, project_id, created_by, title, assignee_id)
      values (requested_id, p.id, actor, btrim(fields->>'title'), member_id);
    return requested_id;
  elsif operation = 'update_task' then
    if fields->>'due_date' is not null and fields->>'due_date' !~ '^\d{4}-\d{2}-\d{2}$'
      then raise invalid_parameter_value; end if;
    if fields ? 'member' and member_id is not null and orbi_private.team_role(p.id, member_id) is null
      then raise insufficient_privilege; end if;
    update orbi_private.team_tasks set title = coalesce(btrim(fields->>'title'), t.title),
      notes = coalesce(btrim(fields->>'notes'), t.notes), status = coalesce(fields->>'status', t.status),
      priority = coalesce(fields->>'priority', t.priority),
      due_date = case when fields ? 'due_date' then (fields->>'due_date')::date else t.due_date end,
      assignee_id = case when fields ? 'member' then member_id else t.assignee_id end,
      revision = t.revision + 1
      where id = t.id and revision = (fields->>'revision')::integer;
    if not found then raise exception using errcode = '40001', message = 'Task changed'; end if;
    return t.id;
  elsif operation = 'comment' then
    if exists(select 1 from orbi_private.team_comments where id = requested_id and task_id = t.id and author_id = actor)
      then return t.id; end if;
    if member_id is not null and orbi_private.team_role(p.id, member_id) is null then raise insufficient_privilege; end if;
    if (select count(*) from orbi_private.team_comments where task_id = t.id) >= 100
      then raise exception using errcode = '54000', message = 'Team comment limit'; end if;
    insert into orbi_private.team_comments (id, task_id, author_id, mentioned_id, body)
      values (requested_id, t.id, actor, member_id, btrim(fields->>'body'));
    return t.id;
  elsif operation = 'attach' then
    if exists(select 1 from orbi_private.team_attachments where id = requested_id and task_id = t.id and added_by = actor)
      then return t.id; end if;
    if coalesce(length(fields->>'data'), 0) not between 4 and 699052 then raise invalid_parameter_value; end if;
    bytes := decode(fields->>'data', 'base64');
    if (select count(*) from orbi_private.team_attachments where task_id = t.id) >= 5
      or (select coalesce(sum(a.size_bytes), 0) from orbi_private.team_attachments a
        join orbi_private.team_tasks related on related.id = a.task_id where related.project_id = p.id) + octet_length(bytes) > 8388608
      then raise exception using errcode = '54000', message = 'Team attachment limit'; end if;
    insert into orbi_private.team_attachments (id, task_id, added_by, filename, content)
      values (requested_id, t.id, actor, btrim(fields->>'filename'), bytes);
    return t.id;
  end if;
  raise invalid_parameter_value;
end;
$$;

create function orbi_private.team_download(file_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare actor uuid := auth.uid();
begin
  if actor is null then raise insufficient_privilege; end if;
  return (select jsonb_build_object('filename', a.filename, 'data', encode(a.content, 'base64'))
    from orbi_private.team_attachments a join orbi_private.team_tasks t on t.id = a.task_id
    where a.id = file_id and orbi_private.team_role(t.project_id, actor) is not null);
end;
$$;

create function public.orbi_team_read(project uuid default null, task uuid default null) returns jsonb
language sql stable security invoker set search_path = '' as $$ select orbi_private.team_read(project, task) $$;
create function public.orbi_team_write(operation text, target uuid, fields jsonb default '{}'::jsonb) returns uuid
language sql security invoker set search_path = '' as $$ select orbi_private.team_write(operation, target, fields) $$;
create function public.orbi_team_download(file_id uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$ select orbi_private.team_download(file_id) $$;

revoke all on function orbi_private.team_is_ultra(uuid), orbi_private.team_role(uuid, uuid),
  orbi_private.team_label(uuid), orbi_private.team_read(uuid, uuid), orbi_private.team_write(text, uuid, jsonb),
  orbi_private.team_download(uuid), public.orbi_team_read(uuid, uuid), public.orbi_team_write(text, uuid, jsonb),
  public.orbi_team_download(uuid) from public, anon, authenticated;
grant execute on function orbi_private.team_read(uuid, uuid), orbi_private.team_write(text, uuid, jsonb),
  orbi_private.team_download(uuid), public.orbi_team_read(uuid, uuid), public.orbi_team_write(text, uuid, jsonb),
  public.orbi_team_download(uuid) to authenticated;

notify pgrst, 'reload schema';
commit;
