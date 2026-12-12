-- 2026-12-10: أرقام حقيقية للزيارات
-- المشكلة: إحصائيات الموقع كانت بتحسب متصفحات الإدارة نفسها كزوار.
-- الحل: عمود is_internal + تريجر بيعلّم أي حدث جاي من حساب إدارة،
-- وكل الأرقام المعروضة بقت بتستثنيه. كمان بنحسب عدد المتصفحات اللي خرجت من أول صفحة.

alter table public.site_events add column if not exists is_internal boolean not null default false;

create or replace function public.site_events_flag_internal()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if auth.uid() is not null and exists (select 1 from public.admins a where a.user_id = auth.uid()) then
    new.is_internal := true;
  end if;
  return new;
end $$;

drop trigger if exists trg_site_events_internal on public.site_events;
create trigger trg_site_events_internal before insert on public.site_events
for each row execute function public.site_events_flag_internal();

-- backfill لمرة واحدة: الـ 12 جلسة الموجودة لحد 2026-12-10 كلها كانت جلسات إعداد واختبار من عندنا
-- (جلسة الإدارة 309 حدث، جلسة موبايل 18 حدث، و10 جلسات فتحة واحدة على index.html من يوم الإطلاق).
update public.site_events set is_internal = true
where session_id in (
  '2d236674-ef2e-4816-96e9-d8d28152d0e6',
  '6ecb9ca8-1090-4918-9b69-16c4d2ea0d1b',
  '61a320bd-2955-4202-ad95-3f366092a25f',
  '067a9de3-6da8-462f-a80e-8324336fcce7',
  '6789f4f2-fabf-4a1f-9cb5-0cfd1d534a4e',
  '3eceb6d0-747c-4f68-a570-a0961d477fd4',
  '6deeb34e-3c7c-4233-ae11-f05e3ef53c7e',
  '9bc64477-d744-4a3d-a22f-a04a6eb647ad',
  '9d9c9077-531e-4eab-a234-6c9e64b1ec8a',
  'def844fd-4ef9-4710-84f2-3069fc82855c',
  'bd43fb30-e855-4d28-896e-d59a2fcf7486',
  'ae38fb18-e5a1-4463-98ae-a35bf817e9b9'
);

create or replace function public.site_stats() returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare v_ok boolean;
begin
  select exists(select 1 from public.admins a where a.user_id = auth.uid()) into v_ok;
  if not coalesce(v_ok,false) then raise exception 'NOT_ADMIN'; end if;
  return jsonb_build_object(
    'pageviews', (select count(*) from site_events where kind='page_view' and not is_internal),
    'visitors', (select count(distinct session_id) from site_events where kind='page_view' and not is_internal),
    'today_pageviews', (select count(*) from site_events where kind='page_view' and not is_internal and created_at >= date_trunc('day', now())),
    'today_visitors', (select count(distinct session_id) from site_events where kind='page_view' and not is_internal and created_at >= date_trunc('day', now())),
    'internal_pageviews', (select count(*) from site_events where kind='page_view' and is_internal),
    'single_page_sessions', (select count(*) from (select session_id from site_events where kind='page_view' and not is_internal group by 1 having count(*) = 1) t),
    'signups', (select count(*) from profiles),
    'bids', (select count(*) from bids),
    'auctions', (select count(*) from auctions),
    'by_path', (select coalesce(jsonb_object_agg(path, c), '{}'::jsonb) from (select path, count(*) c from site_events where kind='page_view' and not is_internal group by path order by 2 desc limit 12) t),
    'by_source', (select coalesce(jsonb_object_agg(source, c), '{}'::jsonb) from (select source, count(*) c from site_events where kind='page_view' and not is_internal group by source order by 2 desc limit 10) t),
    'by_day', (select coalesce(jsonb_agg(jsonb_build_object('day', d, 'views', c) order by d), '[]'::jsonb) from (select to_char(date_trunc('day', created_at),'MM-DD') d, count(*) c from site_events where kind='page_view' and not is_internal and created_at >= now() - interval '14 days' group by 1) t),
    'top_auctions', (select coalesce(jsonb_agg(jsonb_build_object('title', title, 'views', v) order by v desc), '[]'::jsonb) from (select coalesce(a.title,'—') title, count(*) v from site_events e left join auctions a on a.id = e.auction_id where e.kind='page_view' and not e.is_internal and e.auction_id is not null group by 1 order by 2 desc limit 8) t)
  );
