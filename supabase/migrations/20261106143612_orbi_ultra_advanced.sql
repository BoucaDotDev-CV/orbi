begin;

alter table orbi_private.team_projects add column automation_revision integer not null default 0;
alter table orbi_private.team_tasks add unique (project_id, id);

create table orbi_private.team_dependencies (
  project_id uuid not null,
  task_id uuid not null,
  prerequisite_id uuid not null,
  primary key (project_id, task_id, prerequisite_id),
  foreign key (project_id, task_id) references orbi_private.team_tasks (project_id, id) on delete cascade,
  foreign key (project_id, prerequisite_id) references orbi_private.team_tasks (project_id, id) on delete cascade,
  check (task_id <> prerequisite_id)
);
create index team_dependency_reverse on orbi_private.team_dependencies (project_id, prerequisite_id);

create table orbi_private.team_automations (
  id uuid primary key,
  project_id uuid not null,
  source_id uuid not null,
  target_id uuid not null,
  enabled boolean not null default true,
  unique (project_id, source_id, target_id),
  foreign key (project_id, source_id) references orbi_private.team_tasks (project_id, id) on delete cascade,
  foreign key (project_id, target_id) references orbi_private.team_tasks (project_id, id) on delete cascade,
  check (source_id <> target_id)
);
create index team_automation_target on orbi_private.team_automations (project_id, target_id);

create table orbi_private.team_automation_runs (
  id bigint generated always as identity primary key,
  project_id uuid not null references orbi_private.team_projects(id) on delete cascade,
  rule_id uuid not null,
  source_id uuid not null,
  target_id uuid not null,
  source_revision integer not null,
  outcome text not null check (outcome in ('started', 'blocked', 'unchanged')),
  occurred_at timestamptz not null default clock_timestamp(),
  unique (rule_id, source_id, source_revision)
);
create index team_automation_history on orbi_private.team_automation_runs (project_id, id desc);

alter table orbi_private.team_dependencies enable row level security;
alter table orbi_private.team_automations enable row level security;
alter table orbi_private.team_automation_runs enable row level security;
revoke all on orbi_private.team_dependencies, orbi_private.team_automations,
  orbi_private.team_automation_runs from public, anon, authenticated;

