-- Pretty Please · 2130 · booking automation and operational reporting.
-- Payment reminders, subscription housekeeping in the scheduled job, finance
-- reporting for admins, and the remaining traction metrics from the brief.

create or replace function private.email_allowed(p_user uuid, p_type text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case
    when p_type like 'message.%' then coalesce((select email_messages from public.notification_preferences where user_id = p_user), true)
    when p_type in ('booking.reminder', 'booking.respond_soon', 'booking.mark_outcome', 'trial.ending', 'booking.pay_soon')
      then coalesce((select email_reminders from public.notification_preferences where user_id = p_user), true)
    when p_type like 'review.%' or p_type = 'booking.review_invite' then coalesce((select email_reviews from public.notification_preferences where user_id = p_user), true)
    else true
  end;
$$;

create or replace function public.queue_reminders()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
  v_reminders integer := 0;
  v_respond integer := 0;
  v_outcome integer := 0;
  v_trial integer := 0;
  v_pay integer := 0;
  v_days integer;
  v_payload jsonb;
begin
  for r in
    select b.*, tp.user_id as tech_user from public.bookings b join public.technician_profiles tp on tp.id = b.technician_id
     where b.status = 'confirmed' and b.starts_at between now() and now() + interval '24 hours'
  loop
    v_payload := jsonb_build_object('booking_id', r.id, 'service', r.service_snapshot ->> 'title', 'starts_at', r.starts_at,
                                    'technician_name', r.service_snapshot ->> 'technician_name',
                                    'customer_name', (select first_name from public.users where id = r.customer_id),
                                    'balance_cents', (select private.balance_due(bk) from public.bookings bk where bk.id = r.id));
    if not private.notified(r.customer_id, 'booking.reminder', r.id) then
      perform private.notify(r.customer_id, 'booking.reminder', v_payload || '{"side":"customer"}');
      v_reminders := v_reminders + 1;
    end if;
    if not private.notified(r.tech_user, 'booking.reminder', r.id) then
      perform private.notify(r.tech_user, 'booking.reminder', v_payload || '{"side":"technician"}');
      v_reminders := v_reminders + 1;
    end if;
  end loop;

  for r in
    select b.*, tp.user_id as tech_user from public.bookings b join public.technician_profiles tp on tp.id = b.technician_id
     where b.status = 'pending' and b.expires_at between now() and now() + interval '3 hours'
  loop
    if not private.notified(r.tech_user, 'booking.respond_soon', r.id) then
      perform private.notify(r.tech_user, 'booking.respond_soon',
        jsonb_build_object('booking_id', r.id, 'service', r.service_snapshot ->> 'title', 'starts_at', r.starts_at, 'expires_at', r.expires_at,
                           'customer_name', (select first_name from public.users where id = r.customer_id)));
      v_respond := v_respond + 1;
    end if;
  end loop;

  -- Accepted but not paid, with two hours (or less) to go.
  for r in
    select b.* from public.bookings b
     where b.status = 'accepted_awaiting_payment' and b.expires_at between now() and now() + interval '2 hours'
  loop
    if not private.notified(r.customer_id, 'booking.pay_soon', r.id) then
      perform private.notify(r.customer_id, 'booking.pay_soon',
        jsonb_build_object('booking_id', r.id, 'service', r.service_snapshot ->> 'title', 'starts_at', r.starts_at, 'expires_at', r.expires_at,
                           'technician_name', r.service_snapshot ->> 'technician_name', 'amount_cents', r.amount_due_cents - r.paid_cents));
      v_pay := v_pay + 1;
    end if;
  end loop;

  for r in
    select b.*, tp.user_id as tech_user from public.bookings b join public.technician_profiles tp on tp.id = b.technician_id
     where b.status = 'confirmed' and b.ends_at < now() - interval '1 hour'
  loop
    if not private.notified(r.tech_user, 'booking.mark_outcome', r.id) then
      perform private.notify(r.tech_user, 'booking.mark_outcome',
        jsonb_build_object('booking_id', r.id, 'service', r.service_snapshot ->> 'title', 'starts_at', r.starts_at,
                           'customer_name', (select first_name from public.users where id = r.customer_id)));
      v_outcome := v_outcome + 1;
    end if;
  end loop;

  -- Trial ending: on each configured day before the end. Says whether a card is on file.
  for r in select * from public.subscriptions where status = 'trialing' and trial_ends_at > now() loop
    for v_days in select (jsonb_array_elements_text(coalesce(public.setting('trial_reminder_days'), '[7,3,1]')))::int loop
      if r.trial_ends_at - now() <= make_interval(days => v_days)
         and r.trial_ends_at - now() > make_interval(days => v_days - 1)
         and not private.notified(r.user_id, 'trial.ending', null, v_days::text) then
        perform private.notify(r.user_id, 'trial.ending',
          jsonb_build_object('days', v_days::text, 'trial_ends_at', r.trial_ends_at,
                             'price_cents', coalesce(r.price_cents, (public.setting('subscription_price_cents'))::int),
                             'enforced', public.setting('subscription_enforced'),
                             'has_card', r.stripe_subscription_id is not null));
        v_trial := v_trial + 1;
      end if;
    end loop;
  end loop;

  return jsonb_build_object('reminders', v_reminders, 'respond_soon', v_respond, 'pay_soon', v_pay, 'mark_outcome', v_outcome, 'trial', v_trial);
end;
$$;

create or replace function public.run_scheduled_jobs()
returns jsonb
language sql
security definer
set search_path = public
as $$
  select public.run_booking_jobs() || public.run_subscription_jobs() || public.queue_reminders();
$$;
revoke execute on function public.run_scheduled_jobs() from public, anon, authenticated;
grant execute on function public.run_scheduled_jobs() to service_role;

-- Finance report ------------------------------------------------------------------------------------------

create or replace function public.admin_finance(p_from timestamptz, p_to timestamptz, p_college uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v jsonb;
begin
  if not public.is_admin() then
    raise exception 'Admins only' using errcode = '42501';
  end if;
  with pay as (
    select p.*, b.status as booking_status from public.payments p
      join public.bookings b on b.id = p.booking_id
      join public.users cu on cu.id = b.customer_id
      join public.technician_profiles tp on tp.id = b.technician_id
      join public.users tu on tu.id = tp.user_id
     where not cu.is_demo and not tu.is_demo and (p_college is null or tp.college_id = p_college)
  ), charges as (
    select * from pay where kind <> 'refund' and status in ('succeeded', 'partially_refunded', 'refunded')
       and succeeded_at >= p_from and succeeded_at < p_to
  ), refunds as (
    select * from pay where kind = 'refund' and status = 'succeeded' and succeeded_at >= p_from and succeeded_at < p_to
  ), subs as (
    select s.* from public.subscriptions s join public.users u on u.id = s.user_id
      join public.technician_profiles tp on tp.id = s.technician_id
     where not u.is_demo and (p_college is null or tp.college_id = p_college)
  ), trials_ended as (
    select * from subs where trial_ends_at >= p_from and trial_ends_at < p_to and trial_ends_at <= now()
  )
  select jsonb_build_object(
    'gross_cents',          coalesce((select sum(amount_cents) from charges), 0),
    'refunds_cents',        coalesce((select sum(amount_cents) from refunds), 0),
    'fees_cents',           coalesce((select sum(application_fee_cents) from charges), 0) - coalesce((select sum(application_fee_cents) from refunds), 0),
    'technician_net_cents', coalesce((select sum(amount_cents - application_fee_cents) from charges), 0)
                            - coalesce((select sum(amount_cents - application_fee_cents) from refunds), 0),
    'charges',              (select count(*) from charges),
    'deposits',             (select count(*) from charges where kind = 'deposit'),
    'balances',             (select count(*) from charges where kind = 'balance'),
    'failed_checkouts',     (select count(*) from pay where kind <> 'refund' and status = 'failed' and created_at >= p_from and created_at < p_to),
    'pending_refunds',      (select count(*) from pay where kind = 'refund' and status = 'pending'),
    'pending_refunds_cents', coalesce((select sum(amount_cents) from pay where kind = 'refund' and status = 'pending'), 0),
    'failed_refunds',       (select count(*) from pay where kind = 'refund' and status = 'failed'),
    'card_bookings',        (select count(*) from public.bookings b join public.technician_profiles tp on tp.id = b.technician_id
                              join public.users cu on cu.id = b.customer_id
                             where b.payment_mode = 'stripe' and b.created_at >= p_from and b.created_at < p_to and not cu.is_demo
                               and (p_college is null or tp.college_id = p_college)),
    'off_platform_bookings', (select count(*) from public.bookings b join public.technician_profiles tp on tp.id = b.technician_id
                              join public.users cu on cu.id = b.customer_id
                             where b.payment_mode = 'off_platform' and b.created_at >= p_from and b.created_at < p_to and not cu.is_demo
                               and (p_college is null or tp.college_id = p_college)),
    'connected_accounts',   (select count(*) from public.stripe_accounts sa join public.technician_profiles tp on tp.id = sa.technician_id
                             where sa.charges_enabled and (p_college is null or tp.college_id = p_college)),
    'subscriptions',        (select coalesce(jsonb_object_agg(status, n), '{}') from (select status, count(*) n from subs group by status) x),
    'trialing_with_card',   (select count(*) from subs where status = 'trialing' and stripe_subscription_id is not null),
    'mrr_cents',            coalesce((select sum(coalesce(price_cents, 0)) from subs where status in ('active', 'grace')), 0),
    'subscription_revenue_cents', coalesce((select sum(i.amount_paid_cents) from public.subscription_invoices i
                                             join subs on subs.technician_id = i.technician_id
                                            where i.created_at >= p_from and i.created_at < p_to), 0),
    'trials_ended',         (select count(*) from trials_ended),
    'trials_converted',     (select count(*) from trials_ended t
                              where exists (select 1 from public.subscription_invoices i where i.technician_id = t.technician_id and i.amount_paid_cents > 0))
  ) into v;
  return v;
end;
$$;
grant execute on function public.admin_finance(timestamptz, timestamptz, uuid) to authenticated;

-- Every payment row in a period, for the CSV export.
create or replace function public.admin_payments_export(p_from timestamptz, p_to timestamptz, p_college uuid default null)
returns table (created_at timestamptz, succeeded_at timestamptz, kind public.payment_kind, status public.payment_status,
               amount_cents integer, fee_cents integer, refunded_cents integer, booking_id uuid, service text,
               technician text, customer text, reason text, stripe_payment_intent_id text, stripe_refund_id text)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'Admins only' using errcode = '42501';
  end if;
  return query
  select p.created_at, p.succeeded_at, p.kind, p.status, p.amount_cents, p.application_fee_cents, p.refunded_cents, p.booking_id,
         b.service_snapshot ->> 'title', tp.display_name, trim(cu.first_name || ' ' || cu.last_name), p.reason,
         coalesce(p.stripe_payment_intent_id, parent.stripe_payment_intent_id), p.stripe_refund_id
    from public.payments p
    join public.bookings b on b.id = p.booking_id
    join public.technician_profiles tp on tp.id = b.technician_id
    join public.users cu on cu.id = b.customer_id
    left join public.payments parent on parent.id = p.parent_payment_id
   where p.created_at >= p_from and p.created_at < p_to
     and (p_college is null or tp.college_id = p_college)
     and p.status <> 'cancelled'
   order by p.created_at
   limit 10000;
end;
$$;
grant execute on function public.admin_payments_export(timestamptz, timestamptz, uuid) to authenticated;

-- Problems that need a person: failed refunds and refunds stuck for over an hour.
create or replace function public.admin_payment_problems()
returns table (refund_id uuid, booking_id uuid, amount_cents integer, status public.payment_status, failure_message text,
               created_at timestamptz, service text, customer text)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'Admins only' using errcode = '42501';
  end if;
  return query
  select r.id, r.booking_id, r.amount_cents, r.status, r.failure_message, r.created_at, b.service_snapshot ->> 'title',
         trim(cu.first_name || ' ' || cu.last_name)
    from public.payments r join public.bookings b on b.id = r.booking_id join public.users cu on cu.id = b.customer_id
   where r.kind = 'refund' and (r.status = 'failed' or (r.status = 'pending' and r.created_at < now() - interval '1 hour'))
   order by r.created_at;
end;
$$;
grant execute on function public.admin_payment_problems() to authenticated;

-- Traction metrics: add booking volume, repeat clients and paid conversion -----------------------------------
create or replace function public.admin_kpis(p_from timestamptz, p_to timestamptz, p_college uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v jsonb;
begin
  if not public.is_admin() then
    raise exception 'Admins only' using errcode = '42501';
  end if;
  with b as (
    select bk.* from public.bookings bk
      join public.users cu on cu.id = bk.customer_id
      join public.technician_profiles tp on tp.id = bk.technician_id
      join public.users tu on tu.id = tp.user_id
     where bk.created_at >= p_from and bk.created_at < p_to
       and not cu.is_demo and not tu.is_demo
       and (p_college is null or tp.college_id = p_college)
  ), firsts as (
    select e.booking_id, min(e.created_at) filter (where e.to_status in ('confirmed', 'accepted_awaiting_payment', 'declined')) as answered_at
      from public.booking_events e where e.booking_id in (select id from b) group by e.booking_id
  ), ev as (
    select * from public.analytics_events
     where created_at >= p_from and created_at < p_to and not is_synthetic
       and (p_college is null or college_id = p_college)
  ), reviews as (
    select r.* from public.reviews r join b on b.id = r.booking_id where r.status = 'published'
  ), subs as (
    select s.* from public.subscriptions s join public.users u on u.id = s.user_id
      join public.technician_profiles tp on tp.id = s.technician_id
     where not u.is_demo and (p_college is null or tp.college_id = p_college)
  )
  select jsonb_build_object(
    'new_clients', (select count(*) from public.users u join public.user_roles ur on ur.user_id = u.id and ur.role = 'customer'
                     where u.created_at >= p_from and u.created_at < p_to and not u.is_demo and u.deleted_at is null
                       and (p_college is null or u.college_id = p_college)),
    'new_technicians', (select count(*) from public.technician_profiles tp join public.users u on u.id = tp.user_id
                         where tp.created_at >= p_from and tp.created_at < p_to and not u.is_demo
                           and (p_college is null or tp.college_id = p_college)),
    'approved_technicians', (select count(*) from public.technician_status_events e join public.technician_profiles tp on tp.id = e.technician_id
                              join public.users u on u.id = tp.user_id
                              where e.to_status = 'approved' and e.created_at >= p_from and e.created_at < p_to and not u.is_demo
                                and (p_college is null or tp.college_id = p_college)),
    'live_technicians', (select count(*) from public.technician_profiles tp join public.users u on u.id = tp.user_id
                          where tp.approval_status = 'approved' and private.in_good_standing(tp.user_id) and not u.is_demo
                            and (p_college is null or tp.college_id = p_college)),
    'published_services', (select count(*) from public.services sv join public.technician_profiles tp on tp.id = sv.technician_id
                            join public.users u on u.id = tp.user_id
                           where sv.is_active and sv.archived_at is null and tp.approval_status = 'approved' and not u.is_demo
                             and (p_college is null or tp.college_id = p_college)),
    'searches', (select count(*) from ev where name = 'search_performed'),
    'profile_views', (select count(*) from ev where name = 'profile_viewed'),
    'booking_starts', (select count(*) from ev where name = 'booking_started'),
    'requests', (select count(*) from b),
    'accepted', (select count(*) from b where exists (select 1 from public.booking_events e where e.booking_id = b.id
                                                        and e.to_status in ('confirmed', 'accepted_awaiting_payment'))),
    'confirmed', (select count(*) from b where status in ('confirmed', 'completed', 'no_show', 'disputed', 'cancellation_requested')
                  or (status = 'cancelled' and exists (select 1 from public.booking_events e where e.booking_id = b.id and e.to_status = 'confirmed'))),
    'declined', (select count(*) from b where status = 'declined'),
    'expired', (select count(*) from b where status = 'expired'),
    'unpaid_expired', (select count(*) from b where status = 'expired'
                        and exists (select 1 from public.booking_events e where e.booking_id = b.id and e.to_status = 'accepted_awaiting_payment')),
    'cancelled', (select count(*) from b where status = 'cancelled'),
    'cancelled_after_confirm', (select count(*) from b where status = 'cancelled' and exists (select 1 from public.booking_events e where e.booking_id = b.id and e.to_status = 'confirmed')),
    'late_cancellations', (select count(*) from b where status = 'cancelled' and cancel_late),
    'completed', (select count(*) from b where status = 'completed'),
    'no_shows', (select count(*) from b where status = 'no_show'),
    'completed_value_cents', (select coalesce(sum(total_cents), 0) from b where status = 'completed'),
    'gross_booking_volume_cents', (select coalesce(sum(total_cents), 0) from b where status in ('confirmed', 'completed', 'disputed', 'cancellation_requested')),
    'repeat_customer_bookings', (select count(*) from b where exists (
                                   select 1 from public.bookings older where older.customer_id = b.customer_id
                                      and older.created_at < b.created_at and older.status = 'completed')),
    'median_response_minutes', (select round(percentile_cont(0.5) within group (order by extract(epoch from f.answered_at - b.created_at) / 60)::numeric)
                                  from firsts f join b on b.id = f.booking_id where f.answered_at is not null),
    'reviews', (select count(*) from reviews),
    'avg_rating', (select round(avg(rating)::numeric, 2) from reviews),
    'messages', (select count(*) from ev where name = 'message_sent'),
    'favorites', (select count(*) from ev where name = 'favorite_added'),
    'open_reports', (select count(*) from public.reports where status in ('open', 'investigating')),
    'paid_subscriptions', (select count(*) from subs where status in ('active', 'grace')
                             or (status in ('trialing', 'cancelled') and stripe_subscription_id is not null)),
    'subscription_technicians', (select count(*) from subs)
  ) into v;
  return v;
end;
$$;
