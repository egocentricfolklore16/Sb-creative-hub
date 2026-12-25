-- Stage 5: CBT. Question bank, timed tests, automatic marking.
-- Students never read questions or answers from the tables. They go through start, save, submit and review.

create table public.cbt_questions (
  id uuid primary key default gen_random_uuid(),
  subject text not null check (char_length(btrim(subject)) between 2 and 80),
  question text not null check (char_length(btrim(question)) between 3 and 3000),
  options text[] not null check (array_ndims(options) = 1 and cardinality(options) between 2 and 5 and array_position(options, null) is null and array_position(options, '') is null),
  correct_option smallint not null,               -- 1 is A
  explanation text check (char_length(explanation) <= 2000),
  retired boolean not null default false,
  created_by uuid not null default auth.uid() references public.profiles(id),
  created_at timestamptz not null default now(),
  check (correct_option between 1 and cardinality(options))
);
create index cbt_questions_created_by_idx on public.cbt_questions(created_by);
create index cbt_questions_subject_idx on public.cbt_questions(subject);

create table public.cbt_tests (
  id uuid primary key default gen_random_uuid(),
  class_id uuid references public.classes(id) on delete restrict,   -- empty means every student
  title text not null check (char_length(btrim(title)) between 2 and 140),
  minutes int not null check (minutes between 1 and 240),
  attempts_allowed int not null default 1 check (attempts_allowed between 1 and 50),
  shuffle boolean not null default true,
  published boolean not null default false,
  question_count int not null default 0,          -- kept by a trigger
  created_by uuid not null default auth.uid() references public.profiles(id),
  created_at timestamptz not null default now()
);
create index cbt_tests_class_idx on public.cbt_tests(class_id);
create index cbt_tests_created_by_idx on public.cbt_tests(created_by);

create table public.cbt_test_questions (
  test_id uuid not null references public.cbt_tests(id) on delete cascade,
  question_id uuid not null references public.cbt_questions(id) on delete restrict,
  position int not null default 0,
  primary key (test_id, question_id)
);
create index cbt_test_questions_question_idx on public.cbt_test_questions(question_id);

create table public.cbt_attempts (
  id uuid primary key default gen_random_uuid(),
  test_id uuid not null references public.cbt_tests(id) on delete restrict,
  student_id uuid not null references public.students(profile_id) on delete restrict,
  started_at timestamptz not null default now(),
  expires_at timestamptz not null,
  submitted_at timestamptz,
  score int,
  total int not null
);
create index cbt_attempts_test_idx on public.cbt_attempts(test_id);
create index cbt_attempts_student_idx on public.cbt_attempts(student_id);
create unique index cbt_attempts_one_open on public.cbt_attempts(test_id, student_id) where submitted_at is null;

create table public.cbt_answers (
  attempt_id uuid not null references public.cbt_attempts(id) on delete restrict,
  question_id uuid not null references public.cbt_questions(id) on delete restrict,
  chosen_option smallint not null,
  is_correct boolean,                             -- empty until the test is submitted
  primary key (attempt_id, question_id)
);
create index cbt_answers_question_idx on public.cbt_answers(question_id);

