-- RUN THIS ONE FILE, ONCE. It is stage 8 (bookings) and stage 9 (staff portal) together, in the right order.
-- It checks first that this is the portal's database. If anything fails, nothing is changed.
begin;
do $$ begin
  if to_regclass('public.students') is null or to_regclass('public.enrolments') is null or to_regclass('private.settings') is null then
    raise exception 'WRONG PROJECT: this is not the portal database. Open project ucahgvjnblbnykimaxet. Nothing was changed.'; end if;
  if to_regclass('public.tasks') is not null then raise exception 'ALREADY DONE: stages 8 and 9 are both in place. Nothing was changed.'; end if;
  if to_regclass('public.bookings') is not null then raise exception 'Stage 8 is already in place. Run only stage9_staff.sql. Nothing was changed.'; end if;
end $$;

-- Stage 8: booking requests from the website. Safe to run once on a database that has stages 1 to 7. Changes no other records.
-- Visitors may only ADD a request. Only the office can read them or change their status.

create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  ref text not null unique check (ref ~ '^SB-[A-Z2-9]{6}$'),
  service text not null check (char_length(btrim(service)) between 2 and 80),
  on_date date,
  start_time time,
  hours int check (hours between 1 and 12),
  name text not null check (char_length(btrim(name)) between 2 and 120),
  phone text not null check (phone ~ '^[0-9+() -]{7,20}$'),
  details text check (char_length(details) <= 1500),
  status text not null default 'new' check (status in ('new', 'accepted', 'declined', 'done')),
  office_note text check (char_length(office_note) <= 500),
  created_at timestamptz not null default now(),
  handled_by uuid references public.profiles(id),
  handled_at timestamptz
);
create index bookings_created_idx on public.bookings(created_at desc);
create index bookings_handled_by_idx on public.bookings(handled_by);

alter table public.bookings enable row level security;
revoke all on public.bookings from anon, authenticated, service_role;
-- Only these columns: a visitor cannot set the status, the office note or the time it arrived.
grant insert (ref, service, on_date, start_time, hours, name, phone, details) on public.bookings to anon, authenticated;
grant select on public.bookings to authenticated;
grant update (status, office_note) on public.bookings to authenticated;

create policy "anyone asks" on public.bookings for insert to anon, authenticated with check (status = 'new');
create policy "admin reads" on public.bookings for select to authenticated using ((select private.is_admin()));
create policy "admin edits" on public.bookings for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));

create function private.check_booking() returns trigger
language plpgsql security definer set search_path = '' as $$
declare today date := (now() at time zone 'Africa/Lagos')::date;
begin
  if tg_op = 'UPDATE' then
    new.handled_by := auth.uid(); new.handled_at := now();
    return new;
  end if;
  if new.on_date < today or new.on_date > today + 366 then raise exception 'USER: Choose a date within the next year.'; end if;
  -- Slows down anyone flooding the form. WhatsApp still works when this refuses.
  if (select count(*) from public.bookings where phone = new.phone and created_at > now() - interval '1 hour') >= 5
    or (select count(*) from public.bookings where created_at > now() - interval '1 hour') >= 60 then
    raise exception 'USER: Too many requests. Please send it on WhatsApp.'; end if;
  return new;
end $$;
revoke execute on function private.check_booking() from public, anon;
create trigger check_booking before insert or update on public.bookings for each row execute function private.check_booking();
create trigger log_bookings after update on public.bookings for each row execute function private.log_change();

-- Stage 9: staff portal, help desk, tasks, working hours, leave, payment notices, certificates, progress notes.
-- Safe to run once on a database that has stages 1 to 8. Changes no existing records. If anything fails, nothing is changed.
do $$ begin
  if to_regclass('public.bookings') is null then raise exception 'Run stage8_bookings.sql first. Nothing was changed.'; end if;
end $$;

-- ---------- the staff role: front desk. No fees, results, dates of birth, addresses or activity log ----------
alter table public.user_roles drop constraint user_roles_role_check;
alter table public.user_roles add constraint user_roles_role_check check (role in ('student','teacher','staff','admin'));

