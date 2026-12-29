-- GO LIVE: removes every test person, sample course and test payment, restarts receipt and student numbers at 1,
-- and makes the second sign-in code compulsory for the office.
--
-- THIS CANNOT BE UNDONE. Run it once, just before the first real student is added.
-- It is locked: change 'locked' below to 'clear test data' to run it, and type the email addresses of the real admins.
-- It stops by itself, changing nothing, if anything looks wrong.
do $$
declare
  unlock text := 'locked';
  test_emails text[] := array['admin.test@example.com', 'teacher.test@example.com', 'teacher2.test@example.com', 'student.test@example.com',
    'sbc-2026-0002@students.portal.invalid', 'sbc-2026-0005@students.portal.invalid', 'admin2.test@example.com'];
  real_admins text[] := array[]::text[];   -- for example array['first@example.org', 'second@example.org']
  test_ids uuid[]; stranger text;
begin
  if unlock <> 'clear test data' then raise exception 'This script is locked. Nothing was changed.'; end if;
  select array_agg(id) into test_ids from auth.users where email = any(test_emails);
  if test_ids is null then raise exception 'There are no test accounts, so this was already done. Nothing was changed.'; end if;
  -- The test passwords were once public, so an account nobody recognises may be an intruder. This would also erase the record of it.
  if cardinality(real_admins) < 2 then raise exception 'Type the email addresses of the real admins first. Nothing was changed.'; end if;
  select string_agg(coalesce(email, id::text), ', ') into stranger from auth.users where id <> all(test_ids) and (email is null or lower(email) not in (select lower(btrim(x)) from unnest(real_admins) x));
  if stranger is not null then raise exception 'These accounts are neither test accounts nor on your list of admins: %. Nothing was changed.', stranger; end if;
  if exists (select 1 from auth.users u where u.id <> all(test_ids) and not exists (select 1 from public.user_roles r where r.profile_id = u.id and r.role = 'admin'))
    or exists (select 1 from public.user_roles r where r.profile_id <> all(test_ids) and r.role <> 'admin') then
    raise exception 'A real student or teacher is already in the portal. Nothing was changed.'; end if;
  if (select count(*) from public.profiles p where p.id <> all(test_ids) and p.status = 'active' and not p.must_change_password
      and exists (select 1 from auth.mfa_factors f where f.user_id = p.id and f.status = 'verified')) < 2 then
    raise exception 'Two real admins must first choose their own password and set up their second code. Nothing was changed.'; end if;
  if to_regclass('public.online_payments') is not null then
    if exists (select 1 from public.online_payments where status <> 'started' and not is_test) then raise exception 'Real money has already been paid online. Nothing was changed.'; end if;
  end if;
  if exists (select 1 from storage.objects) then
    raise exception 'Delete the test files first, in Supabase under Storage. Nothing was changed.'; end if;

  -- Programmes stay, because their names are real. Everything below them goes.
  -- The stage 9 tables point at these, so they are all cleared in one go.
  execute 'truncate public.cbt_answers, public.cbt_attempts, public.cbt_test_questions, public.cbt_tests, public.cbt_questions, public.payments, public.charges, public.scores, public.assessments, public.submission_marks, public.submissions, public.assignments, public.materials, public.attendance, public.class_sessions, public.class_teachers, public.enrolments, public.announcements, public.calendar_events, public.classes, public.courses, public.guardians, public.students, private.receipt_counters, private.student_counters'
    || case when to_regclass('public.tasks') is not null then ', public.certificates, public.payment_notices, public.student_notes, public.help_messages, public.help_requests, public.leave_requests, public.work_hours, public.tasks' else '' end;
  if to_regclass('public.online_payments') is not null then truncate public.online_payments, public.bookings;
  elsif to_regclass('public.bookings') is not null then truncate public.bookings; end if;
  delete from public.user_roles where profile_id = any(test_ids);
  delete from public.profile_private where profile_id = any(test_ids);
  truncate public.activity_log restart identity;
  alter table public.profiles disable trigger log_profiles;
  delete from public.profiles where id = any(test_ids);
  alter table public.profiles enable trigger log_profiles;
  delete from auth.users where id = any(test_ids);
  update private.settings set admin_code_required = true;
end $$;
