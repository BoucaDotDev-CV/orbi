-- Orbi prototype. Apply once with the Supabase SQL Editor as the database owner.
-- No service-role key, billing tables, public task access, or auth schema changes.
begin;

create table public.orbi_projects (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 name text not null check (char_length(btrim(name)) between 1 and 60),
 created_at timestamptz not null default now(),
 unique(id,user_id)
);
create table public.orbi_categories (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 name text not null check (char_length(btrim(name)) between 1 and 40),
 created_at timestamptz not null default now(),
 unique(user_id,name)
);

create function public.orbi_valid_checklist(items jsonb) returns boolean
language sql immutable security invoker set search_path = '' as $$
 select case when jsonb_typeof(items) <> 'array' then false else
 jsonb_array_length(items) <= 30 and not exists (
  select 1 from jsonb_array_elements(items) item
  where jsonb_typeof(item) <> 'object'
   or coalesce(jsonb_typeof(item->'title'),'null') <> 'string'
   or coalesce(char_length(btrim(item->>'title')),0) not between 1 and 160
   or coalesce(jsonb_typeof(item->'done'),'null') <> 'boolean'
   or coalesce(item->>'id','') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
 ) end;
$$;
revoke all on function public.orbi_valid_checklist(jsonb) from public, anon;
grant execute on function public.orbi_valid_checklist(jsonb) to authenticated;

create table public.orbi_tasks (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 title text not null check (char_length(btrim(title)) between 1 and 160),
 notes text not null default '' check (char_length(notes) <= 3000),
 category text not null default 'Pessoal' check (char_length(btrim(category)) between 1 and 40),
 priority text not null default 'medium' check (priority in ('high','medium','low')),
 status text not null default 'todo' check (status in ('todo','doing','done')),
 due_date date,
 project_id uuid,
 recurrence text not null default 'none' check (recurrence in ('none','daily','weekly')),
 recurrence_spawned boolean not null default false,
 checklist jsonb not null default '[]'::jsonb check (public.orbi_valid_checklist(checklist)),
 created_at timestamptz not null default now(),
 completed_at timestamptz,
 foreign key(project_id,user_id) references public.orbi_projects(id,user_id),
 check ((status = 'done' and completed_at is not null) or (status <> 'done' and completed_at is null))
);
create index orbi_tasks_user_due_idx on public.orbi_tasks(user_id,due_date);
create index orbi_tasks_user_project_idx on public.orbi_tasks(user_id,project_id);
create index orbi_projects_user_idx on public.orbi_projects(user_id);

alter table public.orbi_tasks enable row level security;
alter table public.orbi_projects enable row level security;
alter table public.orbi_categories enable row level security;

revoke all on public.orbi_tasks,public.orbi_projects,public.orbi_categories from anon,authenticated;
grant select,insert,update,delete on public.orbi_tasks,public.orbi_projects,public.orbi_categories to authenticated;
-- Explicit grants support installations that no longer expose new tables by default.
grant usage on schema public to authenticated;

create policy orbi_tasks_select on public.orbi_tasks for select to authenticated using ((select auth.uid()) = user_id);
create policy orbi_tasks_insert on public.orbi_tasks for insert to authenticated with check ((select auth.uid()) = user_id);
create policy orbi_tasks_update on public.orbi_tasks for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy orbi_tasks_delete on public.orbi_tasks for delete to authenticated using ((select auth.uid()) = user_id);
create policy orbi_projects_select on public.orbi_projects for select to authenticated using ((select auth.uid()) = user_id);
create policy orbi_projects_insert on public.orbi_projects for insert to authenticated with check ((select auth.uid()) = user_id);
create policy orbi_projects_update on public.orbi_projects for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy orbi_projects_delete on public.orbi_projects for delete to authenticated using ((select auth.uid()) = user_id);
create policy orbi_categories_select on public.orbi_categories for select to authenticated using ((select auth.uid()) = user_id);
create policy orbi_categories_insert on public.orbi_categories for insert to authenticated with check ((select auth.uid()) = user_id);
create policy orbi_categories_update on public.orbi_categories for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy orbi_categories_delete on public.orbi_categories for delete to authenticated using ((select auth.uid()) = user_id);

-- Serialize inserts for one account to enforce the prototype's bounded workspace.
create function public.orbi_check_quota() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare item_count integer; item_limit integer;
begin
 if auth.uid() is null or new.user_id <> auth.uid() then raise exception 'Authentication required'; end if;
 perform pg_advisory_xact_lock(hashtextextended(new.user_id::text,0));
 if tg_table_name = 'orbi_tasks' then
  select count(*) into item_count from public.orbi_tasks where user_id=auth.uid(); item_limit:=500;
 elsif tg_table_name = 'orbi_projects' then
  select count(*) into item_count from public.orbi_projects where user_id=auth.uid(); item_limit:=50;
 else
  select count(*) into item_count from public.orbi_categories where user_id=auth.uid(); item_limit:=40;
 end if;
 -- ON CONFLICT DO NOTHING still invokes this trigger; allow an existing own ID.
 if item_count >= item_limit then
  if tg_table_name='orbi_tasks' then
   if exists(select 1 from public.orbi_tasks where id=new.id and user_id=auth.uid()) then return new; end if;
  elsif tg_table_name='orbi_projects' then
   if exists(select 1 from public.orbi_projects where id=new.id and user_id=auth.uid()) then return new; end if;
  else
   if exists(select 1 from public.orbi_categories where name=new.name and user_id=auth.uid()) then return new; end if;
  end if;
  raise exception 'Workspace limit reached';
 end if;
 return new;
