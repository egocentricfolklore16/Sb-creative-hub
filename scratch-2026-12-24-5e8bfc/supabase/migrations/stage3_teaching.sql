-- Stage 3: attendance, materials, assignments, marking, results, and private file storage.

create table public.attendance (
  session_id uuid not null references public.class_sessions(id) on delete restrict,
  student_id uuid not null references public.students(profile_id) on delete restrict,
  status text not null check (status in ('present','late','absent','excused')),
  marked_by uuid not null default auth.uid() references public.profiles(id),
  marked_at timestamptz not null default now(),
  primary key (session_id, student_id)
);
create index attendance_student_idx on public.attendance(student_id);
create index attendance_marked_by_idx on public.attendance(marked_by);

create table public.materials (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete restrict,
  title text not null check (char_length(btrim(title)) between 2 and 140),
  file_path text unique,
  file_name text check (char_length(file_name) <= 200),
  link text check (link ~ '^https://[^\s]+$' and char_length(link) <= 500),
  uploaded_by uuid not null default auth.uid() references public.profiles(id),
  created_at timestamptz not null default now(),
  check (num_nonnulls(file_path, link) = 1),
  check (file_path is null or (file_path like class_id::text || '/%' and file_name is not null))
);
create index materials_class_idx on public.materials(class_id);
create index materials_uploaded_by_idx on public.materials(uploaded_by);

create table public.assignments (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete restrict,
  title text not null check (char_length(btrim(title)) between 2 and 140),
  instructions text not null check (char_length(btrim(instructions)) between 1 and 8000),
  due_at timestamptz not null,
  max_score numeric(6,2) not null default 100 check (max_score > 0 and max_score <= 1000),
  published boolean not null default false,
  created_by uuid not null default auth.uid() references public.profiles(id),
  created_at timestamptz not null default now()
);
create index assignments_class_idx on public.assignments(class_id);
create index assignments_created_by_idx on public.assignments(created_by);

create table public.submissions (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.assignments(id) on delete restrict,
  student_id uuid not null default auth.uid() references public.students(profile_id) on delete restrict,
  note text check (char_length(note) <= 8000),
  link text check (link ~ '^https://[^\s]+$' and char_length(link) <= 500),
  file_path text unique,
  file_name text check (char_length(file_name) <= 200),
  submitted_at timestamptz not null default now(),
  unique (assignment_id, student_id),
  check (num_nonnulls(note, link, file_path) > 0),
  check (file_path is null or (file_path like assignment_id::text || '/' || student_id::text || '/%' and file_name is not null))
);
create index submissions_student_idx on public.submissions(student_id);

create table public.submission_marks (
  submission_id uuid primary key references public.submissions(id) on delete restrict,
  score numeric(6,2) not null check (score >= 0),
  feedback text check (char_length(feedback) <= 4000),
  marked_by uuid not null default auth.uid() references public.profiles(id),
  returned_at timestamptz
);
create index submission_marks_marked_by_idx on public.submission_marks(marked_by);

create table public.assessments (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete restrict,
  title text not null check (char_length(btrim(title)) between 2 and 140),
  max_score numeric(6,2) not null default 100 check (max_score > 0 and max_score <= 1000),
  weight numeric(5,2) not null default 1 check (weight > 0 and weight <= 100),
  published_at timestamptz,
  created_by uuid not null default auth.uid() references public.profiles(id),
  created_at timestamptz not null default now()
);
create index assessments_class_idx on public.assessments(class_id);
create index assessments_created_by_idx on public.assessments(created_by);

create table public.scores (
  assessment_id uuid not null references public.assessments(id) on delete restrict,
  student_id uuid not null references public.students(profile_id) on delete restrict,
  score numeric(6,2) not null check (score >= 0),
  comment text check (char_length(comment) <= 1000),
  change_reason text,   -- sent with a change to a published score, moved to the activity log, never kept here
  primary key (assessment_id, student_id)
);
create index scores_student_idx on public.scores(student_id);

