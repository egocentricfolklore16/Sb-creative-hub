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
  new.receipt_no := 'RCP-' || y || '-' || lpad(k::text, 4, '0');
  return new;
end $$;