create function orbi_private.team_task_blocked(project uuid, task uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists (
    select 1 from orbi_private.team_dependencies d
    join orbi_private.team_tasks t on t.project_id = d.project_id and t.id = d.prerequisite_id
    where d.project_id = project and d.task_id = task and t.status <> 'done'
  )
$$;

-- Task state changes and changes to dependencies or rules hold the same project row lock.
create function orbi_private.team_check_task_status() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status = 'done' and orbi_private.team_task_blocked(new.project_id, new.id) then
    raise exception using errcode = 'P0411', message = 'Unfinished prerequisites';
  end if;
  if old.status = 'done' and exists (
    select 1 from orbi_private.team_dependencies d
    join orbi_private.team_tasks t on t.project_id = d.project_id and t.id = d.task_id
    where d.project_id = new.project_id and d.prerequisite_id = new.id and t.status = 'done'
  ) then raise exception using errcode = 'P0412', message = 'Completed dependent tasks'; end if;
  return new;
end;
$$;

create trigger team_check_task_status before update of status on orbi_private.team_tasks
  for each row when (old.status is distinct from new.status)
  execute function orbi_private.team_check_task_status();

create function orbi_private.team_on_task_completed() returns trigger
language plpgsql set search_path = '' as $$
declare
  rule orbi_private.team_automations;
  outcome text;
  run_id bigint;
begin
  -- The authenticated task writer has locked the project and validated both plans.
  if not exists (select 1 from orbi_private.team_projects p
      where p.id = new.project_id and orbi_private.team_is_ultra(p.owner_id)) then return null; end if;

  for rule in select * from orbi_private.team_automations
      where project_id = new.project_id and source_id = new.id and enabled order by id loop
    select case
      when t.status <> 'todo' then 'unchanged'
      when orbi_private.team_task_blocked(t.project_id, t.id) then 'blocked'
      else 'started' end into outcome
    from orbi_private.team_tasks t where t.project_id = rule.project_id and t.id = rule.target_id;

    insert into orbi_private.team_automation_runs(project_id, rule_id, source_id, target_id, source_revision, outcome)
      values (rule.project_id, rule.id, new.id, rule.target_id, new.revision, outcome)
      on conflict (rule_id, source_id, source_revision) do nothing returning id into run_id;
    if run_id is not null and outcome = 'started' then
      update orbi_private.team_tasks set status = 'doing', revision = revision + 1
        where project_id = rule.project_id and id = rule.target_id and status = 'todo';
    end if;
  end loop;

  if run_id is not null then
    delete from orbi_private.team_automation_runs h where h.project_id = new.project_id and h.id < (
      select cutoff.id from orbi_private.team_automation_runs cutoff where cutoff.project_id = new.project_id
      order by cutoff.id desc offset 99 limit 1
    );
  end if;
  return null;
end;
$$;

create trigger team_on_task_completed after update of status on orbi_private.team_tasks
  for each row when (old.status <> 'done' and new.status = 'done')
  execute function orbi_private.team_on_task_completed();

create function orbi_private.team_advanced_write(operation text, target uuid, fields jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  p orbi_private.team_projects;
  t orbi_private.team_tasks;
  other orbi_private.team_tasks;
  access_role text;
  expected integer;
  rule_id uuid;
  dependency boolean := operation in ('add_dependency', 'remove_dependency');
begin
  if actor is null then raise insufficient_privilege; end if;
  if target is null or jsonb_typeof(fields) is distinct from 'object' or pg_column_size(fields) > 1024
    then raise invalid_parameter_value; end if;
  expected := (fields->>'revision')::integer;
  if dependency then
    select * into p from orbi_private.team_projects where id = (
      select project_id from orbi_private.team_tasks where id = target
    ) for update;
  else
    select * into p from orbi_private.team_projects where id = target for update;
  end if;
  access_role := orbi_private.team_role(p.id, actor);
  if access_role is null or access_role = 'viewer' or (not dependency and access_role <> 'owner')
    then raise insufficient_privilege; end if;
  perform s.user_id from public.orbi_subscriptions s
    where s.user_id in (p.owner_id, actor) order by s.user_id for share;
  if not orbi_private.team_is_ultra(p.owner_id) or not orbi_private.team_is_ultra(actor)
    then raise insufficient_privilege; end if;

  if dependency then
    select * into t from orbi_private.team_tasks where project_id = p.id and id = target;
    select * into other from orbi_private.team_tasks where project_id = p.id and id = (fields->>'related')::uuid;
    if t.id is null or other.id is null then raise invalid_parameter_value; end if;
    if expected is distinct from t.revision then raise exception using errcode = '40001', message = 'Task changed'; end if;
    if operation = 'add_dependency' then
      if exists (
        with recursive prerequisites(id) as (
          select other.id
          union
          select d.prerequisite_id from prerequisites r join orbi_private.team_dependencies d
            on d.project_id = p.id and d.task_id = r.id
        ) select 1 from prerequisites where id = t.id
      ) then raise exception using errcode = 'P0410', message = 'Circular dependency'; end if;
      if t.status = 'done' and other.status <> 'done' then
        raise exception using errcode = 'P0411', message = 'Unfinished prerequisites';
      end if;
      if exists (select 1 from orbi_private.team_dependencies d
        where d.project_id = p.id and d.task_id = t.id and d.prerequisite_id = other.id) then return t.id; end if;
      if (select count(*) from orbi_private.team_dependencies where project_id = p.id and task_id = t.id) >= 20
        then raise exception using errcode = '54000', message = 'Task dependency limit'; end if;
      insert into orbi_private.team_dependencies values (p.id, t.id, other.id);
    else
      delete from orbi_private.team_dependencies
        where project_id = p.id and task_id = t.id and prerequisite_id = other.id;
      if not found then return t.id; end if;
    end if;
    update orbi_private.team_tasks set revision = t.revision + 1 where id = t.id;
    return t.id;
  end if;

  if expected is distinct from p.automation_revision then
    raise exception using errcode = 'P0414', message = 'Automation configuration changed';
  end if;
  rule_id := (fields->>'id')::uuid;
  if operation = 'create_rule' then
    select * into t from orbi_private.team_tasks where project_id = p.id and id = (fields->>'source')::uuid;
    select * into other from orbi_private.team_tasks where project_id = p.id and id = (fields->>'related')::uuid;
    if t.id is null or other.id is null or t.id = other.id or rule_id is null then raise invalid_parameter_value; end if;
    if exists (select 1 from orbi_private.team_automations r
        where r.project_id = p.id and r.source_id = t.id and r.target_id = other.id) then
      raise exception using errcode = 'P0413', message = 'Automation already exists';
    end if;
    if (select count(*) from orbi_private.team_automations where project_id = p.id) >= 30
      then raise exception using errcode = '54000', message = 'Project automation limit'; end if;
    insert into orbi_private.team_automations(id, project_id, source_id, target_id)
      values (rule_id, p.id, t.id, other.id);
  elsif operation = 'remove_rule' then
    delete from orbi_private.team_automations where project_id = p.id and id = rule_id;
    if not found then return p.id; end if;
  elsif operation in ('pause_rule', 'resume_rule') then
    update orbi_private.team_automations set enabled = (operation = 'resume_rule')
      where project_id = p.id and id = rule_id and enabled is distinct from (operation = 'resume_rule');
    if not found then return p.id; end if;
  else
    raise invalid_parameter_value;
  end if;
  update orbi_private.team_projects set automation_revision = p.automation_revision + 1 where id = p.id;
  return p.id;
end;
$$;

create function orbi_private.team_advanced_read(project uuid, task uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare result jsonb := orbi_private.team_read(project, task);
begin
  if project is null or result is null then return result; end if;
  if task is null then
    return result || jsonb_build_object(
      'blocked_tasks', coalesce((select jsonb_agg(distinct d.task_id) from orbi_private.team_dependencies d
        join orbi_private.team_tasks t on t.project_id = d.project_id and t.id = d.prerequisite_id
        where d.project_id = project and t.status <> 'done'), '[]'::jsonb),
      'automation_revision', (select automation_revision from orbi_private.team_projects where id = project),
      'rules', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'source_id', r.source_id,
        'target_id', r.target_id, 'enabled', r.enabled) order by r.id)
        from orbi_private.team_automations r where r.project_id = project), '[]'::jsonb),
      'runs', coalesce((select jsonb_agg(jsonb_build_object('id', h.id::text, 'source_id', h.source_id, 'target_id', h.target_id,
        'outcome', h.outcome, 'occurred_at', h.occurred_at) order by h.id desc) from (
          select * from orbi_private.team_automation_runs where project_id = project order by id desc limit 30
        ) h), '[]'::jsonb));
  end if;

  return result || jsonb_build_object('dependencies', coalesce((
    select jsonb_agg(jsonb_build_object('id', t.id, 'title', t.title, 'status', t.status) order by t.title, t.id)
    from orbi_private.team_dependencies d
    join orbi_private.team_tasks t on t.project_id = d.project_id and t.id = d.prerequisite_id
    where d.project_id = project and d.task_id = task
  ), '[]'::jsonb), 'candidates', case when (result->>'can_edit')::boolean then coalesce((
    select jsonb_agg(jsonb_build_object('id', t.id, 'title', t.title, 'status', t.status) order by t.title, t.id)
    from orbi_private.team_tasks t where t.project_id = project and t.id <> task and not exists (
      select 1 from orbi_private.team_dependencies d where d.project_id = project
        and d.task_id = task and d.prerequisite_id = t.id
    )
  ), '[]'::jsonb) else '[]'::jsonb end);
end;
$$;

create or replace function public.orbi_team_read(project uuid default null, task uuid default null) returns jsonb
language sql stable security invoker set search_path = '' as $$ select orbi_private.team_advanced_read(project, task) $$;
create or replace function public.orbi_team_write(operation text, target uuid, fields jsonb default '{}'::jsonb) returns uuid
language sql security invoker set search_path = '' as $$
  select case when operation in ('add_dependency','remove_dependency','create_rule','remove_rule','pause_rule','resume_rule')
    then orbi_private.team_advanced_write(operation, target, fields)
    else orbi_private.team_write(operation, target, fields)
  end
$$;

revoke all on function orbi_private.team_task_blocked(uuid, uuid), orbi_private.team_check_task_status(),
  orbi_private.team_on_task_completed(), orbi_private.team_advanced_read(uuid, uuid),
  orbi_private.team_advanced_write(text, uuid, jsonb) from public, anon, authenticated;
grant execute on function orbi_private.team_advanced_read(uuid, uuid),
  orbi_private.team_advanced_write(text, uuid, jsonb) to authenticated;

notify pgrst, 'reload schema';
commit;
