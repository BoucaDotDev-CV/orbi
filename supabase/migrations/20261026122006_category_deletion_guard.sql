begin;

create index orbi_tasks_user_category_idx on public.orbi_tasks(user_id, category);

-- Share the quota/import/recurrence account lock. Statement triggers acquire it
-- before any row lock, so category assignment cannot race the deletion check.
create function public.orbi_lock_category_changes() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
 if auth.uid() is not null then
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text,0));
 end if;
 return null;
end;
$$;
revoke all on function public.orbi_lock_category_changes() from public, anon, authenticated;

create trigger orbi_tasks_category_lock before insert or update of category,user_id
on public.orbi_tasks for each statement execute function public.orbi_lock_category_changes();
create trigger orbi_categories_delete_lock before delete
on public.orbi_categories for each statement execute function public.orbi_lock_category_changes();

create function public.orbi_guard_category_delete() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
 -- Do not obstruct the existing auth.users ON DELETE CASCADE lifecycle.
 if pg_trigger_depth() > 1 then return old; end if;
 if old.name in ('Trabalho','Estudos','Pessoal') then
  raise exception using errcode='22023', message='Built-in category';
 end if;
 if exists(select 1 from public.orbi_tasks where user_id=old.user_id and category=old.name) then
  raise exception using errcode='23503', message='Category has tasks';
 end if;
 return old;
end;
$$;
revoke all on function public.orbi_guard_category_delete() from public, anon, authenticated;
create trigger orbi_categories_delete_guard before delete
on public.orbi_categories for each row execute function public.orbi_guard_category_delete();

-- A missing RPC fails safely on installations that have not applied this update.
create function public.orbi_delete_category(category_name text) returns boolean
language plpgsql security invoker set search_path = '' as $$
begin
 if auth.uid() is null then raise exception 'Authentication required'; end if;
 if category_name is null or char_length(btrim(category_name)) not between 1 and 40
  or category_name in ('Trabalho','Estudos','Pessoal') then
  raise exception using errcode='22023', message='Invalid custom category';
 end if;
 delete from public.orbi_categories where user_id=auth.uid() and name=category_name;
 if not found then raise exception using errcode='P0002', message='Category unavailable'; end if;
 return true;
end;
$$;
revoke all on function public.orbi_delete_category(text) from public, anon;
grant execute on function public.orbi_delete_category(text) to authenticated;

notify pgrst, 'reload schema';
commit;