-- Staff can look up every student, so a second code counts for them exactly as it does for admins.
create function private.is_staff() returns boolean
language sql stable security definer set search_path = '' as $$
  select private.has_role('staff') and private.code_state((select auth.uid()), (select auth.jwt())->>'aal') = 'ok'
$$;
create function private.is_office() returns boolean
language sql stable security definer set search_path = '' as $$ select private.is_admin() or private.is_staff() $$;
create function private.is_worker() returns boolean   -- people with tasks, hours and leave
language sql stable security definer set search_path = '' as $$ select private.has_role('teacher') or private.is_staff() $$;
create or replace function private.my_code_state() returns text
language sql stable security definer set search_path = '' as $$
  select case when exists (select 1 from public.user_roles r where r.profile_id = (select auth.uid()) and r.role in ('admin','staff'))
    then private.code_state((select auth.uid()), (select auth.jwt())->>'aal') else 'ok' end
$$;
revoke execute on function private.is_staff(), private.is_office(), private.is_worker() from public, anon;
grant execute on function private.is_staff(), private.is_office(), private.is_worker() to authenticated;

do $$ declare t text; begin
  foreach t in array array['profiles','students','classes','class_teachers','enrolments','class_sessions','bookings'] loop
    execute format('create policy "front desk reads" on public.%I for select to authenticated using ((select private.is_staff()))', t);
  end loop;
end $$;
create policy "front desk edits" on public.bookings for update to authenticated using ((select private.is_staff())) with check ((select private.is_staff()));

-- Phone numbers only: the table behind this also holds addresses and dates of birth, which staff may not read.
create function private.front_desk_list() returns table (id uuid, full_name text, role text, student_no text, status text, phone text, guardian_name text, guardian_relationship text, guardian_phone text)
language sql stable security definer set search_path = '' as $$
  select p.id, p.full_name, r.role, s.student_no, case when p.status = 'active' and s.status is not null then s.status else p.status end, v.phone, g.name, g.relationship, g.phone
  from public.profiles p join public.user_roles r on r.profile_id = p.id and r.role in ('student','teacher')
  left join public.students s on s.profile_id = p.id left join public.profile_private v on v.profile_id = p.id
  left join lateral (select * from public.guardians where student_id = p.id order by id limit 1) g on true
  where (select private.is_office())
$$;
create function public.front_desk_list() returns table (id uuid, full_name text, role text, student_no text, status text, phone text, guardian_name text, guardian_relationship text, guardian_phone text)
language sql stable security invoker set search_path = '' as $$ select * from private.front_desk_list() $$;

alter table public.announcements drop constraint announcements_audience_check;
alter table public.announcements add constraint announcements_audience_check check (audience in ('everyone','students','teachers','staff','class'));
create policy "staff read theirs" on public.announcements for select to authenticated
  using (audience = 'staff' and publish_at <= now() and (expires_at is null or expires_at > now()) and (select private.is_staff()));

-- ---------- tables ----------
create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 2 and 140),
  details text check (char_length(details) <= 2000),
  due_on date,
  status text not null default 'todo' check (status in ('todo','doing','done')),
  assigned_to uuid not null references public.profiles(id) on delete restrict,
  created_by uuid not null default auth.uid() references public.profiles(id) on delete restrict,
  created_by_name text not null,
  created_at timestamptz not null default now(),
  done_at timestamptz
);
create index tasks_assigned_idx on public.tasks(assigned_to);
create index tasks_created_by_idx on public.tasks(created_by);

create table public.work_hours (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id) on delete restrict,
  day date not null,
  came_in timestamptz not null default now(),
  left_at timestamptz,
  check (left_at > came_in and left_at < came_in + interval '24 hours'),
  unique (profile_id, day)
);
create index work_hours_day_idx on public.work_hours(day);

