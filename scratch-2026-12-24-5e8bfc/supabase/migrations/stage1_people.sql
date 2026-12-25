-- Stage 1: people, roles, access rules, activity log.
-- Web pages may only READ through these rules (plus edit their own phone number).
-- Every other change goes through functions that only the server key can call.

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated, service_role;
alter default privileges for role postgres revoke execute on functions from public;

-- ---------- tables ----------
create table public.profiles (
  id uuid primary key references auth.users(id) on delete restrict,
  full_name text not null check (char_length(btrim(full_name)) between 2 and 120),
  photo_path text,
  status text not null default 'active' check (status in ('active','suspended','left')),
  must_change_password boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.profile_private (
  profile_id uuid primary key references public.profiles(id) on delete restrict,
  email text,
  phone text check (phone ~ '^[0-9+() -]{7,20}$'),
  address text check (char_length(address) <= 300),
  date_of_birth date check (date_of_birth > '1920-01-01')
);

create table public.user_roles (
  profile_id uuid not null references public.profiles(id) on delete restrict,
  role text not null check (role in ('student','teacher','admin')),
  primary key (profile_id, role)
);

create table public.students (
  profile_id uuid primary key references public.profiles(id) on delete restrict,
  student_no text not null unique,
  joined_on date not null default current_date,
  status text not null default 'active' check (status in ('active','graduated','withdrawn'))
);

create table public.guardians (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(profile_id) on delete restrict,
  name text not null check (char_length(btrim(name)) between 2 and 120),
  relationship text not null check (char_length(btrim(relationship)) between 2 and 60),
  phone text not null check (phone ~ '^[0-9+() -]{7,20}$'),
  consent_given_at timestamptz,
  consent_recorded_by uuid references public.profiles(id)
);
create index guardians_student_idx on public.guardians(student_id);
create index guardians_recorded_by_idx on public.guardians(consent_recorded_by);

create table public.activity_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor_id uuid references public.profiles(id),
  subject_id uuid,
  action text not null,
  table_name text,
  before jsonb,
  after jsonb
);
create index activity_log_at_idx on public.activity_log(at desc);
create index activity_log_actor_idx on public.activity_log(actor_id);

create table private.student_counters (year int primary key, last_no int not null);

-- ---------- who is asking? ----------
create function private.is_active() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.status = 'active' and not p.must_change_password)
$$;

create function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_active() and exists (select 1 from public.user_roles r
    where r.profile_id = (select auth.uid()) and r.role = 'admin')
$$;
grant execute on function private.is_active(), private.is_admin() to authenticated;

-- ---------- access rules ----------
alter table public.profiles enable row level security;
alter table public.profile_private enable row level security;
alter table public.user_roles enable row level security;
alter table public.students enable row level security;
alter table public.guardians enable row level security;
alter table public.activity_log enable row level security;

revoke all on public.profiles, public.profile_private, public.user_roles, public.students,
  public.guardians, public.activity_log from anon, authenticated, service_role;
grant select on public.profiles, public.profile_private, public.user_roles, public.students,
  public.guardians, public.activity_log to authenticated;
grant update (phone) on public.profile_private to authenticated;

-- A person can always see their own name and status, so the portal can explain a suspension.
create policy "own profile or admin" on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select private.is_admin()));
create policy "own roles or admin" on public.user_roles for select to authenticated
  using (profile_id = (select auth.uid()) or (select private.is_admin()));
create policy "own details or admin" on public.profile_private for select to authenticated
  using ((profile_id = (select auth.uid()) and (select private.is_active())) or (select private.is_admin()));
create policy "edit own phone" on public.profile_private for update to authenticated
  using (profile_id = (select auth.uid()) and (select private.is_active()))
  with check (profile_id = (select auth.uid()) and (select private.is_active()));
create policy "own student record or admin" on public.students for select to authenticated
  using ((profile_id = (select auth.uid()) and (select private.is_active())) or (select private.is_admin()));
create policy "admin reads guardians" on public.guardians for select to authenticated
  using ((select private.is_admin()));
create policy "admin reads activity" on public.activity_log for select to authenticated
  using ((select private.is_admin()));

-- ---------- activity log, written automatically ----------
create function private.log_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  o jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  n jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  r jsonb := coalesce(n, o);
  b jsonb := o;
  a jsonb := n;
begin
  if tg_op = 'UPDATE' then
    select jsonb_object_agg(k, o->k), jsonb_object_agg(k, n->k) into b, a
      from jsonb_object_keys(n) k where n->k is distinct from o->k and k <> 'must_change_password';
    if a is null then return null; end if;
  end if;
  insert into public.activity_log(actor_id, subject_id, action, table_name, before, after)
  values (coalesce((select auth.uid()), nullif(current_setting('app.actor', true), '')::uuid),
          coalesce(r->>'student_id', r->>'profile_id', r->>'id')::uuid,
          lower(tg_op), tg_table_name, b, a);
  return null;
end $$;

create trigger log_profiles after insert or update or delete on public.profiles for each row execute function private.log_change();
create trigger log_private after update or delete on public.profile_private for each row execute function private.log_change();
create trigger log_roles after insert or update or delete on public.user_roles for each row execute function private.log_change();
create trigger log_students after insert or update or delete on public.students for each row execute function private.log_change();
create trigger log_guardians after insert or update or delete on public.guardians for each row execute function private.log_change();

