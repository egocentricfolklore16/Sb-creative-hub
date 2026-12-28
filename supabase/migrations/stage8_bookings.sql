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
