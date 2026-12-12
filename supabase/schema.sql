-- ============================================================
-- Antika (أنتيكا) — antiques auction site
-- Schema v1 : tables, RLS, hardened RPCs, storage policies
-- ============================================================
create extension if not exists pgcrypto;

-- ---------- profiles ----------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text not null check (char_length(btrim(full_name)) between 2 and 60),
  phone text check (phone is null or phone ~ '^\+?[0-9][0-9 \-]{7,18}$'),
  role text not null default 'buyer' check (role in ('buyer','seller')),
  created_at timestamptz not null default now()
);

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $fn$
begin
  insert into public.profiles (id, email, full_name, role, phone)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(nullif(btrim(new.raw_user_meta_data->>'full_name'), ''), split_part(coalesce(new.email,'user'), '@', 1)),
    case when new.raw_user_meta_data->>'role' = 'seller' then 'seller' else 'buyer' end,
    nullif(btrim(new.raw_user_meta_data->>'phone'), '')
  )
  on conflict (id) do nothing;
  return new;
end $fn$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
for each row execute function public.handle_new_user();

-- ---------- auctions ----------
create table if not exists public.auctions (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references public.profiles(id) on delete cascade,
  seller_name text not null,
  title text not null check (char_length(btrim(title)) between 3 and 120),
  description text not null check (char_length(btrim(description)) between 10 and 5000),
  category text not null default 'أخرى' check (char_length(category) between 1 and 40),
  era text check (era is null or char_length(era) <= 60),
  condition text check (condition is null or condition in ('ممتاز','جيد جدًا','جيد','مقبول')),
  currency text not null default 'EGP' check (currency in ('EGP','USD')),
  start_price numeric(12,2) not null check (start_price > 0 and start_price <= 100000000),
  min_increment numeric(12,2) not null default 5 check (min_increment >= 1 and min_increment <= 100000),
  images text[] not null check (array_length(images,1) between 1 and 6),
  status text not null default 'live' check (status in ('live','closed','accepted','cancelled')),
  starts_at timestamptz not null default now(),
  ends_at timestamptz not null,
  highest_bid numeric(12,2),
  highest_bidder_id uuid references public.profiles(id),
  highest_bidder_name text,
  winner_id uuid references public.profiles(id),
  winner_name text,
  accepted_at timestamptz,
  winner_notified_at timestamptz,
  created_at timestamptz not null default now(),
  constraint auctions_window check (ends_at > starts_at and ends_at <= starts_at + interval '30 days')
);
create index if not exists auctions_status_idx on public.auctions (status, ends_at desc);
create index if not exists auctions_seller_idx on public.auctions (seller_id, created_at desc);

-- ---------- bids ----------
create table if not exists public.bids (
  id bigint generated always as identity primary key,
  auction_id uuid not null references public.auctions(id) on delete cascade,
  bidder_id uuid not null references public.profiles(id) on delete cascade,
  bidder_name text not null,
  amount numeric(12,2) not null check (amount > 0),
  created_at timestamptz not null default now()
);
create index if not exists bids_auction_idx on public.bids (auction_id, amount desc);

-- ---------- notifications ----------
create table if not exists public.notifications (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  auction_id uuid references public.auctions(id) on delete cascade,
  kind text not null check (kind in ('won','outbid','sold','new_bid','system')),
  title text not null check (char_length(title) <= 140),
  body text check (body is null or char_length(body) <= 600),
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists notifications_user_idx on public.notifications (user_id, created_at desc);

-- ---------- payment intents (PayPal placeholder, collection disabled) ----------
create table if not exists public.payment_intents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('buyer_insurance','account_switch','auction_winner')),
  auction_id uuid references public.auctions(id) on delete cascade,
  amount numeric(12,2) not null check (amount > 0),
  currency text not null default 'USD' check (currency in ('USD','EGP')),
  provider text not null default 'paypal' check (provider = 'paypal'),
  status text not null default 'pending_activation' check (status in ('pending_activation','created','approved','captured','failed','cancelled')),
  provider_order_id text,
  created_at timestamptz not null default now()
);
create index if not exists payment_intents_user_idx on public.payment_intents (user_id, created_at desc);

-- ============================================================
-- RLS: on everywhere, default deny
-- ============================================================
alter table public.profiles       enable row level security;
alter table public.auctions       enable row level security;
alter table public.bids           enable row level security;
alter table public.notifications  enable row level security;
alter table public.payment_intents enable row level security;

revoke all on public.profiles, public.auctions, public.bids, public.notifications, public.payment_intents from anon, authenticated;