-- ---------- access ----------
do $$ declare t text; begin
  foreach t in array array['cbt_questions','cbt_tests','cbt_test_questions','cbt_attempts','cbt_answers'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated, service_role', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end $$;
grant insert (subject, question, options, correct_option, explanation), update (subject, question, options, correct_option, explanation, retired), delete on public.cbt_questions to authenticated;
grant insert (class_id, title, minutes, attempts_allowed, shuffle), update (class_id, title, minutes, attempts_allowed, shuffle, published), delete on public.cbt_tests to authenticated;
grant insert, delete on public.cbt_test_questions to authenticated;

create function private.run_tests() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select id from public.cbt_tests where class_id in (select private.run_classes()) or (select private.is_admin())
$$;
-- Tests a student may see: open to them now, or already taken.
create function private.my_tests() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select t.id from public.cbt_tests t where private.is_active() and private.has_role('student') and (
    (t.published and (t.class_id is null or t.class_id in (select private.my_classes())))
    or exists (select 1 from public.cbt_attempts a where a.test_id = t.id and a.student_id = (select auth.uid())))
$$;

create policy "staff read" on public.cbt_questions for select to authenticated using ((select private.has_role('teacher')) or (select private.is_admin()));
create policy "staff add" on public.cbt_questions for insert to authenticated
  with check (created_by = (select auth.uid()) and ((select private.has_role('teacher')) or (select private.is_admin())));
create policy "own or office edits" on public.cbt_questions for update to authenticated
  using ((created_by = (select auth.uid()) and (select private.has_role('teacher'))) or (select private.is_admin()))
  with check ((created_by = (select auth.uid()) and (select private.has_role('teacher'))) or (select private.is_admin()));
create policy "own or office removes" on public.cbt_questions for delete to authenticated
  using ((created_by = (select auth.uid()) and (select private.has_role('teacher'))) or (select private.is_admin()));

create policy "read mine or run" on public.cbt_tests for select to authenticated
  using (id in (select private.my_tests()) or class_id in (select private.run_classes()) or (select private.is_admin()));
create policy "run adds" on public.cbt_tests for insert to authenticated
  with check (class_id in (select private.run_classes()) or (select private.is_admin()));
create policy "run edits" on public.cbt_tests for update to authenticated
  using (class_id in (select private.run_classes()) or (select private.is_admin()))
  with check (class_id in (select private.run_classes()) or (select private.is_admin()));
create policy "run removes" on public.cbt_tests for delete to authenticated
  using (class_id in (select private.run_classes()) or (select private.is_admin()));

create policy "run reads" on public.cbt_test_questions for select to authenticated using (test_id in (select private.run_tests()));
create policy "run adds" on public.cbt_test_questions for insert to authenticated with check (test_id in (select private.run_tests()));
create policy "run removes" on public.cbt_test_questions for delete to authenticated using (test_id in (select private.run_tests()));

create policy "read own or run" on public.cbt_attempts for select to authenticated
  using ((student_id = (select auth.uid()) and (select private.is_active())) or test_id in (select private.run_tests()));
create policy "read own submitted or run" on public.cbt_answers for select to authenticated
  using (attempt_id in (select id from public.cbt_attempts where (student_id = (select auth.uid()) and submitted_at is not null) or test_id in (select private.run_tests())));

-- ---------- rules ----------
create function private.check_question() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (new.question, new.options, new.correct_option) is distinct from (old.question, old.options, old.correct_option) and exists (
      select 1 from public.cbt_test_questions tq join public.cbt_attempts a on a.test_id = tq.test_id where tq.question_id = new.id) then
    raise exception 'USER: Students have already seen this question in a test, so it cannot change. Retire it and write a new one.'; end if;
  return new;
end $$;
create trigger check_question before update on public.cbt_questions for each row execute function private.check_question();

create function private.check_test() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.published and new.question_count = 0 then
    if old.published then new.published := false; else raise exception 'USER: Add at least one question before opening the test.'; end if;
  end if;
  if (new.class_id, new.minutes) is distinct from (old.class_id, old.minutes) and exists (select 1 from public.cbt_attempts where test_id = new.id) then
    raise exception 'USER: Students have already started this test, so its class and time cannot change.'; end if;
  return new;
end $$;
create trigger check_test before update on public.cbt_tests for each row execute function private.check_test();

create function private.check_test_question() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r public.cbt_test_questions := coalesce(new, old);
begin
  perform 1 from public.cbt_tests where id = r.test_id for update;  -- waits for anyone starting the test right now
  if exists (select 1 from public.cbt_attempts where test_id = r.test_id) then
    raise exception 'USER: Students have already started this test, so its questions cannot change.'; end if;
  if tg_op = 'INSERT' and exists (select 1 from public.cbt_questions where id = r.question_id and retired) then
    raise exception 'USER: That question is retired.'; end if;
  return r;
end $$;
create trigger check_test_question before insert or delete on public.cbt_test_questions for each row execute function private.check_test_question();

create function private.count_questions() returns trigger
language plpgsql security definer set search_path = '' as $$
declare t uuid := coalesce(new.test_id, old.test_id);
begin
  update public.cbt_tests set question_count = (select count(*) from public.cbt_test_questions where test_id = t) where id = t;
  return null;
end $$;
create trigger count_questions after insert or delete on public.cbt_test_questions for each row execute function private.count_questions();

-- ---------- sitting a test ----------
create function private.cbt_finish(p_attempt uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.cbt_answers a set is_correct = (a.chosen_option = q.correct_option)
    from public.cbt_questions q where q.id = a.question_id and a.attempt_id = p_attempt;
  update public.cbt_attempts set submitted_at = least(now(), expires_at),
    score = (select count(*) from public.cbt_answers where attempt_id = p_attempt and is_correct)
    where id = p_attempt and submitted_at is null;
end $$;

-- Marks tests whose time ran out without being handed in, using the answers saved so far.
create function private.cbt_close() returns void
language plpgsql security definer set search_path = '' as $$
declare x uuid;
begin
  if not private.is_active() then return; end if;
  for x in select id from public.cbt_attempts where submitted_at is null and expires_at + interval '15 seconds' < now()
      and (student_id = auth.uid() or test_id in (select private.run_tests())) for update skip locked loop
    perform private.cbt_finish(x);
  end loop;
end $$;

create function private.cbt_start(p_test uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t public.cbt_tests; a public.cbt_attempts; me uuid := auth.uid();
begin
  if not exists (select 1 from public.students s where s.profile_id = me and s.status = 'active') or not private.is_active() then
    raise exception 'USER: Only current students can take a test.'; end if;
  perform pg_advisory_xact_lock(hashtextextended(me::text || p_test::text, 0));
  perform private.cbt_close();
  select * into t from public.cbt_tests where id = p_test for share;
  select * into a from public.cbt_attempts where test_id = p_test and student_id = me and submitted_at is null;
  if a.id is null then
    if t.id is null or not t.published or not (t.class_id is null or t.class_id in (select private.my_classes())) then
      raise exception 'USER: This test is not open to you.'; end if;
    if (select count(*) from public.cbt_attempts where test_id = p_test and student_id = me) >= t.attempts_allowed then
      raise exception 'USER: You have used all your tries for this test.'; end if;
    insert into public.cbt_attempts(test_id, student_id, expires_at, total) values (p_test, me, now() + make_interval(mins => t.minutes), t.question_count) returning * into a;
  end if;
  return jsonb_build_object('attempt', a.id, 'title', t.title, 'seconds_left', greatest(0, extract(epoch from a.expires_at - now())),
    'questions', (select jsonb_agg(jsonb_build_object('id', q.id, 'question', q.question, 'options', to_jsonb(q.options), 'chosen', w.chosen_option)
        order by case when t.shuffle then md5(a.id::text || q.id::text) end, tq.position, q.id)
      from public.cbt_test_questions tq join public.cbt_questions q on q.id = tq.question_id
      left join public.cbt_answers w on w.attempt_id = a.id and w.question_id = q.id where tq.test_id = p_test));
end $$;

create function private.cbt_put(p_attempt uuid, p_question uuid, p_option int) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.cbt_attempts;
begin
  select * into a from public.cbt_attempts where id = p_attempt and student_id = auth.uid() for update;
  if a.id is null or not private.is_active() then raise exception 'not allowed' using errcode = '42501'; end if;
  if a.submitted_at is not null then raise exception 'USER: This test was already handed in.'; end if;
  if now() > a.expires_at + interval '15 seconds' then raise exception 'USER: Your time is up.'; end if;
  if not exists (select 1 from public.cbt_test_questions tq join public.cbt_questions q on q.id = tq.question_id
      where tq.test_id = a.test_id and q.id = p_question and p_option between 1 and cardinality(q.options)) then
    raise exception 'USER: That answer is not part of this test.'; end if;
  insert into public.cbt_answers(attempt_id, question_id, chosen_option) values (p_attempt, p_question, p_option)
    on conflict (attempt_id, question_id) do update set chosen_option = excluded.chosen_option;
end $$;

-- p_answers: {"question id": option}. Sent with the last press so an answer that failed to save is not lost.
create function private.cbt_submit(p_attempt uuid, p_answers jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare a public.cbt_attempts; k text; v text;
begin
  select * into a from public.cbt_attempts where id = p_attempt and student_id = auth.uid() for update;
  if a.id is null or not private.is_active() then raise exception 'not allowed' using errcode = '42501'; end if;
  if a.submitted_at is not null then return a.id; end if;           -- pressed twice, or already closed
  if now() <= a.expires_at + interval '15 seconds' then
    for k, v in select * from jsonb_each_text(coalesce(p_answers, '{}'::jsonb)) loop perform private.cbt_put(p_attempt, k::uuid, v::int); end loop;
  end if;
  perform private.cbt_finish(p_attempt);
  return a.id;
end $$;

create function private.cbt_review(p_attempt uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare a public.cbt_attempts; t public.cbt_tests;
begin
  select * into a from public.cbt_attempts where id = p_attempt;
  if a.id is null or a.submitted_at is null or not private.is_active() or not (a.student_id = auth.uid() or a.test_id in (select private.run_tests())) then return null; end if;
  select * into t from public.cbt_tests where id = a.test_id;
  return jsonb_build_object('test_id', t.id, 'title', t.title, 'student', (select full_name from public.profiles where id = a.student_id),
    'score', a.score, 'total', a.total, 'started_at', a.started_at, 'submitted_at', a.submitted_at,
    'questions', (select jsonb_agg(jsonb_build_object('question', q.question, 'options', to_jsonb(q.options), 'correct', q.correct_option, 'chosen', w.chosen_option, 'explanation', q.explanation)
        order by case when t.shuffle then md5(a.id::text || q.id::text) end, tq.position, q.id)
      from public.cbt_test_questions tq join public.cbt_questions q on q.id = tq.question_id
      left join public.cbt_answers w on w.attempt_id = a.id and w.question_id = q.id where tq.test_id = t.id));
end $$;

revoke execute on all functions in schema private from public, anon;
revoke execute on function private.cbt_finish(uuid) from authenticated;
grant execute on function private.run_tests(), private.my_tests(), private.cbt_close(), private.cbt_start(uuid), private.cbt_put(uuid, uuid, int), private.cbt_submit(uuid, jsonb), private.cbt_review(uuid) to authenticated;

-- What the pages call. These run with the caller's own rights and only pass the request on.
create function public.start_cbt_attempt(p_test uuid) returns jsonb language sql security invoker set search_path = '' as $$ select private.cbt_start(p_test) $$;
create function public.save_cbt_answer(p_attempt uuid, p_question uuid, p_option int) returns void language sql security invoker set search_path = '' as $$ select private.cbt_put(p_attempt, p_question, p_option) $$;
create function public.submit_cbt_attempt(p_attempt uuid, p_answers jsonb default '{}') returns uuid language sql security invoker set search_path = '' as $$ select private.cbt_submit(p_attempt, p_answers) $$;
create function public.review_cbt_attempt(p_attempt uuid) returns jsonb language sql stable security invoker set search_path = '' as $$ select private.cbt_review(p_attempt) $$;
create function public.close_cbt_attempts() returns void language sql security invoker set search_path = '' as $$ select private.cbt_close() $$;
do $$ declare f text; begin
  foreach f in array array['start_cbt_attempt(uuid)','save_cbt_answer(uuid,uuid,int)','submit_cbt_attempt(uuid,jsonb)','review_cbt_attempt(uuid)','close_cbt_attempts()'] loop
    execute 'revoke execute on function public.' || f || ' from public, anon, service_role';
    execute 'grant execute on function public.' || f || ' to authenticated';
  end loop;
end $$;

create trigger log_cbt_questions after insert or update or delete on public.cbt_questions for each row execute function private.log_change();
create trigger log_cbt_tests after insert or delete on public.cbt_tests for each row execute function private.log_change();
create trigger log_cbt_tests_changed after update of title, class_id, minutes, attempts_allowed, shuffle, published on public.cbt_tests for each row execute function private.log_change();
