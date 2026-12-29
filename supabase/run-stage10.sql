-- RUN THIS ONE FILE, ONCE. It is stage 10 (online payments) and the course fees together. Made by build.js. Do not edit.
-- If anything fails, nothing is changed.
begin;
-- Stage 10: paying online with Paystack. Needs stages 1 to 9. Adds two tables and two columns on bookings; changes no existing records.
-- All amounts are in kobo. A visitor can never set a price or mark anything as paid: only the "paystack" function can, after asking Paystack.
do $$ begin
  if to_regclass('public.students') is null or to_regclass('private.settings') is null then raise exception 'WRONG PROJECT: this is not the portal database. Nothing was changed.'; end if;
  if to_regclass('public.bookings') is null or to_regclass('public.tasks') is null then raise exception 'Run stages 8 and 9 first. Nothing was changed.'; end if;
  if to_regclass('public.online_payments') is not null then raise exception 'ALREADY DONE: stage 10 is in place. Nothing was changed.'; end if;
end $$;

-- ---------- what can be paid for straight away: course fees, filled in by course-prices.sql ----------
create table public.pay_items (
  id text primary key check (id ~ '^[a-z0-9-]{3,90}$'),
  name text not null check (char_length(name) between 2 and 160),
  amount bigint not null check (amount between 10000 and 10000000000),
  on_sale boolean not null default true
);
alter table public.pay_items enable row level security;
revoke all on public.pay_items from anon, authenticated, service_role;

-- ---------- bookings: the office sets a price, the customer pays it ----------
alter table public.bookings add column amount bigint check (amount between 10000 and 10000000000), add column paid_at timestamptz;
grant update (amount) on public.bookings to authenticated;

create or replace function private.check_booking() returns trigger
language plpgsql security definer set search_path = '' as $$
declare today date := (now() at time zone 'Africa/Lagos')::date;
begin
  if tg_op = 'UPDATE' then
    if auth.uid() is null then return new; end if;   -- the payment function marking it as paid
    if new.amount is distinct from old.amount then
      if not private.is_admin() then raise exception 'USER: Only an admin can set the price.'; end if;
      if old.paid_at is not null then raise exception 'USER: This has already been paid, so the price cannot change.'; end if;
    end if;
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

-- ---------- every online payment, from the moment someone presses Pay ----------
create table public.online_payments (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique check (reference ~ '^SBP-[0-9A-F]{24}$'),
  item_id text references public.pay_items(id),
  booking_id uuid references public.bookings(id) on delete restrict,
  description text not null,
  amount bigint not null check (amount > 0),
  name text not null check (char_length(btrim(name)) between 2 and 120),
  email text not null check (char_length(email) <= 200 and email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'),
  phone text not null check (phone ~ '^[0-9+() -]{7,20}$'),
  status text not null default 'started' check (status in ('started', 'paid', 'review')),   -- review: money came in, but something does not match
  note text,
  paid_amount bigint,
  channel text,
  is_test boolean not null default false,
  paid_at timestamptz,
  handled boolean not null default false,          -- the office has dealt with it
  created_at timestamptz not null default now(),
  check ((item_id is null) <> (booking_id is null)),
  check ((status = 'started') = (paid_at is null))
);
create index online_payments_created_idx on public.online_payments(created_at desc);
create index online_payments_booking_idx on public.online_payments(booking_id);
create index online_payments_item_idx on public.online_payments(item_id);
alter table public.online_payments enable row level security;
revoke all on public.online_payments from anon, authenticated, service_role;
grant select, update (handled) on public.online_payments to authenticated;
create policy "admin reads" on public.online_payments for select to authenticated using ((select private.is_admin()));
create policy "admin ticks off" on public.online_payments for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));