create table public.leave_requests (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null default auth.uid() references public.profiles(id) on delete restrict,
  kind text not null check (kind in ('annual','sick','family','other')),
  starts_on date not null,
  ends_on date not null,
  reason text check (char_length(reason) <= 1000),
  status text not null default 'pending' check (status in ('pending','approved','declined','cancelled')),
  note text check (char_length(note) <= 500),
  decided_by uuid references public.profiles(id),
  decided_by_name text,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  check (ends_on >= starts_on and ends_on <= starts_on + 120)
);
create index leave_profile_idx on public.leave_requests(profile_id);
create index leave_decided_by_idx on public.leave_requests(decided_by);

create table public.help_requests (
  id uuid primary key,
  profile_id uuid not null references public.profiles(id) on delete restrict,
  person_name text not null,
  topic text not null check (topic in ('fees','classes','account','documents','other')),
  subject text not null check (char_length(btrim(subject)) between 2 and 140),
  status text not null default 'open' check (status in ('open','answered','closed')),
  for_admin boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index help_requests_profile_idx on public.help_requests(profile_id);
create index help_requests_updated_idx on public.help_requests(updated_at desc);
create table public.help_messages (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.help_requests(id) on delete restrict,
  author_id uuid not null default auth.uid() references public.profiles(id) on delete restrict,
  author_name text not null,
  from_office boolean not null,
  body text not null check (char_length(btrim(body)) between 1 and 4000),
  created_at timestamptz not null default now()
);
create index help_messages_request_idx on public.help_messages(request_id);
create index help_messages_author_idx on public.help_messages(author_id);

create table public.payment_notices (
  id uuid primary key default gen_random_uuid(),   -- becomes the id of the payment, so one notice can never be counted twice
  student_id uuid not null default auth.uid() references public.students(profile_id) on delete restrict,
  amount bigint not null check (amount > 0 and amount <= 10000000000),
  method text not null check (method in ('transfer','pos')),
  reference text not null check (char_length(btrim(reference)) between 3 and 120),
  paid_on date not null,
  file_path text unique,
  file_name text check (char_length(file_name) <= 200),
  status text not null default 'new' check (status in ('new','confirmed','declined')),
  note text check (char_length(note) <= 300),
  handled_by uuid references public.profiles(id),
  handled_at timestamptz,
  created_at timestamptz not null default now(),
  check (file_path is null or (file_path like student_id::text || '/%' and file_name is not null))
);
create index payment_notices_student_idx on public.payment_notices(student_id);
create index payment_notices_handled_by_idx on public.payment_notices(handled_by);

create table public.certificates (
  id uuid primary key default gen_random_uuid(),
  enrolment_id uuid not null references public.enrolments(id) on delete restrict,
  student_id uuid not null references public.students(profile_id) on delete restrict,
  code text not null unique,
  student_name text not null,     -- as printed, so a later change of name does not alter it
  course_title text not null,
  issued_on date not null default (now() at time zone 'Africa/Lagos')::date,
  issued_by uuid not null references public.profiles(id),
  revoked_at timestamptz,
  revoke_reason text check (char_length(revoke_reason) <= 300),
  check ((revoked_at is null) = (revoke_reason is null))
);
create unique index certificates_one_live on public.certificates(enrolment_id) where revoked_at is null;
create index certificates_student_idx on public.certificates(student_id);
create index certificates_enrolment_idx on public.certificates(enrolment_id);
create index certificates_issued_by_idx on public.certificates(issued_by);

create table public.student_notes (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete restrict,
  student_id uuid not null references public.students(profile_id) on delete restrict,
  author_id uuid not null default auth.uid() references public.profiles(id) on delete restrict,
  author_name text not null,
  body text not null check (char_length(btrim(body)) between 2 and 2000),
  created_at timestamptz not null default now()
);
create index student_notes_class_idx on public.student_notes(class_id);
create index student_notes_student_idx on public.student_notes(student_id);
create index student_notes_author_idx on public.student_notes(author_id);

-- ---------- access ----------
do $$ declare t text; begin
  foreach t in array array['tasks','work_hours','leave_requests','help_requests','help_messages','payment_notices','certificates','student_notes'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated, service_role', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end $$;
grant insert (id, title, details, due_on, assigned_to), update (title, details, due_on, assigned_to, status), delete on public.tasks to authenticated;
grant update (came_in, left_at) on public.work_hours to authenticated;
grant insert (id, kind, starts_on, ends_on, reason), update (status, note) on public.leave_requests to authenticated;
grant update (status, for_admin) on public.help_requests to authenticated;
grant insert (id, request_id, body) on public.help_messages to authenticated;
grant insert (id, amount, method, reference, paid_on, file_path, file_name), update (status, note) on public.payment_notices to authenticated;
grant update (revoke_reason) on public.certificates to authenticated;
grant insert (id, class_id, student_id, body), delete on public.student_notes to authenticated;

create policy "read own or admin" on public.tasks for select to authenticated
  using ((select private.is_admin()) or (assigned_to = (select auth.uid()) and (select private.is_worker())));
create policy "admin gives, workers note their own" on public.tasks for insert to authenticated
  with check (created_by = (select auth.uid()) and ((select private.is_admin()) or (assigned_to = (select auth.uid()) and (select private.is_worker()))));
create policy "own or admin edits" on public.tasks for update to authenticated
  using ((select private.is_admin()) or (assigned_to = (select auth.uid()) and (select private.is_worker())))
  with check ((select private.is_admin()) or (assigned_to = (select auth.uid()) and (select private.is_worker())));
create policy "admin or writer removes" on public.tasks for delete to authenticated
  using ((select private.is_admin()) or (created_by = (select auth.uid()) and (select private.is_worker())));

create policy "read own or admin" on public.work_hours for select to authenticated
  using ((select private.is_admin()) or (profile_id = (select auth.uid()) and (select private.is_worker())));
create policy "admin corrects" on public.work_hours for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));