end $function$;

create or replace function public.admin_dashboard() returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare v_ok boolean; r jsonb;
begin
  select exists(select 1 from public.admins a where a.user_id = auth.uid()) into v_ok;
  if not coalesce(v_ok,false) then raise exception 'NOT_ADMIN' using errcode='P0001'; end if;
  return jsonb_build_object(
    'generated_at', now(),
    'kpis', jsonb_build_object(
      'pageviews', (select count(*) from site_events where kind='page_view' and not is_internal),
      'visitors', (select count(distinct session_id) from site_events where kind='page_view' and not is_internal),
      'today_pageviews', (select count(*) from site_events where kind='page_view' and not is_internal and created_at >= date_trunc('day', now())),
      'today_visitors', (select count(distinct session_id) from site_events where kind='page_view' and not is_internal and created_at >= date_trunc('day', now())),
      'internal_pageviews', (select count(*) from site_events where kind='page_view' and is_internal),
      'single_page_sessions', (select count(*) from (select session_id from site_events where kind='page_view' and not is_internal group by 1 having count(*) = 1) t),
      'signups', (select count(*) from profiles),
      'auctions', (select count(*) from auctions),
      'live_auctions', (select count(*) from auctions where status='live'),
      'closed_auctions', (select count(*) from auctions where status in ('accepted','closed')),
      'bids', (select count(*) from bids),
      'orders', (select count(*) from orders),
      'new_orders', (select count(*) from orders where status='new')
    ),
    'per_auction', (select coalesce(jsonb_agg(x order by x->>'created_at' desc), '[]'::jsonb) from (
      select jsonb_build_object(
        'id', a.id, 'title', a.title, 'status', a.status, 'currency', a.currency,
        'start_price', a.start_price, 'highest_bid', a.highest_bid, 'top_bidder', a.highest_bidder_name,
        'winner', a.winner_name, 'ends_at', a.ends_at, 'created_at', a.created_at,
        'views', (select count(*) from site_events e where e.kind='page_view' and not e.is_internal and e.auction_id = a.id),
        'bids', (select count(*) from bids b where b.auction_id = a.id),
        'order_id', (select o.id from orders o where o.auction_id = a.id)
      ) x from auctions a order by a.created_at desc limit 60) t),
    'bids', (select coalesce(jsonb_agg(y order by y->>'created_at' desc), '[]'::jsonb) from (
      select jsonb_build_object('auction', a.title, 'bidder', b.bidder_name, 'amount', b.amount, 'currency', a.currency, 'created_at', b.created_at) y
      from bids b join auctions a on a.id = b.auction_id order by b.created_at desc limit 200) t),
    'orders', (select coalesce(jsonb_agg(z order by z->>'created_at' desc), '[]'::jsonb) from (
      select jsonb_build_object('id', o.id, 'auction', a.title, 'amount', a.highest_bid, 'currency', a.currency,
        'full_name', o.full_name, 'phone', o.phone, 'address', o.address, 'notes', o.notes, 'status', o.status, 'created_at', o.created_at) z
      from orders o join auctions a on a.id = o.auction_id order by o.created_at desc limit 100) t),
    'by_source', (select coalesce(jsonb_object_agg(source, c), '{}'::jsonb) from (select source, count(*) c from site_events where kind='page_view' and not is_internal group by 1 order by 2 desc limit 10) t),
    'by_path', (select coalesce(jsonb_object_agg(path, c), '{}'::jsonb) from (select path, count(*) c from site_events where kind='page_view' and not is_internal group by 1 order by 2 desc limit 12) t),
    'by_day', (select coalesce(jsonb_agg(jsonb_build_object('day', d, 'views', c, 'visitors', v) order by d), '[]'::jsonb) from (
      select to_char(date_trunc('day', created_at),'MM-DD') d, count(*) c, count(distinct session_id) v
      from site_events where kind='page_view' and not is_internal and created_at >= now() - interval '14 days' group by 1) t),
    'recent_signups', (select coalesce(jsonb_agg(jsonb_build_object('name', full_name, 'role', role, 'at', created_at) order by created_at desc), '[]'::jsonb) from (select * from profiles order by created_at desc limit 20) t)
  );
end $function$;
