-- ============================================================
-- Admin close path + audit log  (2026-12-09)
-- ============================================================
create table if not exists public.admin_actions (
  id bigint generated always as identity primary key,
  actor_id uuid not null,
  actor_email text,
  action text not null check (action in ('close_sold','close_unsold','cancel_bid')),
  auction_id uuid references public.auctions(id) on delete set null,
  bid_id bigint,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists admin_actions_created_idx on public.admin_actions (created_at desc);
alter table public.admin_actions enable row level security;

create or replace function public.is_admin(p_uid uuid default auth.uid())
returns boolean language sql stable security definer set search_path = public, pg_temp as $fn$
  select exists (select 1 from public.admins where user_id = p_uid);
$fn$;
revoke all on function public.is_admin(uuid) from public, anon;
grant execute on function public.is_admin(uuid) to authenticated;

alter table public.auctions add column if not exists closed_by uuid;
alter table public.auctions add column if not exists closed_at timestamptz;

create or replace function public.close_auction(p_auction uuid)
returns json
language plpgsql security definer set search_path = public, pg_temp as $fn$
declare
  v_uid uuid := auth.uid();
  v_a public.auctions%rowtype;
  v_admin boolean;
  v_email text := (auth.jwt() ->> 'email');
  v_role text;
begin
  if v_uid is null then raise exception 'AUTH_REQUIRED' using errcode = '28000'; end if;

  select * into v_a from public.auctions where id = p_auction for update;
  if not found then raise exception 'AUCTION_NOT_FOUND' using errcode = 'P0002'; end if;

  v_admin := public.is_admin(v_uid);
  if v_a.seller_id <> v_uid and not v_admin then
    raise exception 'NOT_OWNER' using errcode = '42501';
  end if;
  if v_a.status <> 'live' then raise exception 'ALREADY_CLOSED' using errcode = 'P0001'; end if;
  v_role := case when v_a.seller_id = v_uid then 'seller' else 'admin' end;

  if v_a.highest_bidder_id is null then
    update public.auctions set status = 'closed', closed_by = v_uid, closed_at = now() where id = p_auction;
    insert into public.notifications (user_id, auction_id, kind, title, body)
    values (v_a.seller_id, p_auction, 'system', 'المزاد اتقفل بدون مزايدات',
            format('«%s» خلص مدته ومحدش زايد. تقدر تعيد نشره بسعر أقل.', v_a.title));
    insert into public.admin_actions (actor_id, actor_email, action, auction_id, detail)
    values (v_uid, v_email, 'close_unsold', p_auction,
            jsonb_build_object('title', v_a.title, 'closed_as', v_role));
    return json_build_object('status','closed','winner',null,'closed_as',v_role);
  end if;

  update public.auctions
     set status = 'accepted', winner_id = v_a.highest_bidder_id,
         winner_name = v_a.highest_bidder_name, accepted_at = now(),
         closed_by = v_uid, closed_at = now()
   where id = p_auction;

  insert into public.notifications (user_id, auction_id, kind, title, body)
  values (v_a.highest_bidder_id, p_auction, 'won', 'مبروك! كسبت المزاد',
          format('قطعة «%s» بقت ليك بسعر %s %s. كمّل إجراءات الدفع والتسليم من حسابك.',
                 v_a.title, v_a.highest_bid, v_a.currency));

  insert into public.notifications (user_id, auction_id, kind, title, body)
  values (v_a.seller_id, p_auction, 'sold', 'المزاد اتقفل بكسب',
          format('«%s» اتباعت لـ %s بسعر %s %s.', v_a.title, v_a.highest_bidder_name, v_a.highest_bid, v_a.currency));

  insert into public.admin_actions (actor_id, actor_email, action, auction_id, detail)
  values (v_uid, v_email, 'close_sold', p_auction,
          jsonb_build_object('title', v_a.title, 'winner', v_a.highest_bidder_name,
                             'amount', v_a.highest_bid, 'currency', v_a.currency, 'closed_as', v_role));

  return json_build_object(
    'status', 'accepted', 'winner_id', v_a.highest_bidder_id,
    'winner_name', v_a.highest_bidder_name, 'amount', v_a.highest_bid,
    'currency', v_a.currency, 'title', v_a.title, 'closed_as', v_role
  );
end $fn$;

create or replace function public.admin_cancel_bid(p_bid bigint, p_reason text default null)
returns json
language plpgsql security definer set search_path = public, pg_temp as $fn$
declare
  v_uid uuid := auth.uid();
  v_b public.bids%rowtype;
  v_a public.auctions%rowtype;
  v_next public.bids%rowtype;
  v_has_next boolean;
begin
  if v_uid is null then raise exception 'AUTH_REQUIRED' using errcode = '28000'; end if;
  if not public.is_admin(v_uid) then raise exception 'NOT_ADMIN' using errcode = '42501'; end if;

  select * into v_b from public.bids where id = p_bid;
  if not found then raise exception 'BID_NOT_FOUND' using errcode = 'P0002'; end if;

  select * into v_a from public.auctions where id = v_b.auction_id for update;
  if v_a.status <> 'live' then raise exception 'AUCTION_CLOSED' using errcode = 'P0001'; end if;

  delete from public.bids where id = p_bid;

  select * into v_next from public.bids where auction_id = v_a.id
   order by amount desc, created_at asc limit 1;
  v_has_next := found;

  if v_has_next then
    update public.auctions
       set highest_bid = v_next.amount, highest_bidder_id = v_next.bidder_id,
           highest_bidder_name = v_next.bidder_name
     where id = v_a.id;
  else
    update public.auctions
       set highest_bid = null, highest_bidder_id = null, highest_bidder_name = null
     where id = v_a.id;
  end if;

  insert into public.admin_actions (actor_id, actor_email, action, auction_id, bid_id, detail)
  values (v_uid, (auth.jwt() ->> 'email'), 'cancel_bid', v_a.id, p_bid,
          jsonb_build_object('title', v_a.title, 'bidder', v_b.bidder_name,
                             'amount', v_b.amount, 'currency', v_a.currency, 'reason', p_reason));

  return json_build_object('cancelled', p_bid, 'bidder', v_b.bidder_name, 'amount', v_b.amount,
                           'new_highest', (case when v_has_next then v_next.amount else null end),
                           'new_highest_bidder', (case when v_has_next then v_next.bidder_name else null end));
end $fn$;

create or replace function public.admin_log(p_limit int default 30)
returns json
language plpgsql security definer set search_path = public, pg_temp as $fn$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'AUTH_REQUIRED' using errcode = '28000'; end if;
  if not public.is_admin(v_uid) then raise exception 'NOT_ADMIN' using errcode = '42501'; end if;
  return coalesce((
    select json_agg(row_to_json(t)) from (
      select a.id, a.created_at, a.action, a.actor_email,
             coalesce(a.detail->>'title', '(محذوف)') as title,
             a.detail
      from public.admin_actions a
      order by a.created_at desc
      limit greatest(1, least(coalesce(p_limit,30), 200))
    ) t
  ), '[]'::json);
end $fn$;

revoke all on function public.admin_cancel_bid(bigint, text) from public, anon;
revoke all on function public.admin_log(int) from public, anon;
grant execute on function public.admin_cancel_bid(bigint, text) to authenticated;
grant execute on function public.admin_log(int) to authenticated;
grant execute on function public.close_auction(uuid) to authenticated;

-- ============================================================
-- close_auction: admin close + forced "unsold" mode (2026-12-09)
-- ============================================================
drop function if exists public.close_auction(uuid);

create or replace function public.close_auction(p_auction uuid, p_mode text default 'auto', p_reason text default null)
returns json
language plpgsql security definer set search_path = public, pg_temp as $fn$
declare
  v_uid uuid := auth.uid();
  v_a public.auctions%rowtype;
  v_admin boolean;
  v_email text := (auth.jwt() ->> 'email');
  v_role text;
  v_mode text := coalesce(nullif(btrim(p_mode), ''), 'auto');
begin
  if v_uid is null then raise exception 'AUTH_REQUIRED' using errcode = '28000'; end if;
  if v_mode not in ('auto','unsold') then raise exception 'BAD_MODE' using errcode = '22023'; end if;

  select * into v_a from public.auctions where id = p_auction for update;
  if not found then raise exception 'AUCTION_NOT_FOUND' using errcode = 'P0002'; end if;

  v_admin := public.is_admin(v_uid);
  if v_a.seller_id <> v_uid and not v_admin then
    raise exception 'NOT_OWNER' using errcode = '42501';
  end if;
  if v_mode = 'unsold' and not v_admin then
    raise exception 'NOT_ADMIN' using errcode = '42501';
  end if;
  if v_a.status <> 'live' then raise exception 'ALREADY_CLOSED' using errcode = 'P0001'; end if;
  v_role := case when v_a.seller_id = v_uid then 'seller' else 'admin' end;

  if v_mode = 'unsold' or v_a.highest_bidder_id is null then
    update public.auctions set status = 'closed', closed_by = v_uid, closed_at = now() where id = p_auction;
    if v_mode = 'unsold' then
      insert into public.notifications (user_id, auction_id, kind, title, body)
      values (v_a.seller_id, p_auction, 'system', 'المزاد اتقفل بدون بيع',
              format('«%s» اتقفل من الإدارة بدون بيع. %s', v_a.title, coalesce(p_reason, '')));
    else
      insert into public.notifications (user_id, auction_id, kind, title, body)
      values (v_a.seller_id, p_auction, 'system', 'المزاد اتقفل بدون مزايدات',
              format('«%s» خلص مدته ومحدش زايد. تقدر تعيد نشره بسعر أقل.', v_a.title));
    end if;
    insert into public.admin_actions (actor_id, actor_email, action, auction_id, detail)
    values (v_uid, v_email, 'close_unsold', p_auction,
            jsonb_build_object('title', v_a.title, 'closed_as', v_role, 'mode', v_mode,
                               'reason', p_reason, 'ignored_highest_bid', v_a.highest_bid));
    return json_build_object('status','closed','winner',null,'closed_as',v_role,'mode',v_mode);
  end if;

  update public.auctions
     set status = 'accepted', winner_id = v_a.highest_bidder_id,
         winner_name = v_a.highest_bidder_name, accepted_at = now(),
         closed_by = v_uid, closed_at = now()
   where id = p_auction;

  insert into public.notifications (user_id, auction_id, kind, title, body)
  values (v_a.highest_bidder_id, p_auction, 'won', 'مبروك! كسبت المزاد',
          format('قطعة «%s» بقت ليك بسعر %s %s. كمّل إجراءات الدفع والتسليم من حسابك.',
                 v_a.title, v_a.highest_bid, v_a.currency));

  insert into public.notifications (user_id, auction_id, kind, title, body)
  values (v_a.seller_id, p_auction, 'sold', 'المزاد اتقفل بكسب',
          format('«%s» اتباعت لـ %s بسعر %s %s.', v_a.title, v_a.highest_bidder_name, v_a.highest_bid, v_a.currency));

  insert into public.admin_actions (actor_id, actor_email, action, auction_id, detail)
  values (v_uid, v_email, 'close_sold', p_auction,
          jsonb_build_object('title', v_a.title, 'winner', v_a.highest_bidder_name,
                             'amount', v_a.highest_bid, 'currency', v_a.currency,
                             'closed_as', v_role, 'mode', v_mode, 'reason', p_reason));

  return json_build_object(
    'status', 'accepted', 'winner_id', v_a.highest_bidder_id,
    'winner_name', v_a.highest_bidder_name, 'amount', v_a.highest_bid,
    'currency', v_a.currency, 'title', v_a.title, 'closed_as', v_role, 'mode', v_mode
  );
end $fn$;

grant execute on function public.close_auction(uuid, text, text) to authenticated;
