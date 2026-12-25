-- Stage 2: programmes, courses, classes, enrolment, timetable, announcements, calendar.

create table public.programmes (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (char_length(btrim(name)) between 2 and 120),
  position int not null default 0,
  active boolean not null default true
);
create table public.courses (
  id uuid primary key default gen_random_uuid(),
  programme_id uuid not null references public.programmes(id) on delete restrict,
  title text not null check (char_length(btrim(title)) between 2 and 120),
  description text check (char_length(description) <= 2000),
  duration text check (char_length(duration) <= 60),
  active boolean not null default true,
  unique (programme_id, title)
);
create table public.classes (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete restrict,
  name text not null check (char_length(btrim(name)) between 2 and 120),
  room text check (char_length(room) <= 80),
  starts_on date not null,
  ends_on date not null,
  capacity int not null default 20 check (capacity between 1 and 500),
  status text not null default 'open' check (status in ('open','finished','cancelled')),
  check (ends_on >= starts_on),
  unique (course_id, name)
);
create table public.class_teachers (
  class_id uuid not null references public.classes(id) on delete restrict,
  teacher_id uuid not null references public.profiles(id) on delete restrict,
  primary key (class_id, teacher_id)
);
create index class_teachers_teacher_idx on public.class_teachers(teacher_id);
create table public.enrolments (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete restrict,
  student_id uuid not null references public.students(profile_id) on delete restrict,
  status text not null default 'active' check (status in ('active','completed','withdrawn')),
  enrolled_on date not null default current_date,
  unique (class_id, student_id)
);
create index enrolments_student_idx on public.enrolments(student_id);
create table public.class_sessions (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete restrict,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  room text check (char_length(room) <= 80),
  online_link text check (online_link ~ '^https://[^\s]+$' and char_length(online_link) <= 500),
  cancelled boolean not null default false,
  check (ends_at > starts_at and ends_at < starts_at + interval '14 hours'),
  unique (class_id, starts_at)
);
create index class_sessions_starts_idx on public.class_sessions(starts_at);
create table public.announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 2 and 140),
  body text not null check (char_length(btrim(body)) between 1 and 4000),
  audience text not null check (audience in ('everyone','students','teachers','class')),
  class_id uuid references public.classes(id) on delete restrict,
  publish_at timestamptz not null default now(),
  expires_at timestamptz,
  author_id uuid not null default auth.uid() references public.profiles(id) on delete restrict,
  check ((audience = 'class') = (class_id is not null)),
  check (expires_at is null or expires_at > publish_at)
);
create index announcements_class_idx on public.announcements(class_id);
create index announcements_author_idx on public.announcements(author_id);
create table public.calendar_events (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 2 and 140),
  starts_on date not null,
  ends_on date not null,
  type text not null check (type in ('term','holiday','event')),
  check (ends_on >= starts_on)
);

-- ---------- who can see what ----------
create function private.has_role(r text) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_active() and exists (select 1 from public.user_roles u where u.profile_id = (select auth.uid()) and u.role = r)
$$;
create function private.taught_classes() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select class_id from public.class_teachers where teacher_id = (select auth.uid()) and private.has_role('teacher')
$$;
create function private.my_classes() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select private.taught_classes()
  union select class_id from public.enrolments where student_id = (select auth.uid()) and status <> 'withdrawn' and private.is_active()
$$;
-- Teachers see students in their classes. Everyone in a class sees its teachers. Students do not see each other.
create function private.visible_people() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select student_id from public.enrolments where status <> 'withdrawn' and class_id in (select private.taught_classes())
  union select teacher_id from public.class_teachers where class_id in (select private.my_classes())
$$;
revoke execute on function private.has_role(text), private.taught_classes(), private.my_classes(), private.visible_people() from public, anon;
grant execute on function private.has_role(text), private.taught_classes(), private.my_classes(), private.visible_people() to authenticated;

drop policy "own profile or admin" on public.profiles;
create policy "own, class or admin" on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select private.is_admin()) or id in (select private.visible_people()));
drop policy "own student record or admin" on public.students;
create policy "own, taught or admin" on public.students for select to authenticated
  using ((profile_id = (select auth.uid()) and (select private.is_active())) or (select private.is_admin())
    or profile_id in (select private.visible_people()));

do $$ declare t text; begin
  foreach t in array array['programmes','courses','classes','class_teachers','enrolments','class_sessions','announcements','calendar_events'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated, service_role', t);
    execute format('grant select, insert on public.%I to authenticated', t);
  end loop;
end $$;
-- Records with history are closed or withdrawn, never deleted.
grant update on public.programmes, public.courses, public.classes, public.calendar_events to authenticated;
grant update (status) on public.enrolments to authenticated;
grant update (starts_at, ends_at, room, online_link, cancelled) on public.class_sessions to authenticated;
grant update (title, body, expires_at) on public.announcements to authenticated;
grant delete on public.class_teachers, public.class_sessions, public.announcements, public.calendar_events to authenticated;

create policy "read" on public.programmes for select to authenticated using ((select private.is_active()));
create policy "admin adds" on public.programmes for insert to authenticated with check ((select private.is_admin()));
create policy "admin edits" on public.programmes for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));

create policy "read" on public.courses for select to authenticated using ((select private.is_active()));
create policy "admin adds" on public.courses for insert to authenticated with check ((select private.is_admin()));
create policy "admin edits" on public.courses for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));