create policy "read own or admin" on public.leave_requests for select to authenticated
  using ((select private.is_admin()) or (profile_id = (select auth.uid()) and (select private.is_worker())));
create policy "workers ask" on public.leave_requests for insert to authenticated
  with check (profile_id = (select auth.uid()) and (select private.is_worker()));
create policy "own or admin edits" on public.leave_requests for update to authenticated
  using ((select private.is_admin()) or (profile_id = (select auth.uid()) and (select private.is_worker())))
  with check ((select private.is_admin()) or (profile_id = (select auth.uid()) and (select private.is_worker())));

-- Every message can be read by the whole office. There is no private chat between a teacher and a student.
create policy "read own or office" on public.help_requests for select to authenticated
  using ((select private.is_office()) or (profile_id = (select auth.uid()) and (select private.is_active())));
create policy "office edits" on public.help_requests for update to authenticated using ((select private.is_office())) with check ((select private.is_office()));
create policy "read own or office" on public.help_messages for select to authenticated
  using (request_id in (select id from public.help_requests));
create policy "own or office replies" on public.help_messages for insert to authenticated
  with check (author_id = (select auth.uid()) and request_id in (select id from public.help_requests));

create policy "read own or admin" on public.payment_notices for select to authenticated
  using ((select private.is_admin()) or (student_id = (select auth.uid()) and (select private.is_active())));
create policy "student tells" on public.payment_notices for insert to authenticated
  with check (student_id = (select auth.uid()) and (select private.has_role('student')));
create policy "admin declines" on public.payment_notices for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));

create policy "read own or admin" on public.certificates for select to authenticated
  using ((select private.is_admin()) or (student_id = (select auth.uid()) and (select private.is_active())));
create policy "admin withdraws" on public.certificates for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));

create policy "run reads" on public.student_notes for select to authenticated using (class_id in (select private.run_classes()));
create policy "run adds" on public.student_notes for insert to authenticated
  with check (author_id = (select auth.uid()) and class_id in (select private.run_classes()));
create policy "writer or admin removes" on public.student_notes for delete to authenticated
  using ((select private.is_admin()) or (author_id = (select auth.uid()) and class_id in (select private.run_classes())));

