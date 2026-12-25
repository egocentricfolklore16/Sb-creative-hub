-- Stage 7: corrections found in review. Safe to run once on a database that has stages 1 to 6. Changes no records.

-- ---------- numbers past 9999 ----------
-- lpad() also CUTS long text, so number 10000 became 1000 and clashed with the real 1000.
create or replace function public.next_student_no() returns text
language sql volatile security definer set search_path = '' as $$
  insert into private.student_counters as c values (extract(year from now() at time zone 'Africa/Lagos')::int, 1)
  on conflict (year) do update set last_no = c.last_no + 1
  returning 'SBC-' || year || '-' || lpad(last_no::text, greatest(4, length(last_no::text)), '0')
$$;

create or replace function private.check_money() returns trigger
language plpgsql security definer set search_path = '' as $$
declare y int; k int;
begin
  if tg_op = 'UPDATE' then
    if old.cancelled_at is not null then raise exception 'USER: This was already cancelled.'; end if;
    if char_length(btrim(coalesce(new.cancel_reason, ''))) < 3 then raise exception 'USER: Give a reason for cancelling.'; end if;
    new.cancel_reason := btrim(new.cancel_reason); new.cancelled_at := now(); new.cancelled_by := auth.uid();
    return new;
  end if;
  if tg_table_name = 'charges' then
    if new.enrolment_id is not null and not exists (select 1 from public.enrolments where id = new.enrolment_id and student_id = new.student_id) then
      raise exception 'USER: That class belongs to another student.'; end if;
    return new;
  end if;
  if not private.is_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  -- The same payment sent again: already saved, so no second receipt number.
  if exists (select 1 from public.payments where id = new.id) then raise exception 'already saved' using errcode = '23505'; end if;
  if new.paid_on > (now() at time zone 'Africa/Lagos')::date then raise exception 'USER: The payment date is in the future.'; end if;
  if new.method <> 'cash' and char_length(btrim(coalesce(new.reference, ''))) < 3 then raise exception 'USER: Enter the bank or POS reference.'; end if;
  new.received_by := auth.uid();
  select full_name into new.received_by_name from public.profiles where id = new.received_by;
  y := extract(year from now() at time zone 'Africa/Lagos');
  insert into private.receipt_counters as c values (y, 1) on conflict (year) do update set last_no = c.last_no + 1 returning last_no into k;
  new.receipt_no := 'RCP-' || y || '-' || lpad(k::text, greatest(4, length(k::text)), '0');
  return new;
end $$;

-- ---------- guardian consent belongs to one person ----------
-- A different guardian gets a new consent date. Emptying the name removes the guardian;
-- check_guardian runs straight afterwards and refuses that for a student under 18.
create or replace function private.save_guardian(p_uid uuid, g jsonb, p_actor uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare old public.guardians; ok boolean := coalesce((g->>'consent')::boolean, false); same boolean;
begin
  if g is null or jsonb_typeof(g) <> 'object' then return; end if;
  select * into old from public.guardians where student_id = p_uid order by id limit 1;
  if coalesce(btrim(g->>'name'), '') = '' then
    if old.id is not null then delete from public.guardians where id = old.id; end if;
    return;
  end if;
  if old.id is null then
    insert into public.guardians(student_id, name, relationship, phone, consent_given_at, consent_recorded_by)
    values (p_uid, btrim(g->>'name'), btrim(g->>'relationship'), btrim(g->>'phone'),
            case when ok then now() end, case when ok then p_actor end);
  else
    same := lower(btrim(old.name)) = lower(btrim(g->>'name')) and old.consent_given_at is not null;
    update public.guardians set name = btrim(g->>'name'), relationship = btrim(g->>'relationship'), phone = btrim(g->>'phone'),
      consent_given_at = case when ok then case when same then old.consent_given_at else now() end end,
      consent_recorded_by = case when ok then case when same then old.consent_recorded_by else p_actor end end
    where id = old.id;
  end if;
end $$;

-- ---------- coming back to a class ----------
-- The earlier fee stays when a student withdraws. A different fee typed on return used to be ignored without a word.
create or replace function public.enrol_student(p_class uuid, p_student uuid, p_fee bigint default null, p_due date default null) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare e public.enrolments; ch public.charges; what text;
begin
  if not (select private.is_admin()) then raise exception 'not allowed' using errcode = '42501'; end if;
  select * into e from public.enrolments where class_id = p_class and student_id = p_student;
  if e.status = 'active' then raise exception 'USER: This student is already in the class.'; end if;
  if e.id is null then insert into public.enrolments(class_id, student_id) values (p_class, p_student) returning * into e;
  else update public.enrolments set status = 'active' where id = e.id; end if;
  if p_fee is not null then
    select * into ch from public.charges where enrolment_id = e.id and cancelled_at is null;
    if ch.id is not null then
      if ch.amount <> p_fee or (p_due is not null and p_due is distinct from ch.due_on) then
        raise exception 'USER: This student still has the earlier fee and date for this class. Cancel it on their fees page first, or leave the fee empty to keep it.'; end if;
      return e.id;
    end if;
    select co.title || ', ' || c.name into what from public.classes c join public.courses co on co.id = c.course_id where c.id = p_class;
    insert into public.charges(student_id, enrolment_id, description, amount, due_on) values (p_student, e.id, what, p_fee, p_due);
  end if;
  return e.id;
end $$;

-- ---------- emailed password links ----------
-- A new password from the office ends every session. An old link's token must not undo that while it is still in date.
create or replace function private.password_from_email() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from jsonb_array_elements(coalesce(auth.jwt()->'amr', '[]')) m where m->>'method' in ('otp', 'recovery', 'magiclink'))
    or not exists (select 1 from auth.sessions s where s.id = nullif(auth.jwt()->>'session_id', '')::uuid and s.user_id = auth.uid()) then
    raise exception 'not allowed' using errcode = '42501'; end if;
  update public.profiles set must_change_password = false where id = auth.uid() and status = 'active';
  if not found then raise exception 'not allowed' using errcode = '42501'; end if;
  insert into public.activity_log(actor_id, subject_id, action) values (auth.uid(), auth.uid(), 'password_changed');
end $$;