-- reads only, column scoped
grant select on public.auctions to anon, authenticated;
grant select on public.bids to anon, authenticated;
grant select on public.profiles to authenticated;
grant update (full_name, phone) on public.profiles to authenticated;
grant select on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;
grant select on public.payment_intents to authenticated;

drop policy if exists profiles_select_own on public.profiles;
create policy profiles_select_own on public.profiles for select to authenticated using (id = auth.uid());
drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists auctions_public_read on public.auctions;
create policy auctions_public_read on public.auctions for select to anon, authenticated using (true);

drop policy if exists bids_public_read on public.bids;
create policy bids_public_read on public.bids for select to anon, authenticated using (true);

drop policy if exists notifications_select_own on public.notifications;
create policy notifications_select_own on public.notifications for select to authenticated using (user_id = auth.uid());
drop policy if exists notifications_update_own on public.notifications;
create policy notifications_update_own on public.notifications for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists payment_intents_select_own on public.payment_intents;
create policy payment_intents_select_own on public.payment_intents for select to authenticated using (user_id = auth.uid());

-- public-safe projection of profiles (name + role only, never email/phone)
create or replace view public.public_profiles with (security_invoker = false) as
  select id, full_name, role, created_at from public.profiles;
grant select on public.public_profiles to anon, authenticated;

-- ============================================================
-- RPCs: every sensitive write goes through here
-- ============================================================
create or replace function public.create_auction(
  p_title text, p_description text, p_category text, p_era text, p_condition text,
  p_currency text, p_start_price numeric, p_min_increment numeric,
  p_images text[], p_duration_hours integer
) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $fn$
declare
  v_uid uuid := auth.uid();
  v_role text; v_name text; v_id uuid; v_img text;
begin
  if v_uid is null then raise exception 'AUTH_REQUIRED' using errcode = '28000'; end if;
  select role, full_name into v_role, v_name from public.profiles where id = v_uid;
  if v_role is null then raise exception 'PROFILE_MISSING' using errcode = 'P0001'; end if;
  if v_role <> 'seller' then raise exception 'SELLER_ONLY' using errcode = '42501'; end if;

  if p_title is null or char_length(btrim(p_title)) < 3 or char_length(p_title) > 120 then
    raise exception 'INVALID_TITLE' using errcode = '22023'; end if;
  if p_description is null or char_length(btrim(p_description)) < 10 or char_length(p_description) > 5000 then
    raise exception 'INVALID_DESCRIPTION' using errcode = '22023'; end if;
  if p_start_price is null or p_start_price <= 0 or p_start_price > 100000000 then
    raise exception 'INVALID_START_PRICE' using errcode = '22023'; end if;
  if p_min_increment is null or p_min_increment < 1 or p_min_increment > 100000 then
    raise exception 'INVALID_INCREMENT' using errcode = '22023'; end if;
  if p_currency is null or p_currency not in ('EGP','USD') then
    raise exception 'INVALID_CURRENCY' using errcode = '22023'; end if;
  if p_duration_hours is null or p_duration_hours < 1 or p_duration_hours > 720 then
    raise exception 'INVALID_DURATION' using errcode = '22023'; end if;
  if p_condition is not null and p_condition not in ('ممتاز','جيد جدًا','جيد','مقبول') then
    raise exception 'INVALID_CONDITION' using errcode = '22023'; end if;
  if p_images is null or coalesce(array_length(p_images,1),0) < 1 or array_length(p_images,1) > 6 then
    raise exception 'IMAGES_REQUIRED' using errcode = '22023'; end if;

  foreach v_img in array p_images loop
    if v_img !~ ('^https://[a-z0-9]+\.supabase\.co/storage/v1/object/public/auction-images/' || v_uid::text || '/[A-Za-z0-9._-]+$') then
      raise exception 'INVALID_IMAGE_PATH' using errcode = '22023';
    end if;
  end loop;

  insert into public.auctions (
    seller_id, seller_name, title, description, category, era, condition, currency,
    start_price, min_increment, images, ends_at
  ) values (
    v_uid, v_name, btrim(p_title), btrim(p_description),
    coalesce(nullif(btrim(p_category), ''), 'أخرى'), nullif(btrim(p_era), ''), p_condition, p_currency,
    p_start_price, p_min_increment, p_images, now() + make_interval(hours => p_duration_hours)
  ) returning id into v_id;

  return v_id;
end $fn$;

create or replace function public.place_bid(p_auction uuid, p_amount numeric)
returns json
language plpgsql security definer set search_path = public, pg_temp as $fn$
declare
  v_uid uuid := auth.uid();
  v_a public.auctions%rowtype;
  v_name text;
  v_min numeric(12,2);
  v_bid_id bigint;