-- What a customer sees after typing their booking reference. No name, phone number or details.
create function public.booking_to_pay(p_ref text) returns table (service text, on_date date, start_time time, hours int, status text, amount bigint, paid boolean)
language sql stable security definer set search_path = '' as $$
  select b.service, b.on_date, b.start_time, b.hours, b.status, case when b.status = 'accepted' then b.amount end, b.paid_at is not null
  from public.bookings b where b.ref = upper(btrim(p_ref));
$$;

-- Starts a payment. The price always comes from here, never from the visitor's screen.
create function public.pay_start(p jsonb) returns public.online_payments
language plpgsql security definer set search_path = '' as $$
declare i public.pay_items; b public.bookings; o public.online_payments; cost bigint;
begin
  if char_length(btrim(coalesce(p->>'name', ''))) not between 2 and 120 then raise exception 'USER: Type your full name.'; end if;
  if coalesce(p->>'email', '') !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' or char_length(p->>'email') > 200 then raise exception 'USER: Check your email address.'; end if;
  if coalesce(p->>'phone', '') !~ '^[0-9+() -]{7,20}$' then raise exception 'USER: Check your phone number. Use digits only.'; end if;
  if (select count(*) from public.online_payments where phone = p->>'phone' and created_at > now() - interval '1 hour') >= 10
    or (select count(*) from public.online_payments where created_at > now() - interval '1 hour') >= 200 then
    raise exception 'USER: Too many tries. Please wait an hour, or call the office.'; end if;
  if p ? 'booking' then
    select * into b from public.bookings where ref = upper(btrim(p->>'booking'));
    if b.id is null then raise exception 'USER: We have no booking with that reference.'; end if;
    if b.paid_at is not null then raise exception 'USER: This booking has already been paid.'; end if;
    if b.status <> 'accepted' or b.amount is null then raise exception 'USER: We have not confirmed the price of this booking yet.'; end if;
    cost := b.amount;
  else
    select * into i from public.pay_items where id = p->>'item' and on_sale;
    if i.id is null then raise exception 'USER: That cannot be paid for online yet. Please call the office.'; end if;
    cost := i.amount;
  end if;
  -- The page says what it showed the customer. If the price has changed since, stop.
  if cost is distinct from (p->>'amount')::bigint then raise exception 'USER: The price has changed. Refresh the page, or call the office.'; end if;
  insert into public.online_payments(reference, item_id, booking_id, description, amount, name, email, phone)
  values (p->>'reference', i.id, b.id, coalesce(i.name, b.service || ', ' || b.ref), cost, btrim(p->>'name'), lower(p->>'email'), p->>'phone') returning * into o;
  return o;
end $$;

