-- Pretty Please · 2120 · technician subscriptions through Stripe Billing.
--
-- The free trial (one calendar month from approval, once per person) is ours. A
-- technician who adds a card starts a Stripe subscription whose first charge is the
-- day the trial ends; Stripe then drives the status by webhook. Enforcement stays
-- behind the subscription_enforced setting: while it's off, nobody loses bookings.

insert into public.platform_settings (key, value, is_public, description) values
  ('subscription_grace_days',  '7',  false, 'Days a technician stays bookable after a subscription payment fails.'),
  ('max_trial_extension_days', '60', false, 'Most extra trial days an admin can grant one technician in total.')
on conflict (key) do nothing;

alter table public.subscriptions
  add column stripe_status       text,
  add column price_cents         integer,
  add column payment_failed_at   timestamptz,
  add column grace_ends_at       timestamptz,
  add column trial_extended_days integer not null default 0,
  add column card_brand          text,
  add column card_last4          text,
  add column ended_at            timestamptz;

create table public.subscription_invoices (
  stripe_invoice_id  text primary key,
  technician_id      uuid not null references public.technician_profiles (id) on delete cascade,
  number             text,
  amount_due_cents   integer not null default 0,
  amount_paid_cents  integer not null default 0,
  status             text not null,
  hosted_invoice_url text,
  invoice_pdf        text,
  period_start       timestamptz,
  period_end         timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index subscription_invoices_technician_idx on public.subscription_invoices (technician_id, created_at desc);
alter table public.subscription_invoices enable row level security;
create policy subscription_invoices_read on public.subscription_invoices for select to authenticated
  using (public.owns_technician(technician_id) or public.is_staff());

-- Does this subscription let the technician take new bookings (when enforcement is on)?
-- Mirrors subscriptionAllowsBooking() in packages/core/src/subscriptions.ts.
create or replace function private.subscription_allows_booking(s public.subscriptions)
returns boolean
language sql
stable
as $$
  select case s.status
    when 'trialing'  then coalesce(s.trial_ends_at > now(), false) or s.stripe_status = 'trialing'
    when 'active'    then true
    when 'grace'     then true
    when 'cancelled' then coalesce(coalesce(s.current_period_end, s.trial_ends_at) > now(), false)
    else false
  end;
$$;

create or replace function public.is_technician_bookable(p_technician_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
      from public.technician_profiles tp
      join public.users u on u.id = tp.user_id
      left join public.subscriptions s on s.technician_id = tp.id
     where tp.id = p_technician_id
       and tp.approval_status = 'approved'
       and u.email_verified_at is not null
       and u.deleted_at is null
       and u.suspended_at is null
       and (
         coalesce((public.setting('subscription_enforced'))::boolean, false) = false
         or (s.technician_id is not null and private.subscription_allows_booking(s))
       )
  );
$$;

-- The trial length follows the admin setting (default one calendar month).
create or replace function public.after_technician_status_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' or new.approval_status is distinct from old.approval_status then
    insert into public.technician_status_events (technician_id, from_status, to_status, actor_id)
    values (new.id, case when tg_op = 'UPDATE' then old.approval_status end, new.approval_status, auth.uid());
  end if;

  -- Acceptance test H: the trial starts at approval, once per person, ever.
  if new.approval_status = 'approved' and (tg_op = 'INSERT' or old.approval_status <> 'approved') then
    insert into public.trial_grants (user_id) values (new.user_id) on conflict do nothing;
    if found then
      insert into public.subscriptions (technician_id, user_id, status, trial_started_at, trial_ends_at, price_cents)
      values (new.id, new.user_id, 'trialing', now(),
              now() + make_interval(months => greatest(1, coalesce((public.setting('trial_length_months'))::int, 1))),
              coalesce((public.setting('subscription_price_cents'))::int, 500))
      on conflict (technician_id) do nothing;
    end if;
  end if;
  return new;
end;
$$;

-- Starting a subscription ----------------------------------------------------------------------------

-- What the signed-in technician's Checkout should look like.
create or replace function public.prepare_subscription_checkout()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  tp public.technician_profiles;
  s public.subscriptions;
  v_trial_end timestamptz;
begin
  select * into tp from public.technician_profiles where user_id = auth.uid();
  if tp.id is null or tp.approval_status <> 'approved' then
    raise exception 'Subscriptions start once your profile is approved' using errcode = '55000';
  end if;
  select * into s from public.subscriptions where technician_id = tp.id for update;
  if s.technician_id is null then
    raise exception 'Subscriptions start once your profile is approved' using errcode = '55000';
  end if;
  if s.stripe_subscription_id is not null and s.status not in ('expired') then
    raise exception 'You already have a subscription. Manage it below.' using errcode = '55000';
  end if;
  -- Keep the rest of the free trial (first subscription only). Stripe needs a trial end at least 48 hours away.
  if s.stripe_subscription_id is null and s.trial_ends_at > now() + interval '49 hours' then
    v_trial_end := s.trial_ends_at;
  end if;
  return jsonb_build_object(
    'technician_id', tp.id,
    'customer_id', s.stripe_customer_id,
    'email', (select email from public.users where id = auth.uid()),
    'name', tp.display_name,
    'price_cents', coalesce((public.setting('subscription_price_cents'))::int, 500),
    'trial_end', v_trial_end);
end;
$$;
grant execute on function public.prepare_subscription_checkout() to authenticated;

create or replace function public.set_stripe_customer(p_technician_id uuid, p_customer_id text)
returns void
language sql
security definer
set search_path = public
as $$
  update public.subscriptions set stripe_customer_id = p_customer_id where technician_id = p_technician_id and stripe_customer_id is null;
$$;

-- Stripe subscription state → ours. Mirrors mapSubscriptionStatus() in packages/core.
create or replace function public.sync_subscription(
  p_technician_id uuid, p_customer_id text, p_subscription_id text, p_stripe_status text,
  p_cancel_at_period_end boolean, p_period_end timestamptz, p_trial_end timestamptz,
  p_price_cents integer, p_card_brand text default null, p_card_last4 text default null)
returns public.subscription_status
language plpgsql
security definer
set search_path = public
as $$
declare
  s public.subscriptions;
  v_new public.subscription_status;
  v_failed timestamptz;
  v_grace timestamptz;
  v_grace_days integer := coalesce((public.setting('subscription_grace_days'))::int, 7);
begin
  select * into s from public.subscriptions
   where (p_technician_id is not null and technician_id = p_technician_id)
      or (p_subscription_id is not null and stripe_subscription_id = p_subscription_id)
      or (p_customer_id is not null and stripe_customer_id = p_customer_id)
   order by (technician_id = p_technician_id) desc nulls last, (stripe_subscription_id = p_subscription_id) desc nulls last
   limit 1
   for update;
  if s.technician_id is null then
    return null;
  end if;
  -- Events about an older subscription never overwrite the current one.
  if s.stripe_subscription_id is not null and p_subscription_id is not null
     and s.stripe_subscription_id <> p_subscription_id and s.status <> 'expired' then
    return s.status;
  end if;

  v_failed := s.payment_failed_at;
  v_grace := s.grace_ends_at;
  v_new := case p_stripe_status
             when 'trialing' then case when p_cancel_at_period_end then 'cancelled' else 'trialing' end
             when 'active'   then case when p_cancel_at_period_end then 'cancelled' else 'active' end
             when 'past_due' then 'grace'
             when 'unpaid'   then 'past_due'
             when 'paused'   then 'past_due'
             when 'canceled' then 'expired'
             when 'incomplete_expired' then 'expired'
             else s.status::text
           end::public.subscription_status;
  if p_stripe_status in ('trialing', 'active') then
    v_failed := null;
    v_grace := null;
  elsif p_stripe_status = 'past_due' then
    v_failed := coalesce(v_failed, now());
    v_grace := v_failed + make_interval(days => v_grace_days);
    if v_grace <= now() then
      v_new := 'past_due';
    end if;
  end if;

  update public.subscriptions
     set status = v_new,
         stripe_status = p_stripe_status,
         stripe_customer_id = coalesce(p_customer_id, stripe_customer_id),
         stripe_subscription_id = coalesce(p_subscription_id, stripe_subscription_id),
         cancel_at_period_end = coalesce(p_cancel_at_period_end, false),
         current_period_end = coalesce(p_period_end, current_period_end),
         trial_ends_at = case when p_stripe_status = 'trialing' and p_trial_end is not null then p_trial_end else trial_ends_at end,
         price_cents = coalesce(p_price_cents, price_cents),
         card_brand = coalesce(p_card_brand, card_brand),
         card_last4 = coalesce(p_card_last4, card_last4),
         payment_failed_at = v_failed,
         grace_ends_at = v_grace,
         ended_at = case when v_new = 'expired' then coalesce(ended_at, now()) else null end
   where technician_id = s.technician_id;

  -- Tell the technician about the changes that matter to them.
  if s.stripe_subscription_id is distinct from p_subscription_id and p_stripe_status in ('trialing', 'active') then
    perform private.notify(s.user_id, 'subscription.started',
      jsonb_build_object('first_charge_at', case when p_stripe_status = 'trialing' then p_trial_end end, 'price_cents', p_price_cents),
      'sub-started:' || p_subscription_id);
  elsif v_new is distinct from s.status then
    if v_new = 'grace' then
      perform private.notify(s.user_id, 'subscription.payment_failed', jsonb_build_object('grace_ends_at', v_grace));
    elsif v_new = 'past_due' then
      perform private.notify(s.user_id, 'subscription.past_due', '{}'::jsonb);
    elsif v_new = 'cancelled' then
      perform private.notify(s.user_id, 'subscription.cancelled', jsonb_build_object('ends_at', coalesce(p_period_end, s.current_period_end, s.trial_ends_at)));
    elsif v_new = 'expired' then
      perform private.notify(s.user_id, 'subscription.ended', jsonb_build_object('enforced', public.setting('subscription_enforced')));
    elsif v_new in ('active', 'trialing') and s.status in ('grace', 'past_due') then
      perform private.notify(s.user_id, 'subscription.restored', '{}'::jsonb);
    end if;
  end if;
  return v_new;
end;
$$;

create or replace function public.record_subscription_invoice(
  p_invoice_id text, p_customer_id text, p_subscription_id text, p_number text, p_amount_due integer, p_amount_paid integer,
  p_status text, p_url text, p_pdf text, p_period_start timestamptz, p_period_end timestamptz, p_created timestamptz, p_failed boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tid uuid;
begin
  select technician_id into v_tid from public.subscriptions
   where stripe_subscription_id = p_subscription_id or stripe_customer_id = p_customer_id
   order by (stripe_subscription_id = p_subscription_id) desc nulls last limit 1;
  if v_tid is null then
    return;
  end if;
  insert into public.subscription_invoices (stripe_invoice_id, technician_id, number, amount_due_cents, amount_paid_cents, status,
                                            hosted_invoice_url, invoice_pdf, period_start, period_end, created_at)
  values (p_invoice_id, v_tid, p_number, coalesce(p_amount_due, 0), coalesce(p_amount_paid, 0), p_status, p_url, p_pdf,
          p_period_start, p_period_end, coalesce(p_created, now()))
  on conflict (stripe_invoice_id) do update
    set amount_due_cents = excluded.amount_due_cents, amount_paid_cents = excluded.amount_paid_cents, status = excluded.status,
        hosted_invoice_url = excluded.hosted_invoice_url, invoice_pdf = excluded.invoice_pdf, number = excluded.number, updated_at = now();
  if p_failed then
    update public.subscriptions set payment_failed_at = coalesce(payment_failed_at, now()) where technician_id = v_tid;
  end if;
end;
$$;

-- Daily-ish housekeeping for subscriptions (part of run_scheduled_jobs).
create or replace function public.run_subscription_jobs()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
  v_trials integer := 0;
  v_past integer := 0;
  v_ended integer := 0;
begin
  -- Trial over and no card added.
  for r in select * from public.subscriptions
            where status = 'trialing' and stripe_subscription_id is null and trial_ends_at <= now()
            for update skip locked loop
    update public.subscriptions set status = 'expired', ended_at = now() where technician_id = r.technician_id;
    perform private.notify(r.user_id, 'subscription.ended', jsonb_build_object('reason', 'trial', 'enforced', public.setting('subscription_enforced')));
    v_trials := v_trials + 1;
  end loop;
  -- Grace ran out.
  for r in select * from public.subscriptions where status = 'grace' and grace_ends_at <= now() for update skip locked loop
    update public.subscriptions set status = 'past_due' where technician_id = r.technician_id;
    perform private.notify(r.user_id, 'subscription.past_due', '{}'::jsonb);
    v_past := v_past + 1;
  end loop;
  -- Cancelled and the paid-for time is over (Stripe also sends this; this is the backstop).
  for r in select * from public.subscriptions
            where status = 'cancelled' and coalesce(current_period_end, trial_ends_at) <= now() - interval '1 hour'
            for update skip locked loop
    update public.subscriptions set status = 'expired', ended_at = now() where technician_id = r.technician_id;
    perform private.notify(r.user_id, 'subscription.ended', jsonb_build_object('enforced', public.setting('subscription_enforced')));
    v_ended := v_ended + 1;
  end loop;
  return jsonb_build_object('trials_ended', v_trials, 'grace_ended', v_past, 'subscriptions_ended', v_ended);
end;
$$;

-- Admin ----------------------------------------------------------------------------------------------------

create or replace function public.admin_extend_trial(p_technician_id uuid, p_days integer, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  s public.subscriptions;
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
  v_max integer := coalesce((public.setting('max_trial_extension_days'))::int, 60);
  v_end timestamptz;
begin
  if not public.is_admin() then
    raise exception 'Admins only' using errcode = '42501';
  end if;
  select * into s from public.subscriptions where technician_id = p_technician_id for update;
  if s.technician_id is null then
    raise exception 'This technician has no trial' using errcode = 'P0002';
  end if;
  if coalesce(p_days, 0) not between 1 and 60 then
    raise exception 'Extend by 1 to 60 days' using errcode = '22023';
  end if;
  if char_length(coalesce(v_reason, '')) < 5 then
    raise exception 'Say why you''re extending the trial' using errcode = '22023';
  end if;
  if s.trial_extended_days + p_days > v_max then
    raise exception 'That would extend this trial by more than % days in total', v_max using errcode = '22023';
  end if;
  if not (s.status = 'trialing' or (s.status = 'expired' and s.stripe_subscription_id is null)
          or (s.status = 'cancelled' and s.stripe_status = 'trialing')) then
    raise exception 'Only trials can be extended. This technician is already on a paid plan.' using errcode = '55000';
  end if;
  v_end := greatest(coalesce(s.trial_ends_at, now()), now()) + make_interval(days => p_days);
  update public.subscriptions
     set trial_ends_at = v_end, trial_extended_days = trial_extended_days + p_days,
         status = case when status = 'expired' then 'trialing' else status end, ended_at = null
   where technician_id = s.technician_id;
  insert into public.admin_audit_logs (admin_id, action, target_type, target_id, before, after)
  values (auth.uid(), 'subscription.extend_trial', 'technician', s.technician_id,
          jsonb_build_object('trial_ends_at', s.trial_ends_at, 'status', s.status),
          jsonb_build_object('trial_ends_at', v_end, 'days', p_days, 'reason', v_reason));
  perform private.notify(s.user_id, 'trial.extended', jsonb_build_object('trial_ends_at', v_end, 'days', p_days));
  return jsonb_build_object('trial_ends_at', v_end, 'stripe_subscription_id', s.stripe_subscription_id, 'stripe_status', s.stripe_status);
end;
$$;
grant execute on function public.admin_extend_trial(uuid, integer, text) to authenticated;

create or replace function public.admin_subscriptions(p_status text default null, p_limit integer default 50, p_offset integer default 0)
returns table (technician_id uuid, user_id uuid, display_name text, email text, status public.subscription_status,
               trial_started_at timestamptz, trial_ends_at timestamptz, current_period_end timestamptz, cancel_at_period_end boolean,
               card_last4 text, price_cents integer, payment_failed_at timestamptz, trial_extended_days integer,
               paid_cents bigint, total bigint)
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
  select s.technician_id, s.user_id, tp.display_name, u.email, s.status, s.trial_started_at, s.trial_ends_at, s.current_period_end,
         s.cancel_at_period_end, s.card_last4, s.price_cents, s.payment_failed_at, s.trial_extended_days,
         coalesce((select sum(i.amount_paid_cents) from public.subscription_invoices i where i.technician_id = s.technician_id), 0)::bigint,
         count(*) over ()
    from public.subscriptions s
    join public.technician_profiles tp on tp.id = s.technician_id
    join public.users u on u.id = s.user_id
   where (p_status is null or s.status::text = p_status) and not u.is_demo
   order by case s.status when 'grace' then 0 when 'past_due' then 1 when 'trialing' then 2 else 3 end, s.trial_ends_at nulls last
   limit least(greatest(coalesce(p_limit, 50), 1), 200) offset greatest(coalesce(p_offset, 0), 0);
end;
$$;
grant execute on function public.admin_subscriptions(text, integer, integer) to authenticated;

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.set_stripe_customer(uuid, text)',
    'public.sync_subscription(uuid, text, text, text, boolean, timestamptz, timestamptz, integer, text, text)',
    'public.record_subscription_invoice(text, text, text, text, integer, integer, text, text, text, timestamptz, timestamptz, timestamptz, boolean)',
    'public.run_subscription_jobs()'
  ] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
