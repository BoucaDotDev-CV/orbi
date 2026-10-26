-- Apply after the initial migration, before deploying the updated application.
begin;

alter table public.orbi_tasks add column revision integer not null default 0 check (revision >= 0);
create function public.orbi_bump_revision() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
 new.revision := old.revision + 1;
 return new;
end;
$$;
revoke all on function public.orbi_bump_revision() from public, anon;
create trigger orbi_tasks_revision before update on public.orbi_tasks
for each row execute function public.orbi_bump_revision();

-- Remember each account's original backup IDs without inspecting another account.
-- Random destination IDs avoid collisions with globally unique primary keys.
alter table public.orbi_projects add column import_source_id uuid;
alter table public.orbi_projects add constraint orbi_projects_import_source_key unique(user_id, import_source_id);
alter table public.orbi_tasks add column import_source_id uuid;
alter table public.orbi_tasks add constraint orbi_tasks_import_source_key unique(user_id, import_source_id);

drop function public.orbi_import_backup(jsonb);
create function public.orbi_import_backup(backup jsonb) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
 item jsonb; source_uuid uuid; target_uuid uuid; project_uuid uuid;
 project_map jsonb := '{}'::jsonb;
 tasks_imported integer := 0; tasks_skipped integer := 0;
 projects_imported integer := 0; projects_skipped integer := 0;
 categories_imported integer := 0; categories_skipped integer := 0;
begin
 if auth.uid() is null then raise exception 'Authentication required'; end if;
 if coalesce(backup->>'version','') <> '1'
  or jsonb_typeof(backup->'tasks') is distinct from 'array'
  or jsonb_typeof(backup->'projects') is distinct from 'array'
  or jsonb_typeof(backup->'categories') is distinct from 'array' then raise exception 'Invalid backup'; end if;
 if pg_column_size(backup)>1000000 or jsonb_array_length(backup->'tasks')>500
  or jsonb_array_length(backup->'projects')>50 or jsonb_array_length(backup->'categories')>40 then raise exception 'Backup too large'; end if;
 perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text,0));

 for item in select value from jsonb_array_elements(backup->'projects') loop
  source_uuid := (item->>'id')::uuid;
  select id into target_uuid from public.orbi_projects
   where user_id=auth.uid() and (id=source_uuid or import_source_id=source_uuid)
   order by (id=source_uuid) desc limit 1;
  if found then
   projects_skipped := projects_skipped + 1;
  else
   target_uuid := gen_random_uuid();
   insert into public.orbi_projects(id,user_id,name,import_source_id)
    values(target_uuid,auth.uid(),item->>'name',source_uuid);
   projects_imported := projects_imported + 1;
  end if;
  project_map := project_map || jsonb_build_object(source_uuid::text,target_uuid::text);
 end loop;
 for item in select value from jsonb_array_elements(backup->'categories') loop
  if exists(select 1 from public.orbi_categories where user_id=auth.uid() and name=item#>>'{}') then
   categories_skipped := categories_skipped + 1;
  else
   insert into public.orbi_categories(user_id,name) values(auth.uid(),item#>>'{}');
   categories_imported := categories_imported + 1;
  end if;
 end loop;
 for item in select value from jsonb_array_elements(backup->'tasks') loop
  source_uuid := (item->>'id')::uuid;
  if exists(select 1 from public.orbi_tasks where user_id=auth.uid() and (id=source_uuid or import_source_id=source_uuid)) then
   tasks_skipped := tasks_skipped + 1;
   continue;
  end if;
  project_uuid := nullif(item->>'project_id','')::uuid;
  if project_uuid is not null then
   project_uuid := coalesce((project_map->>project_uuid::text)::uuid,project_uuid);
   if not exists(select 1 from public.orbi_projects where id=project_uuid and user_id=auth.uid()) then raise exception 'Project unavailable'; end if;
  end if;
  insert into public.orbi_tasks(user_id,title,notes,category,priority,status,due_date,project_id,recurrence,recurrence_spawned,checklist,created_at,completed_at,import_source_id)
   values(auth.uid(),item->>'title',coalesce(item->>'notes',''),item->>'category',item->>'priority',item->>'status',nullif(item->>'due_date','')::date,project_uuid,item->>'recurrence',coalesce((item->>'recurrence_spawned')::boolean,false),item->'checklist',(item->>'created_at')::timestamptz,nullif(item->>'completed_at','')::timestamptz,source_uuid);
  tasks_imported := tasks_imported + 1;
 end loop;
 return jsonb_build_object('tasks_imported',tasks_imported,'tasks_skipped',tasks_skipped,
  'projects_imported',projects_imported,'projects_skipped',projects_skipped,
  'categories_imported',categories_imported,'categories_skipped',categories_skipped);
end;
$$;
revoke all on function public.orbi_import_backup(jsonb) from public,anon;
grant execute on function public.orbi_import_backup(jsonb) to authenticated;

-- Refresh Data API metadata after adding columns and changing the RPC result.
notify pgrst, 'reload schema';

commit;