begin
  if v_uid is null then raise exception 'AUTH_REQUIRED' using errcode = '28000'; end if;

  select * into v_a from public.auctions where id = p_auction for update;
  if not found then raise exception 'AUCTION_NOT_FOUND' using errcode = 'P0002'; end if;
  if v_a.status <> 'live' then raise exception 'AUCTION_CLOSED' using errcode = 'P0001'; end if;
  if now() >= v_a.ends_at then raise exception 'AUCTION_ENDED' using errcode = 'P0001'; end if;
  if v_a.seller_id = v_uid then raise exception 'SELLER_CANNOT_BID' using errcode = '42501'; end if;
  if p_amount is null or p_amount <= 0 or p_amount > 100000000 then
    raise exception 'INVALID_AMOUNT' using errcode = '22023'; end if;
  if p_amount <> round(p_amount, 2) then
    raise exception 'INVALID_AMOUNT_PRECISION' using errcode = '22023'; end if;

  v_min := coalesce(v_a.highest_bid, v_a.start_price - v_a.min_increment) + v_a.min_increment;
  if p_amount < v_min then
    raise exception 'BID_TOO_LOW:%', v_min using errcode = 'P0001';
  end if;

  select full_name into v_name from public.profiles where id = v_uid;
  if v_name is null then raise exception 'PROFILE_MISSING' using errcode = 'P0001'; end if;

  insert into public.bids (auction_id, bidder_id, bidder_name, amount)
  values (p_auction, v_uid, v_name, p_amount) returning id into v_bid_id;

  update public.auctions
     set highest_bid = p_amount, highest_bidder_id = v_uid, highest_bidder_name = v_name
   where id = p_auction;

  if v_a.highest_bidder_id is not null and v_a.highest_bidder_id <> v_uid then
    insert into public.notifications (user_id, auction_id, kind, title, body)
    values (v_a.highest_bidder_id, p_auction, 'outbid', 'حد تجاوز سعرك',
            format('قطعة «%s» وصلت %s %s. تقدر تزايد تاني قبل ما المزاد يقفل.', v_a.title, p_amount, v_a.currency));
  end if;

  insert into public.notifications (user_id, auction_id, kind, title, body)
  values (v_a.seller_id, p_auction, 'new_bid', 'مزايدة جديدة على قطعتك',
          format('%s وضع %s %s على «%s».', v_name, p_amount, v_a.currency, v_a.title));

  return json_build_object(
    'bid_id', v_bid_id, 'amount', p_amount, 'bidder_name', v_name,
    'next_min', p_amount + v_a.min_increment
  );
end $fn$;

create or replace function public.close_auction(p_auction uuid)
returns json
language plpgsql security definer set search_path = public, pg_temp as $fn$
declare
  v_uid uuid := auth.uid();
  v_a public.auctions%rowtype;
begin
  if v_uid is null then raise exception 'AUTH_REQUIRED' using errcode = '28000'; end if;

  select * into v_a from public.auctions where id = p_auction for update;
  if not found then raise exception 'AUCTION_NOT_FOUND' using errcode = 'P0002'; end if;
  if v_a.seller_id <> v_uid then raise exception 'NOT_OWNER' using errcode = '42501'; end if;
  if v_a.status <> 'live' then raise exception 'ALREADY_CLOSED' using errcode = 'P0001'; end if;

  if v_a.highest_bidder_id is null then
    update public.auctions set status = 'closed' where id = p_auction;
    insert into public.notifications (user_id, auction_id, kind, title, body)
    values (v_a.seller_id, p_auction, 'system', 'المزاد اتقفل بدون مزايدات',
            format('«%s» خلص مدته ومحدش زايد. تقدر تعيد نشره بسعر أقل.', v_a.title));
    return json_build_object('status', 'closed', 'winner', null);
  end if;

  update public.auctions
     set status = 'accepted', winner_id = v_a.highest_bidder_id,
         winner_name = v_a.highest_bidder_name, accepted_at = now()
   where id = p_auction;

  insert into public.notifications (user_id, auction_id, kind, title, body)
  values (v_a.highest_bidder_id, p_auction, 'won', 'مبروك! كسبت المزاد',
          format('قطعة «%s» بقت ليك بسعر %s %s. كمّل إجراءات الدفع والتسليم من حسابك.',
                 v_a.title, v_a.highest_bid, v_a.currency));

  insert into public.notifications (user_id, auction_id, kind, title, body)
  values (v_a.seller_id, p_auction, 'sold', 'المزاد اتقفل بكسب',
          format('«%s» اتباعت لـ %s بسعر %s %s.', v_a.title, v_a.highest_bidder_name, v_a.highest_bid, v_a.currency));

  return json_build_object(
    'status', 'accepted', 'winner_id', v_a.highest_bidder_id,
    'winner_name', v_a.highest_bidder_name, 'amount', v_a.highest_bid,
    'currency', v_a.currency, 'title', v_a.title
  );