create policy "read own classes" on public.classes for select to authenticated
  using ((select private.is_admin()) or id in (select private.my_classes()));
create policy "admin adds" on public.classes for insert to authenticated with check ((select private.is_admin()));
create policy "admin edits" on public.classes for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));

create policy "read own classes" on public.class_teachers for select to authenticated
  using ((select private.is_admin()) or class_id in (select private.my_classes()));
create policy "admin adds" on public.class_teachers for insert to authenticated with check ((select private.is_admin()));
create policy "admin removes" on public.class_teachers for delete to authenticated using ((select private.is_admin()));

create policy "read own or taught" on public.enrolments for select to authenticated
  using ((select private.is_admin()) or (student_id = (select auth.uid()) and (select private.is_active()))
    or class_id in (select private.taught_classes()));
create policy "admin adds" on public.enrolments for insert to authenticated with check ((select private.is_admin()));
create policy "admin edits" on public.enrolments for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));

create policy "read own classes" on public.class_sessions for select to authenticated
  using ((select private.is_admin()) or class_id in (select private.my_classes()));
create policy "admin adds" on public.class_sessions for insert to authenticated with check ((select private.is_admin()));
create policy "admin or teacher edits" on public.class_sessions for update to authenticated
  using ((select private.is_admin()) or class_id in (select private.taught_classes()))
  with check ((select private.is_admin()) or class_id in (select private.taught_classes()));
create policy "admin removes" on public.class_sessions for delete to authenticated using ((select private.is_admin()));

create policy "read if addressed" on public.announcements for select to authenticated
  using ((select private.is_admin()) or (author_id = (select auth.uid()) and (select private.is_active()))
    or (publish_at <= now() and (expires_at is null or expires_at > now()) and (
      (audience = 'everyone' and (select private.is_active()))
      or (audience = 'students' and (select private.has_role('student')))
      or (audience = 'teachers' and (select private.has_role('teacher')))
      or class_id in (select private.my_classes()))));
create policy "admin or class teacher posts" on public.announcements for insert to authenticated
  with check (author_id = (select auth.uid()) and ((select private.is_admin())
    or (audience = 'class' and class_id in (select private.taught_classes()))));
create policy "admin or author edits" on public.announcements for update to authenticated
  using ((select private.is_admin()) or (author_id = (select auth.uid()) and class_id in (select private.taught_classes())))
  with check ((select private.is_admin()) or (author_id = (select auth.uid()) and class_id in (select private.taught_classes())));
create policy "admin or author removes" on public.announcements for delete to authenticated
  using ((select private.is_admin()) or (author_id = (select auth.uid()) and class_id in (select private.taught_classes())));

create policy "read" on public.calendar_events for select to authenticated using ((select private.is_active()));
create policy "admin adds" on public.calendar_events for insert to authenticated with check ((select private.is_admin()));
create policy "admin edits" on public.calendar_events for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "admin removes" on public.calendar_events for delete to authenticated using ((select private.is_admin()));

-- ---------- rules the office cannot break by accident ----------
create function private.check_enrolment() returns trigger
language plpgsql security definer set search_path = '' as $$
declare c public.classes;
begin
  if new.status <> 'active' or (tg_op = 'UPDATE' and old.status = 'active') then return new; end if;
  select * into c from public.classes where id = new.class_id for update;  -- two people enrolling at once queue here
  if c.status <> 'open' then raise exception 'USER: This class is closed.'; end if;
  if not exists (select 1 from public.students s join public.profiles p on p.id = s.profile_id
      where s.profile_id = new.student_id and s.status = 'active' and p.status = 'active') then
    raise exception 'USER: This person is not a current student.';
  end if;
  if (select count(*) from public.enrolments where class_id = new.class_id and status = 'active') >= c.capacity then
    raise exception 'USER: This class is full.';
  end if;
  return new;
end $$;
create trigger check_enrolment before insert or update on public.enrolments for each row execute function private.check_enrolment();

create function private.check_teacher() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.user_roles where profile_id = new.teacher_id and role = 'teacher') then
    raise exception 'USER: This person is not a teacher.';
  end if;
  return new;
end $$;
create trigger check_teacher before insert on public.class_teachers for each row execute function private.check_teacher();
revoke execute on function private.check_enrolment(), private.check_teacher() from public, anon;

-- ---------- activity log covers the new tables ----------
create or replace function private.log_change() returns trigger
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
    if r ? 'class_id' then a := a || jsonb_build_object('class_id', r->'class_id'); end if;
  end if;
  insert into public.activity_log(actor_id, subject_id, action, table_name, before, after)
  values (coalesce((select auth.uid()), nullif(current_setting('app.actor', true), '')::uuid),
          coalesce(r->>'student_id', r->>'teacher_id', r->>'profile_id', r->>'id')::uuid,
          lower(tg_op), tg_table_name, b, a);
  return null;
end $$;
do $$ declare t text; begin
  foreach t in array array['programmes','courses','classes','class_teachers','enrolments','announcements','calendar_events'] loop
    execute format('create trigger log_%1$s after insert or update or delete on public.%1$I for each row execute function private.log_change()', t);
  end loop;
end $$;
-- A new timetable adds dozens of rows at once, so only later changes to a session are logged.
create trigger log_sessions after update or delete on public.class_sessions for each row execute function private.log_change();
