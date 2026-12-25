-- Stage 4: course fees, charges, payments, receipts, balances. All amounts are in kobo (100 kobo = 1 naira).

alter table public.courses add column standard_fee bigint check (standard_fee > 0 and standard_fee <= 10000000000);

create table public.charges (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(profile_id) on delete restrict,
  enrolment_id uuid references public.enrolments(id) on delete restrict,
  description text not null check (char_length(btrim(description)) between 2 and 250),
  amount bigint not null check (amount > 0 and amount <= 10000000000),
  due_on date,
  created_by uuid not null default auth.uid() references public.profiles(id),
  created_at timestamptz not null default now(),
  cancelled_at timestamptz,
  cancelled_by uuid references public.profiles(id),
  cancel_reason text check (char_length(cancel_reason) <= 300),
  check ((cancelled_at is null) = (cancel_reason is null))
);
create index charges_student_idx on public.charges(student_id);
create unique index charges_one_per_enrolment on public.charges(enrolment_id) where cancelled_at is null;
create index charges_enrolment_idx on public.charges(enrolment_id);
create index charges_created_by_idx on public.charges(created_by);
create index charges_cancelled_by_idx on public.charges(cancelled_by);

create table public.payments (
  id uuid primary key default gen_random_uuid(),   -- the page makes this id, so sending the same payment twice saves it once
  student_id uuid not null references public.students(profile_id) on delete restrict,
  amount bigint not null check (amount > 0 and amount <= 10000000000),
  method text not null check (method in ('cash','transfer','pos')),
  reference text check (char_length(reference) <= 120),
  paid_on date not null default (now() at time zone 'Africa/Lagos')::date,
  receipt_no text not null unique,
  received_by uuid not null references public.profiles(id),
  received_by_name text not null,                  -- as printed on the receipt
  created_at timestamptz not null default now(),
  cancelled_at timestamptz,
  cancelled_by uuid references public.profiles(id),
  cancel_reason text check (char_length(cancel_reason) <= 300),
  check ((cancelled_at is null) = (cancel_reason is null))
);
create index payments_student_idx on public.payments(student_id);
create index payments_paid_on_idx on public.payments(paid_on);
create index payments_received_by_idx on public.payments(received_by);
create index payments_cancelled_by_idx on public.payments(cancelled_by);

create table private.receipt_counters (year int primary key, last_no int not null);
revoke all on private.receipt_counters from public, anon, authenticated;

-- ---------- access: the office adds and cancels; students read their own; teachers see nothing ----------
alter table public.charges enable row level security;
alter table public.payments enable row level security;
revoke all on public.charges, public.payments from anon, authenticated, service_role;
grant select on public.charges, public.payments to authenticated;
grant insert (id, student_id, enrolment_id, description, amount, due_on) on public.charges to authenticated;
grant insert (id, student_id, amount, method, reference, paid_on) on public.payments to authenticated;
grant update (cancel_reason) on public.charges, public.payments to authenticated;

do $$ declare t text; begin
  foreach t in array array['charges','payments'] loop
    execute format('create policy "read own or office" on public.%I for select to authenticated
      using ((student_id = (select auth.uid()) and (select private.is_active())) or (select private.is_admin()))', t);
    execute format('create policy "office adds" on public.%I for insert to authenticated with check ((select private.is_admin()))', t);
    execute format('create policy "office cancels" on public.%I for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()))', t);
  end loop;
end $$;

-- ---------- rules ----------
create function private.check_money() returns trigger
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
  if new.paid_on > (now() at time zone 'Africa/Lagos')::date then raise exception 'USER: The payment date is in the future.'; end if;
  if new.method <> 'cash' and char_length(btrim(coalesce(new.reference, ''))) < 3 then raise exception 'USER: Enter the bank or POS reference.'; end if;
  new.received_by := auth.uid();
  select full_name into new.received_by_name from public.profiles where id = new.received_by;
  if exists (select 1 from public.payments where id = new.id) then return new; end if;  -- a repeat: fails as a duplicate without using a number
  y := extract(year from now() at time zone 'Africa/Lagos');
  insert into private.receipt_counters as c values (y, 1) on conflict (year) do update set last_no = c.last_no + 1 returning last_no into k;
  new.receipt_no := 'RCP-' || y || '-' || lpad(k::text, 4, '0');
  return new;
end $$;
revoke execute on function private.check_money() from public, anon;
create trigger check_charge before insert or update on public.charges for each row execute function private.check_money();
create trigger check_payment before insert or update on public.payments for each row execute function private.check_money();

-- Overdue: payments cover the oldest due fees first.
create view public.student_balances with (security_invoker = true) as
select student_id, sum(charged)::bigint as charged, sum(paid)::bigint as paid, (sum(charged) - sum(paid))::bigint as balance,
  greatest(0, sum(due) - sum(paid))::bigint as overdue
from (
  select student_id, amount as charged, 0::bigint as paid,
    case when due_on < (now() at time zone 'Africa/Lagos')::date then amount else 0 end as due
  from public.charges where cancelled_at is null
  union all
  select student_id, 0, amount, 0 from public.payments where cancelled_at is null
) x group by student_id;
revoke all on public.student_balances from anon, authenticated, service_role;
grant select on public.student_balances to authenticated;

-- Adds a student to a class and charges the fee, both or neither. Runs with the caller's own rights.
create function public.enrol_student(p_class uuid, p_student uuid, p_fee bigint default null, p_due date default null) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare e public.enrolments; what text;
begin
  if not (select private.is_admin()) then raise exception 'not allowed' using errcode = '42501'; end if;
  select * into e from public.enrolments where class_id = p_class and student_id = p_student;
  if e.status = 'active' then raise exception 'USER: This student is already in the class.'; end if;
  if e.id is null then insert into public.enrolments(class_id, student_id) values (p_class, p_student) returning * into e;
  else update public.enrolments set status = 'active' where id = e.id; end if;
  if p_fee is not null and not exists (select 1 from public.charges where enrolment_id = e.id and cancelled_at is null) then
    select co.title || ', ' || c.name into what from public.classes c join public.courses co on co.id = c.course_id where c.id = p_class;
    insert into public.charges(student_id, enrolment_id, description, amount, due_on) values (p_student, e.id, what, p_fee, p_due);
  end if;
  return e.id;
end $$;
revoke execute on function public.enrol_student(uuid, uuid, bigint, date) from public, anon, service_role;
grant execute on function public.enrol_student(uuid, uuid, bigint, date) to authenticated;

-- ---------- activity log: say which receipt or charge was cancelled ----------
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
    if tg_table_name in ('charges','payments') then
      a := a || jsonb_strip_nulls(jsonb_build_object('amount', r->'amount', 'description', r->'description', 'receipt_no', r->'receipt_no'));
    end if;
  end if;
  insert into public.activity_log(actor_id, subject_id, action, table_name, before, after)
  values (coalesce((select auth.uid()), nullif(current_setting('app.actor', true), '')::uuid),
          coalesce(r->>'student_id', r->>'teacher_id', r->>'profile_id', r->>'id')::uuid,
          lower(tg_op), tg_table_name, b, a);
  return null;
end $$;
create trigger log_charges after insert or update on public.charges for each row execute function private.log_change();
create trigger log_payments after insert or update on public.payments for each row execute function private.log_change();
