-- Pretty Please · 1900 · notifications: in-app notices for every booking change, messages,
-- reviews and application decisions; reminders; an email outbox; email preferences.

alter table public.notifications
  add column dedupe_key text,
  add column updated_at timestamptz not null default now();
-- One unread notice per key (used to fold new messages in one conversation together).
create unique index notifications_unread_key on public.notifications (user_id, dedupe_key) where read_at is null and dedupe_key is not null;
create index notifications_email_queue on public.notifications (created_at) where emailed_at is null;

create table public.notification_preferences (
  user_id         uuid primary key references public.users (id) on delete cascade,
  email_messages  boolean not null default true,
  email_reminders boolean not null default true,
  email_reviews   boolean not null default true,
  updated_at      timestamptz not null default now()
);
alter table public.notification_preferences enable row level security;
create policy notification_preferences_self on public.notification_preferences for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Booking and account emails are always sent; these kinds can be turned off.
create or replace function private.email_allowed(p_user uuid, p_type text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case
    when p_type like 'message.%' then coalesce((select email_messages from public.notification_preferences where user_id = p_user), true)
    when p_type in ('booking.reminder', 'booking.respond_soon', 'booking.mark_outcome', 'trial.ending') then coalesce((select email_reminders from public.notification_preferences where user_id = p_user), true)
    when p_type like 'review.%' or p_type = 'booking.review_invite' then coalesce((select email_reviews from public.notification_preferences where user_id = p_user), true)
    else true
  end;
$$;

create or replace function private.notify(p_user uuid, p_type text, p_payload jsonb, p_key text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_user is null or not exists (select 1 from public.users where id = p_user and deleted_at is null) then
    return;
  end if;
  insert into public.notifications (user_id, type, payload, dedupe_key)
  values (p_user, p_type, coalesce(p_payload, '{}'), p_key);
exception when unique_violation then
  null;
end;
$$;

-- Booking events → the person who needs to know -------------------------------------------

create or replace function private.notify_booking_event()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  b public.bookings;
  v_tech_user uuid;
  v_payload jsonb;
  v_other uuid;
begin
  select * into b from public.bookings where id = new.booking_id;
  select user_id into v_tech_user from public.technician_profiles where id = b.technician_id;
  v_payload := jsonb_build_object(
    'booking_id', b.id, 'service', b.service_snapshot ->> 'title', 'starts_at', b.starts_at,
    'technician_name', b.service_snapshot ->> 'technician_name',
    'customer_name', (select first_name from public.users where id = b.customer_id),
    'reason', new.reason, 'proposed_starts_at', b.proposed_starts_at);

  -- Reschedule steps keep the status the same.
  if new.from_status = new.to_status then
    v_other := case when new.actor = 'customer' then v_tech_user else b.customer_id end;
    if new.reason like 'Proposed a new time%' then
      perform private.notify(v_other, 'booking.reschedule_proposed', v_payload);
    elsif new.reason like 'Moved to%' then
      perform private.notify(v_other, 'booking.rescheduled', v_payload);
    elsif new.reason = 'Kept the original time' then
      perform private.notify(v_other, 'booking.reschedule_declined', v_payload);
    end if;
    return new;
  end if;

  case new.to_status
    when 'pending' then
      perform private.notify(v_tech_user, 'booking.requested', v_payload);
    when 'confirmed' then
      perform private.notify(b.customer_id, 'booking.confirmed', v_payload);
    when 'declined' then
      perform private.notify(b.customer_id, 'booking.declined', v_payload);
    when 'expired' then
      perform private.notify(b.customer_id, 'booking.expired', v_payload);
    when 'cancelled' then
      if new.actor = 'admin' then
        perform private.notify(b.customer_id, 'booking.dispute_resolved', v_payload || jsonb_build_object('outcome', 'cancelled'));
        perform private.notify(v_tech_user, 'booking.dispute_resolved', v_payload || jsonb_build_object('outcome', 'cancelled'));
      else
        perform private.notify(case when b.cancelled_by = b.customer_id then v_tech_user else b.customer_id end,
                               'booking.cancelled', v_payload || jsonb_build_object('by', case when b.cancelled_by = b.customer_id then 'customer' else 'technician' end,
                                                                                     'late', b.cancel_late, 'reason', b.cancel_reason));
      end if;
    when 'completed' then
      if new.actor = 'admin' then
        perform private.notify(b.customer_id, 'booking.dispute_resolved', v_payload || jsonb_build_object('outcome', 'completed'));
        perform private.notify(v_tech_user, 'booking.dispute_resolved', v_payload || jsonb_build_object('outcome', 'completed'));
      else
        perform private.notify(b.customer_id, 'booking.review_invite', v_payload, 'review:' || b.id);
      end if;
    when 'no_show' then
      if new.actor = 'admin' then
        perform private.notify(b.customer_id, 'booking.dispute_resolved', v_payload || jsonb_build_object('outcome', 'no_show'));
        perform private.notify(v_tech_user, 'booking.dispute_resolved', v_payload || jsonb_build_object('outcome', 'no_show'));
      else
        perform private.notify(b.customer_id, 'booking.no_show', v_payload);
      end if;
    when 'disputed' then
      perform private.notify(case when new.actor = 'customer' then v_tech_user else b.customer_id end, 'booking.disputed', v_payload);
    else
      null;
  end case;
  return new;
end;
$$;
create trigger booking_events_notify after insert on public.booking_events
  for each row execute function private.notify_booking_event();

-- New messages: one unread notice per conversation, refreshed with the latest preview.
create or replace function private.notify_message()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  c public.conversations;
  v_to uuid;
  v_from_name text;
begin
  select * into c from public.conversations where id = new.conversation_id;
  if new.sender_id = c.customer_id then
    select user_id into v_to from public.technician_profiles where id = c.technician_id;
    select first_name into v_from_name from public.users where id = new.sender_id;
  else
    v_to := c.customer_id;
    select display_name into v_from_name from public.technician_profiles where id = c.technician_id;
  end if;
  insert into public.notifications (user_id, type, payload, dedupe_key)
  values (v_to, 'message.new',
          jsonb_build_object('conversation_id', c.id, 'from_name', v_from_name, 'preview', left(new.body, 140), 'count', 1,
                             'side', case when new.sender_id = c.customer_id then 'technician' else 'customer' end),
          'conversation:' || c.id)
  on conflict (user_id, dedupe_key) where read_at is null and dedupe_key is not null
  do update set payload = jsonb_set(jsonb_set(public.notifications.payload, '{preview}', to_jsonb(left(new.body, 140))),
                                    '{count}', to_jsonb(coalesce((public.notifications.payload ->> 'count')::int, 1) + 1)),
                updated_at = now();
  return new;
end;
$$;
create trigger messages_notify after insert on public.messages
  for each row execute function private.notify_message();

-- Reading a conversation clears its message notice.
create or replace function private.clear_message_notice()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.notifications set read_at = now()
   where user_id = new.user_id and dedupe_key = 'conversation:' || new.conversation_id and read_at is null;
  return new;
end;
$$;
create trigger conversation_reads_clear after insert or update on public.conversation_reads
  for each row execute function private.clear_message_notice();

create or replace function private.notify_review()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' and new.status = 'published' then
    perform private.notify((select user_id from public.technician_profiles where id = new.technician_id), 'review.new',
      jsonb_build_object('review_id', new.id, 'rating', new.rating,
                         'slug', (select slug from public.technician_profiles where id = new.technician_id)));
  end if;
  return new;
end;
$$;
create trigger reviews_notify after insert on public.reviews
  for each row execute function private.notify_review();

-- Application decisions. The admin's note is written just after the status row, in the
-- same transaction, so the update branch folds it into the same notice.
create or replace function private.notify_application_trigger()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid;
begin
  select user_id into v_user from public.technician_profiles where id = new.technician_id;
  if tg_op = 'UPDATE' then
    update public.notifications set payload = payload || jsonb_build_object('reason', new.reason)
     where id = (select n.id from public.notifications n
                  where n.user_id = v_user and n.type = 'application.' || new.to_status::text
                  order by n.created_at desc limit 1);
  elsif new.from_status is distinct from new.to_status then
    perform private.notify(v_user, 'application.' || new.to_status::text, jsonb_build_object('reason', new.reason));
  end if;
  return new;
end;
$$;
create trigger technician_status_events_notify after insert or update of reason on public.technician_status_events
  for each row when (new.to_status in ('approved', 'rejected', 'suspended'))
  execute function private.notify_application_trigger();

-- Reading -----------------------------------------------------------------------------------------

create or replace function public.mark_notifications_read(p_ids uuid[] default null)
returns integer
language sql
security invoker
set search_path = public
as $$
  with u as (
    update public.notifications set read_at = now()
     where user_id = auth.uid() and read_at is null and (p_ids is null or id = any(p_ids))
    returning 1
  )
  select count(*)::int from u;
$$;
grant execute on function public.mark_notifications_read(uuid[]) to authenticated;

-- Reminders ----------------------------------------------------------------------------------------

create or replace function private.notified(p_user uuid, p_type text, p_booking uuid, p_extra text default null)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.notifications
                  where user_id = p_user and type = p_type
                    and (p_booking is null or payload ->> 'booking_id' = p_booking::text)
                    and (p_extra is null or payload ->> 'days' = p_extra));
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
  v_days integer;
  v_payload jsonb;
begin
  -- 24 hours before a confirmed appointment, both people.
  for r in
    select b.*, tp.user_id as tech_user from public.bookings b join public.technician_profiles tp on tp.id = b.technician_id
     where b.status = 'confirmed' and b.starts_at between now() and now() + interval '24 hours'
  loop
    v_payload := jsonb_build_object('booking_id', r.id, 'service', r.service_snapshot ->> 'title', 'starts_at', r.starts_at,
                                    'technician_name', r.service_snapshot ->> 'technician_name',
                                    'customer_name', (select first_name from public.users where id = r.customer_id));
    if not private.notified(r.customer_id, 'booking.reminder', r.id) then
      perform private.notify(r.customer_id, 'booking.reminder', v_payload || '{"side":"customer"}');
      v_reminders := v_reminders + 1;
    end if;
    if not private.notified(r.tech_user, 'booking.reminder', r.id) then
      perform private.notify(r.tech_user, 'booking.reminder', v_payload || '{"side":"technician"}');
      v_reminders := v_reminders + 1;
    end if;
  end loop;

  -- Requests about to expire: nudge the technician once.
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

  -- An hour after it ends, ask the technician how it went.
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

  -- Trial ending: on each configured day before the end (7, 3, 1 by default).
  for r in select * from public.subscriptions where status = 'trialing' and trial_ends_at > now() loop
    for v_days in select (jsonb_array_elements_text(coalesce(public.setting('trial_reminder_days'), '[7,3,1]')))::int loop
      if r.trial_ends_at - now() <= make_interval(days => v_days)
         and r.trial_ends_at - now() > make_interval(days => v_days - 1)
         and not private.notified(r.user_id, 'trial.ending', null, v_days::text) then
        perform private.notify(r.user_id, 'trial.ending',
          jsonb_build_object('days', v_days::text, 'trial_ends_at', r.trial_ends_at,
                             'price_cents', public.setting('subscription_price_cents'),
                             'enforced', public.setting('subscription_enforced')));
        v_trial := v_trial + 1;
      end if;
    end loop;
  end loop;

  return jsonb_build_object('reminders', v_reminders, 'respond_soon', v_respond, 'mark_outcome', v_outcome, 'trial', v_trial);
end;
$$;

create or replace function public.run_scheduled_jobs()
returns jsonb
language sql
security definer
set search_path = public
as $$
  select public.run_booking_jobs() || public.queue_reminders();
$$;

-- Email outbox ----------------------------------------------------------------------------------------
-- The sender claims a batch (marking it so two workers never send the same email), sends,
-- and releases any that failed so the next run retries them.

create or replace function public.claim_notification_emails(p_limit integer default 50)
returns table (id uuid, user_id uuid, email text, first_name text, type text, payload jsonb, created_at timestamptz)
language sql
security definer
set search_path = public
as $$
  with picked as (
    select n.id from public.notifications n
      join public.users u on u.id = n.user_id
     where n.emailed_at is null
       and n.created_at > now() - interval '2 days'
       and u.deleted_at is null and u.email_verified_at is not null
       and private.email_allowed(n.user_id, n.type)
       -- Message emails wait 10 minutes, and skip if the person already read them in the app.
       and (n.type <> 'message.new' or (n.created_at < now() - interval '10 minutes' and n.read_at is null))
     order by n.created_at
     limit greatest(1, least(coalesce(p_limit, 50), 200))
     for update of n skip locked
  ), marked as (
    update public.notifications n set emailed_at = now() from picked where n.id = picked.id
    returning n.id, n.user_id, n.type, n.payload, n.created_at
  )
  select m.id, m.user_id, u.email, u.first_name, m.type, m.payload, m.created_at
    from marked m join public.users u on u.id = m.user_id;
$$;

create or replace function public.release_notification_email(p_id uuid)
returns void
language sql
security definer
set search_path = public
as $$
  update public.notifications set emailed_at = null where id = p_id;
$$;

revoke execute on function public.queue_reminders() from public, anon, authenticated;
revoke execute on function public.run_scheduled_jobs() from public, anon, authenticated;
revoke execute on function public.claim_notification_emails(integer) from public, anon, authenticated;
revoke execute on function public.release_notification_email(uuid) from public, anon, authenticated;
grant execute on function public.queue_reminders() to service_role;
grant execute on function public.run_scheduled_jobs() to service_role;
grant execute on function public.claim_notification_emails(integer) to service_role;
grant execute on function public.release_notification_email(uuid) to service_role;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule('pp-booking-jobs');
    perform cron.schedule('pp-scheduled-jobs', '*/5 * * * *', 'select public.run_scheduled_jobs()');
  end if;
end $$;

-- Live notification badges.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    execute 'alter publication supabase_realtime add table public.notifications';
  end if;
end $$;