end $fn$;

create or replace function public.create_payment_intent(
  p_kind text, p_auction uuid default null, p_amount numeric default null
) returns json
language plpgsql security definer set search_path = public, pg_temp as $fn$
declare
  v_uid uuid := auth.uid();
  v_amount numeric(12,2);
  v_currency text := 'USD';
  v_id uuid;
  v_a public.auctions%rowtype;
begin
  if v_uid is null then raise exception 'AUTH_REQUIRED' using errcode = '28000'; end if;

  if p_kind = 'buyer_insurance' then
    if p_amount is null or p_amount < 10 or p_amount > 100 then
      raise exception 'INSURANCE_RANGE_10_100' using errcode = '22023'; end if;
    v_amount := round(p_amount, 2);
  elsif p_kind = 'account_switch' then
    v_amount := 5;
  elsif p_kind = 'auction_winner' then
    select * into v_a from public.auctions where id = p_auction;
    if not found then raise exception 'AUCTION_NOT_FOUND' using errcode = 'P0002'; end if;
    if v_a.winner_id is distinct from v_uid then raise exception 'NOT_WINNER' using errcode = '42501'; end if;
    v_amount := coalesce(v_a.highest_bid, v_a.start_price);
    v_currency := v_a.currency;
  else
    raise exception 'INVALID_KIND' using errcode = '22023';
  end if;

  insert into public.payment_intents (user_id, kind, auction_id, amount, currency, status)
  values (v_uid, p_kind, p_auction, v_amount, v_currency, 'pending_activation')
  returning id into v_id;

  return json_build_object('id', v_id, 'kind', p_kind, 'amount', v_amount,
                           'currency', v_currency, 'status', 'pending_activation');
end $fn$;

create or replace function public.mark_notifications_read()
returns integer
language plpgsql security definer set search_path = public, pg_temp as $fn$
declare v_uid uuid := auth.uid(); v_n integer;
begin
  if v_uid is null then raise exception 'AUTH_REQUIRED' using errcode = '28000'; end if;
  update public.notifications set read_at = now() where user_id = v_uid and read_at is null;
  get diagnostics v_n = row_count;
  return v_n;
end $fn$;

-- only signed-in users may call the RPCs
revoke all on function public.create_auction(text,text,text,text,text,text,numeric,numeric,text[],integer) from public, anon;
revoke all on function public.place_bid(uuid,numeric) from public, anon;
revoke all on function public.close_auction(uuid) from public, anon;
revoke all on function public.create_payment_intent(text,uuid,numeric) from public, anon;
revoke all on function public.mark_notifications_read() from public, anon;

grant execute on function public.create_auction(text,text,text,text,text,text,numeric,numeric,text[],integer) to authenticated;
grant execute on function public.place_bid(uuid,numeric) to authenticated;
grant execute on function public.close_auction(uuid) to authenticated;
grant execute on function public.create_payment_intent(text,uuid,numeric) to authenticated;
grant execute on function public.mark_notifications_read() to authenticated;

-- ============================================================
-- Storage: auction images
-- ============================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('auction-images', 'auction-images', true, 5242880,
        array['image/jpeg','image/png','image/webp'])
on conflict (id) do update
  set public = true, file_size_limit = 5242880,
      allowed_mime_types = array['image/jpeg','image/png','image/webp'];

drop policy if exists auction_images_insert on storage.objects;
create policy auction_images_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'auction-images'
              and (storage.foldername(name))[1] = auth.uid()::text
              and lower(storage.extension(name)) in ('jpg','jpeg','png','webp'));

drop policy if exists auction_images_update on storage.objects;
create policy auction_images_update on storage.objects for update to authenticated
  using (bucket_id = 'auction-images' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists auction_images_delete on storage.objects;
create policy auction_images_delete on storage.objects for delete to authenticated
  using (bucket_id = 'auction-images' and (storage.foldername(name))[1] = auth.uid()::text);

-- ============================================================
-- Realtime for live bids
-- ============================================================
do $do$
begin
  begin
    alter publication supabase_realtime add table public.auctions;
  exception when duplicate_object then null; when others then null;
  end;
  begin
    alter publication supabase_realtime add table public.bids;
  exception when duplicate_object then null; when others then null;
  end;
end $do$;
