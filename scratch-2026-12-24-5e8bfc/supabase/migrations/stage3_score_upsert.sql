create or replace function private.check_score() returns trigger
language plpgsql security definer set search_path = '' as $$
declare a public.assessments; r public.scores := coalesce(new, old); why text;
begin
  -- "Insert or change": when the score already exists, the change is checked as an update.
  if tg_op = 'INSERT' and exists (select 1 from public.scores where assessment_id = new.assessment_id and student_id = new.student_id) then return new; end if;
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