-- ---------- access ----------
do $$ declare t text; begin
  foreach t in array array['attendance','materials','assignments','submissions','submission_marks','assessments','scores'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated, service_role', t);
    execute format('grant select, insert on public.%I to authenticated', t);
  end loop;
end $$;
grant update on public.attendance, public.submission_marks, public.scores to authenticated;
grant update (title, instructions, due_at, max_score, published) on public.assignments to authenticated;
grant update (note, link, file_path, file_name) on public.submissions to authenticated;
grant update (title, max_score, weight, published_at) on public.assessments to authenticated;
grant delete on public.materials, public.assignments, public.submission_marks, public.assessments, public.scores to authenticated;

-- Classes this person may run: the ones they teach, or every class for the office.
create function private.run_classes() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select private.taught_classes()
  union select id from public.classes where private.is_admin()
$$;
-- Assignments this student can still hand work in for.
create function private.open_assignments() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select a.id from public.assignments a
  join public.enrolments e on e.class_id = a.class_id and e.student_id = (select auth.uid()) and e.status = 'active'
  where a.published and private.is_active() and not exists (
    select 1 from public.submissions s join public.submission_marks m on m.submission_id = s.id
    where s.assignment_id = a.id and s.student_id = (select auth.uid()))
$$;
revoke execute on function private.run_classes(), private.open_assignments() from public, anon;
grant execute on function private.run_classes(), private.open_assignments() to authenticated;

create policy "read own or run" on public.attendance for select to authenticated
  using ((student_id = (select auth.uid()) and (select private.is_active()))
    or session_id in (select id from public.class_sessions where class_id in (select private.run_classes())));
create policy "run adds" on public.attendance for insert to authenticated
  with check (session_id in (select id from public.class_sessions where class_id in (select private.run_classes())));
create policy "run edits" on public.attendance for update to authenticated
  using (session_id in (select id from public.class_sessions where class_id in (select private.run_classes())))
  with check (session_id in (select id from public.class_sessions where class_id in (select private.run_classes())));

create policy "read class" on public.materials for select to authenticated
  using (class_id in (select private.my_classes()) or class_id in (select private.run_classes()));
create policy "run adds" on public.materials for insert to authenticated
  with check (class_id in (select private.run_classes()) and uploaded_by = (select auth.uid()));
create policy "run removes" on public.materials for delete to authenticated using (class_id in (select private.run_classes()));

create policy "read published or run" on public.assignments for select to authenticated
  using ((published and class_id in (select private.my_classes())) or class_id in (select private.run_classes()));
create policy "run adds" on public.assignments for insert to authenticated
  with check (class_id in (select private.run_classes()) and created_by = (select auth.uid()));
create policy "run edits" on public.assignments for update to authenticated
  using (class_id in (select private.run_classes())) with check (class_id in (select private.run_classes()));
create policy "run removes" on public.assignments for delete to authenticated using (class_id in (select private.run_classes()));

create policy "read own or run" on public.submissions for select to authenticated
  using ((student_id = (select auth.uid()) and (select private.is_active()))
    or assignment_id in (select id from public.assignments where class_id in (select private.run_classes())));
create policy "student hands in" on public.submissions for insert to authenticated
  with check (student_id = (select auth.uid()) and assignment_id in (select private.open_assignments()));
create policy "student replaces" on public.submissions for update to authenticated
  using (student_id = (select auth.uid()) and assignment_id in (select private.open_assignments()))
  with check (student_id = (select auth.uid()) and assignment_id in (select private.open_assignments()));

create policy "read returned or run" on public.submission_marks for select to authenticated
  using ((returned_at is not null and submission_id in (select id from public.submissions where student_id = (select auth.uid())))
    or submission_id in (select s.id from public.submissions s join public.assignments a on a.id = s.assignment_id where a.class_id in (select private.run_classes())));
create policy "run adds" on public.submission_marks for insert to authenticated
  with check (submission_id in (select s.id from public.submissions s join public.assignments a on a.id = s.assignment_id where a.class_id in (select private.run_classes())));
create policy "run edits" on public.submission_marks for update to authenticated
  using (submission_id in (select s.id from public.submissions s join public.assignments a on a.id = s.assignment_id where a.class_id in (select private.run_classes())))
  with check (submission_id in (select s.id from public.submissions s join public.assignments a on a.id = s.assignment_id where a.class_id in (select private.run_classes())));
create policy "run removes" on public.submission_marks for delete to authenticated
  using (submission_id in (select s.id from public.submissions s join public.assignments a on a.id = s.assignment_id where a.class_id in (select private.run_classes())));

create policy "read published or run" on public.assessments for select to authenticated
  using ((published_at is not null and class_id in (select private.my_classes())) or class_id in (select private.run_classes()));
create policy "run adds" on public.assessments for insert to authenticated
  with check (class_id in (select private.run_classes()) and created_by = (select auth.uid()) and published_at is null);
create policy "run edits" on public.assessments for update to authenticated
  using (class_id in (select private.run_classes())) with check (class_id in (select private.run_classes()));
create policy "run removes drafts" on public.assessments for delete to authenticated
  using (published_at is null and class_id in (select private.run_classes()));

create policy "read own published or run" on public.scores for select to authenticated
  using ((student_id = (select auth.uid()) and assessment_id in (select id from public.assessments where published_at is not null))
    or assessment_id in (select id from public.assessments where class_id in (select private.run_classes())));
create policy "run adds" on public.scores for insert to authenticated
  with check (assessment_id in (select id from public.assessments where class_id in (select private.run_classes())));
create policy "run edits" on public.scores for update to authenticated
  using (assessment_id in (select id from public.assessments where class_id in (select private.run_classes())))
  with check (assessment_id in (select id from public.assessments where class_id in (select private.run_classes())));
create policy "run removes" on public.scores for delete to authenticated
  using (assessment_id in (select id from public.assessments where class_id in (select private.run_classes())));

-- ---------- rules nobody can break by accident ----------
create function private.in_class(p_class uuid, p_student uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.enrolments where class_id = p_class and student_id = p_student and status <> 'withdrawn')
$$;

create function private.check_attendance() returns trigger
language plpgsql security definer set search_path = '' as $$
declare s public.class_sessions;
begin
  if tg_op = 'UPDATE' and (new.session_id, new.student_id) is distinct from (old.session_id, old.student_id) then raise exception 'USER: That cannot be changed.'; end if;
  select * into s from public.class_sessions where id = new.session_id;
  if s.cancelled then raise exception 'USER: This session was cancelled.'; end if;
  if s.starts_at > now() + interval '30 minutes' then raise exception 'USER: This session has not started yet.'; end if;
  if not private.in_class(s.class_id, new.student_id) then raise exception 'USER: This student is not in the class.'; end if;
  new.marked_by := coalesce(auth.uid(), new.marked_by); new.marked_at := now();
  return new;
end $$;
create trigger check_attendance before insert or update on public.attendance for each row execute function private.check_attendance();

create function private.check_assignment() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.max_score <> old.max_score and exists (select 1 from public.submissions s join public.submission_marks m on m.submission_id = s.id where s.assignment_id = new.id) then
    raise exception 'USER: Some work is already marked, so the highest mark cannot change.'; end if;
  if old.published and not new.published and exists (select 1 from public.submissions where assignment_id = new.id) then
    raise exception 'USER: Students have already handed in work, so this cannot be hidden.'; end if;
  return new;
end $$;
create trigger check_assignment before update on public.assignments for each row execute function private.check_assignment();

create function private.stamp_submission() returns trigger
language plpgsql security definer set search_path = '' as $$
begin new.submitted_at := now(); return new; end $$;
create trigger stamp_submission before insert or update on public.submissions for each row execute function private.stamp_submission();

create function private.check_mark() returns trigger
language plpgsql security definer set search_path = '' as $$
declare a public.assignments; st uuid; r public.submission_marks := coalesce(new, old);
begin
  select x.* into a from public.assignments x join public.submissions s on s.assignment_id = x.id where s.id = r.submission_id;
  select student_id into st from public.submissions where id = r.submission_id;
  if tg_op <> 'DELETE' then
    if tg_op = 'UPDATE' and new.submission_id <> old.submission_id then raise exception 'USER: That cannot be changed.'; end if;
    if new.score > a.max_score then raise exception 'USER: The mark is higher than the highest mark for this assignment.'; end if;
    new.marked_by := coalesce(auth.uid(), new.marked_by);
  end if;
  -- Marks a student has already seen leave a trace when they change.
  if tg_op <> 'INSERT' and old.returned_at is not null then
    insert into public.activity_log(actor_id, subject_id, action, table_name, before, after)
    values (auth.uid(), st, lower(tg_op), 'submission_marks', jsonb_build_object('score', old.score, 'feedback', old.feedback),
      jsonb_build_object('title', a.title, 'class_id', a.class_id) || case when tg_op = 'UPDATE' then jsonb_build_object('score', new.score, 'feedback', new.feedback) else '{}' end);
  end if;
  return r;
end $$;
create trigger check_mark before insert or update or delete on public.submission_marks for each row execute function private.check_mark();

create function private.check_assessment() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.published_at is not null then
    if (new.published_at, new.max_score, new.weight) is distinct from (old.published_at, old.max_score, old.weight) then
      raise exception 'USER: These results are published. Only single scores can be changed, with a reason.'; end if;
    return new;
  end if;
  if exists (select 1 from public.scores where assessment_id = new.id and score > new.max_score) then
    raise exception 'USER: A score already entered is higher than that.'; end if;
  if new.published_at is not null then
    if not exists (select 1 from public.scores where assessment_id = new.id) then raise exception 'USER: Enter at least one score before publishing.'; end if;
    new.published_at := now();
  end if;
  return new;
end $$;
create trigger check_assessment before update on public.assessments for each row execute function private.check_assessment();

create function private.check_score() returns trigger
language plpgsql security definer set search_path = '' as $$
declare a public.assessments; r public.scores := coalesce(new, old); why text;
begin
  select * into a from public.assessments where id = r.assessment_id for share;
  if tg_op = 'DELETE' then
    if a.published_at is not null then raise exception 'USER: A published score cannot be removed.'; end if;
    return old;
  end if;
  if tg_op = 'UPDATE' and (new.assessment_id, new.student_id) is distinct from (old.assessment_id, old.student_id) then raise exception 'USER: That cannot be changed.'; end if;
  if new.score > a.max_score then raise exception 'USER: A score is higher than the highest mark, which is %.', trim_scale(a.max_score); end if;
  if not private.in_class(a.class_id, new.student_id) then raise exception 'USER: This student is not in the class.'; end if;
  why := btrim(coalesce(new.change_reason, ''));
  new.change_reason := null;
  if a.published_at is not null and (tg_op = 'INSERT' or (new.score, new.comment) is distinct from (old.score, old.comment)) then
    if char_length(why) < 3 then raise exception 'USER: Give a reason for changing a published score.'; end if;
    insert into public.activity_log(actor_id, subject_id, action, table_name, before, after)
    values (auth.uid(), new.student_id, 'score_changed', 'scores',
      case when tg_op = 'UPDATE' then jsonb_build_object('score', old.score, 'comment', old.comment) end,
      jsonb_build_object('score', new.score, 'comment', new.comment, 'reason', why, 'title', a.title, 'class_id', a.class_id));
  end if;
  return new;
end $$;
create trigger check_score before insert or update or delete on public.scores for each row execute function private.check_score();
revoke execute on all functions in schema private from public, anon;

create trigger log_attendance after update on public.attendance for each row when (old.status is distinct from new.status) execute function private.log_change();
create trigger log_materials after insert or delete on public.materials for each row execute function private.log_change();
create trigger log_assignments after insert or update or delete on public.assignments for each row execute function private.log_change();
create trigger log_assessments after insert or update or delete on public.assessments for each row execute function private.log_change();

-- ---------- profile photo ----------
grant update (photo_path) on public.profiles to authenticated;
create policy "own photo" on public.profiles for update to authenticated
  using (id = (select auth.uid()) and (select private.is_active()))
  with check (id = (select auth.uid()) and (photo_path is null or photo_path like (select auth.uid())::text || '/%'));

-- ---------- private files ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('materials', 'materials', false, 20971520, null),
  ('submissions', 'submissions', false, 20971520, null),
  ('photos', 'photos', false, 2097152, array['image/webp','image/jpeg','image/png']);

create policy "materials read" on storage.objects for select to authenticated
  using (bucket_id = 'materials' and ((storage.foldername(name))[1] in (select c::text from private.my_classes() c)
    or (storage.foldername(name))[1] in (select c::text from private.run_classes() c)));
create policy "materials add" on storage.objects for insert to authenticated
  with check (bucket_id = 'materials' and (storage.foldername(name))[1] in (select c::text from private.run_classes() c));
create policy "materials remove" on storage.objects for delete to authenticated
  using (bucket_id = 'materials' and (storage.foldername(name))[1] in (select c::text from private.run_classes() c));

-- submissions/<assignment>/<student>/<file>
create policy "submissions read" on storage.objects for select to authenticated
  using (bucket_id = 'submissions' and (((storage.foldername(name))[2] = (select auth.uid())::text and (select private.is_active()))
    or (storage.foldername(name))[1] in (select a.id::text from public.assignments a where a.class_id in (select private.run_classes()))));
create policy "submissions add" on storage.objects for insert to authenticated
  with check (bucket_id = 'submissions' and (storage.foldername(name))[2] = (select auth.uid())::text
    and (storage.foldername(name))[1] in (select a::text from private.open_assignments() a));
create policy "submissions tidy" on storage.objects for delete to authenticated
  using (bucket_id = 'submissions' and (storage.foldername(name))[2] = (select auth.uid())::text
    and not exists (select 1 from public.submissions s where s.file_path = storage.objects.name));

create policy "photos read" on storage.objects for select to authenticated
  using (bucket_id = 'photos' and ((storage.foldername(name))[1] = (select auth.uid())::text or (select private.is_admin())
    or (storage.foldername(name))[1] in (select p::text from private.visible_people() p)));
create policy "photos add" on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text and (select private.is_active()));
create policy "photos remove" on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text and (select private.is_active()));