end;
$$;
revoke all on function public.orbi_check_quota() from public, anon;
create trigger orbi_tasks_quota before insert on public.orbi_tasks for each row execute function public.orbi_check_quota();
create trigger orbi_projects_quota before insert on public.orbi_projects for each row execute function public.orbi_check_quota();
create trigger orbi_categories_quota before insert on public.orbi_categories for each row execute function public.orbi_check_quota();

-- Row lock + sticky flag prevent duplicate recurrence after retries or reopening.
create function public.orbi_complete_task(task_id uuid) returns void
language plpgsql security invoker set search_path = '' as $$
declare task public.orbi_tasks; steps jsonb;
begin
 if auth.uid() is null then raise exception 'Authentication required'; end if;
 perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text,0));
 select * into task from public.orbi_tasks where id=task_id and user_id=auth.uid() for update;
 if not found then raise exception 'Task unavailable'; end if;
 if task.status='done' then return; end if;
 update public.orbi_tasks set status='done',completed_at=now(),recurrence_spawned=(recurrence_spawned or recurrence <> 'none') where id=task_id and user_id=auth.uid();
 if task.recurrence <> 'none' and not task.recurrence_spawned then
  select coalesce(jsonb_agg(jsonb_set(item,'{done}','false'::jsonb)),'[]'::jsonb) into steps from jsonb_array_elements(task.checklist) item;
  insert into public.orbi_tasks(user_id,title,notes,category,priority,due_date,project_id,recurrence,checklist)
  values(auth.uid(),task.title,task.notes,task.category,task.priority,coalesce(task.due_date,(now() at time zone 'Europe/Lisbon')::date)+case when task.recurrence='weekly' then 7 else 1 end,task.project_id,task.recurrence,steps);
 end if;
end;
$$;
revoke all on function public.orbi_complete_task(uuid) from public,anon;
grant execute on function public.orbi_complete_task(uuid) to authenticated;

-- One transaction: a failed import never leaves a half-imported workspace.
create function public.orbi_import_backup(backup jsonb) returns void
language plpgsql security invoker set search_path = '' as $$
declare item jsonb; project_uuid uuid;
begin
 if auth.uid() is null then raise exception 'Authentication required'; end if;
 if coalesce(backup->>'version','') <> '1' or jsonb_typeof(backup->'tasks') is distinct from 'array' or jsonb_typeof(backup->'projects') is distinct from 'array' or jsonb_typeof(backup->'categories') is distinct from 'array' then raise exception 'Invalid backup'; end if;
 if pg_column_size(backup)>1000000 or jsonb_array_length(backup->'tasks')>500 or jsonb_array_length(backup->'projects')>50 or jsonb_array_length(backup->'categories')>40 then raise exception 'Backup too large'; end if;
 perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text,0));
 for item in select value from jsonb_array_elements(backup->'projects') loop
  insert into public.orbi_projects(id,user_id,name) values((item->>'id')::uuid,auth.uid(),item->>'name') on conflict(id) do nothing;
 end loop;
 for item in select value from jsonb_array_elements(backup->'categories') loop
  insert into public.orbi_categories(user_id,name) values(auth.uid(),item#>>'{}') on conflict(user_id,name) do nothing;
 end loop;
 for item in select value from jsonb_array_elements(backup->'tasks') loop
  project_uuid:=nullif(item->>'project_id','')::uuid;
  if project_uuid is not null and not exists(select 1 from public.orbi_projects where id=project_uuid and user_id=auth.uid()) then raise exception 'Project unavailable'; end if;
  insert into public.orbi_tasks(id,user_id,title,notes,category,priority,status,due_date,project_id,recurrence,recurrence_spawned,checklist,created_at,completed_at)
  values((item->>'id')::uuid,auth.uid(),item->>'title',coalesce(item->>'notes',''),item->>'category',item->>'priority',item->>'status',nullif(item->>'due_date','')::date,project_uuid,item->>'recurrence',coalesce((item->>'recurrence_spawned')::boolean,false),item->'checklist',(item->>'created_at')::timestamptz,nullif(item->>'completed_at','')::timestamptz)
  on conflict(id) do nothing;
 end loop;
end;
$$;
revoke all on function public.orbi_import_backup(jsonb) from public,anon;
grant execute on function public.orbi_import_backup(jsonb) to authenticated;

commit;