-- ---------- rules nobody can break by accident ----------
create function private.check_task() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    select full_name into new.created_by_name from public.profiles where id = new.created_by;
  elsif not private.is_admin() and old.created_by <> auth.uid()
    and (new.title, new.details, new.due_on, new.assigned_to) is distinct from (old.title, old.details, old.due_on, old.assigned_to) then
    raise exception 'USER: Only the office can change this task. You can mark it started or done.';
  end if;
  if (tg_op = 'INSERT' or new.assigned_to <> old.assigned_to) and not exists (select 1 from public.user_roles r join public.profiles p on p.id = r.profile_id
      where p.id = new.assigned_to and p.status = 'active' and r.role in ('teacher','staff')) then
    raise exception 'USER: Choose an active teacher or staff member.'; end if;
  new.done_at := case when new.status = 'done' then coalesce(new.done_at, now()) end;
  return new;
end $$;
create trigger check_task before insert or update on public.tasks for each row execute function private.check_task();

-- The server's clock is used, never the one on the person's phone.
create function private.sign_work(p_leaving boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare today date := (now() at time zone 'Africa/Lagos')::date; me uuid := auth.uid();
begin
  if not private.is_worker() then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_leaving then
    update public.work_hours set left_at = now() where profile_id = me and day = today and left_at is null;
    if not found then raise exception 'USER: You are not signed in for work today.'; end if;
  else
    insert into public.work_hours as w (profile_id, day) values (me, today)
      on conflict (profile_id, day) do update set left_at = null where w.left_at is not null;  -- back again the same day
    if not found then raise exception 'USER: You have already signed in for work today.'; end if;
  end if;
end $$;
create function public.sign_work(p_leaving boolean) returns void language sql security invoker set search_path = '' as $$ select private.sign_work(p_leaving) $$;

create function private.check_leave() returns trigger
language plpgsql security definer set search_path = '' as $$
declare today date := (now() at time zone 'Africa/Lagos')::date;
begin
  if tg_op = 'INSERT' then
    if new.starts_on < today - 30 then raise exception 'USER: That is more than 30 days ago. Speak to the office.'; end if;
    perform pg_advisory_xact_lock(hashtext('leave' || new.profile_id::text));
    if exists (select 1 from public.leave_requests where profile_id = new.profile_id and id <> new.id and status in ('pending','approved')
        and starts_on <= new.ends_on and ends_on >= new.starts_on) then
      raise exception 'USER: You already asked for leave on some of those days.'; end if;
    return new;
  end if;
  if old.profile_id = auth.uid() then
    if new.status <> 'cancelled' or new.note is distinct from old.note then raise exception 'USER: Someone else has to decide your leave.'; end if;
    if not (old.status = 'pending' or (old.status = 'approved' and old.starts_on > today)) then raise exception 'USER: This can no longer be cancelled here. Speak to the office.'; end if;
    return new;
  end if;
  if old.status = 'cancelled' then raise exception 'USER: They have cancelled this request.'; end if;
  if new.status not in ('approved','declined') then raise exception 'USER: Approve or decline it.'; end if;
  if new.status = 'approved' and old.status <> 'approved' and exists (select 1 from public.leave_requests where profile_id = new.profile_id and id <> new.id
      and status in ('pending','approved') and starts_on <= new.ends_on and ends_on >= new.starts_on) then
    raise exception 'USER: They have another request for some of those days.'; end if;
  new.decided_by := auth.uid(); new.decided_at := now();
  select full_name into new.decided_by_name from public.profiles where id = auth.uid();
  return new;
end $$;
create trigger check_leave before insert or update on public.leave_requests for each row execute function private.check_leave();

create function private.check_message() returns trigger
language plpgsql security definer set search_path = '' as $$
declare q public.help_requests;
begin
  if exists (select 1 from public.help_messages where id = new.id) then raise exception 'already sent' using errcode = '23505'; end if;
  select * into q from public.help_requests where id = new.request_id for update;
  if q.status = 'closed' then raise exception 'USER: This request is closed. Send a new one if you still need help.'; end if;
  new.author_id := auth.uid(); new.from_office := q.profile_id <> auth.uid();
  if not new.from_office and (select count(*) from public.help_messages where author_id = auth.uid() and created_at > now() - interval '1 hour') >= 30 then
    raise exception 'USER: That is a lot of messages. Wait a while, or call the office.'; end if;
  select full_name into new.author_name from public.profiles where id = auth.uid();
  update public.help_requests set status = case when new.from_office then 'answered' else 'open' end, updated_at = now() where id = q.id;
  return new;
end $$;
create trigger check_message before insert on public.help_messages for each row execute function private.check_message();

-- The page makes the id, so pressing send twice asks once.
create function private.ask_office(p_id uuid, p_topic text, p_subject text, p_body text) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if not (private.has_role('student') or private.has_role('teacher')) then raise exception 'not allowed' using errcode = '42501'; end if;
  if exists (select 1 from public.help_requests where id = p_id and profile_id = me) then return; end if;
  if (select count(*) from public.help_requests where profile_id = me and created_at > now() - interval '1 day') >= 8 then
    raise exception 'USER: You have sent several requests today. Add to one of them, or call the office.'; end if;
  insert into public.help_requests(id, profile_id, person_name, topic, subject)
    select p_id, me, full_name, p_topic, btrim(p_subject) from public.profiles where id = me;
  insert into public.help_messages(request_id, body) values (p_id, btrim(p_body));
end $$;
create function public.ask_office(p_id uuid, p_topic text, p_subject text, p_body text) returns void
language sql security invoker set search_path = '' as $$ select private.ask_office(p_id, p_topic, p_subject, p_body) $$;

create function private.check_notice() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.paid_on > (now() at time zone 'Africa/Lagos')::date then raise exception 'USER: The payment date is in the future.'; end if;
    if (select count(*) from public.payment_notices where student_id = new.student_id and status = 'new' and id <> new.id) >= 5 then
      raise exception 'USER: The office is still checking your earlier payments.'; end if;
    return new;
  end if;
  if old.status <> 'new' then raise exception 'USER: This was already dealt with.'; end if;
  if new.status = 'declined' then
    if char_length(btrim(coalesce(new.note, ''))) < 3 then raise exception 'USER: Tell the student why.'; end if;
  elsif new.status <> 'confirmed' or not exists (select 1 from public.payments where id = new.id) then
    raise exception 'USER: Confirm it or decline it.'; end if;
  new.handled_by := auth.uid(); new.handled_at := now();
  return new;
end $$;
create trigger check_notice before insert or update on public.payment_notices for each row execute function private.check_notice();

-- Turns a notice into a real payment with a receipt, both or neither.
create function private.confirm_notice(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare n public.payment_notices; r text;
begin
  if not private.is_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  select * into n from public.payment_notices where id = p_id for update;
  if n.id is null or n.status <> 'new' then raise exception 'USER: This was already dealt with.'; end if;
  select receipt_no into r from public.payments where cancelled_at is null and method <> 'cash' and lower(btrim(reference)) = lower(btrim(n.reference)) limit 1;
  if r is not null then raise exception 'USER: That reference is already on receipt %. Check it is not the same payment.', r; end if;
  insert into public.payments(id, student_id, amount, method, reference, paid_on) values (n.id, n.student_id, n.amount, n.method, btrim(n.reference), n.paid_on);
  update public.payment_notices set status = 'confirmed' where id = n.id;
end $$;
create function public.confirm_notice(p_id uuid) returns void language sql security invoker set search_path = '' as $$ select private.confirm_notice(p_id) $$;

create function private.issue_certificate(p_enrolment uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare e public.enrolments; k text; made uuid;
begin
  if not private.is_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  select * into e from public.enrolments where id = p_enrolment for update;
  if e.id is null or e.status <> 'completed' then raise exception 'USER: Mark the student as completed first.'; end if;
  if exists (select 1 from public.certificates where enrolment_id = e.id and revoked_at is null) then raise exception 'USER: They already have a certificate for this class.'; end if;
  k := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12));  -- 48 random bits: cannot be guessed
  insert into public.certificates(enrolment_id, student_id, code, student_name, course_title, issued_by)
    select e.id, e.student_id, substr(k, 1, 4) || '-' || substr(k, 5, 4) || '-' || substr(k, 9, 4), p.full_name, co.title, auth.uid()
    from public.profiles p, public.classes c join public.courses co on co.id = c.course_id where p.id = e.student_id and c.id = e.class_id
    returning id into made;
  return made;
end $$;
create function public.issue_certificate(p_enrolment uuid) returns uuid language sql security invoker set search_path = '' as $$ select private.issue_certificate(p_enrolment) $$;

create function private.check_certificate() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.revoked_at is not null then raise exception 'USER: This certificate was already withdrawn.'; end if;
  if char_length(btrim(coalesce(new.revoke_reason, ''))) < 3 then raise exception 'USER: Give a reason for withdrawing it.'; end if;
  new.revoked_at := now(); return new;
end $$;
create trigger check_certificate before update on public.certificates for each row execute function private.check_certificate();

-- For employers, on the public website. Without the exact code it returns nothing; with it, only what is printed on the paper.
create function public.verify_certificate(p_code text) returns table (student_name text, course_title text, issued_on date, valid boolean)
language sql stable security definer set search_path = '' as $$
  select c.student_name, c.course_title, c.issued_on, c.revoked_at is null from public.certificates c
  where replace(c.code, '-', '') = regexp_replace(upper(p_code), '[^0-9A-F]', '', 'g')
$$;

create function private.check_note() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not private.in_class(new.class_id, new.student_id) then raise exception 'USER: This student is not in the class.'; end if;
  select full_name into new.author_name from public.profiles where id = new.author_id;
  return new;
end $$;
create trigger check_note before insert on public.student_notes for each row execute function private.check_note();

revoke execute on function private.front_desk_list(), private.check_task(), private.sign_work(boolean), private.check_leave(), private.check_message(), private.ask_office(uuid, text, text, text),
  private.check_notice(), private.confirm_notice(uuid), private.issue_certificate(uuid), private.check_certificate(), private.check_note() from public, anon;
grant execute on function private.front_desk_list(), private.sign_work(boolean), private.ask_office(uuid, text, text, text), private.confirm_notice(uuid), private.issue_certificate(uuid) to authenticated;
revoke execute on function public.front_desk_list(), public.sign_work(boolean), public.ask_office(uuid, text, text, text), public.confirm_notice(uuid), public.issue_certificate(uuid), public.verify_certificate(text) from public, anon, authenticated, service_role;
grant execute on function public.front_desk_list(), public.sign_work(boolean), public.ask_office(uuid, text, text, text), public.confirm_notice(uuid), public.issue_certificate(uuid) to authenticated;
grant execute on function public.verify_certificate(text) to anon, authenticated;

-- ---------- activity log ----------
create trigger log_leave after update on public.leave_requests for each row execute function private.log_change();
create trigger log_hours after update on public.work_hours for each row when (auth.uid() is distinct from new.profile_id) execute function private.log_change();
create trigger log_notices after update on public.payment_notices for each row when (new.status = 'declined') execute function private.log_change();
create trigger log_certificates after insert or update on public.certificates for each row execute function private.log_change();
create trigger log_notes after delete on public.student_notes for each row execute function private.log_change();

-- ---------- proof of payment files: the student and admins only ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('payment-proofs', 'payment-proofs', false, 5242880, array['image/webp','image/jpeg','image/png','application/pdf']);
create policy "proofs read" on storage.objects for select to authenticated
  using (bucket_id = 'payment-proofs' and (((storage.foldername(name))[1] = (select auth.uid())::text and (select private.is_active())) or (select private.is_admin())));
create policy "proofs add" on storage.objects for insert to authenticated
  with check (bucket_id = 'payment-proofs' and (storage.foldername(name))[1] = (select auth.uid())::text and (select private.has_role('student')));
create policy "proofs tidy" on storage.objects for delete to authenticated
  using (bucket_id = 'payment-proofs' and (storage.foldername(name))[1] = (select auth.uid())::text
    and not exists (select 1 from public.payment_notices n where n.file_path = storage.objects.name));
commit;