create function private.log_is_permanent() returns trigger
language plpgsql set search_path = '' as $$
begin raise exception 'The activity log cannot be changed'; end $$;
create trigger activity_log_permanent before update or delete on public.activity_log
  for each row execute function private.log_is_permanent();

-- ---------- server-only functions ----------
create function public.account_state(p_uid uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('status', p.status, 'must_change', p.must_change_password,
    'is_admin', p.status = 'active' and not p.must_change_password
      and exists (select 1 from public.user_roles r where r.profile_id = p.id and r.role = 'admin'))
  from public.profiles p where p.id = p_uid
$$;

create function public.next_student_no() returns text
language sql volatile security definer set search_path = '' as $$
  insert into private.student_counters as c values (extract(year from now())::int, 1)
  on conflict (year) do update set last_no = c.last_no + 1
  returning 'SBC-' || year || '-' || lpad(last_no::text, 4, '0')
$$;

create function private.check_guardian(p_uid uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
declare dob date;
begin
  if not exists (select 1 from public.students where profile_id = p_uid) then return; end if;
  select date_of_birth into dob from public.profile_private where profile_id = p_uid;
  if dob is null then raise exception 'USER: Enter the student''s date of birth.'; end if;
  if dob > current_date then raise exception 'USER: The date of birth is in the future.'; end if;
  if dob > current_date - interval '18 years' and not exists
     (select 1 from public.guardians where student_id = p_uid and consent_given_at is not null) then
    raise exception 'USER: This student is under 18. Add a guardian and record their consent.';
  end if;
end $$;

create function private.save_guardian(p_uid uuid, g jsonb, p_actor uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare gid uuid; ok boolean := coalesce((g->>'consent')::boolean, false);
begin
  if coalesce(btrim(g->>'name'), '') = '' then return; end if;
  select id into gid from public.guardians where student_id = p_uid order by id limit 1;
  if gid is null then
    insert into public.guardians(student_id, name, relationship, phone, consent_given_at, consent_recorded_by)
    values (p_uid, btrim(g->>'name'), btrim(g->>'relationship'), btrim(g->>'phone'),
            case when ok then now() end, case when ok then p_actor end);
  else
    update public.guardians set name = btrim(g->>'name'), relationship = btrim(g->>'relationship'), phone = btrim(g->>'phone'),
      consent_given_at = case when ok then coalesce(consent_given_at, now()) end,
      consent_recorded_by = case when ok then coalesce(consent_recorded_by, p_actor) end
    where id = gid;
  end if;
end $$;

create function public.people_create(p_actor uuid, p_uid uuid, p_student_no text, p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform set_config('app.actor', coalesce(p_actor::text, ''), true);
  insert into public.profiles(id, full_name) values (p_uid, btrim(p->>'full_name'));
  insert into public.profile_private values (p_uid, nullif(btrim(p->>'email'), ''), nullif(btrim(p->>'phone'), ''),
    nullif(btrim(p->>'address'), ''), nullif(p->>'date_of_birth', '')::date);
  insert into public.user_roles values (p_uid, p->>'role');
  if p->>'role' = 'student' then
    insert into public.students(profile_id, student_no) values (p_uid, p_student_no);
    perform private.save_guardian(p_uid, p->'guardian', p_actor);
    perform private.check_guardian(p_uid);
  end if;
end $$;

create function public.people_update(p_actor uuid, p_uid uuid, p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform set_config('app.actor', p_actor::text, true);
  update public.profiles set full_name = btrim(p->>'full_name') where id = p_uid;
  if not found then raise exception 'USER: That person was not found.'; end if;
  update public.profile_private set phone = nullif(btrim(p->>'phone'), ''), address = nullif(btrim(p->>'address'), ''),
    date_of_birth = nullif(p->>'date_of_birth', '')::date where profile_id = p_uid;
  if exists (select 1 from public.students where profile_id = p_uid) then
    update public.students set status = coalesce(nullif(p->>'student_status', ''), status) where profile_id = p_uid;
    perform private.save_guardian(p_uid, p->'guardian', p_actor);
    perform private.check_guardian(p_uid);
  end if;
end $$;

create function public.people_set_status(p_actor uuid, p_uid uuid, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_actor = p_uid then raise exception 'USER: You cannot suspend your own account.'; end if;
  perform set_config('app.actor', p_actor::text, true);
  update public.profiles set status = p_status where id = p_uid;
  if not found then raise exception 'USER: That person was not found.'; end if;
end $$;

create function public.people_password_event(p_actor uuid, p_uid uuid, p_must_change boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles set must_change_password = p_must_change where id = p_uid;
  if not found then raise exception 'USER: That person was not found.'; end if;
  insert into public.activity_log(actor_id, subject_id, action)
  values (p_actor, p_uid, case when p_must_change then 'password_reset' else 'password_changed' end);
end $$;

revoke execute on all functions in schema public from public, anon, authenticated;
revoke execute on all functions in schema private from public, anon;
grant execute on function public.account_state(uuid), public.next_student_no(),
  public.people_create(uuid, uuid, text, jsonb), public.people_update(uuid, uuid, jsonb),
  public.people_set_status(uuid, uuid, text), public.people_password_event(uuid, uuid, boolean) to service_role;
