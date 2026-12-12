-- 2026-12-10: تعليم متصفح الإدارة تلقائيًا
-- الفلتر القديم كان بيعتمد على إن المستخدم داخل بحساب إدارة، فلو تصفحنا الموقع
-- وإحنا مش مسجلين، زياراتنا كانت بتتحسب زوار حقيقيين. دلوقتي المتصفح بيبعت
-- client_tag = 'internal' (من localStorage) والتريجر بيعلم الحدث داخلي على طول.

alter table public.site_events add column if not exists client_tag text;

create or replace function public.site_events_flag_internal()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if new.client_tag = 'internal' then
    new.is_internal := true;
    return new;
  end if;
  if auth.uid() is not null and exists (select 1 from public.admins a where a.user_id = auth.uid()) then
    new.is_internal := true;
  end if;
  return new;
end $$;