-- Called only after Paystack itself says the money was received. Safe to call many times for one payment.
create function public.pay_finish(p_reference text, p_amount bigint, p_currency text, p_channel text, p_test boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare o public.online_payments; b public.bookings; why text;
begin
  select * into o from public.online_payments where reference = p_reference for update;
  if o.id is null then return null; end if;
  if o.status = 'started' then
    if p_currency is distinct from 'NGN' then why := 'Paid in another currency';
    elsif p_amount is null or p_amount < o.amount then why := 'Paid less than the price'; end if;
    if o.booking_id is not null then
      select * into b from public.bookings where id = o.booking_id for update;
      if why is null then
        why := case when b.paid_at is not null then 'This booking was already paid' when b.status <> 'accepted' then 'The booking is no longer accepted'
          when b.amount is distinct from o.amount then 'The price was changed while they were paying' end;
      end if;
      if why is null then update public.bookings set paid_at = now() where id = b.id; end if;
    end if;
    update public.online_payments set status = case when why is null then 'paid' else 'review' end, note = why, paid_amount = p_amount, channel = left(p_channel, 40),
      is_test = coalesce(p_test, false), paid_at = now() where id = o.id returning * into o;
  end if;
  return jsonb_build_object('status', o.status, 'description', o.description, 'amount', o.paid_amount, 'test', o.is_test, 'course', o.item_id is not null);
end $$;

revoke execute on function public.booking_to_pay(text), public.pay_start(jsonb), public.pay_finish(text, bigint, text, text, boolean) from public, anon, authenticated, service_role;
grant execute on function public.booking_to_pay(text) to anon, authenticated;
grant execute on function public.pay_start(jsonb), public.pay_finish(text, bigint, text, text, boolean) to service_role;

-- Made by build.js from src/courses.json. Do not edit. Run it in Supabase after stage 10, and again whenever a course fee changes.
update public.pay_items set on_sale = false;
insert into public.pay_items(id, name, amount) values
  ('it-starter-package', 'Starter package', 5000000),
  ('it-advanced-excel-for-business-and-finance', 'Advanced Excel for Business & Finance', 2000000),
  ('it-data-analysis', 'Data Analysis', 5000000),
  ('it-web-design', 'Web Design', 10000000),
  ('it-web-development', 'Web Development', 15000000),
  ('it-mobile-app-development', 'Mobile App Development', 30000000),
  ('it-software-installation-and-pc-troubleshooting', 'Software Installation & PC Troubleshooting', 8000000),
  ('it-networking-fundamentals', 'Networking Fundamentals', 3500000),
  ('media-graphic-design', 'Graphic Design', 6000000),
  ('media-motion-graphics', 'Motion Graphics', 20000000),
  ('media-video-editing', 'Video Editing', 15000000),
  ('media-photography-and-videography', 'Photography & Videography', 20000000),
  ('media-cinematography-and-camera-handling', 'Cinematography & Camera Handling', 18000000),
  ('media-sound-editing-and-audio-production', 'Sound Editing & Audio Production', 5000000),
  ('media-content-creation-for-social-media', 'Content Creation for Social Media', 5000000),
  ('media-brand-design-and-visual-identity', 'Brand Design & Visual Identity', 8000000),
  ('media-ui-ux-design', 'UI/UX Design', 8000000),
  ('media-animation', 'Animation', 15000000),
  ('ai-ai-for-beginners', 'AI for Beginners', 1000000),
  ('ai-ai-content-creation', 'AI Content Creation', 2000000),
  ('ai-ai-graphic-design-and-branding', 'AI Graphic Design & Branding', 2000000),
  ('ai-ai-cartoon-animation-and-storytelling', 'AI Cartoon Animation & Storytelling', 6000000),
  ('ai-ai-video-generation-and-editing', 'AI Video Generation & Editing', 6000000),
  ('ai-ai-voice-over-and-music-creation', 'AI Voice-Over & Music Creation', 3000000),
  ('ai-ai-automation', 'AI Automation', 3000000),
  ('ai-ai-chatbots-for-business-and-ministry', 'AI Chatbots for Business & Ministry', 3000000),
  ('ai-prompt-engineering', 'Prompt Engineering', 2000000),
  ('ai-ai-for-productivity-and-office-work', 'AI for Productivity & Office Work', 3000000),
  ('marketing-digital-marketing-fundamentals', 'Digital Marketing Fundamentals', 1000000),
  ('marketing-ai-powered-digital-marketing', 'AI-Powered Digital Marketing', 2000000),
  ('marketing-social-media-marketing', 'Social Media Marketing', 3000000),
  ('marketing-content-strategy-and-viral-reels-creation', 'Content Strategy & Viral Reels Creation', 3000000),
  ('marketing-youtube-growth-and-monetization', 'YouTube Growth & Monetization', 3000000),
  ('marketing-seo-and-website-traffic-growth', 'SEO & Website Traffic Growth', 3000000),
  ('marketing-email-marketing', 'Email Marketing', 3000000),
  ('marketing-whatsapp-marketing-and-automation', 'WhatsApp Marketing & Automation', 3000000),
  ('marketing-online-ads', 'Online Ads', 5000000),
  ('marketing-affiliate-marketing', 'Affiliate Marketing', 5000000)
on conflict (id) do update set name = excluded.name, amount = excluded.amount, on_sale = true;
commit;
