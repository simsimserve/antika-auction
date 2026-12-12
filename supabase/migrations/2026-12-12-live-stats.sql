-- 2026-12-12: عدّاد «متصلين الآن» للوحة الإشعارات
-- دالة قراءة خفيفة بترجّع أرقام مجمّعة بس (مفيش أي بيانات شخصية):
-- online_now (جلسات آخر 5 دقايق)، views_today، browsers_today، views_total،
-- last_visit_at، top_page_today، top_page_views_today — كلها من غير زيارات الإدارة.
-- اليوم محسوب بتوقيت القاهرة.

create or replace function public.site_live_stats()
returns jsonb language sql stable security definer set search_path to 'public' as $$
  with d as (
    select date_trunc('day', now() at time zone 'Africa/Cairo') at time zone 'Africa/Cairo' as start_local
  ), v as (
    select e.created_at, e.session_id, e.path, (e.created_at >= d.start_local) as today
    from site_events e, d
    where e.kind = 'page_view' and not e.is_internal
  ), tp as (
    select path, count(*) as n from v where today group by path order by n desc limit 1
  )
  select jsonb_build_object(
    'generated_at', now(),
    'tz', 'Africa/Cairo',
    'online_now', (select count(distinct session_id) from v where created_at >= now() - interval '5 minutes'),
    'views_today', (select count(*) from v where today),
    'browsers_today', (select count(distinct session_id) from v where today),
    'views_total', (select count(*) from v),
    'last_visit_at', (select max(created_at) from v),
    'top_page_today', (select path from tp),
    'top_page_views_today', (select n from tp)
  );
$$;

grant execute on function public.site_live_stats() to anon, authenticated;
