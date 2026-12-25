-- Stage 6: second sign-in code for the office, email password reset, record of backups.

create table private.settings (
  only_row boolean primary key default true check (only_row),
  admin_code_required boolean not null default false   -- the go-live script turns this on
);
insert into private.settings default values;

-- 'ok', 'code' (has a second code but has not typed it yet) or 'setup' (must set one up first).
create function private.code_state(p_uid uuid, p_aal text) returns text
language sql stable security definer set search_path = '' as $$
  select case when p_aal = 'aal2' then 'ok'
    when exists (select 1 from auth.mfa_factors f where f.user_id = p_uid and f.status = 'verified') then 'code'
    when (select admin_code_required from private.settings) then 'setup'
    else 'ok' end
$$;

create or replace function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_active() and exists (select 1 from public.user_roles r
    where r.profile_id = (select auth.uid()) and r.role = 'admin')
    and private.code_state((select auth.uid()), (select auth.jwt())->>'aal') = 'ok'
$$;

-- For the pages: what must this person do before the office pages open?
create function private.my_code_state() returns text
language sql stable security definer set search_path = '' as $$
  select case when exists (select 1 from public.user_roles r where r.profile_id = (select auth.uid()) and r.role = 'admin')
    then private.code_state((select auth.uid()), (select auth.jwt())->>'aal') else 'ok' end
$$;
create function public.my_code_state() returns text language sql stable security invoker set search_path = '' as $$ select private.my_code_state() $$;

-- For the server functions, which act for a person using the server key.
create function public.admin_state(p_uid uuid, p_aal text) returns text
language sql stable security definer set search_path = '' as $$
  select case when (public.account_state(p_uid)->>'is_admin')::boolean then private.code_state(p_uid, p_aal) else 'no' end
$$;
create function public.people_code_removed(p_actor uuid, p_uid uuid) returns void
language sql security definer set search_path = '' as $$
  insert into public.activity_log(actor_id, subject_id, action) values (p_actor, p_uid, 'code_removed')
$$;

-- After choosing a new password from an emailed link. Only counts if this sign-in came from an email.
create function private.password_from_email() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from jsonb_array_elements(coalesce(auth.jwt()->'amr', '[]')) m where m->>'method' in ('otp', 'recovery', 'magiclink')) then
    raise exception 'not allowed' using errcode = '42501'; end if;
  update public.profiles set must_change_password = false where id = auth.uid() and status = 'active';
  if not found then raise exception 'not allowed' using errcode = '42501'; end if;
  insert into public.activity_log(actor_id, subject_id, action) values (auth.uid(), auth.uid(), 'password_changed');
end $$;
create function public.password_from_email() returns void language sql security invoker set search_path = '' as $$ select private.password_from_email() $$;

create function private.record_backup() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  insert into public.activity_log(actor_id, action) values (auth.uid(), 'backup');
end $$;
create function public.record_backup() returns void language sql security invoker set search_path = '' as $$ select private.record_backup() $$;

revoke execute on function private.code_state(uuid, text), private.my_code_state(), private.password_from_email(), private.record_backup() from public, anon;
grant execute on function private.my_code_state(), private.password_from_email(), private.record_backup() to authenticated;
revoke execute on function public.my_code_state(), public.password_from_email(), public.record_backup(), public.admin_state(uuid, text), public.people_code_removed(uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function public.my_code_state(), public.password_from_email(), public.record_backup() to authenticated;
grant execute on function public.admin_state(uuid, text), public.people_code_removed(uuid, uuid) to service_role;
